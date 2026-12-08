import { createContext, useContext } from 'react';
import type { Catalog } from '../core/catalog';
import type { AuthState, LichessAuth } from '../core/auth';
import type { LichessApi } from '../core/lichess';
import type { IndexProgress } from '../core/indexer';
import type { Repos, Settings } from '../data/repositories';
import type { TFunc } from '../i18n';
import type { Route } from './routes';

export interface AppCtx {
  repos: Repos;
  catalog: Catalog;
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<void>;
  t: TFunc;
  api: LichessApi;
  /** Lichess login. `authState` re-renders on change; `auth` has the actions. */
  auth: LichessAuth;
  authState: AuthState;
  route: Route;
  go: (r: Route) => void;
  back: () => void;
  /** Increments whenever stored data changed; screens depend on it to reload. */
  version: number;
  bump: () => void;
  indexing: IndexProgress | null;
  /** Start background indexing again (e.g. after following an author). */
  reindex: () => void;
}

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext missing');
  return ctx;
}
