import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from '../../app/src/core/i18n.js';

function setup(locale = 'en') {
  const i = createI18n({ defaultLocale: 'de', locale });
  i.setUi('de', {
    a: { hello: 'Hallo {name}', onlyDe: 'nur deutsch', items: { one: '{count} Eintrag', other: '{count} Einträge' } },
  });
  i.setUi('en', { a: { hello: 'Hello {name}', items: { one: '{count} entry', other: '{count} entries' } } });
  i.setTexts('de', 'core', {
    actions: { dash: { name: 'Sprinten', short: 'kurz', text: 'Text DE' } },
    procedures: { shoot: { name: 'Schießen', steps: { 'select-weapon': { name: 'Waffe wählen', text: 'Wähle' } } } },
  });
  i.setTexts('en', 'core', { actions: { dash: { name: 'Dash' } } });
  return i;
}

test('t: interpolation and current locale', () => {
  const i = setup();
  assert.equal(i.t('a.hello', { name: 'Ana' }), 'Hello Ana');
  i.setLocale('de');
  assert.equal(i.t('a.hello', { name: 'Ana' }), 'Hallo Ana');
});

test('t: fallback current → de → key; unknown params stay as placeholder', () => {
  const i = setup();
  assert.equal(i.t('a.onlyDe'), 'nur deutsch');
  assert.equal(i.t('a.missing'), 'a.missing');
  assert.equal(i.t('a.hello'), 'Hello {name}');
});

test('t: plurals via Intl.PluralRules', () => {
  const i = setup('de');
  assert.equal(i.t('a.items', { count: 1 }), '1 Eintrag');
  assert.equal(i.t('a.items', { count: 3 }), '3 Einträge');
  i.setLocale('en');
  assert.equal(i.t('a.items', { count: 1 }), '1 entry');
  assert.equal(i.t('a.items', { count: 0 }), '0 entries');
});

test('has() and onChange', () => {
  const i = setup();
  assert.equal(i.has('a.hello'), true);
  assert.equal(i.has('a.items'), true);
  assert.equal(i.has('nope'), false);
  let seen = null;
  const off = i.onChange((l) => (seen = l));
  i.setLocale('de');
  assert.equal(seen, 'de');
  off();
});

test('text(): pack texts with fallback and steps', () => {
  const i = setup();
  assert.equal(i.text('core', 'actions', 'dash', 'name'), 'Dash');
  assert.equal(i.text('core', 'actions', 'dash', 'text'), 'Text DE');
  assert.equal(i.text('core', 'actions', 'unknown', 'name'), 'unknown');
  assert.equal(i.text('core', 'actions', 'unknown', 'text'), undefined);
  assert.equal(i.text('core', 'procedures', 'shoot', 'steps.select-weapon'), 'Waffe wählen');
  assert.equal(i.text('core', 'procedures', 'shoot', 'steps.select-weapon.text'), 'Wähle');
  assert.equal(i.text('core', 'procedures', 'shoot', 'steps.nope'), 'nope');
});

test('overlay texts win over pack texts and are flagged', () => {
  const i = setup('de');
  i.setOverlay('de', 'core', { actions: { dash: { text: 'Offizieller Wortlaut' } } });
  const info = i.textInfo('core', 'actions', 'dash', 'text');
  assert.deepEqual(info, { value: 'Offizieller Wortlaut', locale: 'de', overlay: true });
  assert.equal(i.text('core', 'actions', 'dash', 'name'), 'Sprinten');
  i.clearOverlays();
  assert.equal(i.text('core', 'actions', 'dash', 'text'), 'Text DE');
});

test('distance formatter', () => {
  const i = setup('de');
  i.setUi('de', { units: { inch: '{n} Zoll' } });
  assert.equal(i.distance(2.5), '2,5 Zoll');
});
