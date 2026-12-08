import { useEffect, useRef, useState } from 'react';
import { sanToSquares } from '../core/chessutil';
import { explainMove } from '../core/whyBad';
import type { Reason, WhyResult } from '../core/whyBad';
import { acceptUserMove } from '../data/builtRepertoire';
import type { Key } from '../i18n';
import { useApp } from './app';
import { sounds } from './sound';

const STEP_MS = 850;

const REASON_KEY: Record<Reason['kind'], Key> = {
  mate: 'whyMate',
  pawn: 'whyPawn',
  some: 'whySome',
  piece: 'whyPiece',
  much: 'whyMuch',
  castling: 'whyCastling',
  attack: 'whyAttack',
  worse: 'whyWorse',
};

export interface WhyMove {
  san: string;
  uci: string;
  fen: string;
}

interface Props {
  openingId: number;
  nodeId: number;
  fenBefore: string;
  /** The move the user played (wrongly) and the move the repertoire has. */
  mine: WhyMove;
  repertoire: { san: string; uci: string };
  /** Show a position on the drill board (with the last move highlighted). */
  show: (fen: string, lastMove?: [string, string]) => void;
  /** Leave the explanation and go back to the question. */
  close: () => void;
  /** The user accepted their move: the repertoire changed. */
  accepted: () => void;
}

/** "Why is my move bad?": plays the opponent's best answer on the board and says in plain words what goes wrong. */
export function WhyPanel({ openingId, nodeId, fenBefore, mine, repertoire, show, close, accepted }: Props) {
  const { engine, repos, t } = useApp();
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error' } | { kind: 'playing'; result: WhyResult } | { kind: 'done'; result: WhyResult } | { kind: 'accepted' }>({ kind: 'loading' });
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    (async () => {
      const result = await explainMove(engine, fenBefore, mine.uci, repertoire.uci);
      if (!alive) return;
      if (!result) return setState({ kind: 'error' });
      setState({ kind: 'playing', result });
      const { fens, sans } = result.line;
      fens.forEach((fen, i) => {
        timers.push(
          setTimeout(() => {
            if (!alive) return;
            const before = i === 0 ? fenBefore : fens[i - 1]!;
            const sq = sanToSquares(before, sans[i]!);
            (sans[i]!.includes('x') ? sounds.capture : sounds.move)();
            showRef.current(fen, sq ? [sq.orig, sq.dest] : undefined);
            if (i === fens.length - 1) setState({ kind: 'done', result });
          }, i * STEP_MS),
        );
      });
    })().catch(() => alive && setState({ kind: 'error' }));
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, [engine, fenBefore, mine.uci, repertoire.uci]);

  const back = (
    <button className="btn" onClick={close} data-testid="why-back">
      {t('whyBack')}
    </button>
  );

  if (state.kind === 'loading') {
    return (
      <div className="why" data-testid="why" data-state="loading" role="status">
        <span className="spinner" aria-hidden /> {t('whyChecking')}
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className="why" data-testid="why" data-state="error" role="status">
        <p>{t('whyError')}</p>
        {back}
      </div>
    );
  }
  if (state.kind === 'accepted') {
    return (
      <div className="why" data-testid="why" data-state="accepted" role="status">
        <p>{t('whyAccepted', { move: mine.san })}</p>
      </div>
    );
  }
  const { result } = state;
  const line = result.line.sans.slice(1);
  return (
    <div className="why" data-testid="why" data-state={state.kind === 'done' ? result.verdict : 'playing'}>
      <p className="muted small">{t('whyPlaying')}</p>
      <p className="why-line" data-testid="why-line">
        <strong>{mine.san}</strong> {line.join(' ')}
      </p>
      {state.kind === 'done' &&
        (result.verdict === 'fine' ? (
          <>
            <p className="why-text" data-testid="why-fine">
              {t('whyFine', { move: repertoire.san })}
            </p>
            <p className="muted small">{t('whyAcceptNote', { move: repertoire.san })}</p>
            <div className="shortcuts">
              <button
                className="btn primary"
                onClick={async () => {
                  const ok = await acceptUserMove(repos, openingId, nodeId, mine, Date.now());
                  if (!ok) return close();
                  setState({ kind: 'accepted' });
                  accepted();
                }}
                data-testid="why-accept"
              >
                {t('whyAccept')}
              </button>
              <button className="btn" onClick={close} data-testid="why-keep">
                {t('whyKeep')}
              </button>
            </div>
          </>
        ) : (
          <>
            <ul className="why-reasons" data-testid="why-reasons">
              {result.reasons.map((r) => (
                <li key={r.kind} data-reason={r.kind}>
                  {t(REASON_KEY[r.kind])}
                </li>
              ))}
            </ul>
            {back}
          </>
        ))}
    </div>
  );
}
