// Selection limits read from a composition text. All names are invented.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deriveLimits, checkSelection } from '../../app/src/core/composition.js';

const ops = [
  { id: 'cap', name: 'Rostgarde Hauptmann (fiktiv)' },
  { id: 'gun', name: 'Rostgarde Gunner' },
  { id: 'hgun', name: 'Rostgarde Heavy Gunner' },
  { id: 'med', name: 'Rostgarde Medic' },
  { id: 'tro', name: 'Rostgarde Trooper' },
];
const TEXT = `A ROSTGARDE kill team is composed of:
- 1 **ROSTWACHT HAUPTMANN** operative with one of the following options:
  - Zischer; Rostklinge
- 6 **ROSTGARDE** operatives selected from the following list:
  - **GUNNER** with one of the following options:
    - Brenner
    - Schmelzer
  - **HEAVY GUNNER**
  - **MEDIC**
  - **TROOPER**

Other than **GUNNER** and **TROOPER** operatives, your kill team can only include each operative on this list once.

Your kill team can only include up to two GUNNER operatives.`;

describe('deriveLimits', () => {
  const lim = deriveLimits(TEXT, ops);
  it('leader line: exactly one, matched by its unique last word', () => {
    assert.equal(lim.max.cap, 1);
    assert.deepEqual(lim.groups[0], { n: 1, ops: ['cap'], kind: 'exact' });
  });
  it('list: exact size, entries without their weapon options', () => {
    assert.deepEqual(lim.groups[1], { n: 6, ops: ['gun', 'hgun', 'med', 'tro'], kind: 'exact' });
  });
  it('"other than … once": the rest is limited to one; "up to two" caps the named operative', () => {
    assert.equal(lim.max.hgun, 1);
    assert.equal(lim.max.med, 1);
    assert.equal(lim.max.gun, 2); // GUNNER, not HEAVY GUNNER
    assert.equal(lim.max.tro, undefined);
  });
  it('a max set by hand wins', () => {
    assert.equal(deriveLimits(TEXT, ops.map((o) => (o.id === 'med' ? { ...o, max: 3 } : o))).max.med, 3);
  });
  it('no text or nothing recognisable: null, unless an operative has a max', () => {
    assert.equal(deriveLimits('', ops), null);
    assert.equal(deriveLimits('Fünf beliebige Kämpfer.', ops), null);
    assert.deepEqual(deriveLimits('', [{ id: 'x', name: 'X', max: 5 }]), { max: { x: 5 }, groups: [] });
  });
  it('"*(1)*" marks an entry as once; a list in running text is found', () => {
    const l = deriveLimits('A team is composed of 3 ROST operatives selected from the following list:\n- MEDIC *(1)*\n- TROOPER', ops);
    assert.equal(l.max.med, 1);
    assert.deepEqual(l.groups, [{ n: 3, ops: ['med', 'tro'], kind: 'exact' }]);
  });
});

describe('checkSelection', () => {
  const lim = deriveLimits(TEXT, ops);
  it('a legal selection has no violations', () => {
    assert.deepEqual(checkSelection(lim, { cap: 1, gun: 2, hgun: 1, med: 1, tro: 2 }), []);
  });
  it('reports a wrong list size and an exceeded max', () => {
    const v = checkSelection(lim, { cap: 1, med: 2, tro: 3 });
    assert.deepEqual(v.map((x) => x.kind).sort(), ['exact', 'max']);
  });
  it('no limits: nothing to check', () => assert.deepEqual(checkSelection(null, { a: 9 }), []));
});
