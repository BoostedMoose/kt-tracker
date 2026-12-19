// Own team rules text → cards → team. All names and texts are invented.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseTeamCards, proposeMatches, applyCards, titleCase } from '../../app/src/core/team-text.js';

const TWO_COL = `
 ROSTGARDE                                                    ROSTGARDE

STRATEGIELIST                                                STRATEGIELIST

ROSTREGEN                                                    STILLER MARSCH

Die Rostgarde lässt es regnen, bis nichts mehr              Niemand hört die Rostgarde kommen, bis es
glänzt.                                                      zu spät ist.

Jedes Mal, wenn ein befreundeter ROSTGARDE -                 Bis zu W3 befreundete ROSTGARDE -Kämpfer,
Kämpfer schießt, kannst du einen deiner Atta-                die weiter als 4 Zoll von Feinden entfernt
ckenwürfel wiederholen.                                      sind, können sofort sprinten.

                                                             • Erster Punkt.
                                                             • Zweiter Punkt.
 ROSTGARDE                                                    ROSTGARDE

GEFECHTSLIST                                                 FRAKTIONSAUSRÜSTUNG

ROSTNEBEL                                                    ROSTÖL

Setze diese Gefechtslist ein, wenn ein Kämpfer               Einmal pro Wendepunkt: füge 2 Schaden zu.
weiter als 6 Zoll entfernt ist.

ROSTGARDE: UPDATE-LOG

STRATEGIELIST

NICHT LESEN
`;

describe('parseTeamCards', () => {
  const cards = parseTeamCards(TWO_COL);
  it('reads two cards side by side as separate cards, kinds from the type lines', () => {
    assert.deepEqual(cards.map((c) => [c.kind, c.name]), [['sp', 'Rostregen'], ['sp', 'Stiller Marsch'], ['fp', 'Rostnebel'], ['eq', 'Rostöl']]);
  });
  it('joins wrapped lines, removes hyphenation, keeps paragraphs and bullets', () => {
    assert.equal(cards[0].text, 'Die Rostgarde lässt es regnen, bis nichts mehr glänzt.\n\nJedes Mal, wenn ein befreundeter ROSTGARDE-Kämpfer schießt, kannst du einen deiner Attackenwürfel wiederholen.');
    assert.match(cards[1].text, /sofort sprinten\.\n\n- Erster Punkt\.\n\n- Zweiter Punkt\.$/);
  });
  it('a column never leaks into its neighbour; the update log is not read', () => {
    assert.ok(!cards[0].text.includes('Niemand'));
    assert.ok(!cards[2].text.includes('Schaden'));
    assert.ok(!cards.some((c) => c.name === 'Nicht Lesen'));
  });
  it('plain copy: one card after the other; a rule over several cards is merged', () => {
    const c = parseTeamCards('ROSTGARDE\nFRAKTIONSREGEL\nROSTHERZ\nErster Teil.\nROSTGARDE\nFRAKTIONSREGEL\nROSTHERZ\nZweiter Teil.\nMARKER\nIrgendwas');
    assert.deepEqual(c, [{ kind: 'fr', name: 'Rostherz', text: 'Erster Teil.\n\nZweiter Teil.' }]);
  });
  it('no type lines: nothing', () => assert.deepEqual(parseTeamCards('Nur Fließtext ohne Karten.'), []));
  it('titleCase', () => assert.equal(titleCase('GEHEIMER ROST-MARSCH'), 'Geheimer Rost-Marsch'));
});

describe('proposeMatches / applyCards', () => {
  const team = () => ({
    factionRules: [],
    ploys: {
      strategy: [{ id: 'quiet', name: 'Quiet March', cp: 1, text: 'Up to D3 friendly operatives more than 4" from enemies can dash.' }, { id: 'rain', name: 'Rust Rain', cp: 1, text: 'Re-roll one attack die.' }],
      firefight: [{ id: 'fog', name: 'Rust Fog', cp: 1, text: 'More than 6" away.' }],
    },
    equipment: [{ id: 'oil', name: 'Rust Oil', text: 'Once per turning point: inflict 2 damage.' }, { id: 'extra', name: 'Extra', text: 'No counterpart.' }],
  });
  const cards = parseTeamCards(TWO_COL);
  it('proposes by figures in the text, not by order; nothing without a clear likeness when counts differ', () => {
    const rows = proposeMatches(team(), cards);
    const by = Object.fromEntries(rows.map((r) => [r.id, r.card == null ? null : cards[r.card].name]));
    assert.deepEqual(by, { quiet: 'Stiller Marsch', rain: 'Rostregen', fog: 'Rostnebel', oil: 'Rostöl', extra: null });
  });
  it('applies only the chosen rows and never across kinds', () => {
    const tm = team();
    const rows = proposeMatches(tm, cards);
    rows.find((r) => r.id === 'rain').card = null;
    rows.find((r) => r.id === 'extra').card = 0; // a strategy ploy card on equipment: ignored
    assert.equal(applyCards(tm, rows, cards), 3);
    assert.equal(tm.ploys.strategy[0].name, 'Stiller Marsch');
    assert.equal(tm.ploys.strategy[0].cp, 1);
    assert.equal(tm.ploys.strategy[1].name, 'Rust Rain');
    assert.equal(tm.equipment[1].name, 'Extra');
  });
});
