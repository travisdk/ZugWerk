import { LichessAuth } from '../core/auth';
import type { CallbackResult, Loopback, SecretStore } from '../core/auth';
import type { HttpClient } from '../core/lichess';
import { isTauri } from './drivers';
import { openExternal } from './http';
import { FallbackSecretStore } from './secrets';
import type { Repos } from './repositories';

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
const invoke: Invoke = async (cmd, args) => (await import('@tauri-apps/api/core')).invoke(cmd, args);

const tauriKeychain: Pick<SecretStore, 'get' | 'set' | 'delete'> = {
  get: (key) => invoke<string | null>('secret_get', { key }),
  set: (key, value) => invoke<void>('secret_set', { key, value }),
  delete: (key) => invoke<void>('secret_delete', { key }),
};

const tauriLoopback: Loopback = {
  prepare: () => invoke<number>('oauth_prepare'),
  wait: async (timeoutSeconds, lang) => {
    try {
      return await invoke<CallbackResult>('oauth_wait', { timeoutSecs: timeoutSeconds, lang });
    } catch (e) {
      throw new Error(String(e), { cause: e });
    }
  },
  cancel: () => invoke<void>('oauth_cancel'),
};

/** Browser-only stand-in used by the Playwright tests: "the user approved" without a real browser. */
function fakeLoopback(): { loopback: Loopback; open: (url: string) => Promise<void> } {
  let opened!: (url: string) => void;
  let urlPromise = new Promise<string>((r) => (opened = r));
  return {
    open: async (url) => opened(url),
    loopback: {
      prepare: async () => {
        urlPromise = new Promise<string>((r) => (opened = r));
        return 54321;
      },
      wait: async () => {
        const state = new URL(await urlPromise).searchParams.get('state') ?? '';
        return { code: 'test-code', state };
      },
      cancel: async () => undefined,
    },
  };
}

export function createAuth(repos: Repos, http: HttpClient, lang: () => string, testFakeLogin: boolean): LichessAuth {
  const meta = {
    get: (k: string) => repos.settings.getRaw(k),
    set: (k: string, v: unknown) => repos.settings.setRaw(k, v),
    delete: (k: string) => repos.settings.deleteRaw(k),
  };
  const fake = testFakeLogin ? fakeLoopback() : undefined;
  return new LichessAuth({
    http,
    meta,
    secrets: new FallbackSecretStore(isTauri() ? tauriKeychain : undefined, meta),
    loopback: isTauri() ? tauriLoopback : fake?.loopback,
    openUrl: fake ? fake.open : openExternal,
    lang,
  });
}
