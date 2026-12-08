import { useEffect, useState } from 'react';
import { lookupWiki } from '../core/wikibooks';
import type { WikiPosition } from '../core/wikibooks';
import { loadWikiIndex } from '../data/wikibooks';
import { useApp } from './app';
import { ExternalLink } from './components';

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
    <details className="about-position" data-testid="about-position" key={found.fen}>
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
