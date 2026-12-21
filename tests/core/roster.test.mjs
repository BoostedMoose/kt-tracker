// Roster (ktpack) validation, normalization and storage. Fixture data is invented and clearly fictional (decision D5).
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryKv } from '../../app/src/core/kv.js';
import {
  validateKtpack, normalizeKtpack, validateTeam, listTeams, getTeam, getTeamRecord, saveTeam, deleteTeam, restoreTeam,
  importKtpack, exportKtpack, useRosterStorage, slugify, num, newTeam, newOperative, newWeapon, duplicateOperative, moveItem,
  findTeamRule, hasFatal, ROSTER_ERROR_CODES, ROSTER_WARNING_CODES, LOCAL_PACK_ID,
} from '../../app/src/core/roster.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Invented team: nothing here exists in any Kill Team product. */
function fixturePack() {
  return {
    format: 'ktpack',
    formatVersion: 1,
    id: 'test-fiktiv',
    name: 'Testpaket (fiktiv)',
    updated: '2026-12-01T00:00:00Z',
    source: { name: 'Testquelle', credit: 'Erfundene Testdaten' },
    teams: [
      {
        id: 'rostgarde',
        name: 'Rostgarde (fiktiv)',
        faction: 'Testfraktion',
        archetypes: ['security', 'Seek & Destroy'],
        composition: 'Ein Hauptmann und bis zu fünf Rostwächter.',
        operatives: [
          {
            id: 'rost-hauptmann',
            name: 'Rost-Hauptmann (fiktiv)',
            apl: 3, move: '6"', save: '4+', wounds: 9,
            keywords: 'ROSTGARDE, ANFÜHRER',
            base: 32,
            weapons: [
              { id: 'zischer', name: 'Zischer (fiktiv)', type: 'R', profiles: [{ name: '', atk: 4, hit: '3+', dmg: '3/4', wr: ['range:8', 'piercing:1', '*rostbiss', 'kaputt:3'] }] },
              { id: 'klinge', name: 'Rostklinge (fiktiv)', type: 'melee', atk: 4, hit: 3, dmg: [4, 5], wr: 'lethal:5+, balanced' },
            ],
            abilities: [{ name: 'Rostschild', text: 'Erfundene Fähigkeit.' }],
            actions: [{ name: 'Rostgebet', ap: 1, text: 'Erfundene Aktion.' }],
          },
          {
            id: 'rost-waechter',
            name: 'Rostwächter (fiktiv)',
            apl: 2, move: 6, save: 4, wounds: 7, max: 5,
            weapons: [{ name: 'Rostspeer (fiktiv)', type: 'M', profiles: [{ atk: 3, hit: 4, dmg: [3, 4], wr: [] }] }],
            killOpIgnore: true,
          },
        ],
        ploys: { strategy: [{ name: 'Rostregen', cp: 1, text: 'Erfunden.' }], firefight: [] },
        teamRules: [{ id: 'rostbiss', name: 'Rostbiss', text: 'Erfundene Teamregel.' }],
      },
    ],
  };
}

const codes = (list) => list.map((x) => x.code);

describe('helpers', () => {
  test('num and slugify', () => {
    assert.equal(num('6"'), 6);
    assert.equal(num('4+'), 4);
    assert.equal(num('2,5'), 2.5);
    assert.equal(num('x'), null);
    assert.equal(num(null), null);
    assert.equal(slugify('Seek & Destroy'), 'seek-and-destroy');
    assert.equal(slugify('Rostwächter (fiktiv)'), 'rostwaechter-fiktiv');
    assert.equal(slugify('', 'team'), 'team');
  });
  test('moveItem and duplicateOperative', () => {
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, -5), ['c', 'a', 'b']);
    const team = normalizeKtpack(fixturePack()).teams[0];
    const { team: next, op } = duplicateOperative(team, 'rost-waechter', { nameSuffix: ' 2' });
    assert.equal(next.operatives.length, 3);
    assert.equal(next.operatives[2].id, op.id);
    assert.notEqual(op.id, 'rost-waechter');
    assert.equal(op.name, 'Rostwächter (fiktiv) 2');
    assert.equal(team.operatives.length, 2, 'input not mutated');
  });
  test('factories give unique ids and empty stats', () => {
    const team = newTeam({ name: 'X' });
    const a = newOperative(team, { name: 'Späher' });
    team.operatives.push(a);
    const b = newOperative(team, { name: 'Späher' });
    assert.notEqual(a.id, b.id);
    assert.equal(a.apl, null);
    const w = newWeapon(a, { type: 'M' });
    assert.equal(w.type, 'M');
    assert.equal(w.profiles.length, 1);
  });
  test('findTeamRule by id or name', () => {
    const team = fixturePack().teams[0];
    assert.equal(findTeamRule(team, '*rostbiss').name, 'Rostbiss');
    assert.equal(findTeamRule(team, '*Rostbiss').name, 'Rostbiss');
    assert.equal(findTeamRule(team, '*nichts'), null);
  });
});

describe('validateKtpack', () => {
  test('fixture: no errors; unknown token and unknown archetype are warnings', () => {
    const { errors, warnings } = validateKtpack(fixturePack(), { archetypes: ['security', 'recon'] });
    assert.deepEqual(errors, []);
    const wr = warnings.find((w) => w.code === 'wrUnknown');
    assert.equal(wr.token, 'kaputt:3');
    assert.equal(wr.path, 'teams[0].operatives[0].weapons[0].profiles[0].wr[3]');
    assert.ok(warnings.some((w) => w.code === 'archetypeUnknown' && w.value === 'Seek & Destroy'));
    assert.ok(!warnings.some((w) => w.code === 'wrTeamRuleMissing'), '*rostbiss resolves to teamRules');
  });
  test('fatal errors', () => {
    assert.deepEqual(codes(validateKtpack(null).errors), ['notObject']);
    assert.deepEqual(codes(validateKtpack([]).errors), ['notObject']);
    assert.ok(codes(validateKtpack({ format: 'other', teams: [{}] }).errors).includes('badFormat'));
    assert.ok(codes(validateKtpack({ format: 'ktpack', formatVersion: 2, teams: [{}] }).errors).includes('unsupportedVersion'));
    assert.ok(codes(validateKtpack({ format: 'ktpack', teams: [] }).errors).includes('noTeams'));
    assert.ok(hasFatal(validateKtpack({ format: 'ktpack', teams: [] })));
  });
  test('missing and invalid stats, bad tokens, missing team rule', () => {
    const p = fixturePack();
    const op = p.teams[0].operatives[0];
    delete op.apl;
    op.save = 8;
    op.base = 'groß';
    op.weapons[0].profiles[0].wr = ['lethal:9', '*fehlt', 'range'];
    op.weapons[1].type = '';
    p.teams[0].operatives.push({ id: 'rost-hauptmann', name: '' });
    const { errors, warnings } = validateKtpack(p);
    assert.ok(errors.some((e) => e.code === 'statMissing' && e.path === 'teams[0].operatives[0].apl'));
    assert.ok(errors.some((e) => e.code === 'statInvalid' && e.field === 'save'));
    assert.ok(errors.some((e) => e.code === 'weaponTypeMissing'));
    assert.ok(errors.some((e) => e.code === 'operativeNameMissing' && e.path === 'teams[0].operatives[2].name'));
    assert.ok(warnings.some((w) => w.code === 'optionalInvalid' && w.field === 'base'));
    assert.ok(warnings.some((w) => w.code === 'wrInvalid' && w.token === 'lethal:9'));
    assert.ok(warnings.some((w) => w.code === 'wrInvalid' && w.token === 'range'));
    assert.ok(warnings.some((w) => w.code === 'wrTeamRuleMissing' && w.token === '*fehlt'));
    assert.ok(warnings.some((w) => w.code === 'duplicateOperativeId'));
    assert.ok(!hasFatal({ errors }));
  });
  test('validateTeam paths are relative', () => {
    const { errors } = validateTeam({ name: 'T', operatives: [{ name: 'A', apl: 2, move: 6, save: 4 }] });
    assert.deepEqual(errors.map((e) => e.path), ['operatives[0].wounds']);
  });
  test('every emitted code is declared and has de/en strings', () => {
    const p = fixturePack();
    p.teams.push(null, { name: '', operatives: [null, { weapons: [null, { profiles: [null] }] }] });
    const { errors, warnings } = validateKtpack(p, { archetypes: [] });
    for (const e of errors) assert.ok(ROSTER_ERROR_CODES.includes(e.code), e.code);
    for (const w of warnings) assert.ok(ROSTER_WARNING_CODES.includes(w.code), w.code);
    for (const loc of ['de', 'en']) {
      const ui = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'data', 'i18n', loc, 'ui-roster.json'), 'utf8'));
      for (const c of ROSTER_ERROR_CODES) assert.equal(typeof ui.roster.err[c], 'string', `${loc} roster.err.${c}`);
      for (const c of ROSTER_WARNING_CODES) assert.equal(typeof ui.roster.warn[c], 'string', `${loc} roster.warn.${c}`);
    }
  });
});

test('runtime-built roster UI keys exist in de and en', () => {
  const families = {
    'roster.team': ['teamRules', 'factionRules', 'strategy', 'firefight', 'equipment'].flatMap((k) => [k, `${k}Add`]),
    'roster.wr': ['paramNumber', 'paramThreshold', 'paramDistance', 'paramOptDistance', 'unknownHint', 'invalidHint'],
    // issue {field} labels (roster.stat.<field>Long) for every stat the validator checks
    'roster.stat': ['apl', 'move', 'save', 'wounds', 'atk', 'hit', 'dmg', 'ap', 'cp', 'base', 'max'].map((f) => `${f}Long`),
  };
  for (const loc of ['de', 'en']) {
    const ui = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'data', 'i18n', loc, 'ui-roster.json'), 'utf8'));
    const get = (k) => k.split('.').reduce((a, p) => a?.[p], ui);
    for (const [fam, ks] of Object.entries(families)) for (const k of ks) assert.equal(typeof get(`${fam}.${k}`), 'string', `${loc}: ${fam}.${k}`);
  }
});

describe('normalizeKtpack', () => {
  test('fills defaults, coerces numbers, keeps unknown tokens verbatim', () => {
    const n = normalizeKtpack(fixturePack());
    const t = n.teams[0];
    assert.deepEqual(t.archetypes, ['security', 'seek-and-destroy']);
    const op = t.operatives[0];
    assert.equal(op.move, 6);
    assert.equal(op.save, 4);
    assert.deepEqual(op.keywords, ['ROSTGARDE', 'ANFÜHRER']);
    assert.deepEqual(op.weapons[0].profiles[0].dmg, [3, 4]);
    assert.equal(op.weapons[0].profiles[0].hit, 3);
    assert.deepEqual(op.weapons[0].profiles[0].wr, ['range:8', 'piercing:1', '*rostbiss', 'kaputt:3']);
    // flat weapon → one profile, type "melee" → M, string wr list split
    assert.equal(op.weapons[1].type, 'M');
    assert.deepEqual(op.weapons[1].profiles, [{ name: '', atk: 4, hit: 3, dmg: [4, 5], wr: ['lethal:5+', 'balanced'] }]);
    assert.equal(op.weapons[1].atk, undefined);
    assert.equal(op.abilities[0].id, 'rostschild');
    assert.equal(op.actions[0].ap, 1);
    assert.equal(op.killOpIgnore, false);
    assert.equal(t.operatives[1].killOpIgnore, true);
    assert.equal(t.operatives[1].max, 5);
    assert.equal(t.operatives[1].weapons[0].id, 'rostspeer-fiktiv');
    assert.deepEqual(t.ploys.firefight, []);
    assert.equal(t.ploys.strategy[0].cp, 1);
    assert.deepEqual(t.equipment, []);
    assert.equal(n.source.credit, 'Erfundene Testdaten');
  });
  test('minimal input gets ids, arrays and format header; is idempotent', () => {
    const n = normalizeKtpack({ teams: [{ name: 'Graue Zecken (fiktiv)', operatives: [{ name: 'A' }, { name: 'A' }] }, { name: 'Graue Zecken (fiktiv)' }] });
    assert.equal(n.format, 'ktpack');
    assert.equal(n.formatVersion, 1);
    assert.equal(n.id, 'graue-zecken-fiktiv');
    assert.deepEqual(n.teams.map((t) => t.id), ['graue-zecken-fiktiv', 'graue-zecken-fiktiv-2']);
    assert.deepEqual(n.teams[0].operatives.map((o) => o.id), ['a', 'a-2']);
    assert.equal(n.teams[0].operatives[0].apl, null);
    assert.deepEqual(normalizeKtpack(n), n);
  });
  test('does not mutate input', () => {
    const p = fixturePack();
    const before = JSON.stringify(p);
    normalizeKtpack(p);
    assert.equal(JSON.stringify(p), before);
  });
});

describe('storage', () => {
  beforeEach(() => useRosterStorage(memoryKv()));

  test('saveTeam creates local teams with unique ids; update keeps id', async () => {
    const a = await saveTeam({ name: 'Rostgarde (fiktiv)' });
    const b = await saveTeam({ name: 'Rostgarde (fiktiv)' });
    assert.notEqual(a.team.id, b.team.id);
    assert.ok(a.errors.length === 0 && a.warnings.some((w) => w.code === 'noOperatives'));
    const rec = await getTeamRecord(a.team.id);
    assert.equal(rec.packId, LOCAL_PACK_ID);
    await saveTeam({ ...a.team, faction: 'Testfraktion' });
    assert.equal((await getTeam(a.team.id)).faction, 'Testfraktion');
    const list = await listTeams();
    assert.equal(list.length, 2);
    assert.deepEqual(Object.keys(list[0]).filter((k) => ['id', 'name', 'faction', 'archetypes', 'operativeCount', 'packId', 'updated'].includes(k)).length, 7);
  });

  test('delete and restore', async () => {
    const { team } = await saveTeam({ name: 'X (fiktiv)' });
    const rec = await deleteTeam(team.id);
    assert.equal(await getTeam(team.id), null);
    assert.equal(await deleteTeam(team.id), null);
    await restoreTeam(rec);
    assert.equal((await getTeam(team.id)).name, 'X (fiktiv)');
  });

  test('import adds, re-import of the same pack replaces and removes dropped teams', async () => {
    const p = fixturePack();
    p.teams.push({ id: 'zweite', name: 'Zweite (fiktiv)' });
    const r1 = await importKtpack(p);
    assert.equal(r1.ok, true);
    assert.deepEqual([r1.added, r1.replaced, r1.removed], [2, 0, 0]);
    const list = await listTeams();
    const rost = list.find((t) => t.id === 'rostgarde');
    assert.equal(rost.operativeCount, 2);
    assert.equal(rost.credit, 'Erfundene Testdaten');
    assert.equal(rost.packId, 'test-fiktiv');

    const p2 = fixturePack();
    p2.teams[0].name = 'Rostgarde neu (fiktiv)';
    const r2 = await importKtpack(p2);
    assert.deepEqual([r2.added, r2.replaced, r2.removed], [0, 1, 1]);
    assert.equal((await getTeam('rostgarde')).name, 'Rostgarde neu (fiktiv)');
    assert.equal(await getTeam('zweite'), null);
  });

  test('partial import (keepOthers) keeps the other teams of the same pack', async () => {
    const p = fixturePack();
    p.teams.push({ id: 'zweite', name: 'Zweite (fiktiv)' });
    await importKtpack(p);
    const one = fixturePack(); // only "rostgarde" picked from the same source
    const r = await importKtpack(one, { keepOthers: true });
    assert.deepEqual([r.added, r.replaced, r.removed], [0, 1, 0]);
    assert.notEqual(await getTeam('zweite'), null);
  });

  test('import with fatal errors stores nothing; non-fatal errors still import', async () => {
    const bad = await importKtpack({ format: 'nope', teams: [{ name: 'A' }] });
    assert.equal(bad.ok, false);
    assert.equal((await listTeams()).length, 0);
    const p = fixturePack();
    delete p.teams[0].operatives[0].apl;
    const ok = await importKtpack(p);
    assert.equal(ok.ok, true);
    assert.ok(ok.errors.some((e) => e.code === 'statMissing'));
    assert.equal((await listTeams())[0].errorCount, 1);
  });

  test('importing pack id "local" never removes other local teams', async () => {
    await saveTeam({ name: 'Bleibt (fiktiv)' });
    await importKtpack({ format: 'ktpack', id: 'local', teams: [{ name: 'Neu (fiktiv)' }] });
    assert.equal((await listTeams()).length, 2);
  });

  test('export round-trip: full imported pack keeps id/source; re-import replaces', async () => {
    await importKtpack(fixturePack());
    const out = await exportKtpack(['rostgarde']);
    assert.equal(out.id, 'test-fiktiv');
    assert.equal(out.source.credit, 'Erfundene Testdaten');
    assert.deepEqual(validateKtpack(out).errors, []);
    assert.deepEqual(out.teams[0], normalizeKtpack(fixturePack()).teams[0]);
    const r = await importKtpack(out);
    assert.deepEqual([r.added, r.replaced, r.removed], [0, 1, 0]);
  });

  test('export of local teams gets a fresh id; round-trip keeps the team', async () => {
    const { team } = await saveTeam(normalizeKtpack(fixturePack()).teams[0]);
    await saveTeam({ name: 'Andere (fiktiv)' });
    const out = await exportKtpack([team.id], { now: new Date('2026-12-19T10:11:12Z') });
    assert.equal(out.id, 'kt-tracker-20261219-101112');
    assert.equal(out.name, 'Rostgarde (fiktiv)');
    assert.equal(out.source, undefined);
    assert.equal(out.teams.length, 1);
    useRosterStorage(memoryKv());
    const r = await importKtpack(out);
    assert.equal(r.added, 1);
    assert.deepEqual(await getTeam(team.id), team);
  });

  test('partial export of an imported pack does not reuse the pack id', async () => {
    const p = fixturePack();
    p.teams.push({ id: 'zweite', name: 'Zweite (fiktiv)' });
    await importKtpack(p);
    const out = await exportKtpack(['zweite']);
    assert.notEqual(out.id, 'test-fiktiv');
    assert.equal(out.source.credit, 'Erfundene Testdaten');
  });
});

test('teamOptions: options on the operatives become one entry per name, with tag and scope', async () => {
  const { teamOptions } = await import('../../app/src/core/roster.js');
  const opt = (name, text = 'x') => ({ id: name, name, text });
  const team = { operatives: [
    { id: 'a', name: 'Rostwächter (fiktiv)', options: [opt('[RT] Zäh', 'Text Zäh'), opt('[RT] Flink'), opt('Schild')] },
    { id: 'b', name: 'Rußläufer (fiktiv)', options: [opt('[RT] Zäh', 'Text Zäh'), opt('[RT] Flink')] },
  ] };
  const o = teamOptions(team);
  assert.deepEqual(o.map((x) => [x.name, x.group, x.all, x.operatives.join()]), [['Zäh', 'RT', true, 'a,b'], ['Flink', 'RT', true, 'a,b'], ['Schild', '', false, 'a']]);
  assert.equal(o[0].text, 'Text Zäh');
  assert.deepEqual(teamOptions({ operatives: [{ id: 'a', name: 'x' }] }), []);
  assert.deepEqual(teamOptions(null), []);
});
