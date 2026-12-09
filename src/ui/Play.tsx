import { useEffect, useMemo, useRef, useState } from 'react';
import { recognizeAlong } from '../core/catalog';
import { playBoardMove, START_FEN } from '../core/chessutil';
import { validateFen } from '../core/analysisTree';
import { acceptsDraw, HUMAN_MAX_PLY, humanOpeningMove } from '../core/opponent';
import { bookMove, openingCheck, randomLine } from '../core/openingCheck';
import type { RepertoireEntry } from '../core/openingCheck';
import { DEFAULT_LEVEL, LEVELS, levelParams, pickMove, ratingGroupsFor, searchOptions, thinkDelay } from '../core/strength';
import {
  CLOCKS,
  afterMoveMs,
  agreeDraw,
  clockLabel,
  clockStartMs,
  currentFen,
  formatClock,
  gamePgn,
  newGame,
  playMove,
  resign,
  sideToMove,
  takeBack,
  timeout,
} from '../core/game';
import type { ClockSetting, EndReason, GameState } from '../core/game';
import { playUci } from '../core/engine';
import type { Color } from '../core/types';
import type { Key } from '../i18n';
import { useApp } from './app';
import { Board } from './Board';
import { copyText } from './clipboard';
import { BoardBar, useFlip } from './color';
import { Page, YouAreIn } from './components';
import { useAsync } from './hooks';
import { OpeningCheckPanel } from './OpeningCheckPanel';
import type { Route } from './routes';
import { sounds } from './sound';

type PlayRoute = Extract<Route, { name: 'play' }>;

interface Prefs {
  color: Color | 'random';
  level: number;
  /** Index into CLOCKS, or -1 for no clock. */
  clock: number;
  human: boolean;
  takebacks: boolean;
  start: 'normal' | 'here' | 'opening';
  openingId?: number;
}

const DEFAULT_PREFS: Prefs = { color: 'white', level: DEFAULT_LEVEL, clock: -1, human: true, takebacks: true, start: 'normal' };
const PREFS_KEY = 'play:prefs';

/** Everything a game needs once it has started. */
interface Setup {
  userColor: Color;
  level: number;
  clock?: ClockSetting;
  human: boolean;
  takebacks: boolean;
  startFen: string;
  /** Moves already played when the game begins ("from this position"). */
  startUcis: string[];
  /** A line of the repertoire the opponent follows as long as the user does (practising an opening). */
  bookLine?: string[];
  openingId?: number;
  openingName?: string;
  prefs: Prefs;
}

const LEVEL_GROUP_KEY: Record<string, Key> = { beginner: 'lvlBeginner', club: 'lvlClub', strong: 'lvlStrong', master: 'lvlMaster' };
const REASON_KEY: Record<EndReason, Key> = {
  checkmate: 'endCheckmate',
  stalemate: 'endStalemate',
  resigned: 'endResigned',
  agreed: 'endAgreed',
  insufficient: 'endInsufficient',
  fifty: 'endFifty',
  repetition: 'endRepetition',
  timeout: 'endTimeout',
};

export function PlayPage({ route }: { route: PlayRoute }) {
  const { repos } = useApp();
  const [setup, setSetup] = useState<Setup | undefined>();
  const [prefs, setPrefs] = useState<Prefs | undefined>();
  const [round, setRound] = useState(0); // a new game is a new component, so nothing is left over from the last one
  useEffect(() => {
    void repos.settings.getRaw(PREFS_KEY).then((raw) => {
      const saved = { ...DEFAULT_PREFS, ...(raw as Partial<Prefs> | undefined) };
      // arriving from a position or an opening decides what to start from; the other choices are remembered
      const start: Prefs['start'] = route.openingId !== undefined ? 'opening' : route.fen ? 'here' : saved.start === 'here' ? 'normal' : saved.start;
      setPrefs({ ...saved, start, openingId: route.openingId ?? saved.openingId });
    });
  }, [repos, route.fen, route.openingId]);
  if (!prefs) return <main className="page" />;
  const start = (s: Setup) => {
    setRound((r) => r + 1);
    setSetup(s);
  };
  if (setup) return <PlayGame key={round} setup={setup} onNew={() => setSetup(undefined)} onAgain={start} />;
  return <SetupScreen route={route} prefs={prefs} onPrefs={setPrefs} onStart={start} />;
}

// ---------------------------------------------------------------- setup

/** Turn the choices into a game: the colour drawn if random, a line picked if practising an opening. */
export async function makeSetup(repos: ReturnType<typeof useApp>['repos'], route: PlayRoute, p: Prefs): Promise<Setup | undefined> {
  let userColor: Color = p.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : p.color;
  let startFen = START_FEN;
  let startUcis: string[] = [];
  let bookLine: string[] | undefined;
  let openingName: string | undefined;
  let openingId: number | undefined;
  if (p.start === 'here' && route.fen) {
    const f = validateFen(route.fen);
    if (!f.ok) return undefined;
    startFen = f.fen;
    startUcis = route.ucis ?? [];
  } else if (p.start === 'opening' && p.openingId !== undefined) {
    const row = await repos.openings.get(p.openingId);
    const tree = row ? await repos.openings.getTree(row.id, row.color) : undefined;
    if (!row || !tree) return undefined;
    userColor = row.color;
    startFen = tree.startFen;
    bookLine = randomLine(tree).ucis;
    openingName = row.name;
    openingId = row.id;
  }
  return {
    userColor,
    level: p.level,
    clock: p.clock >= 0 ? CLOCKS[p.clock] : undefined,
    human: p.human,
    takebacks: p.takebacks,
    startFen,
    startUcis,
    bookLine,
    openingId,
    openingName,
    prefs: p,
  };
}

function SetupScreen({ route, prefs, onPrefs, onStart }: { route: PlayRoute; prefs: Prefs; onPrefs: (p: Prefs) => void; onStart: (s: Setup) => void }) {
  const { repos, t, go, bump, version, authState } = useApp();
  const openings = useAsync(() => repos.openings.list(), []);
  const games = useAsync(() => repos.games.list(), [version]);
  const [error, setError] = useState(false);
  const idx = LEVELS.findIndex((l) => l.elo === levelParams(prefs.level).elo);
  const lv = LEVELS[idx]!;
  const set = (patch: Partial<Prefs>) => onPrefs({ ...prefs, ...patch });
  const chosenOpening = openings.data?.find((o) => o.id === prefs.openingId);
  const forcedColor = prefs.start === 'opening' && chosenOpening ? chosenOpening.color : undefined;

  async function start() {
    const p = { ...prefs, openingId: prefs.start === 'opening' ? (prefs.openingId ?? openings.data?.[0]?.id) : prefs.openingId };
    const s = await makeSetup(repos, route, p);
    if (!s) return setError(true);
    await repos.settings.setRaw(PREFS_KEY, { ...p, start: p.start === 'here' ? 'normal' : p.start });
    onStart(s);
  }

  return (
    <Page title={t('playTitle')} subtitle={t('playSub')}>
      <div className="play-setup" data-testid="play-setup">
        <section aria-labelledby="pc-h">
          <h2 id="pc-h">{t('playColor')}</h2>
          <div className="segmented" role="radiogroup" aria-label={t('playColor')}>
            {(['white', 'black', 'random'] as const).map((c) => {
              const on = (forcedColor ?? prefs.color) === c;
              return (
                <button key={c} role="radio" aria-checked={on} className={on ? 'on' : ''} disabled={forcedColor !== undefined} onClick={() => set({ color: c })} data-testid={`play-color-${c}`}>
                  {c !== 'random' && <span className={`dot ${c}`} aria-hidden />} {t(c === 'random' ? 'colorRandom' : c)}
                </button>
              );
            })}
          </div>
          {forcedColor && <p className="muted small">{t('playColorFixed', { side: t(forcedColor === 'white' ? 'whiteLc' : 'blackLc') })}</p>}
        </section>

        <section aria-labelledby="pl-h">
          <h2 id="pl-h">{t('playLevel')}</h2>
          <p className="level-big" data-testid="play-level-label" data-elo={lv.elo}>
            <b>{lv.elo}</b> · {t(LEVEL_GROUP_KEY[lv.group]!)}
          </p>
          <input type="range" min={0} max={LEVELS.length - 1} step={1} value={idx} onChange={(e) => set({ level: LEVELS[Number(e.target.value)]!.elo })} aria-label={t('playLevel')} data-testid="play-level" className="level-range" />
          <div className="level-ends muted small">
            <span>{t('lvlBeginner')}</span>
            <span>{t('lvlMaster')}</span>
          </div>
        </section>

        <section aria-labelledby="ps-h">
          <h2 id="ps-h">{t('playStart')}</h2>
          <div className="radio-list" role="radiogroup" aria-label={t('playStart')}>
            <label className="radio">
              <input type="radio" name="start" checked={prefs.start === 'normal'} onChange={() => set({ start: 'normal' })} data-testid="play-start-normal" /> {t('startNormal')}
            </label>
            {route.fen && (
              <label className="radio">
                <input type="radio" name="start" checked={prefs.start === 'here'} onChange={() => set({ start: 'here' })} data-testid="play-start-here" /> {t('startHere')}
              </label>
            )}
            {(openings.data?.length ?? 0) > 0 && (
              <label className="radio">
                <input type="radio" name="start" checked={prefs.start === 'opening'} onChange={() => set({ start: 'opening', openingId: prefs.openingId ?? openings.data![0]!.id })} data-testid="play-start-opening" /> {t('startOpening')}
              </label>
            )}
          </div>
          {prefs.start === 'opening' && (
            <>
              <select value={prefs.openingId ?? openings.data?.[0]?.id ?? ''} onChange={(e) => set({ openingId: Number(e.target.value) })} aria-label={t('startOpening')} data-testid="play-opening">
                {openings.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} · {t(o.color)}
                  </option>
                ))}
              </select>
              <p className="muted small">{t('startOpeningHint')}</p>
            </>
          )}
        </section>

        <section aria-labelledby="pk-h">
          <h2 id="pk-h">{t('playClock')}</h2>
          <select value={prefs.clock} onChange={(e) => set({ clock: Number(e.target.value) })} aria-label={t('playClock')} data-testid="play-clock">
            <option value={-1}>{t('clockNone')}</option>
            {CLOCKS.map((c, i) => (
              <option key={clockLabel(c)} value={i}>
                {clockLabel(c)}
              </option>
            ))}
          </select>
        </section>

        <section className="play-options">
          <label className="check">
            <input type="checkbox" checked={prefs.human} onChange={(e) => set({ human: e.target.checked })} data-testid="play-human" /> {t('humanOpening')}
          </label>
          <p className="muted small">{authState.phase === 'in' ? t('humanOpeningHint') : t('humanOpeningNeedsLogin')}</p>
          <label className="check">
            <input type="checkbox" checked={prefs.takebacks} onChange={(e) => set({ takebacks: e.target.checked })} data-testid="play-takebacks" /> {t('allowUndo')}
          </label>
        </section>

        {error && <p className="error-text" role="alert">{t('playCannotStart')}</p>}
        <p>
          <button className="btn primary big" onClick={() => void start()} data-testid="play-start">
            {t('startGame')}
          </button>
        </p>
      </div>

      <section aria-labelledby="mg-h" className="my-games">
        <h2 id="mg-h">{t('myGames')}</h2>
        {(games.data?.length ?? 0) === 0 ? (
          <p className="muted">{t('noGames')}</p>
        ) : (
          <ul className="saved-list" data-testid="game-list">
            {games.data!.map((g) => {
              const won = (g.result === '1-0' && g.color === 'white') || (g.result === '0-1' && g.color === 'black');
              const word = g.result === '1/2-1/2' ? t('resultDraw') : won ? t('resultWin') : t('resultLoss');
              return (
                <li key={g.id} data-testid="game-row">
                  <span>
                    {new Date(g.playedAt).toLocaleDateString()} · {t('levelShort', { n: g.level })} · {t(g.color)} · <b>{word}</b>
                    {g.opening ? ` · ${g.opening}` : ''}
                  </span>{' '}
                  <button className="link-button" onClick={() => go({ name: 'analysis', pgn: g.pgn, review: g.color })} data-testid="game-analyse">
                    {t('analyseGame')}
                  </button>{' '}
                  <button className="link-button" onClick={() => void copyText(g.pgn)} data-testid="game-copy">
                    {t('copyPgn')}
                  </button>{' '}
                  <button className="link-button danger" onClick={() => void repos.games.remove(g.id).then(bump)} data-testid="game-delete">
                    {t('delete')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </Page>
  );
}

// ---------------------------------------------------------------- the game

function PlayGame({ setup, onNew, onAgain }: { setup: Setup; onNew: () => void; onAgain: (s: Setup) => void }) {
  const { t, go, repos, engine, catalog, makeExplorer, authState, bump } = useApp();
  const me = setup.userColor;
  const [game, setGame] = useState<GameState>(() => {
    let g = newGame(setup.startFen);
    for (const u of setup.startUcis) g = playMove(g, u) ?? g;
    return g;
  });
  const baseLen = useRef(game.moves.length).current;
  const [thinking, setThinking] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [hint, setHint] = useState<{ fen: string; orig: string; dest: string } | undefined>();
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState<Key | undefined>();
  const [confirmResign, setConfirmResign] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState(false);
  const flip = useFlip(me);
  const [left, setLeft] = useState<Record<Color, number> | undefined>(setup.clock ? { white: clockStartMs(setup.clock), black: clockStartMs(setup.clock) } : undefined);
  const humanDone = useRef(false);
  const fen = currentFen(game);
  const turn = sideToMove(game);
  const over = !!game.end;
  const myTurn = !over && turn === me;
  const last = game.moves.at(-1);

  // ---- the opponent
  useEffect(() => {
    if (over || turn === me) return;
    let alive = true;
    setThinking(true);
    setFailed(false);
    void (async () => {
      const level = levelParams(setup.level);
      const started = Date.now();
      const delay = thinkDelay(level, Math.random, left?.[turn]);
      const played = game.moves.map((m) => m.uci);
      let uci: string | undefined = setup.bookLine ? bookMove(setup.bookLine, played) : undefined;
      if (!uci && setup.human && authState.phase === 'in' && game.moves.length < HUMAN_MAX_PLY && !humanDone.current) {
        try {
          const res = await makeExplorer().query({ source: 'lichess', fen, ratings: ratingGroupsFor(level.elo), speeds: ['blitz', 'rapid', 'classical'], moves: 10 });
          const m = humanOpeningMove(res.moves);
          if (m) uci = m.uci;
          else humanDone.current = true; // too little data here: the computer plays on its own from now
        } catch {
          humanDone.current = true;
        }
      }
      if (!uci || !playUci(fen, uci)) {
        const a = await engine.analyse(fen, searchOptions(level));
        uci = pickMove(a.lines, level)?.move;
      }
      const wait = delay - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (!alive || !uci) return;
      setGame((g) => (g.moves.length === game.moves.length ? (playMove(g, uci!) ?? g) : g));
      setThinking(false);
    })().catch(() => {
      if (!alive) return;
      setThinking(false);
      setFailed(true);
    });
    return () => {
      alive = false;
      setThinking(false);
      engine.stop();
    };
    // the opponent moves when the game changes (a move, an undo, the end)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.moves.length, over, retry]);

  // sounds, and the clock gets its increment when a move is made
  const lenRef = useRef(game.moves.length);
  useEffect(() => {
    if (game.moves.length > lenRef.current && last) {
      (last.san.includes('x') ? sounds.capture : sounds.move)();
      if (setup.clock) setLeft((l) => l && { ...l, [last.by]: afterMoveMs(l[last.by], setup.clock!) });
    }
    lenRef.current = game.moves.length;
    setHint(undefined);
    setMsg(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.moves.length]);
  useEffect(() => {
    if (over) sounds.done();
  }, [over]);

  // ---- the clock
  useEffect(() => {
    if (!setup.clock || over) return;
    let prev = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = now - prev;
      prev = now;
      setLeft((l) => {
        if (!l) return l;
        const next = { ...l, [turn]: l[turn] - dt };
        return next;
      });
    }, 250);
    return () => clearInterval(timer);
  }, [turn, over, setup.clock]);
  useEffect(() => {
    if (left && !over && left[turn] <= 0) setGame((g) => timeout(g, turn));
  }, [left, turn, over]);

  // ---- the user's move
  function onMove(orig: string, dest: string) {
    if (!myTurn || thinking) return;
    const m = playBoardMove(fen, orig, dest);
    const next = m ? playMove(game, m.uci, { hinted: hint?.fen === fen }) : undefined;
    if (!next) return setNonce((n) => n + 1);
    setGame(next);
  }
  const interactive = useMemo(() => (myTurn && !thinking ? { color: me, onMove } : null), [myTurn, thinking, me, game]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- buttons
  async function giveHint() {
    if (!myTurn) return;
    const a = await engine.analyse(fen, { depth: 12, multipv: 1 });
    const m = a.lines[0]?.move;
    if (!m) return;
    setHint({ fen, orig: m.slice(0, 2), dest: m.slice(2, 4) });
    setHints((h) => h + 1);
    setMsg('hintNoted');
  }
  async function offerDraw() {
    if (!myTurn) return;
    const a = await engine.analyse(fen, { depth: 10, multipv: 1 });
    const s = a.lines[0]?.score;
    // the engine's score is for the side to move (the user): from the opponent's side it is the opposite
    const cp = s?.cp === undefined ? undefined : -s.cp;
    if (acceptsDraw(cp, game.moves.length, s?.mate)) setGame((g) => agreeDraw(g));
    else setMsg('drawDeclined');
  }
  function undo() {
    const plies = turn === me ? 2 : 1;
    if (game.moves.length - plies < baseLen) return;
    setGame((g) => takeBack(g, plies));
  }
  const canUndo = setup.takebacks && !over && game.moves.length - (turn === me ? 2 : 1) >= baseLen && game.moves.length > baseLen;

  // ---- the end: the game is saved once
  const fens = useMemo(() => [game.startFen, ...game.moves.map((m) => m.fen)], [game]);
  const opening = useMemo(() => recognizeAlong(catalog, fens), [catalog, fens]);
  const pgn = useMemo(
    () =>
      gamePgn(game, {
        white: me === 'white' ? t('pgnYou') : t('pgnComputer', { n: setup.level }),
        black: me === 'black' ? t('pgnYou') : t('pgnComputer', { n: setup.level }),
        opening: opening?.name,
      }),
    [game, me, opening, setup.level, t],
  );
  useEffect(() => {
    if (!game.end || saved) return;
    setSaved(true);
    void repos.games
      .add({ playedAt: Date.now(), level: setup.level, color: me, result: game.end.result, reason: game.end.reason, opening: opening?.name ?? '', hints, pgn })
      .then(bump);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.end]);

  // ---- leaving the repertoire, while playing
  const trees = useAsync(async (): Promise<RepertoireEntry[]> => {
    const rows = (await repos.openings.list()).filter((r) => r.color === me);
    const out: RepertoireEntry[] = [];
    for (const r of rows) {
      const tree = await repos.openings.getTree(r.id, r.color);
      if (tree) out.push({ id: r.id, name: r.name, tree });
    }
    return out;
  }, [me]);
  const departed = useMemo(() => {
    if (!trees.data || over) return false;
    const k = openingCheck(me, game.moves, trees.data, setup.openingId).kind;
    return k === 'user' || k === 'opponent';
  }, [trees.data, game.moves, me, over, setup.openingId]);

  const hintShape = hint && hint.fen === fen ? [{ orig: hint.orig, dest: hint.dest, color: 'green' as const }] : undefined;
  const status = over ? 'over' : myTurn ? 'mine' : 'thinking';
  const won = game.end?.winner === me;
  const checkNow = !!last && /[+#]/.test(last.san);

  return (
    <Page title={t('playGameTitle', { n: setup.level })} subtitle={setup.openingName ? t('playOpeningSub', { name: setup.openingName }) : undefined}>
      <div className="two-col play">
        <div className="col-board">
          <BoardBar color={me} flip={flip.button} />
          {setup.clock && left && <Clock ms={left[me === 'white' ? 'black' : 'white']} active={!over && turn !== me} who="opponent" />}
          <Board
            fen={fen}
            orientation={flip.orientation}
            lastMove={last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined}
            shapes={hintShape}
            interactive={interactive}
            nonce={nonce}
            check={checkNow}
            testId="play-board"
          />
          {setup.clock && left && <Clock ms={left[me]} active={!over && turn === me} who="me" />}
          {opening && <YouAreIn opening={opening} />}
          {departed && (
            <p className="muted small" data-testid="left-repertoire">
              {t('leftRepertoire')}
            </p>
          )}
        </div>
        <div className="col-side">
          <p className="play-status" role="status" data-testid="play-status" data-phase={status} data-turn={turn}>
            {over ? t('gameOver') : myTurn ? t('yourMove') : t('opponentThinking')}
            {thinking && !over && <span className="spinner" aria-hidden />}
          </p>
          {failed && !over && (
            <p className="error-text" role="alert" data-testid="engine-failed">
              {t('engineFailed')}{' '}
              <button className="btn ghost small" onClick={() => setRetry((r) => r + 1)} data-testid="engine-retry">
                {t('tryAgain')}
              </button>
            </p>
          )}
          {msg && (
            <p className="muted" role="status" data-testid="play-msg">
              {t(msg)}
            </p>
          )}
          {!over && (
            <div className="row-actions play-buttons">
              {setup.takebacks && (
                <button className="btn ghost" onClick={undo} disabled={!canUndo} data-testid="play-undo">
                  {t('undoMove')}
                </button>
              )}
              <button className="btn ghost" onClick={() => void giveHint()} disabled={!myTurn} data-testid="play-hint">
                {t('hint')}
              </button>
              <button className="btn ghost" onClick={() => void offerDraw()} disabled={!myTurn} data-testid="play-draw">
                {t('offerDraw')}
              </button>
              {!confirmResign ? (
                <button className="btn ghost" onClick={() => setConfirmResign(true)} data-testid="play-resign">
                  {t('resign')}
                </button>
              ) : (
                <span className="confirm-inline" role="alert">
                  {t('resignSure')}{' '}
                  <button className="btn primary" onClick={() => { setGame((g) => resign(g, me)); setConfirmResign(false); }} data-testid="play-resign-yes">
                    {t('resignYes')}
                  </button>{' '}
                  <button className="btn ghost" onClick={() => setConfirmResign(false)}>
                    {t('cancel')}
                  </button>
                </span>
              )}
            </div>
          )}
          <div className="move-list" data-testid="game-moves" aria-label={t('moves')}>
            {game.moves.map((m, i) => (
              <span key={i}>
                {numbered(game.startFen, i) && <span className="move-no">{numbered(game.startFen, i)}</span>}
                <span className="mv plain">{m.san}</span>{' '}
              </span>
            ))}
            {game.moves.length === 0 && <span className="muted">{t('noMovesYet')}</span>}
          </div>

          {game.end && (
            <section className="result-panel" data-testid="result-panel" data-result={game.end.result} data-reason={game.end.reason} aria-labelledby="res-h">
              <h2 id="res-h">{game.end.winner === undefined ? t('resultDraw') : won ? t('resultWin') : t('resultLoss')}</h2>
              <p data-testid="result-reason">{t(REASON_KEY[game.end.reason])}</p>
              <div className="row-actions">
                <button className="btn primary" onClick={() => go({ name: 'analysis', pgn, review: me })} data-testid="analyse-game">
                  {t('analyseGame')}
                </button>
                <button className="btn ghost" onClick={async () => { void (await copyText(pgn)); setCopied(true); }} data-testid="copy-game">
                  {copied ? t('copiedPgn') : t('copyPgn')}
                </button>
                <button
                  className="btn ghost"
                  onClick={() => void makeSetup(repos, { name: 'play', fen: setup.startFen, ucis: setup.startUcis }, setup.prefs.start === 'here' ? { ...setup.prefs, start: 'here' } : setup.prefs).then((s) => s && onAgain(s))}
                  data-testid="play-again"
                >
                  {t('playAgain')}
                </button>
                <button className="btn ghost" onClick={onNew} data-testid="play-new">
                  {t('newGame')}
                </button>
              </div>
              <OpeningCheckPanel userColor={me} moves={game.moves} preferred={setup.openingId} />
            </section>
          )}
        </div>
      </div>
    </Page>
  );
}

/** "12." before White's moves (and "12..." before a first move by Black); nothing before other moves. */
function numbered(startFen: string, i: number): string {
  const f = startFen.split(' ');
  const offset = f[1] === 'b' ? 1 : 0;
  const no = Number(f[5] ?? 1) + Math.floor((i + offset) / 2);
  if ((i + offset) % 2 === 0) return `${no}.`;
  return i === 0 ? `${no}...` : '';
}

function Clock({ ms, active, who }: { ms: number; active: boolean; who: 'me' | 'opponent' }) {
  return (
    <div className={`game-clock ${active ? 'active' : ''} ${ms < 20_000 ? 'low' : ''}`} data-testid={`clock-${who}`} aria-label={formatClock(ms)}>
      {formatClock(ms)}
    </div>
  );
}
