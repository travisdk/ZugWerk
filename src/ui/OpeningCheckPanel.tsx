import { useState } from 'react';
import { openingCheck } from '../core/openingCheck';
import type { OpeningCheck, PlayedMoveRef } from '../core/openingCheck';
import { mergeLine } from '../core/mergeLine';
import type { Color } from '../core/types';
import { useApp } from './app';
import { useAsync } from './hooks';

/** The opening check after a game: where it left the user's repertoire, who left it, and what to do about it. */
export function OpeningCheckPanel({ userColor, moves, preferred }: { userColor: Color; moves: readonly PlayedMoveRef[]; preferred?: number }) {
  const { repos, t, go, bump } = useApp();
  const [done, setDone] = useState<'card' | undefined>();
  const { data } = useAsync(async (): Promise<OpeningCheck> => {
    const rows = (await repos.openings.list()).filter((r) => r.color === userColor);
    const entries = [];
    for (const r of rows) {
      const tree = await repos.openings.getTree(r.id, r.color);
      if (tree) entries.push({ id: r.id, name: r.name, tree });
    }
    return openingCheck(userColor, moves, entries, preferred);
  }, [userColor, moves.length]);
  if (!data) return null;
  const mv = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}`;

  async function extraCard(c: Extract<OpeningCheck, { kind: 'user' }>) {
    await repos.cards.makeDueNow(c.openingId, c.expected.map((e) => e.nodeId), Date.now());
    bump();
    setDone('card');
  }
  async function buildOn(c: Extract<OpeningCheck, { kind: 'opponent' }>) {
    // the opponent's move is put into the opening as a new end of a line, and the builder starts from there
    const row = await repos.openings.get(c.openingId);
    const tree = row ? await repos.openings.getTree(c.openingId, row.color) : undefined;
    const uci = moves[c.ply - 1]?.uci;
    if (!tree || !uci) return;
    const merged = mergeLine(tree, [uci], c.nodeId);
    if (!merged) return;
    if (merged.added.length) await repos.openings.appendNodes(c.openingId, merged.added);
    bump();
    go({ name: 'extend', id: c.openingId, node: merged.end });
  }

  return (
    <section className="opening-check" data-testid="opening-check" data-kind={data.kind} aria-labelledby="oc-h">
      <h3 id="oc-h">{t('openingCheck')}</h3>
      {data.kind === 'none' && <p className="muted" data-testid="oc-text">{t('ocNone')}</p>}
      {data.kind === 'followed' && (
        <p data-testid="oc-text">{t('ocFollowed', { name: data.name })}</p>
      )}
      {data.kind === 'user' && (
        <>
          <p data-testid="oc-text">{t('ocUser', { name: data.name, move: `${mv(data.ply)} ${data.played}`, expected: data.expected.map((e) => e.san).join(', ') })}</p>
          {done === 'card' ? (
            <p className="muted" role="status" data-testid="oc-done">{t('ocCardAdded')}</p>
          ) : (
            <button className="btn primary" onClick={() => void extraCard(data)} data-testid="oc-card">
              {t('ocAddCard')}
            </button>
          )}
        </>
      )}
      {data.kind === 'opponent' && (
        <>
          <p data-testid="oc-text">{t('ocOpponent', { name: data.name, move: `${mv(data.ply)} ${data.played}` })}</p>
          <button className="btn primary" onClick={() => void buildOn(data)} data-testid="oc-build">
            {t('extBuild')}
          </button>
        </>
      )}
    </section>
  );
}
