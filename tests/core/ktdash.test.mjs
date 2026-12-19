// KTDash → ktpack adapter. Fixtures are invented ("Rostgarde (fiktiv)", "Nebelwacht (fiktiv)") in KTDash's shapes;
// no real kill team data is committed (decision D5).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  KTDASH_SEED_URL, isKtdashData, ktdashToKtpack, fetchKtdashSeed, parseStat, parseDmg, mapArchetypes, cleanText,
} from '../../app/src/core/ktdash.js';
import { normalizeKtdashWeaponRule, splitKtdashWr, KTDASH_RULE_ALIASES } from '../../app/src/core/ktdash-rules.js';
import { parseWeaponRule, CORE_WEAPON_RULES } from '../../app/src/engine/weapon-rules.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));
const SEED = load('ktdash-seed.json');
const NESTED = load('ktdash-nested.json');
const AT = '2026-12-19T10:00:00.000Z';

const allTokens = (pack) => pack.teams.flatMap((t) => t.operatives.flatMap((o) => o.weapons.flatMap((w) => w.profiles.flatMap((p) => p.wr.map((tok) => ({ tok, team: t }))))));

describe('detection', () => {
  test('seed object and nested array are KTDash data', () => {
    assert.equal(isKtdashData(SEED), true);
    assert.equal(isKtdashData(NESTED), true);
    assert.equal(isKtdashData(NESTED[0]), true, 'a single team from /api/killteams/<id>');
  });
  test('other JSON is not', () => {
    for (const x of [null, undefined, 42, 'x', [], {}, { optypes: [] }, [{ killteamId: 'A' }], { format: 'ktpack', teams: [] }]) {
      assert.equal(isKtdashData(x), false, JSON.stringify(x));
    }
  });
  test('ktdashToKtpack rejects non-KTDash data with a code', () => {
    assert.throws(() => ktdashToKtpack({ foo: 1 }), (e) => e.code === 'ktdash-shape');
  });
});

describe('stat parsing', () => {
  test('move, save, apl, wounds', () => {
    assert.equal(parseStat('6"'), 6);
    assert.equal(parseStat('4+'), 4);
    assert.equal(parseStat(3), 3);
    assert.equal(parseStat('12″'), 12);
    assert.equal(parseStat('-'), null);
    assert.equal(parseStat(''), null);
    assert.equal(parseStat(null), null);
  });
  test('dmg split', () => {
    assert.deepEqual(parseDmg('3/4'), [3, 4]);
    assert.deepEqual(parseDmg(' 6 / 3 '), [6, 3]);
    assert.equal(parseDmg('-'), null);
    assert.equal(parseDmg('*'), null);
    assert.equal(parseDmg('3'), null);
  });
  test('archetypes map to approved-ops ids', () => {
    assert.deepEqual(mapArchetypes('Security/Seek And Destroy'), { ids: ['security', 'seek-and-destroy'], unknown: [] });
    assert.deepEqual(mapArchetypes('Recon/Infiltration/Foo'), { ids: ['recon', 'infiltration'], unknown: ['Foo'] });
    assert.deepEqual(mapArchetypes(''), { ids: [], unknown: [] });
  });
  test('text cleanup: CR/LF, HTML stripped, markdown kept', () => {
    assert.equal(cleanText('a\r\nb\rc'), 'a\nb\nc');
    assert.equal(cleanText('**fett** und *kursiv*'), '**fett** und *kursiv*');
    assert.equal(cleanText('Wähle <b>X</b>:<ul><li>A</li><li>B</li></ul>'), 'Wähle **X**:\n- A\n- B');
    assert.equal(cleanText('x<br>y &amp; z'), 'x\ny & z');
    assert.equal(cleanText('a\n\n\n\nb'), 'a\n\nb');
    assert.equal(cleanText(null), '');
  });
});

describe('weapon-rule normalisation', () => {
  // KTDash spelling → core token (app/src/engine/weapon-rules.js).
  const TABLE = [
    ['Prc1', 'piercing:1'], ['Prc 1', 'piercing:1'], ['Piercing 1', 'piercing:1'], ['PRC2', 'piercing:2'],
    ['PrcCrit1', 'piercing-crits:1'], ['PrcCrit 1', 'piercing-crits:1'], ['Piercing Crits 1', 'piercing-crits:1'], ['Prc Crit 2', 'piercing-crits:2'],
    ['Tor 1"', 'torrent:1'], ['Tor1"', 'torrent:1'], ['Torrent 2"', 'torrent:2'], ['Tor 2″', 'torrent:2'],
    ['Dev3', 'devastating:3'], ['Dev 4', 'devastating:4'], ['Devastating 2', 'devastating:2'],
    ['1" Dev3', 'devastating:3@1'], ['2" Dev1', 'devastating:1@2'], ['2" Devastating 3', 'devastating:3@2'], ['1"Dev2', 'devastating:2@1'],
    ['Hvy', 'heavy'], ['Heavy', 'heavy'], ['Hvy(Dash)', 'heavy:dash'], ['Hvy (Dash only)', 'heavy:dash'], ['Heavy (Dash only)', 'heavy:dash'],
    ['Hvy(Repos)', 'heavy:reposition'], ['HVY(Repos)', 'heavy:reposition'], ['Heavy (Reposition only)', 'heavy:reposition'],
    ['Rng 8"', 'range:8'], ['Rng8"', 'range:8'], ['Rng12"', 'range:12'], ['Range 6"', 'range:6'],
    ['Lim1', 'limited:1'], ['Lim 1', 'limited:1'], ['Limited 2', 'limited:2'],
    ['Sil', 'silent'], ['Silent', 'silent'], ['SILENT', 'silent'],
    ['Rend', 'rending'], ['Rnd', 'rending'], ['Rending', 'rending'],
    ['Acc1', 'accurate:1'], ['Accurate 1', 'accurate:1'],
    ['Bal', 'balanced'], ['Balanced', 'balanced'],
    ['Blast 2"', 'blast:2'], ['Blast1"', 'blast:1'],
    ['Seek Light', 'seek-light'], ['Seek', 'seek'],
    ['Sat', 'saturate'], ['Saturate', 'saturate'],
    ['Lethal 5+', 'lethal:5'], ['Lethal 3+', 'lethal:3'], ['Lethal 4', 'lethal:4'],
    ['Sev', 'severe'], ['Severe', 'severe'], ['Brutal', 'brutal'], ['Ceaseless', 'ceaseless'], ['Hot', 'hot'],
    ['Punishing', 'punishing'], ['Relentless', 'relentless'], ['Rlt', 'relentless'], ['Shock', 'shock'], ['Stun', 'stun'],
    ['  rng   6"  ', 'range:6'],
  ];
  for (const [raw, token] of TABLE) {
    test(`${JSON.stringify(raw)} → ${token}`, () => {
      const n = normalizeKtdashWeaponRule(raw);
      assert.equal(n.kind, 'core');
      assert.equal(n.token, token);
      assert.ok(parseWeaponRule(n.token).ok);
    });
  }

  test('every alias targets a core weapon rule', () => {
    for (const [alias, id] of Object.entries(KTDASH_RULE_ALIASES)) assert.ok(id in CORE_WEAPON_RULES, `${alias} → ${id}`);
  });

  test('team-specific rules become custom tokens', () => {
    const cases = [
      ['*Rostfrass', '*rostfrass', 'rostfrass'], ['*Verdeckte Lage', '*verdeckte-lage', 'verdeckte-lage'],
      ['Glut *', '*glut', 'glut'], ['Umhüllt*', '*umhullt', 'umhullt'], ['*Bumm!', '*bumm', 'bumm'], ['*Schrott’s Zorn', '*schrotts-zorn', 'schrotts-zorn'],
      ['Psychic', '*psychic', 'psychic'], ['PSYCHIC', '*psychic', 'psychic'], ['Anti-PSYKER', '*anti-psyker', 'anti-psyker'],
      ['Selection 2', '*selection:2', 'selection'], ['Minimum Rng8"', '*minimum-range:8', 'minimum-range'],
      // Torrent 0" is not a valid core Torrent x (x must be > 0); KTDash teams define it themselves.
      ['Tor 0"', '*torrent:0', 'torrent'], ['*Torrent 0"', '*torrent:0', 'torrent'], ['*Tor 0"', '*torrent:0', 'torrent'],
    ];
    for (const [raw, token, id] of cases) {
      const n = normalizeKtdashWeaponRule(raw);
      assert.equal(n.kind, 'custom', raw);
      assert.equal(n.token, token, raw);
      assert.equal(n.id, id, raw);
      assert.ok(parseWeaponRule(n.token).ok, raw);
    }
  });

  test('unknown strings stay visible as *slug', () => {
    const n = normalizeKtdashWeaponRule('Wackelig 3');
    assert.equal(n.kind, 'unknown');
    assert.equal(n.token, '*wackelig-3');
    assert.ok(parseWeaponRule(n.token).ok);
    assert.equal(normalizeKtdashWeaponRule('Hvy(Swim)').kind, 'unknown');
    assert.equal(normalizeKtdashWeaponRule('Limited').kind, 'unknown', 'missing parameter is not guessed');
  });

  test('empty and "-" yield nothing', () => {
    assert.equal(normalizeKtdashWeaponRule(''), null);
    assert.equal(normalizeKtdashWeaponRule('-'), null);
    assert.deepEqual(splitKtdashWr('-'), { parts: [], inline: [] });
    assert.deepEqual(splitKtdashWr(null), { parts: [], inline: [] });
  });

  test('WR splitting keeps inline definitions (with commas) whole', () => {
    assert.deepEqual(splitKtdashWr('Rng 8", Lethal 5+,Prc1'), { parts: ['Rng 8"', 'Lethal 5+', 'Prc1'], inline: [] });
    assert.deepEqual(splitKtdashWr('Paarig: Wähle eine Waffe, dann noch eine.'),
      { parts: [], inline: [{ name: 'Paarig', text: 'Wähle eine Waffe, dann noch eine.' }] });
    assert.deepEqual(splitKtdashWr('Hot, Paarig: a, b'), { parts: ['Hot'], inline: [{ name: 'Paarig', text: 'a, b' }] });
  });
});

describe('seed shape → ktpack', () => {
  const pack = ktdashToKtpack(SEED, { fetchedAt: AT });
  const team = pack.teams[0];
  const hpt = team.operatives.find((o) => o.id === 'FIK-ROS-HPT');
  const grd = team.operatives.find((o) => o.id === 'FIK-ROS-GRD');

  test('pack header', () => {
    assert.equal(pack.format, 'ktpack');
    assert.equal(pack.formatVersion, 1);
    assert.equal(pack.id, 'ktdash');
    assert.equal(pack.updated, AT);
    assert.equal(pack.source.name, 'KTDash');
    assert.equal(pack.source.url, KTDASH_SEED_URL);
    assert.equal(typeof pack.source.credit, 'string');
    assert.match(pack.source.credit, /KTDash/);
    assert.match(pack.source.credit, /Games Workshop/);
    assert.equal(pack.diagnostics.shape, 'seed');
  });

  test('unpublished teams are skipped; user data is not carried over', () => {
    assert.deepEqual(pack.teams.map((t) => t.id), ['FIK-ROS']);
    assert.ok(pack.diagnostics.skipped.some((s) => s.kind === 'team' && s.team === 'FIK-ENT'));
    const s = JSON.stringify(pack);
    assert.ok(!s.includes('jemand-fiktiv'));
    assert.ok(!('users' in pack) && !('rosters' in pack));
  });

  test('team fields', () => {
    assert.equal(team.name, 'Rostgarde (fiktiv)');
    assert.equal(team.faction, 'Fiktiva');
    assert.equal(team.factionId, 'FIK');
    assert.deepEqual(team.archetypes, ['security', 'seek-and-destroy']);
    assert.deepEqual(pack.diagnostics.skipped.find((s) => s.kind === 'archetype'), { kind: 'archetype', team: 'FIK-ROS', raw: 'Bogus' });
    assert.equal(team.composition, 'Ein ROSTGARDE-Kill-Team besteht aus:\n\n- 1 ROSTHAUPTMANN\n- 5 ROSTGARDISTEN');
    assert.equal(team.description, 'Eine erfundene Truppe.\nNur für Tests.');
  });

  test('operative stats are numbers, keywords an array, sorted by seq', () => {
    assert.deepEqual(team.operatives.map((o) => o.id), ['FIK-ROS-HPT', 'FIK-ROS-GRD']);
    assert.deepEqual(
      { apl: hpt.apl, move: hpt.move, save: hpt.save, wounds: hpt.wounds, base: hpt.base },
      { apl: 3, move: 6, save: 4, wounds: 9, base: 32 },
    );
    assert.deepEqual(grd.keywords, ['ROSTGARDE', 'FIKTIVA', 'GARDIST']);
    assert.equal(grd.move, 5);
  });

  test('weapons: profiles sorted, stats parsed, dmg split, tokens normalised and deduped', () => {
    assert.deepEqual(hpt.weapons.map((w) => w.id), ['FIK-ROS-HPT-KL', 'FIK-ROS-HPT-SP']);
    const sp = hpt.weapons.find((w) => w.id === 'FIK-ROS-HPT-SP');
    assert.equal(sp.type, 'R');
    assert.equal(sp.default, true);
    assert.deepEqual(sp.profiles, [
      { name: 'Standard', atk: 4, hit: 3, dmg: [3, 5], wr: ['range:8', 'piercing:1'] },
      { name: 'Überladen', atk: 4, hit: 3, dmg: [4, 5], wr: ['range:8', 'hot', 'lethal:5', 'piercing:1'] },
    ]);
    const kl = hpt.weapons.find((w) => w.id === 'FIK-ROS-HPT-KL');
    assert.equal(kl.type, 'M');
    assert.deepEqual(kl.profiles[0].wr, ['rending', 'balanced', '*rostfrass', 'severe']);
  });

  test('equipment-granted (E) weapons become ranged weapons flagged fromEquipment', () => {
    const gr = grd.weapons.find((w) => w.id === 'FIK-ROS-GRD-GR');
    assert.equal(gr.type, 'R');
    assert.equal(gr.fromEquipment, true);
    assert.equal(gr.profiles[0].dmg, null);
    assert.deepEqual(gr.profiles[0].wr, ['range:6', 'blast:2', 'limited:1', 'saturate']);
    assert.ok(pack.diagnostics.warnings.some((w) => w.id === 'FIK-ROS-GRD-GR-0' && w.field === 'dmg'));
  });

  test('custom rules resolve per operative; variants with different text get their own id', () => {
    const rw = grd.weapons.find((w) => w.id === 'FIK-ROS-GRD-RW').profiles[0];
    assert.deepEqual(rw.wr, [
      'range:6', 'saturate', 'torrent:1', 'devastating:3@1', 'heavy:dash', '*rostfrass-2', '*torrent:0', '*psychic', '*glut', '*wackelig-3',
    ]);
    const tr = Object.fromEntries(team.teamRules.map((r) => [r.id, r]));
    assert.equal(tr.rostfrass.text, 'Kritische Treffer verursachen 1 zusätzlichen Schaden.');
    assert.equal(tr['rostfrass-2'].text, 'Kritische Treffer verursachen 2 zusätzliche Schaden.');
    assert.equal(tr.rostfrass.name, 'Rostfrass');
    assert.equal(tr.glut.text, 'Das Ziel erhält einen Brandmarker.');
    // referenced but not defined anywhere in the team: placeholder + diagnostic
    for (const id of ['torrent', 'psychic', 'wackelig-3']) {
      assert.equal(tr[id].text, '', id);
      assert.ok(pack.diagnostics.undefinedTeamRules.some((u) => u.id === id), id);
    }
    // "*Name" abilities are team rules, not operative abilities
    assert.ok(!grd.abilities.some((a) => a.name.startsWith('*')));
  });

  test('every custom token has a teamRules entry', () => {
    for (const { tok, team: t } of allTokens(pack)) {
      if (!tok.startsWith('*')) continue;
      const id = tok.slice(1).split(':')[0];
      assert.ok(t.teamRules.some((r) => r.id === id), tok);
    }
  });

  test('unknown weapon rules are reported', () => {
    assert.deepEqual(pack.diagnostics.unknownWeaponRules, [{ raw: 'Wackelig 3', team: 'FIK-ROS', weapon: 'FIK-ROS-GRD-RW' }]);
  });

  test('stat-less weapon with an inline rule becomes an ability', () => {
    assert.ok(!hpt.weapons.some((w) => w.id === 'FIK-ROS-HPT-DB'));
    const db = hpt.abilities.find((a) => a.id === 'FIK-ROS-HPT-DB');
    assert.equal(db.name, 'Doppelbewaffnung');
    assert.match(db.text, /^Doppelt: Wähle eine andere Nahkampfwaffe, sie erhält Ceaseless/);
    assert.ok(pack.diagnostics.skipped.some((s) => s.kind === 'weapon' && s.id === 'FIK-ROS-HPT-DB'));
  });

  test('abilities, actions and faction rules', () => {
    assert.deepEqual(hpt.abilities.map((a) => a.id), ['FIK-ROS-HPT-DB', 'FIK-ROS-HPT-A-ZH']);
    assert.equal(hpt.abilities.find((a) => a.id === 'FIK-ROS-HPT-A-ZH').text, 'Ignoriere den ersten Schaden.\n\nImmer.');
    const bf = hpt.actions.find((a) => a.id === 'FIK-ROS-HPT-A-BF');
    assert.equal(bf.ap, 0);
    assert.equal(bf.text, 'Wähle einen **Befehl**:\n- Vorwärts\n- Halten');
    // faction rules: deduped across operatives; faction actions also stay on each operative
    assert.deepEqual(team.factionRules.map((r) => [r.name, r.ap ?? null]), [['Rostzorn', null], ['Schrottsammeln', 1]]);
    assert.ok(team.factionRules.every((r) => !r.operatives));
    assert.ok(grd.actions.some((a) => a.name === 'Schrottsammeln' && a.ap === 1 && a.factionRule));
    assert.ok(!grd.abilities.some((a) => a.name === 'Rostzorn'));
  });

  test('options pass through', () => {
    assert.deepEqual(grd.options, [{ id: 'FIK-ROS-GRD-O-1', name: 'Zäher Gardist', text: 'Plus 1 Lebenspunkt.', effects: 'W|+1' }]);
    assert.equal(hpt.options, undefined);
  });

  test('ploys by type with cp 1, sorted', () => {
    assert.deepEqual(team.ploys.strategy, [{ id: 'FIK-ROS-S-VO', name: 'Vorrücken', cp: 1, text: 'Ein erfundener Strategieploy.' }]);
    assert.deepEqual(team.ploys.firefight.map((p) => p.id), ['FIK-ROS-F-RS']);
  });

  test('universal equipment skipped, faction equipment kept', () => {
    assert.deepEqual(team.equipment, [{ id: 'FIK-ROS-RK', name: 'Rostkette', text: 'Erfundene Ausrüstung.' }]);
    assert.equal(pack.diagnostics.universalEquipmentSkipped, 1);
  });

  test('counts', () => {
    assert.deepEqual(pack.diagnostics.counts, { teams: 1, operatives: 2, weapons: 4, profiles: 5, ploys: 2, equipment: 1 });
  });

  test('output is JSON-serialisable and deterministic', () => {
    const again = ktdashToKtpack(SEED, { fetchedAt: AT });
    assert.deepEqual(JSON.parse(JSON.stringify(pack)), JSON.parse(JSON.stringify(again)));
  });
});

describe('nested shape → ktpack', () => {
  const pack = ktdashToKtpack(NESTED, { fetchedAt: AT });
  const team = pack.teams[0];
  const op = team.operatives[0];

  test('header and team', () => {
    assert.equal(pack.diagnostics.shape, 'nested');
    assert.equal(pack.source.url, 'https://ktdash.app');
    assert.equal(team.id, 'FIK-NEB');
    assert.equal(team.faction, 'FIK', 'nested data has no faction table: the id is kept');
    assert.deepEqual(team.archetypes, ['infiltration', 'recon']);
    assert.equal(team.description, 'Erfunden.\nZweite Zeile.');
    assert.equal(team.homebrew, undefined);
  });

  test('operative and weapons', () => {
    assert.deepEqual([op.apl, op.move, op.save, op.wounds, op.base], [3, 7, 3, 12, 40]);
    assert.deepEqual(op.weapons[0].profiles[0].wr,
      ['range:12', 'silent', 'accurate:1', 'piercing-crits:1', 'heavy:dash', 'seek-light', 'devastating:2@2']);
    assert.deepEqual(op.weapons[1].profiles[0].wr, []);
    assert.deepEqual(op.weapons[1].profiles[0].dmg, [2, 3]);
    assert.deepEqual(op.actions, [{ id: 'FIK-NEB-MST-A-NV', name: 'Nebelvorhang', ap: 2, text: 'Erfundene Aktion.' }]);
    assert.equal(op.abilities[0].text, 'Erfundene Fähigkeit.\nZweite Zeile.');
    for (const k of ['isActivated', 'currWOUNDS', 'opName', 'nameType']) assert.ok(!(k in op), k);
  });

  test('ployType T and F are firefight ploys', () => {
    assert.deepEqual(team.ploys.strategy.map((p) => p.id), ['FIK-NEB-S-DN']);
    assert.deepEqual(team.ploys.firefight.map((p) => p.id), ['FIK-NEB-T-AU', 'FIK-NEB-F-VS']);
  });

  test('UNIVERSAL-* equipment skipped; spotlight rosters and user names dropped', () => {
    assert.deepEqual(team.equipment.map((e) => e.id), ['FIK-NEB-NB']);
    assert.equal(pack.diagnostics.universalEquipmentSkipped, 2);
    const s = JSON.stringify(pack);
    assert.ok(!s.includes('jemand-fiktiv'));
    assert.ok(!s.includes('spotlightRosters'));
  });

  test('a single nested team object works too', () => {
    const one = ktdashToKtpack(NESTED[0], { fetchedAt: AT });
    assert.deepEqual(one.teams.map((t) => t.id), ['FIK-NEB']);
  });

  test('homebrew teams are flagged', () => {
    const hb = ktdashToKtpack([{ ...NESTED[0], isHomebrew: true }], { fetchedAt: AT });
    assert.equal(hb.teams[0].homebrew, true);
  });
});

describe('every emitted weapon-rule token parses', () => {
  for (const [name, data] of [['seed', SEED], ['nested', NESTED]]) {
    test(name, () => {
      const pack = ktdashToKtpack(data, { fetchedAt: AT });
      const toks = allTokens(pack);
      assert.ok(toks.length > 0);
      for (const { tok } of toks) assert.ok(parseWeaponRule(tok).ok, tok);
    });
  }
});

describe('fetchKtdashSeed', () => {
  const res = (body, { ok = true, status = 200 } = {}) => ({ ok, status, text: async () => body });

  test('GETs the seed URL and returns parsed JSON', async () => {
    let url;
    const json = await fetchKtdashSeed(async (u) => { url = u; return res(JSON.stringify(SEED)); });
    assert.equal(url, KTDASH_SEED_URL);
    assert.match(KTDASH_SEED_URL, /^https:\/\/raw\.githubusercontent\.com\/vjosset\/ktdash-v4-public\/main\/prisma\/seed-data\.json$/);
    assert.deepEqual(json, SEED);
  });
  test('HTTP error → code http with status', async () => {
    await assert.rejects(fetchKtdashSeed(async () => res('nope', { ok: false, status: 404 })), (e) => e.code === 'http' && e.status === 404);
  });
  test('invalid JSON → code parse', async () => {
    await assert.rejects(fetchKtdashSeed(async () => res('<html>')), (e) => e.code === 'parse');
  });
  test('network failure → code network', async () => {
    await assert.rejects(fetchKtdashSeed(async () => { throw new TypeError('Failed to fetch'); }), (e) => e.code === 'network');
  });
  test('wrong shape → code shape', async () => {
    await assert.rejects(fetchKtdashSeed(async () => res('{"a":1}')), (e) => e.code === 'shape');
  });
});
