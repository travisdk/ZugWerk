/** Split a paragraph into sentences without breaking at move numbers ("4. Nxd4") or common abbreviations. */
export function splitSentences(p: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]+["')\]”]*\s+(?=[A-Z"“(•])/g;
  for (let m = re.exec(p); m; m = re.exec(p)) {
    const before = p.slice(start, m.index + 1);
    const lastWord = /(\S+)$/.exec(p.slice(0, m.index + 1))?.[1] ?? '';
    if (/^\d+\.{1,3}$/.test(lastWord) || /^(vs|e\.g|i\.e|etc|cf|no|approx)\.$/i.test(lastWord)) continue;
    out.push(before.trim());
    start = m.index + m[0].length;
  }
  const rest = p.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** How much of a longer text is shown before "Read more". */
export const TEASER_SENTENCES = 3;
export const TEASER_MAX_CHARS = 380;

export interface Teaser {
  /** Paragraphs of the short version (always ends at a sentence boundary). */
  head: string[];
  /** True when there is more text than the short version shows. */
  truncated: boolean;
}

/**
 * The first two or three sentences of a text whose paragraphs are separated by newlines.
 * Never cuts inside a sentence: the third sentence is left out when it would make the teaser long.
 */
export function teaser(text: string, maxSentences = TEASER_SENTENCES, maxChars = TEASER_MAX_CHARS): Teaser {
  const paragraphs = text.split('\n').map((p) => p.trim()).filter(Boolean);
  const all = paragraphs.map((p) => splitSentences(p));
  const total = all.reduce((n, s) => n + s.length, 0);
  const head: string[][] = [];
  let count = 0;
  let chars = 0;
  let stop = false;
  for (const sentences of all) {
    const para: string[] = [];
    for (const sentence of sentences) {
      if (count >= maxSentences || (count >= 2 && chars + sentence.length > maxChars)) {
        stop = true;
        break;
      }
      para.push(sentence);
      count++;
      chars += sentence.length + 1;
    }
    if (para.length > 0) head.push(para);
    if (stop) break;
  }
  return { head: head.map((p) => p.join(' ')).filter(Boolean), truncated: count < total };
}
