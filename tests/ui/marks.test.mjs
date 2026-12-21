import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenMarks } from '../../app/src/ui/game/marks.js';

// invented operative names (no faction data in the repo)
const team = (player, names) => names.map((name, i) => ({ id: `${player}${i}`, name, player }));
const marksOf = (names) => { const m = tokenMarks(team('A', names)); return names.map((_, i) => m[`A${i}`].ini + (m[`A${i}`].n || '')); };

test('tokenMarks: first word + the word that tells the operative apart', () => {
  assert.deepEqual(marksOf(['Rost Gardist Hauptmann', 'Rost Gardist Schütze', 'Rost Gardist Funker', 'Glut Gardist Schütze']), ['RH', 'RS', 'RF', 'GS']);
});

test('tokenMarks: only operatives with the same name are numbered', () => {
  assert.deepEqual(marksOf(['Aschen Wächter Krieger', 'Aschen Wächter Krieger', 'Aschen Wächter Läufer']), ['AK1', 'AK2', 'AL']);
});

test('tokenMarks: a single word gives its first two letters; hyphens and brackets split or drop', () => {
  assert.deepEqual(marksOf(['Hauptmann', 'Rost-Wächter (fiktiv)']), ['Ha', 'RW']);
});

test('tokenMarks: different names never share a mark when a third letter can tell them apart', () => {
  assert.deepEqual(marksOf(['Ruß-Schütze', 'Ruß-Schwerer Schütze', 'Ruß-Späher']), ['RSc', 'RSS', 'RSp']);
  const m = marksOf(['Glut Träger Alpha', 'Glut Tänzer Alpha', 'Glut Alpha']);
  assert.equal(new Set(m).size, 3);
});

test('tokenMarks: marks are per kill team', () => {
  const m = tokenMarks([...team('A', ['Rost Hauptmann']), ...team('B', ['Rost Hauptmann'])]);
  assert.deepEqual([m.A0, m.B0], [{ ini: 'RH', n: null }, { ini: 'RH', n: null }]);
});
