// Local-only check against the real KTDash data in the git-ignored local/ktdash/ folder (decision D5: never committed).
// Skipped when the files are missing. To run it: download
//   https://raw.githubusercontent.com/vjosset/ktdash-v4-public/main/prisma/seed-data.json → local/ktdash/seed-data.json
//   (optional) https://raw.githubusercontent.com/vjosset/killteamjson/main/kt24_v4.json   → local/ktdash/kt24_v4.json
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ktdashToKtpack, isKtdashData } from '../../app/src/core/ktdash.js';
import { parseWeaponRule } from '../../app/src/engine/weapon-rules.js';

const file = (name) => fileURLToPath(new URL(`../../local/ktdash/${name}`, import.meta.url));

for (const name of ['seed-data.json', 'kt24_v4.json']) {
  const path = file(name);
  const missing = !fs.existsSync(path);
  test(`real KTDash ${name}: converts with 0 unknown weapon rules`, { skip: missing && `local/ktdash/${name} not present` }, (t) => {
    const json = JSON.parse(fs.readFileSync(path, 'utf8'));
    assert.ok(isKtdashData(json));
    const pack = ktdashToKtpack(json, { fetchedAt: '2026-12-19T00:00:00Z' });
    const d = pack.diagnostics;
    let tokens = 0;
    for (const team of pack.teams) {
      const ruleIds = new Set(team.teamRules.map((r) => r.id));
      for (const op of team.operatives) {
        assert.equal(typeof op.apl, 'number', `${op.id} apl`);
        assert.equal(typeof op.wounds, 'number', `${op.id} wounds`);
        for (const w of op.weapons) {
          for (const p of w.profiles) {
            for (const tok of p.wr) {
              tokens++;
              assert.ok(parseWeaponRule(tok).ok, `${w.id}: ${tok}`);
              if (tok.startsWith('*')) assert.ok(ruleIds.has(tok.slice(1).split(':')[0]), `${team.id}: ${tok} has no teamRules entry`);
            }
          }
        }
      }
      for (const e of team.equipment) assert.ok(!e.id.startsWith('UNIVERSAL-'), e.id);
    }
    t.diagnostic(`teams=${d.counts.teams} operatives=${d.counts.operatives} weapons=${d.counts.weapons} profiles=${d.counts.profiles} tokens=${tokens}`);
    t.diagnostic(`undefinedTeamRules=${d.undefinedTeamRules.length} warnings=${d.warnings.length} skipped=${d.skipped.length}`);
    if (d.unknownWeaponRules.length) t.diagnostic(`unknown: ${[...new Set(d.unknownWeaponRules.map((u) => u.raw))].join(' | ')}`);
    assert.equal(d.unknownWeaponRules.length, 0);
    assert.ok(d.counts.teams > 0);
  });
}
