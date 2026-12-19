// Own official texts (D6): overlay pack helpers. Texts here are invented placeholders, not rules text.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ownOverlayId, withOverlayText, withoutOverlayText, overlayTextOf, cleanPastedText } from '../../app/src/core/overlay.js';
import { validatePack, overlayTexts } from '../../app/src/core/loader.js';

const at = { target: 'core', locale: 'de', collection: 'actions', id: 'dash' };

describe('own official text overlay (D6)', () => {
  it('creates a valid local overlay pack for the target', () => {
    const p = withOverlayText(null, { ...at, text: 'Eigener Text (Platzhalter).' });
    assert.equal(p.id, ownOverlayId('core'));
    assert.equal(p.kind, 'overlay');
    assert.equal(p.local, true);
    assert.equal(validatePack(p).ok, true);
    assert.equal(overlayTextOf(p, at), 'Eigener Text (Platzhalter).');
    assert.equal(overlayTexts([p]).de.core.actions.dash.text, 'Eigener Text (Platzhalter).');
  });
  it('does not mutate the stored pack and keeps other entries', () => {
    const a = withOverlayText(null, { ...at, text: 'A' });
    const b = withOverlayText(a, { ...at, id: 'charge', text: 'B' });
    assert.equal(overlayTextOf(a, { ...at, id: 'charge' }), null);
    assert.equal(overlayTextOf(b, at), 'A');
    assert.equal(overlayTextOf(b, { ...at, id: 'charge' }), 'B');
  });
  it('removing the last text leaves no pack; empty text removes', () => {
    const a = withOverlayText(null, { ...at, text: 'A' });
    const b = withOverlayText(a, { ...at, locale: 'en', text: 'B' });
    const c = withoutOverlayText(b, at);
    assert.deepEqual(Object.keys(c.i18n), ['en']);
    assert.equal(withoutOverlayText(c, { ...at, locale: 'en' }), null);
    assert.equal(withOverlayText(a, { ...at, text: '   ' }), null);
    assert.equal(withoutOverlayText(null, at), null);
  });
  it('cleans pasted OCR text without changing its wording', () => {
    assert.equal(cleanPastedText('  Zeile eins  \r\nZeile zwei\u00a0\n\n\n\nAbsatz  '), 'Zeile eins\nZeile zwei\n\nAbsatz');
  });
});
