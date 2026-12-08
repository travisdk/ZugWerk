import { parse } from 'node-html-parser';
import type { HTMLElement } from 'node-html-parser';

export const MAX_TEXT = 1200;
export const MIN_TEXT = 150;

/** Sections after which nothing is prose about the position. */
const STOP_HEADINGS = /^(theory table|references|further reading|external links|see also|notes|footnotes|contributors|sources|bibliography)\b/i;
/** Elements inside a paragraph that must not end up in the text. */
const DROP = 'sup, style, script, table, .reference, .mw-editsection, .noprint, .navbox, .thumb, .mw-empty-elt, figure, img, .mw-ref';

function textOf(el: HTMLElement): string {
  const copy = parse(el.outerHTML).firstChild as HTMLElement;
  copy.querySelectorAll(DROP).forEach((n) => n.remove());
  return copy.text
    .replace(/\[(edit|citation needed|\d+)\]/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/([?!]+)\s+,/g, '$1,')
    .trim();
}

/** Split at sentence ends, but not at move numbers ("4. Nxd4") or abbreviations like "vs." / "e.g.". */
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

/** Cut a text at a sentence end so that it is at most `max` characters. */
export function shorten(paragraphs: string[], max = MAX_TEXT): string {
  const out: string[] = [];
  let len = 0;
  for (const p of paragraphs) {
    const sentences = splitSentences(p);
    let acc = '';
    let cut = false;
    for (const s of sentences) {
      const add = (out.length ? 1 : 0) + len + acc.length + s.trim().length + (acc ? 1 : 0);
      if (add > max) {
        cut = true;
        break;
      }
      acc += (acc ? ' ' : '') + s.trim();
    }
    if (acc) {
      out.push(acc);
      len += acc.length + (out.length > 1 ? 1 : 0);
    }
    if (cut) break;
  }
  return out.join('\n');
}

/**
 * Turn the rendered HTML of a Wikibooks page into short plain prose: the paragraphs and list items
 * about the position, without infoboxes, tables, diagrams, references, edit links or navigation boxes.
 * Returns undefined when too little real text is left (stubs).
 */
export function cleanWikiHtml(html: string): string | undefined {
  const root = parse(html).querySelector('.mw-parser-output') ?? parse(html);
  const paragraphs: string[] = [];
  for (const el of root.childNodes) {
    if (!('tagName' in el)) continue;
    const node = el as HTMLElement;
    const tag = node.tagName?.toLowerCase();
    if (/^h[1-6]$/.test(tag ?? '') || node.classList?.contains('mw-heading')) {
      const h = node.text.replace(/\[edit\]/gi, '').trim();
      if (STOP_HEADINGS.test(h)) break;
      continue;
    }
    if (tag === 'p') {
      const t = textOf(node);
      if (t) paragraphs.push(t);
    } else if (tag === 'ul' || tag === 'ol') {
      for (const li of node.querySelectorAll(':scope > li')) {
        const t = textOf(li);
        if (t) paragraphs.push('• ' + t);
      }
    }
  }
  // Pages marked for deletion or with template code that was not rendered are not worth showing
  if (paragraphs.some((p) => /\{\{\s*(speedy|delete|afd|prod)\b/i.test(p))) return undefined;
  const text = shorten(paragraphs.filter((p) => !/\{\{|\}\}|\[\[|\]\]/.test(p)));
  if (text.length < MIN_TEXT) return undefined;
  if (!/[a-z]{3,}\s+[a-z]{3,}\s+[a-z]{3,}/i.test(text)) return undefined;
  return text;
}
