import type { MetaStore, SecretStore } from '../core/auth';

/**
 * Keychain first; if it is missing or broken (no Secret Service running, say) the secret lives in
 * the app's own local data instead, and `isSecure()` turns false so Settings can say so.
 */
export class FallbackSecretStore implements SecretStore {
  private secure = true;
  constructor(
    private readonly primary: Pick<SecretStore, 'get' | 'set' | 'delete'> | undefined,
    private readonly fallback: MetaStore,
    private readonly prefix = 'secret:',
  ) {
    if (!primary) this.secure = false;
  }
  isSecure() {
    return this.secure;
  }
  private fb = async (key: string): Promise<string | null> => {
    const v = await this.fallback.get(this.prefix + key);
    return typeof v === 'string' ? v : null;
  };

  async get(key: string): Promise<string | null> {
    if (this.primary) {
      try {
        const v = await this.primary.get(key);
        this.secure = true;
        if (v !== null) return v;
        // not in the keychain yet: move over a value saved while it was unavailable
        const local = await this.fb(key);
        if (local !== null) {
          await this.primary.set(key, local);
          await this.fallback.delete(this.prefix + key);
        }
        return local;
      } catch {
        this.secure = false;
      }
    }
    return this.fb(key);
  }

  async set(key: string, value: string): Promise<void> {
    if (this.primary) {
      try {
        await this.primary.set(key, value);
        this.secure = true;
        await this.fallback.delete(this.prefix + key);
        return;
      } catch {
        this.secure = false;
      }
    }
    await this.fallback.set(this.prefix + key, value);
  }

  async delete(key: string): Promise<void> {
    if (this.primary) await this.primary.delete(key).catch(() => undefined);
    await this.fallback.delete(this.prefix + key);
  }
}
