// Markdown-lite renderer for pack texts (which are DATA: everything is HTML-escaped first).
// Supports: **bold**, line breaks, "- " bullet lists, "1. " numbered lists, blank line = new paragraph.
// Returns an HTML string that is safe to assign to innerHTML.

import { escapeHtml } from './util.js';

const inline = (s) => escapeHtml(s).replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>');

const BULLET = /^\s*[-•]\s+(.*)$/;
const NUMBER = /^\s*(\d+)[.)]\s+(.*)$/;

export function renderMarkdown(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null; // { tag, items, start }

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const start = list.tag === 'ol' && list.start !== 1 ? ` start="${list.start}"` : '';
    out.push(`<${list.tag}${start}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
    list = null;
  };

  for (const line of lines) {
    let m;
    if ((m = BULLET.exec(line))) {
      flushPara();
      if (list?.tag !== 'ul') {
        flushList();
        list = { tag: 'ul', items: [] };
      }
      list.items.push(m[1]);
    } else if ((m = NUMBER.exec(line))) {
      flushPara();
      if (list?.tag !== 'ol') {
        flushList();
        list = { tag: 'ol', items: [], start: Number(m[1]) };
      }
      list.items.push(m[2]);
    } else if (!line.trim()) {
      flushList();
      flushPara();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushList();
  flushPara();
  return out.join('');
}

/** Plain text (for search and short previews). */
export function stripMarkdown(src) {
  return String(src ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
