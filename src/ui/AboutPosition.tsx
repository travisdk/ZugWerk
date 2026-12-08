import { useEffect, useState } from 'react';
import { teaser } from '../core/sentences';
import { lookupWiki } from '../core/wikibooks';
import type { WikiPosition } from '../core/wikibooks';
import { loadWikiIndex } from '../data/wikibooks';
import { useApp } from './app';
import { ExternalLink } from './components';

/** Whether the box was left open, so it stays open while stepping through a line. */
let remembered = false;

/** Collapsible "About this position" with the Wikibooks text for a position, or nothing when there is none. */
export function AboutPosition({ fen }: { fen: string }) {
  const { t } = useApp();
  const [found, setFound] = useState<WikiPosition | undefined>();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let alive = true;
    setExpanded(false);
    void loadWikiIndex().then((idx) => alive && setFound(lookupWiki(idx, fen)));
    return () => {
      alive = false;
    };
  }, [fen]);
  if (!found) return null;
  const short = teaser(found.text);
  const paragraphs = expanded || !short.truncated ? found.text.split('\n') : short.head;
  return (
    <details className="about-position" data-testid="about-position" key={found.fen} open={remembered} onToggle={(e) => (remembered = e.currentTarget.open)}>
      <summary>{t('aboutPosition')}</summary>
      <div className="about-text" data-testid="about-text" data-expanded={expanded || !short.truncated}>
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {short.truncated && (
        <button className="link-button" onClick={() => setExpanded((e) => !e)} data-testid="read-more" aria-expanded={expanded}>
          {expanded ? t('readLess') : t('readMore')}
        </button>
      )}
      <p className="muted small credit">
        <ExternalLink href={found.url}>{t('wikiCredit')}</ExternalLink>
      </p>
    </details>
  );
}
