#!/usr/bin/env node
// Data + code integrity validator for the KT tracker.
//
//   node tools/validate.mjs           full report, exit 1 on errors
//   node tools/validate.mjs --hook    Claude Code PostToolUse hook mode: reads the hook
//                                     JSON from stdin, only runs when a file under app/data
//                                     or app/src changed, exits 2 with errors on stderr
//                                     (so Claude sees them), silent on success.
//   node tools/validate.mjs --strict  treat warnings as errors
//
// Checks
//   1. every JSON file under app/data parses
//   2. manifest lists existing packs; pack ids unique
//   3. every entity in a pack collection has a unique id, a non-empty `src` whose ids
//      exist in the pack's `sources`, and a `confidence` of verified|uncertain|unverified
//   4. every entity has localized text (at least `name`) in the default locale;
//      missing text in other locales is a warning
//   5. every `ref` field ("collection:id" or "pack/collection:id") resolves
//   6. every UI string key used via t('…') in app/src exists in the default UI locale
//   7. every JS module under app/src passes `node --check`
//   8. `glossary` entities: optional `abbr` is { <locale>: "…" } with locales from the manifest

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'app');
const DATA = path.join(APP, 'data');
const SRC = path.join(APP, 'src');
const args = new Set(process.argv.slice(2));
const HOOK = args.has('--hook');
const STRICT = args.has('--strict');

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const rel = (p) => path.relative(ROOT, p).replaceAll('\\', '/');

function walk(dir, filter) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, filter));
    else if (filter(p)) out.push(p);
  }
  return out;
}

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    err(`${rel(p)}: invalid JSON — ${e.message}`);
    return undefined;
  }
}

async function hookGate() {
  // Only validate when the edited file is part of app/data or app/src.
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let file = '';
  try {
    const j = JSON.parse(raw || '{}');
    file = j?.tool_input?.file_path || j?.tool_response?.filePath || '';
  } catch {
    return false;
  }
  const norm = path.resolve(file).replaceAll('\\', '/').toLowerCase();
  const app = APP.replaceAll('\\', '/').toLowerCase();
  return norm.startsWith(app + '/data/') || norm.startsWith(app + '/src/');
}

const CONFIDENCE = new Set(['verified', 'uncertain', 'unverified']);

function validateData() {
  if (!fs.existsSync(DATA)) return { manifest: null };
  // 1. parse everything
  const jsonFiles = walk(DATA, (p) => p.endsWith('.json'));
  const parsed = new Map();
  for (const f of jsonFiles) parsed.set(f, readJson(f));

  // 2. manifest
  const manifestPath = path.join(DATA, 'manifest.json');
  const manifest = parsed.get(manifestPath);
  if (!manifest) {
    err('app/data/manifest.json missing or invalid');
    return { manifest: null };
  }
  const defLocale = manifest.defaultLocale;
  const locales = manifest.locales || [];
  if (!defLocale || !locales.includes(defLocale)) err('manifest: defaultLocale must be listed in locales');
  if (manifest.startLocale && !locales.includes(manifest.startLocale)) err('manifest: startLocale must be listed in locales');

  const packs = new Map();
  for (const id of manifest.packs || []) {
    const p = path.join(DATA, 'packs', `${id}.json`);
    const pack = parsed.get(p);
    if (!pack) { err(`manifest: pack "${id}" → ${rel(p)} missing or invalid`); continue; }
    if (pack.id !== id) err(`${rel(p)}: pack.id "${pack.id}" ≠ manifest entry "${id}"`);
    if (packs.has(id)) err(`manifest: duplicate pack "${id}"`);
    packs.set(id, { pack, file: p });
  }

  // 3. entities
  const index = new Map(); // "pack/collection:id" -> entity
  for (const [pid, { pack, file }] of packs) {
    const sourceIds = new Set((pack.sources || []).map((s) => s.id));
    if (!pack.sources?.length) err(`${rel(file)}: pack has no sources[]`);
    for (const s of pack.sources || []) {
      if (!s.id || !(s.url || s.title)) err(`${rel(file)}: source entries need id and url|title`);
    }
    for (const [coll, list] of Object.entries(pack.collections || {})) {
      if (!Array.isArray(list)) { err(`${rel(file)}: collections.${coll} must be an array`); continue; }
      const seen = new Set();
      for (const ent of list) {
        const where = `${rel(file)} ${coll}:${ent?.id ?? '?'}`;
        if (!ent || typeof ent.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(ent.id)) {
          err(`${where}: id must be kebab-case string`);
          continue;
        }
        if (seen.has(ent.id)) err(`${where}: duplicate id`);
        seen.add(ent.id);
        index.set(`${pid}/${coll}:${ent.id}`, ent);
        if (!Array.isArray(ent.src) || ent.src.length === 0) err(`${where}: missing src[] (rules accuracy policy)`);
        else for (const s of ent.src) if (!sourceIds.has(String(s).split('#')[0])) err(`${where}: unknown source "${s}"`);
        if (!CONFIDENCE.has(ent.confidence)) err(`${where}: confidence must be verified|uncertain|unverified`);
        if (coll === 'glossary' && ent.abbr !== undefined) {
          // 8. abbreviations differ per language (APG / APL), so abbr is keyed by locale
          const ok = ent.abbr && typeof ent.abbr === 'object' && !Array.isArray(ent.abbr) && Object.keys(ent.abbr).length > 0;
          if (!ok) err(`${where}: abbr must be an object { <locale>: "…" }`);
          else for (const [loc, v] of Object.entries(ent.abbr)) {
            if (!locales.includes(loc)) err(`${where}: abbr locale "${loc}" is not in manifest.locales`);
            if (typeof v !== 'string' || !v.trim()) err(`${where}: abbr.${loc} must be a non-empty string`);
          }
        }
        if (CONFIDENCE.has(ent.confidence) && ent.confidence !== 'verified') warn(`${where}: confidence=${ent.confidence}${ent.note ? ' — ' + ent.note : ''}`);
      }
    }
  }

  // 4. localization
  for (const [pid, { pack, file }] of packs) {
    for (const loc of locales) {
      const locFile = path.join(DATA, 'i18n', loc, `${pid}.json`);
      const texts = parsed.get(locFile) ?? pack.i18n?.[loc];
      for (const [coll, list] of Object.entries(pack.collections || {})) {
        for (const ent of list || []) {
          const t = texts?.[coll]?.[ent.id];
          if (!t || typeof t.name !== 'string' || !t.name.trim()) {
            const m = `${rel(file)} ${coll}:${ent.id}: no ${loc} text (expected ${rel(locFile)} → ${coll}.${ent.id}.name)`;
            loc === defLocale ? err(m) : warn(m);
          }
          // Sub-steps of procedures need their own texts: texts[coll][id].steps[stepId].name
          if (Array.isArray(ent.steps)) {
            const seenSteps = new Set();
            for (const st of ent.steps) {
              if (!st || typeof st.id !== 'string') { err(`${rel(file)} ${coll}:${ent.id}: step without id`); continue; }
              if (seenSteps.has(st.id)) err(`${rel(file)} ${coll}:${ent.id}: duplicate step id "${st.id}"`);
              seenSteps.add(st.id);
              const stt = t?.steps?.[st.id];
              if (!stt || typeof stt.name !== 'string' || !stt.name.trim()) {
                const m = `${rel(file)} ${coll}:${ent.id}: step "${st.id}" has no ${loc} text (${coll}.${ent.id}.steps.${st.id}.name)`;
                loc === defLocale ? err(m) : warn(m);
              }
            }
          }
        }
      }
      if (texts) {
        for (const [coll, map] of Object.entries(texts)) {
          for (const id of Object.keys(map || {})) {
            if (!index.has(`${pid}/${coll}:${id}`)) warn(`${rel(locFile)}: orphan text ${coll}.${id}`);
          }
        }
      }
    }
  }

  // 5. refs
  const resolveRef = (pid, ref) => {
    const full = ref.includes('/') ? ref : `${pid}/${ref}`;
    return index.has(full);
  };
  const scanRefs = (pid, node, where) => {
    if (Array.isArray(node)) node.forEach((n, i) => scanRefs(pid, n, `${where}[${i}]`));
    else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if ((k === 'ref' || k === 'refs') && v) {
          for (const r of [].concat(v)) if (!resolveRef(pid, r)) err(`${where}: unresolved ref "${r}"`);
        } else scanRefs(pid, v, `${where}.${k}`);
      }
    }
  };
  for (const [pid, { pack, file }] of packs) scanRefs(pid, pack.collections, rel(file));

  return { manifest };
}

function validateUi(manifest) {
  if (!fs.existsSync(SRC)) return;
  const files = walk(SRC, (p) => p.endsWith('.js') || p.endsWith('.mjs'));
  // 7. syntax
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) err(`${rel(f)}: syntax error\n${(r.stderr || '').trim().split('\n').slice(0, 6).join('\n')}`);
  }
  // 6. ui keys
  if (!manifest) return;
  const def = manifest.defaultLocale;
  const ui = {};
  // UI strings may be split into several files (manifest.ui); each top-level namespace lives in exactly one file
  const uiFiles = manifest.ui || ['ui'];
  for (const loc of manifest.locales || []) {
    ui[loc] = {};
    const owner = {};
    for (const f of uiFiles) {
      const p = path.join(DATA, 'i18n', loc, `${f}.json`);
      if (!fs.existsSync(p)) { (loc === def ? err : warn)(`manifest.ui lists "${f}" but i18n/${loc}/${f}.json is missing`); continue; }
      const part = readJson(p) || {};
      for (const ns of Object.keys(part)) {
        if (owner[ns]) err(`i18n/${loc}: ui namespace "${ns}" is defined in both ${owner[ns]}.json and ${f}.json`);
        owner[ns] = f;
      }
      Object.assign(ui[loc], part);
    }
  }
  // plural objects ({one, other, …} per Intl.PluralRules categories) are leaf keys, not namespaces
  const PLURAL = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
  const isPlural = (v) => v && typeof v === 'object' && 'other' in v && Object.keys(v).every((k) => PLURAL.has(k));
  const flat = (o, pre = '', out = new Set()) => {
    for (const [k, v] of Object.entries(o || {})) {
      if (v && typeof v === 'object' && !isPlural(v)) flat(v, `${pre}${k}.`, out);
      else out.add(`${pre}${k}`);
    }
    return out;
  };
  const keys = Object.fromEntries(Object.entries(ui).map(([l, o]) => [l, flat(o)]));
  const used = new Set();
  // strip comments so example keys in docs/comments don't count (keeps strings intact: naive but safe for our style)
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  for (const f of files) {
    const src = stripComments(fs.readFileSync(f, 'utf8'));
    for (const m of src.matchAll(/\bt[n]?\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)) used.add(m[1]);
  }
  for (const k of used) {
    if (!keys[def]?.has(k)) err(`ui string "${k}" used in app/src but missing in i18n/${def}/ui.json`);
    for (const loc of manifest.locales || []) if (loc !== def && !keys[loc]?.has(k)) warn(`ui string "${k}" missing in i18n/${loc}/ui.json`);
  }
}

async function main() {
  if (HOOK && !(await hookGate())) process.exit(0);
  const { manifest } = validateData();
  validateUi(manifest);

  const failed = errors.length > 0 || (STRICT && warnings.length > 0);
  if (HOOK) {
    if (failed) {
      process.stderr.write(`validate.mjs: ${errors.length} error(s)\n` + errors.slice(0, 40).map((e) => '  ✗ ' + e).join('\n') + '\n');
      process.exit(2);
    }
    process.exit(0);
  }
  for (const w of warnings) console.log('  ⚠ ' + w);
  for (const e of errors) console.log('  ✗ ' + e);
  console.log(`\nvalidate: ${errors.length} error(s), ${warnings.length} warning(s)`);
  process.exit(failed ? 1 : 0);
}

main();
