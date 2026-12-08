import { da } from './da';
import { en } from './en';

export type Lang = 'en' | 'da';
export type Key = keyof typeof en;
export type TFunc = (key: Key, vars?: Record<string, string | number>) => string;

const dictionaries: Record<Lang, Partial<Record<Key, string>>> = { en, da };

export const languages: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'da', label: 'Dansk' },
];

export function makeT(lang: Lang): TFunc {
  return (key, vars) => {
    // "{n}" (or, failing that, "{b}") of exactly 1 uses the key's singular form, `<key>One`, when there is one
    const count = vars?.n ?? vars?.b;
    const one = `${key}One` as Key;
    const useOne = Number(count) === 1 && (dictionaries[lang][one] ?? en[one]) !== undefined;
    let s = dictionaries[lang][useOne ? one : key] ?? en[useOne ? one : key];
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
