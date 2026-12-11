import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { pairMoves } from '../core/moveRows';
import type { PlayedGameRow } from '../data/repositories';
import { whiteScore, whiteShare } from '../core/engine';
import { mainLine, nextOf, nodeAtPly, parseViewGame, pathTo, prevOf, siblingsOf } from '../core/gameViewer';
import type { ViewGame } from '../core/gameViewer';
import { SanText } from './SanText';
import { useApp } from './app';
import { Board } from './Board';
import { copyText } from './clipboard';
import { BoardBar, useFlip } from './color';
import { Page, YouAreIn } from './components';
import { EvalBarView } from './EvalBar';
import { useAsync, useKeys } from './hooks';
import { useLiveAnalysis } from './live';
import { MoveList, useBoardHeight } from './MoveList';

/** A saved game, replayed: the board, the moves (with variations) and the notes that come with them. */
export function GameViewPage({ id }: { id: number }) {
  const { repos, t, version } = useApp();
  // null: there is no such game any more
  const row = useAsync(() => repos.games.get(id).then((r) => r ?? null), [id, version]);
  if (row.data === undefined) return <main className="page" />;
  if (row.data === null) {
    return (
      <Page title={t('gameViewTitle')}>
        <p className="muted" data-testid="game-missing">
          {t('gameNotFound')}
        </p>
      </Page>
    );
  }
  return <GameReplay row={row.data} />;
}

/** What the replay needs from a game: its PGN and the facts that go with it. */
export type ReplayRow = Pick<PlayedGameRow, 'pgn' | 'color' | 'result' | 'opening' | 'deviationPly'>;

/** A game replayed from its PGN. `startNode` is where the replay starts (a node of the game); `extra` adds buttons. */
export function GameReplay({ row, startNode = 0, extra, leftNote }: { row: ReplayRow; startNode?: number; extra?: ReactNode; leftNote?: string }) {
  const { t } = useApp();
  const game = useMemo(() => parseViewGame(row.pgn), [row.pgn]);
  if (!game) {
    return (
      <Page title={t('gameViewTitle')}>
        <p className="muted" data-testid="game-unreadable">
          {t('gameUnreadable')}
        </p>
      </Page>
    );
  }
  return <Replay game={game} row={row} startNode={startNode} extra={extra} leftNote={leftNote} />;
}

function Replay({ game, row, startNode, extra, leftNote }: { game: ViewGame; row: ReplayRow; startNode: number; extra?: ReactNode; leftNote?: string }) {
  const { t, go, settings } = useApp();
  const [cursor, setCursor] = useState(startNode);
  const colRef = useRef<HTMLDivElement>(null);
  const boardH = useBoardHeight(colRef);
  const flip = useFlip(row.color);
  const node = game.nodes[cursor]!;
  const line = useMemo(() => mainLine(game), [game]);
  const last = line.at(-1) ?? 0;
  const onLine = cursor === 0 || line.includes(cursor);
  // the moves shown: the main line, or the way into the variation the cursor is in
  const path = pathTo(game, cursor);
  const shown = onLine ? line : path;
  const fens = useMemo(() => [game.startFen, ...path.map((n) => game.nodes[n]!.fen)], [game, path]);
  const alternatives = [...siblingsOf(game, cursor), ...game.nodes[cursor]!.children.slice(1)];
  // where the game left the user's repertoire, if it did (stored when the game was saved)
  const leftAt = row.deviationPly !== null ? nodeAtPly(game, row.deviationPly) : 0;
  const leftHere = leftAt !== 0 && cursor === leftAt;

  const live = useLiveAnalysis(node.fen, settings.showEvalBar);
  const best = live.lines[0];
  const share = settings.showEvalBar && best ? whiteShare(whiteScore(node.fen, best.score)) : undefined;

  const back = () => setCursor(prevOf(game, cursor));
  const forward = () => setCursor(nextOf(game, cursor));
  useKeys({ ArrowLeft: back, ArrowRight: forward, Home: () => setCursor(0), End: () => setCursor(last) }, [cursor, last]);

  const items = shown.map((id) => {
    const n = game.nodes[id]!;
    return (
      <button
        key={id}
        type="button"
        className={`mv plain ${id === cursor ? 'on' : ''} ${id === leftAt ? 'deviation' : ''}`}
        data-current={id === cursor ? 'true' : undefined}
        onClick={() => setCursor(id)}
        data-testid="view-move"
      >
        <SanText san={n.san} notation={settings.moveNotation} by={n.by ?? 'white'} />
      </button>
    );
  });

  const h = game.headers;
  const players = `${h.White ?? '?'}${h.WhiteElo ? ` (${h.WhiteElo})` : ''} – ${h.Black ?? '?'}${h.BlackElo ? ` (${h.BlackElo})` : ''}`;
  const date = h.Date && !h.Date.includes('?') ? h.Date.replaceAll('.', '-') : undefined;
  const result = row.result !== '*' ? row.result : h.Result && h.Result !== '*' ? h.Result : undefined;
  const opening = row.opening || h.Opening;

  return (
    <Page
      title={t('gameViewTitle')}
      subtitle={
        <span data-testid="view-headers">
          {players}
          {date ? ` · ${date}` : ''}
          {result ? ` · ${result}` : ''}
          {opening ? ` · ${opening}` : ''}
        </span>
      }
      actions={
        <div className="row-actions">
          <button className="btn ghost small" onClick={() => go({ name: 'analysis', fen: node.fen })} data-testid="view-analyse">
            {t('gameAnalyseHere')}
          </button>
          <button className="btn ghost small" onClick={() => go({ name: 'masters', fen: node.fen })} data-testid="view-masters">
            {t('mastersHere')}
          </button>
          {extra}
          <button className="btn ghost small" onClick={() => void copyText(row.pgn)} data-testid="view-copy">
            {t('copyPgn')}
          </button>
        </div>
      }
    >
      <div className="two-col play game-view" data-testid="game-view">
        <div className="col-board" ref={colRef}>
          <BoardBar color={row.color} flip={flip.button} />
          <Board
            fen={node.fen}
            orientation={flip.orientation}
            lastMove={node.uci ? [node.uci.slice(0, 2), node.uci.slice(2, 4)] : undefined}
            testId="view-board"
          />
          <nav className="row-actions view-nav" aria-label={t('gameNavigation')}>
            <button className="btn ghost" onClick={() => setCursor(0)} disabled={cursor === 0} aria-label={t('gameFirst')} data-testid="view-first">
              ⏮
            </button>
            <button className="btn ghost" onClick={back} disabled={cursor === 0} aria-label={t('gamePrev')} data-testid="view-prev">
              ◀
            </button>
            <button className="btn ghost" onClick={forward} disabled={cursor === last} aria-label={t('gameNext')} data-testid="view-next">
              ▶
            </button>
            <button className="btn ghost" onClick={() => setCursor(last)} disabled={cursor === last} aria-label={t('gameLast')} data-testid="view-last">
              ⏭
            </button>
          </nav>
          <YouAreIn fens={fens} />
          {leftHere && (
            <p className="deviation-note" role="status" data-testid="left-repertoire-here">
              {leftNote ?? (node.by === row.color ? t('leftHereYou') : t('leftHereOpponent'))}
            </p>
          )}
          {node.comment && (
            <p className="game-comment" data-testid="view-comment">
              {node.comment}
            </p>
          )}
        </div>
        <div className="col-side">
          {alternatives.length > 0 && (
            <section className="variations" aria-labelledby="var-h" data-testid="view-variations">
              <h2 id="var-h">{t('gameAlternatives')}</h2>
              <div className="row-actions">
                {alternatives.map((id) => (
                  <button key={id} className="btn ghost small" onClick={() => setCursor(id)} data-testid="view-variation">
                    {game.nodes[id]!.san}
                  </button>
                ))}
              </div>
            </section>
          )}
          <MoveList
            testId="view-moves"
            label={t('moves')}
            height={boardH}
            rows={pairMoves(items, game.startFen)}
            empty={<span className="muted">{t('noMovesYet')}</span>}
          />
          {settings.showEvalBar && <EvalBarView share={share} orientation={flip.orientation} />}
        </div>
      </div>
    </Page>
  );
}
