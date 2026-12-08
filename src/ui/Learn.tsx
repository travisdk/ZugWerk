import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildLines, fensAlong } from '../core/tree';
import type { OpeningTree } from '../core/types';
import type { UserOpeningRow } from '../data/repositories';
import { userMoveIds } from '../data/importer';
import { useApp } from './app';
import { Board } from './Board';
import { Page, ProgressBar, YouAreIn } from './components';
import { AboutPosition } from './AboutPosition';
import { EvalBar } from './EvalBar';
import { ExtensionBox, useSuggestion } from './extendUi';
import { SOURCE_KEY } from './sourceText';
import { useAsync, useKeys } from './hooks';
import { sounds, setSoundEnabled } from './sound';

interface LearnData {
  row: UserOpeningRow;
  tree: OpeningTree;
  learned: Set<number>;
}

export function LearnPage({ id, focusNode }: { id: number; focusNode?: number }) {
  const { repos, go, bump } = useApp();
  const { data } = useAsync<LearnData | undefined>(async () => {
    const row = await repos.openings.get(id);
    if (!row) return undefined;
    const tree = await repos.openings.getTree(id, row.color);
    const learned = await repos.openings.learnedLines(id);
    return tree ? { row, tree, learned } : undefined;
  }, [id]); // not reloaded on data changes: that would reset the position mid-lesson
  if (!data) return <main className="page" />;
  return (
    <LearnBody
      key={id}
      id={id}
      data={data}
      focusNode={focusNode}
      onDone={() => {
        bump();
        go({ name: 'opening', id });
      }}
    />
  );
}

function LearnBody({ id, data, focusNode, onDone }: { id: number; data: LearnData; focusNode?: number; onDone: () => void }) {
  const { repos, t, bump, settings, go } = useApp();
  const { row, tree } = data;
  const lines = useMemo(() => buildLines(tree), [tree]);
  const initialLine = useMemo(() => {
    if (focusNode !== undefined) {
      const i = lines.findIndex((l) => l.nodes.includes(focusNode));
      if (i >= 0) return i;
    }
    const firstNew = lines.findIndex((l) => !data.learned.has(l.nodes.at(-1)!));
    return firstNew >= 0 ? firstNew : 0;
  }, [lines, focusNode, data.learned]);

  const [lineIdx, setLineIdx] = useState(initialLine);
  const startStep = (li: number) => {
    const line = lines[li]!;
    if (focusNode !== undefined && li === initialLine) {
      const at = line.nodes.indexOf(focusNode);
      if (at >= 0) return at; // show the position before the move in question
    }
    return line.newFrom;
  };
  const [step, setStep] = useState(() => startStep(initialLine));
  const [furthest, setFurthest] = useState(step);
  const [addedNow, setAddedNow] = useState<number | null>(null);
  const [learnedLines, setLearnedLines] = useState(data.learned);
  const marking = useRef(false);

  setSoundEnabled(settings.sound);
  const line = lines[lineIdx];
  const nodes = useMemo(() => line?.nodes ?? [], [line]);
  const atEnd = step >= nodes.length;
  const curNode = step > 0 ? tree.nodes[nodes[step - 1]!]! : tree.nodes[0]!;
  const fens = useMemo(() => fensAlong(tree, nodes.slice(0, step)), [tree, nodes, step]);
  const fen = fens.at(-1)!;
  const lastMove: [string, string] | undefined = step > 0 ? [curNode.uci.slice(0, 2), curNode.uci.slice(2, 4)] : undefined;

  const forward = useCallback(() => {
    if (!line) return;
    if (step < nodes.length) {
      const n = tree.nodes[nodes[step]!]!;
      (n.san.includes('x') ? sounds.capture : sounds.move)();
      setStep(step + 1);
      setFurthest((f) => Math.max(f, step + 1));
    } else if (lineIdx < lines.length - 1) {
      const next = lineIdx + 1;
      setLineIdx(next);
      const s = lines[next]!.newFrom;
      setStep(s);
      setFurthest(s);
      setAddedNow(null);
    } else {
      onDone();
    }
  }, [line, step, nodes, tree, lineIdx, lines, onDone]);

  const backward = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);

  // Reaching the end of a line you stepped through turns its user moves into practice cards.
  useEffect(() => {
    if (!line || !atEnd || marking.current) return;
    const leaf = nodes.at(-1)!;
    if (furthest < nodes.length) return;
    marking.current = true;
    (async () => {
      const ids = userMoveIds(tree, nodes);
      const created = await repos.cards.ensureCards(id, ids, Date.now());
      await repos.openings.markLineLearned(id, leaf, Date.now());
      setLearnedLines((s) => new Set(s).add(leaf));
      setAddedNow(created);
      if (created > 0) sounds.done();
      bump();
      marking.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atEnd, lineIdx, furthest]);

  // at the end of a line that real games go on from: offer to build on (in the background, never in the way)
  const ext = useSuggestion(row, tree, nodes.at(-1), atEnd && furthest >= nodes.length);

  useKeys({ ArrowRight: forward, Enter: forward, ' ': forward, ArrowLeft: backward, Home: () => setStep(0), Escape: onDone }, [forward, backward, onDone]);

  if (!line) return <Page title={row.name}>{<p className="muted">{t('emptyOpening')}</p>}</Page>;

  const isLast = lineIdx === lines.length - 1;
  const lineNo = lineIdx + 1;
  const mine = curNode.isUserMove;
  const sanList = nodes.map((nid, i) => ({ i, n: tree.nodes[nid]! }));

  return (
    <Page
      title={row.name}
      subtitle={t('lineOf', { a: lineNo, b: lines.length })}
      actions={
        <button className="btn ghost" onClick={onDone}>
          {t('close')} <kbd>Esc</kbd>
        </button>
      }
    >
      <div className="two-col learn">
        <div className="col-board">
          <div className={settings.showEvalBar ? 'board-with-eval' : undefined}>
            {settings.showEvalBar && <EvalBar fen={fen} orientation={row.color} />}
            <Board fen={fen} orientation={row.color} lastMove={lastMove} shapes={curNode.shapes} testId="learn-board" />
          </div>
          <YouAreIn fens={fens} />
          <ProgressBar value={lineNo / lines.length} label={t('progress')} />
        </div>
        <div className="col-side">
          <div className="comment-card" data-testid="comment">
            {step > 0 && (
              <div className="comment-head">
                <span className="move-label">{curNode.san}</span>
                <span className={`pill ${mine ? 'mine' : 'theirs'}`}>{mine ? t('yourMove') : t('opponentMove')}</span>
              </div>
            )}
            <div className="comment-text">{curNode.comment || <span className="muted">{step === 0 ? t('learnStart') : t('noComment')}</span>}</div>
            {step > 0 && curNode.source && SOURCE_KEY[curNode.source] && (
              <div className="muted small move-source" data-testid="move-source" data-source={curNode.source}>
                {t(SOURCE_KEY[curNode.source]!)}
              </div>
            )}
          </div>
          <AboutPosition fen={fen} />

          <ol className="move-list" aria-label={t('moves')}>
            {sanList.map(({ i, n }) => (
              <li key={n.id}>
                {n.ply % 2 === 1 && <span className="num">{Math.ceil(n.ply / 2)}.</span>}
                <button className={`san ${i + 1 === step ? 'current' : ''} ${n.isUserMove ? 'mine' : ''}`} disabled={i + 1 > furthest} onClick={() => setStep(i + 1)}>
                  {n.san}
                </button>
              </li>
            ))}
          </ol>

          {atEnd && (
            <div className="line-done" data-testid="line-done">
              <strong>{t('lineDone')}</strong>
              {addedNow !== null && addedNow > 0 && <span> {t('cardsAdded', { n: addedNow })}</span>}
              {learnedLines.size >= lines.length && ext.state.kind === 'idle' && !ext.loading && <div>{t('allLinesDone')}</div>}
            </div>
          )}
          {atEnd && <ExtensionBox state={ext.state} row={row} tree={tree} onBuild={(n) => go({ name: 'extend', id, node: n })} onDismiss={ext.dismiss} onStop={() => void ext.stop()} />}

          <div className="nav-buttons">
            <button className="btn huge" onClick={backward} disabled={step === 0} aria-label={t('back')} data-testid="learn-back">
              ← <kbd>←</kbd>
            </button>
            <button className="btn primary huge grow" onClick={forward} data-testid="learn-next">
              {atEnd ? (isLast ? t('finish') : t('nextLine')) : t('next')} <kbd>→</kbd>
            </button>
          </div>
          {atEnd && isLast && (
            <button className="btn ghost" onClick={() => go({ name: 'drill', ids: [id] })} data-testid="start-drill">
              {t('startDrill')}
            </button>
          )}
        </div>
      </div>
    </Page>
  );
}
