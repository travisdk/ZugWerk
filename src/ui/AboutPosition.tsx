import { useEffect, useState } from 'react';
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
  useEffect(() => {
    let alive = true;
    void loadWikiIndex().then((idx) => alive && setFound(lookupWiki(idx, fen)));
    return () => {
      alive = false;
    };
  }, [fen]);
  if (!found) return null;
  return (
    <details className="about-position" data-testid="about-position" key={found.fen} open={remembered} onToggle={(e) => (remembered = e.currentTarget.open)}>
      <summary>{t('aboutPosition')}</summary>
      <div className="about-text">
        {found.text.split('\n').map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      <p className="muted small credit">
        <ExternalLink href={found.url}>{t('wikiCredit')}</ExternalLink>
      </p>
    </details>
  );
}
