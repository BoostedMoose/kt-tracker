// PDF text reader: synthetic PDFs built here (no real rules documents in the repo).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfText } from '../../app/src/core/pdf-text.js';
import { kindFromFileName, pagesToCardText, parseTeamCards } from '../../app/src/core/team-text.js';

const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);

/** Build a PDF from page content streams. `objects` are extra numbered objects (from 20 up) as raw strings. */
async function pdf(pageContents, { flate = false, fontExtra = '', objects = [] } = {}) {
  const parts = ['%PDF-1.4\n'];
  const kids = pageContents.map((_, i) => `${10 + i * 2} 0 R`).join(' ');
  parts.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  parts.push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageContents.length} /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`);
  parts.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ${fontExtra} >>\nendobj\n`);
  for (const o of objects) parts.push(o);
  for (let i = 0; i < pageContents.length; i++) {
    const n = 10 + i * 2;
    parts.push(`${n} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${n + 1} 0 R >>\nendobj\n`);
    let data = enc(pageContents[i]);
    let filter = '';
    if (flate) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      filter = ' /Filter /FlateDecode';
    }
    parts.push(`${n + 1} 0 obj\n<< /Length ${data.length}${filter} >>\nstream\n`, data, '\nendstream\nendobj\n');
  }
  parts.push('trailer\n<< /Root 1 0 R >>\n%%EOF\n');
  const chunks = parts.map((p) => (typeof p === 'string' ? enc(p) : p));
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

describe('extractPdfText', () => {
  it('reads lines top to bottom, one text per page', async () => {
    const bytes = await pdf([
      'BT /F1 10 Tf 50 700 Td (ERSTE ZEILE) Tj 0 -14 Td (zweite Zeile) Tj ET',
      'BT /F1 10 Tf 50 700 Td (Seite zwei) Tj ET',
    ]);
    const pages = await extractPdfText(bytes);
    assert.equal(pages.length, 2);
    assert.deepEqual(pages[0].split('\n'), ['ERSTE ZEILE', 'zweite Zeile']);
    assert.equal(pages[1], 'Seite zwei');
  });

  it('inflates Flate streams and handles TJ arrays, escapes and octal codes', async () => {
    const bytes = await pdf(['BT /F1 10 Tf 50 700 Td [(Ausr) -20 (\\374stung \\(1\\))] TJ ET'], { flate: true });
    const [page] = await extractPdfText(bytes);
    assert.equal(page, 'Ausrüstung (1)');
  });

  it('keeps two columns apart on one line (wide gap → run of spaces)', async () => {
    const bytes = await pdf(['BT /F1 10 Tf 1 0 0 1 50 700 Tm (LINKS) Tj 1 0 0 1 320 700 Tm (RECHTS) Tj ET']);
    const [page] = await extractPdfText(bytes);
    assert.match(page, /^LINKS {3,}RECHTS$/);
  });

  it('maps codes through a ToUnicode CMap (2-byte font)', async () => {
    const cmap = 'begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n2 beginbfchar\n<0001> <004B>\n<0002> <00DC>\nendbfchar\n1 beginbfrange\n<0003> <0004> <0061>\nendbfrange\nendcmap';
    const bytes = await pdf(['BT /F1 10 Tf 50 700 Td <0001000200030004> Tj ET'], {
      fontExtra: '/ToUnicode 20 0 R',
      objects: [`20 0 obj\n<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream\nendobj\n`],
    });
    const [page] = await extractPdfText(bytes);
    assert.equal(page, 'KÜab');
  });

  it('rejects what it cannot read with a reason', async () => {
    await assert.rejects(extractPdfText(enc('hello')), /pdf-unsupported/);
    await assert.rejects(extractPdfText(await pdf(['q Q'])), /pdf-no-text/);
    const locked = await pdf(['BT /F1 10 Tf (x) Tj ET']);
    const s = String.fromCharCode(...locked).replace('<< /Root 1 0 R >>', '<< /Root 1 0 R /Encrypt 9 0 R >>');
    await assert.rejects(extractPdfText(enc(s)), /pdf-encrypted/);
  });
});

describe('PDF pages → card text', () => {
  it('kindFromFileName reads German and English names, also with decomposed umlauts', () => {
    assert.equal(kindFromFileName('Team - Strategielisten.pdf'), 'sp');
    assert.equal(kindFromFileName('Team_Gefechtslisten.pdf'), 'fp');
    assert.equal(kindFromFileName('Fraktionsregeln.pdf'), 'fr');
    assert.equal(kindFromFileName('Fraktionsausru\u0308stung.pdf'), 'eq');
    assert.equal(kindFromFileName('faction equipment.pdf'), 'eq');
    assert.equal(kindFromFileName('Datenkarten.pdf'), null);
  });

  it('a page without a type line becomes one card of the given kind; the team header is dropped', () => {
    const pages = ['NEBELWACHE (FIKTIV)\nSTILLER SCHRITT\nBis zum Ende des Wendepunkts gilt etwas Erfundenes.'];
    const cards = parseTeamCards(pagesToCardText(pages, 'sp'));
    assert.equal(cards.length, 1);
    assert.equal(cards[0].kind, 'sp');
    assert.match(cards[0].name, /STILLER SCHRITT/i);
    assert.doesNotMatch(cards[0].name, /NEBELWACHE/i);
  });

  it('pages with their own type line pass through; without a kind nothing is guessed', () => {
    const own = 'GEFECHTSLIST\nKALTER BLICK\nEin erfundener Text.';
    assert.equal(pagesToCardText([own], null), own);
    assert.equal(pagesToCardText(['NUR TEXT\nohne Kartentyp'], null), '');
  });
});
