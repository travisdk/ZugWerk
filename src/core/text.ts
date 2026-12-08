/** Lowercase, strip accents and punctuation: "Caro-Kann" -> "caro kann". */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Position key: first four FEN fields (placement, turn, castling, en passant). */
export function epdOf(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** Edit distance with adjacent transpositions (optimal string alignment). */
export function levenshtein(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) d.push([i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}

/** Smallest edit distance between `q` and any substring of `text` (Sellers). */
export function approxSubstringDistance(q: string, text: string): number {
  if (!q) return 0;
  let prev = Array.from({ length: q.length + 1 }, (_, i) => i);
  let best = prev[q.length]!;
  for (let j = 1; j <= text.length; j++) {
    const cur = [0];
    for (let i = 1; i <= q.length; i++) {
      const cost = q[i - 1] === text[j - 1] ? 0 : 1;
      cur.push(Math.min(prev[i]! + 1, cur[i - 1]! + 1, prev[i - 1]! + cost));
    }
    best = Math.min(best, cur[q.length]!);
    prev = cur;
  }
  return best;
}
