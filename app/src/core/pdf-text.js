// Minimal PDF text reader, so the user's own rules PDFs can be read on the device without any library.
//   extractPdfText(bytes) → Promise<string[]>   one layout-preserving text per page (columns stay side by side)
// Supports what text PDFs from a layout program use: plain objects, Flate streams, simple and 2-byte fonts with
// ToUnicode maps, the text operators, form XObjects. Not supported: encryption, object streams, images of text.
// Throws Error('pdf-encrypted' | 'pdf-unsupported' | 'pdf-no-text') for the caller to explain.

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));

class Ref { constructor(n) { this.n = n; } }
class Name { constructor(v) { this.v = v; } }
class Op { constructor(v) { this.v = v; } }

/** Tokenising parser over a latin1 string; used for objects and for content streams. */
class Parser {
  constructor(s, i = 0) { this.s = s; this.i = i; }
  skip() {
    const s = this.s;
    for (;;) {
      const c = s.charCodeAt(this.i);
      if (WS.has(c)) this.i++;
      else if (c === 37) { while (this.i < s.length && s[this.i] !== '\n' && s[this.i] !== '\r') this.i++; } // % comment
      else break;
    }
  }
  /** Next object: number, string {str}, Name, array, dict (Map), Ref, Op, or undefined at the end. */
  next() {
    this.skip();
    const s = this.s;
    if (this.i >= s.length) return undefined;
    const ch = s[this.i];
    if (ch === '<' && s[this.i + 1] === '<') {
      this.i += 2;
      const d = new Map();
      for (;;) {
        this.skip();
        if (s[this.i] === '>' && s[this.i + 1] === '>') { this.i += 2; break; }
        const k = this.next();
        if (k === undefined) break;
        const v = this.next();
        if (k instanceof Name) d.set(k.v, v);
      }
      return d;
    }
    if (ch === '[') {
      this.i++;
      const a = [];
      for (;;) {
        this.skip();
        if (s[this.i] === ']') { this.i++; break; }
        const v = this.next();
        if (v === undefined) break;
        a.push(v);
      }
      return a;
    }
    if (ch === '/') {
      let j = this.i + 1;
      while (j < s.length && !WS.has(s.charCodeAt(j)) && !DELIM.has(s.charCodeAt(j))) j++;
      const v = s.slice(this.i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      this.i = j;
      return new Name(v);
    }
    if (ch === '(') {
      let depth = 1;
      let out = '';
      this.i++;
      while (this.i < s.length && depth > 0) {
        const c = s[this.i++];
        if (c === '\\') {
          const e = s[this.i++];
          if (e >= '0' && e <= '7') {
            let oct = e;
            while (oct.length < 3 && s[this.i] >= '0' && s[this.i] <= '7') oct += s[this.i++];
            out += String.fromCharCode(parseInt(oct, 8) & 255);
          } else if (e === '\r') { if (s[this.i] === '\n') this.i++; } else if (e === '\n') { /* line continuation */ } else out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e] ?? e;
        } else if (c === '(') { depth++; out += c; } else if (c === ')') { depth--; if (depth > 0) out += c; } else out += c;
      }
      return { str: out };
    }
    if (ch === '<') {
      const j = s.indexOf('>', this.i);
      let hex = s.slice(this.i + 1, j).replace(/\s+/g, '');
      if (hex.length % 2) hex += '0';
      this.i = j + 1;
      let out = '';
      for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
      return { str: out, hex: true };
    }
    if (ch === ']' || ch === '>' || ch === ')' || ch === '{' || ch === '}') { this.i++; return this.next(); }
    let j = this.i;
    while (j < s.length && !WS.has(s.charCodeAt(j)) && !DELIM.has(s.charCodeAt(j))) j++;
    const tok = s.slice(this.i, j);
    this.i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      // "12 0 R" is a reference
      if (/^\d+$/.test(tok)) {
        const m = /^\s+(\d+)\s+R(?![A-Za-z0-9])/.exec(s.slice(this.i, this.i + 24));
        if (m) { this.i += m[0].length; return new Ref(Number(tok)); }
      }
      return Number(tok);
    }
    if (tok === 'true') return true;
    if (tok === 'false') return false;
    if (tok === 'null') return null;
    return new Op(tok);
  }
}

const latin1 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
const toBytes = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };

async function inflate(bytes) {
  const tryFmt = async (fmt) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer());
  try { return await tryFmt('deflate'); } catch { return tryFmt('deflate-raw'); }
}

class Doc {
  constructor(s) {
    this.s = s;
    this.at = new Map(); // object number → offset behind "obj" (the last definition wins)
    const re = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    while ((m = re.exec(s))) this.at.set(Number(m[1]), m.index + m[0].length);
    this.cache = new Map();
  }
  /** { value, streamAt } of an object number */
  obj(n) {
    if (this.cache.has(n)) return this.cache.get(n);
    const pos = this.at.get(n);
    let res = { value: null, streamAt: -1 };
    if (pos != null) {
      const p = new Parser(this.s, pos);
      const value = p.next();
      p.skip();
      let streamAt = -1;
      if (this.s.startsWith('stream', p.i)) {
        streamAt = p.i + 6;
        if (this.s[streamAt] === '\r') streamAt++;
        if (this.s[streamAt] === '\n') streamAt++;
      }
      res = { value, streamAt };
    }
    this.cache.set(n, res);
    return res;
  }
  get(v) { return v instanceof Ref ? this.obj(v.n).value : v; }
  async stream(v) {
    if (!(v instanceof Ref)) return '';
    const { value: dict, streamAt } = this.obj(v.n);
    if (!(dict instanceof Map) || streamAt < 0) return '';
    let len = this.get(dict.get('Length'));
    let end = typeof len === 'number' ? streamAt + len : -1;
    if (end < 0 || !/^\s*endstream/.test(this.s.slice(end, end + 16))) end = this.s.indexOf('endstream', streamAt);
    let data = toBytes(this.s.slice(streamAt, end));
    let filters = this.get(dict.get('Filter'));
    filters = filters == null ? [] : Array.isArray(filters) ? filters.map((f) => this.get(f)) : [filters];
    for (const f of filters) {
      if (f?.v === 'FlateDecode') data = await inflate(data);
      else return ''; // image or unknown filter: no text in here
    }
    return latin1(data);
  }
}

/** ToUnicode CMap → { map: Map<code, string>, bytes: 1|2 } */
function parseCMap(text) {
  const map = new Map();
  let bytes = 1;
  const u = (hex) => { let out = ''; for (let i = 0; i + 3 < hex.length + 0 && i < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4).padEnd(4, '0'), 16)); return out; };
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F\s]+)>\s*<([0-9a-fA-F\s]*)>/g)) {
      const src = m[1].replace(/\s/g, '');
      bytes = Math.max(bytes, src.length / 2);
      map.set(parseInt(src, 16), u(m[2].replace(/\s/g, '')));
    }
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F\s]*>)/g)) {
      const a = parseInt(m[1], 16);
      const b = parseInt(m[2], 16);
      bytes = Math.max(bytes, m[1].length / 2);
      if (m[3][0] === '[') {
        const list = [...m[3].matchAll(/<([0-9a-fA-F\s]*)>/g)].map((x) => u(x[1].replace(/\s/g, '')));
        for (let c = a; c <= b && c - a < list.length; c++) map.set(c, list[c - a]);
      } else {
        const dst = m[3].slice(1, -1).replace(/\s/g, '');
        const base = u(dst);
        const last = base.charCodeAt(base.length - 1);
        for (let c = a; c <= b && c - a < 65536; c++) map.set(c, base.slice(0, -1) + String.fromCharCode(last + (c - a)));
      }
    }
  }
  return { map, bytes: bytes >= 2 ? 2 : 1 };
}

// Windows-1252 for the codes that differ from Latin-1 (fonts without a ToUnicode map)
const CP1252 = { 128: '€', 130: '‚', 132: '„', 133: '…', 145: '‘', 146: '’', 147: '“', 148: '”', 149: '•', 150: '–', 151: '—', 153: '™' };

async function loadFont(doc, ref, fonts) {
  const key = ref instanceof Ref ? ref.n : ref;
  if (fonts.has(key)) return fonts.get(key);
  const d = doc.get(ref);
  const font = { map: null, bytes: 1, first: 0, widths: null, dw: 500 };
  if (d instanceof Map) {
    if (d.get('ToUnicode')) Object.assign(font, parseCMap(await doc.stream(d.get('ToUnicode'))));
    else if (doc.get(d.get('Subtype'))?.v === 'Type0') font.bytes = 2;
    const w = doc.get(d.get('Widths'));
    if (Array.isArray(w)) { font.widths = w.map((x) => doc.get(x)); font.first = doc.get(d.get('FirstChar')) || 0; }
  }
  fonts.set(key, font);
  return font;
}

const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];

/** Interpret a content stream; pushes text runs { x, y, size, text, w }. */
async function runContent(doc, content, resources, ctm0, runs, fonts, depth = 0) {
  const fontDict = doc.get(doc.get(resources)?.get?.('Font'));
  const xobjects = doc.get(doc.get(resources)?.get?.('XObject'));
  const p = new Parser(content);
  let stack = [];
  let ctm = ctm0;
  const saved = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = tm;
  let font = null;
  let size = 0;
  let leading = 0;
  let charSp = 0;
  let wordSp = 0;
  let scale = 1;

  const show = (str) => {
    if (!font) font = { map: null, bytes: 1, first: 0, widths: null, dw: 500 };
    let text = '';
    let adv = 0;
    for (let i = 0; i < str.length; i += font.bytes) {
      const code = font.bytes === 2 ? (str.charCodeAt(i) << 8) | (str.charCodeAt(i + 1) || 0) : str.charCodeAt(i);
      const ch = font.map ? font.map.get(code) ?? '' : CP1252[code] ?? String.fromCharCode(code);
      text += ch;
      const w = font.widths?.[code - font.first];
      adv += ((typeof w === 'number' ? w : font.dw) / 1000) * size + charSp + (code === 32 ? wordSp : 0);
    }
    adv *= scale;
    const m = mul(tm, ctm);
    const k = Math.hypot(m[2], m[3]) || 1;
    if (text) runs.push({ x: m[4], y: m[5], size: size * k, text, w: adv * (Math.hypot(m[0], m[1]) || 1) });
    tm = mul([1, 0, 0, 1, adv, 0], tm);
  };
  const newline = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };

  for (;;) {
    const tok = p.next();
    if (tok === undefined) break;
    if (!(tok instanceof Op)) { stack.push(tok); continue; }
    const a = stack;
    stack = [];
    switch (tok.v) {
      case 'q': saved.push(ctm); break;
      case 'Q': if (saved.length) ctm = saved.pop(); break;
      case 'cm': if (a.length >= 6) ctm = mul(a.slice(-6), ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
      case 'Tf': { const f = fontDict instanceof Map ? fontDict.get(a[0]?.v) : null; font = f ? await loadFont(doc, f, fonts) : null; size = a[1] || 0; break; }
      case 'TL': leading = a[0] || 0; break;
      case 'Tc': charSp = a[0] || 0; break;
      case 'Tw': wordSp = a[0] || 0; break;
      case 'Tz': scale = (a[0] || 100) / 100; break;
      case 'Td': newline(a[0] || 0, a[1] || 0); break;
      case 'TD': leading = -(a[1] || 0); newline(a[0] || 0, a[1] || 0); break;
      case 'Tm': if (a.length >= 6) { tlm = a.slice(-6); tm = tlm; } break;
      case 'T*': newline(0, -leading); break;
      case 'Tj': if (a[0]?.str != null) show(a[0].str); break;
      case "'": newline(0, -leading); if (a[0]?.str != null) show(a[0].str); break;
      case '"': wordSp = a[0] || 0; charSp = a[1] || 0; newline(0, -leading); if (a[2]?.str != null) show(a[2].str); break;
      case 'TJ':
        for (const x of a[0] || []) {
          if (x?.str != null) show(x.str);
          else if (typeof x === 'number') tm = mul([1, 0, 0, 1, (-x / 1000) * size * scale, 0], tm);
        }
        break;
      case 'Do': {
        const x = xobjects instanceof Map ? xobjects.get(a[0]?.v) : null;
        const xd = doc.get(x);
        if (depth < 6 && xd instanceof Map && doc.get(xd.get('Subtype'))?.v === 'Form') {
          const mtx = doc.get(xd.get('Matrix'));
          const inner = Array.isArray(mtx) && mtx.length === 6 ? mul(mtx.map((v) => doc.get(v)), ctm) : ctm;
          await runContent(doc, await doc.stream(x), xd.get('Resources') ?? resources, inner, runs, fonts, depth + 1);
        }
        break;
      }
      case 'BI': { const end = content.indexOf('EI', p.i); p.i = end < 0 ? content.length : end + 2; break; } // inline image
      default: break;
    }
  }
}

/** Text runs → lines, with wide gaps kept as runs of spaces so that columns stay apart. */
function layout(runs) {
  if (!runs.length) return '';
  const sizes = runs.map((r) => r.size).filter((x) => x > 0).sort((a, b) => a - b);
  const base = sizes[Math.floor(sizes.length / 2)] || 10;
  const cell = base * 0.5;
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const r of sorted) {
    const line = lines.find((l) => Math.abs(l.y - r.y) <= Math.max(1.5, Math.min(l.size, r.size) * 0.3));
    if (line) line.runs.push(r);
    else lines.push({ y: r.y, size: r.size, runs: [r] });
  }
  lines.sort((a, b) => b.y - a.y);
  const out = [];
  let prevY = null;
  for (const l of lines) {
    l.runs.sort((a, b) => a.x - b.x);
    let s = '';
    let endX = null;
    for (const r of l.runs) {
      if (endX == null) s = ' '.repeat(Math.max(0, Math.round(r.x / cell)));
      else {
        const gap = r.x - endX;
        if (gap > base * 1.5) { const col = Math.round(r.x / cell); s += ' '.repeat(Math.max(3, col - s.length)); }
        else if (gap > r.size * 0.18 && !s.endsWith(' ') && !r.text.startsWith(' ')) s += ' ';
      }
      s += r.text;
      endX = r.x + r.w;
    }
    if (prevY != null && prevY - l.y > base * 1.9) out.push('');
    out.push(s.replace(/\s+$/, ''));
    prevY = l.y;
  }
  // drop the common left margin
  const indent = Math.min(...out.filter((x) => x.trim()).map((x) => x.length - x.trimStart().length));
  return out.map((x) => x.slice(Math.min(indent, x.length))).join('\n');
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @returns {Promise<string[]>} text per page
 */
export async function extractPdfText(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const s = latin1(bytes);
  if (!s.startsWith('%PDF')) throw new Error('pdf-unsupported');
  if (/\/Encrypt\s/.test(s.slice(-4096)) || /\/Encrypt\s+\d+\s+\d+\s+R/.test(s)) throw new Error('pdf-encrypted');
  const doc = new Doc(s);
  // pages: walk the page tree from the catalog; fall back to every /Type /Page object in file order
  const pages = [];
  const seen = new Set();
  const walk = (ref, inherited) => {
    if (!(ref instanceof Ref) || seen.has(ref.n)) return;
    seen.add(ref.n);
    const d = doc.get(ref);
    if (!(d instanceof Map)) return;
    const res = d.get('Resources') ?? inherited;
    const kids = doc.get(d.get('Kids'));
    if (Array.isArray(kids)) for (const k of kids) walk(k, res);
    else if (doc.get(d.get('Type'))?.v === 'Page' || d.has('Contents')) pages.push({ d, res });
  };
  for (const n of doc.at.keys()) {
    const d = doc.obj(n).value;
    if (d instanceof Map && doc.get(d.get('Type'))?.v === 'Catalog') walk(d.get('Pages'), null);
  }
  if (!pages.length) for (const n of doc.at.keys()) { const d = doc.obj(n).value; if (d instanceof Map && doc.get(d.get('Type'))?.v === 'Page') pages.push({ d, res: d.get('Resources') }); }
  if (!pages.length) throw new Error('pdf-unsupported');
  const fonts = new Map();
  const texts = [];
  for (const { d, res } of pages) {
    const c = d.get('Contents');
    const list = Array.isArray(doc.get(c)) ? doc.get(c) : [c];
    let content = '';
    for (const part of list) content += `${await doc.stream(part)}\n`;
    const runs = [];
    await runContent(doc, content, res, [1, 0, 0, 1, 0, 0], runs, fonts);
    texts.push(layout(runs));
  }
  if (!texts.some((x) => x.trim())) throw new Error('pdf-no-text');
  return texts;
}
