import type { ReactNode } from 'react';
import { recognizeAlong } from '../core/catalog';
import type { CatalogOpening } from '../core/types';
import { openExternal } from '../data/http';
import { useApp } from './app';
import { Board } from './Board';

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      className={className ?? 'link'}
      onClick={(e) => {
        e.preventDefault();
        void openExternal(href);
      }}
    >
      {children}
    </a>
  );
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="progress-fill" style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

/** "You are in: Caro-Kann Defense: Advance Variation (B12)" for the current position(s). */
export function YouAreIn({ fens, opening }: { fens?: string[]; opening?: CatalogOpening }) {
  const { catalog, t } = useApp();
  const found = opening ?? (fens ? recognizeAlong(catalog, fens) : undefined);
  return (
    <div className="you-are-in" data-testid="you-are-in">
      <span className="label">{t('youAreIn')}</span>
      <span className="name">{found ? found.name : t('outOfBook')}</span>
      {found && <span className="eco">{found.eco}</span>}
    </div>
  );
}

export function MiniBoard({ fen, orientation }: { fen: string; orientation: 'white' | 'black' }) {
  return <Board fen={fen} orientation={orientation} mini className="mini" />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Page({ title, subtitle, children, actions }: { title: string; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <div className="subtitle">{subtitle}</div>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </main>
  );
}
