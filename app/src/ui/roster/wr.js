// Weapon rules in the roster editor: German labels for tokens, chips, and the picker sheet.
// Parsing/validation is the engine's (engine/weapon-rules.js); this file only displays and builds tokens.
//
//   knownRules(data)                    {id: paramKind} from core/weaponRules (pack-extendable)
//   wrInfo(token, { team, known })      { label, ref, state: 'ok'|'custom'|'unknown'|'invalid' }
//   wrChip(token, { team, known, onRemove })
//   openWrPicker({ team, known, onAdd(token) })

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { knownRulesFromPack, parseWeaponRule, weaponRuleRef, CORE_WEAPON_RULES } from '../../engine/weapon-rules.js';
import { findTeamRule } from '../../core/roster.js';
import { openSheet } from '../components/sheet.js';
import { openRuleSheet, ruleButton } from '../rule-view.js';
import { numberField } from './fields.js';

/** Move actions offered for "Heavy (x only)" (core/weaponRules:heavy, param moveAction-optional). */
const HEAVY_ONLY = ['dash', 'reposition'];

export function knownRules(data) {
  try {
    return knownRulesFromPack(data?.catalog?.list('core', 'weaponRules') || []);
  } catch {
    return { ...CORE_WEAPON_RULES };
  }
}

/** Rule name without the trailing parameter marker ("Tödlich x+" → "Tödlich"). */
export const ruleBaseName = (id) => i18n.text('core', 'weaponRules', id, 'name').replace(/\s+x\+?$/i, '').trim();

export function wrInfo(token, { team, known = CORE_WEAPON_RULES } = {}) {
  const res = parseWeaponRule(token, known);
  if (!res.ok) return { label: String(token), ref: null, state: res.error === 'unknown-rule' ? 'unknown' : 'invalid', error: res.error };
  const r = res.rule;
  if (r.custom) {
    const tr = findTeamRule(team, r.id);
    return { label: tr?.name ? `${tr.name}${r.raw ? ` ${r.raw}` : ''}` : r.token, ref: null, state: tr ? 'custom' : 'unknown', teamRule: tr };
  }
  const base = ruleBaseName(r.id);
  let label = base;
  switch (known[r.id]) {
    case 'threshold':
      label = `${base} ${r.x}+`;
      break;
    case 'number':
      label = `${base} ${i18n.number(r.x)}`;
      break;
    case 'distance':
      label = `${base} ${i18n.distance(r.x)}`;
      break;
    case 'number-distance':
      label = r.distance ? t('roster.wr.withDistance', { rule: `${base} ${i18n.number(r.x)}`, distance: i18n.distance(r.distance) }) : `${base} ${i18n.number(r.x)}`;
      break;
    case 'moveAction-optional':
      if (r.only) label = t('roster.wr.only', { rule: base, action: i18n.text('core', 'actions', r.only, 'name') });
      break;
    default:
      if (r.raw) label = `${base} ${r.raw}`;
  }
  return { label, ref: weaponRuleRef(r.id), state: 'ok' };
}

function teamRuleSheet(tr) {
  openSheet({ title: tr.name, content: h('div', { class: 'prose' }, h('p', {}, tr.text || t('roster.wr.noText'))) });
}

export function wrChip(token, { team, known, onRemove } = {}) {
  const info = wrInfo(token, { team, known });
  const warn = info.state === 'unknown' || info.state === 'invalid';
  const title = warn ? t(info.state === 'unknown' ? 'roster.wr.unknownHint' : 'roster.wr.invalidHint', { token }) : info.label;
  const main = info.ref
    ? h('button', { class: 'wr-chip__main', type: 'button', title: t('roster.wr.openRule', { rule: info.label }), onClick: () => openRuleSheet(info.ref) }, info.label)
    : info.teamRule
      ? h('button', { class: 'wr-chip__main', type: 'button', onClick: () => teamRuleSheet(info.teamRule) }, info.label)
      : h('span', { class: 'wr-chip__main', title }, warn ? icon('alert') : null, h('code', {}, info.label));
  return h(
    'span',
    { class: ['wr-chip', { 'wr-chip--warn': warn, 'wr-chip--custom': info.state === 'custom' }] },
    main,
    onRemove && h('button', { class: 'wr-chip__remove', type: 'button', 'aria-label': t('roster.wr.remove', { rule: info.label }), onClick: onRemove }, icon('close')),
  );
}

/** Build a token from picker inputs. */
function buildToken(id, kind, { x, distance, only }) {
  switch (kind) {
    case 'none':
      return id;
    case 'moveAction-optional':
      return only ? `${id}:${only}` : id;
    case 'number-distance':
      return distance ? `${id}:${x}@${distance}` : `${id}:${x}`;
    default:
      return `${id}:${x}`;
  }
}

/** Sheet: pick a core weapon rule (with parameters), a team rule (*id) or type a token verbatim. */
export function openWrPicker({ team, known = CORE_WEAPON_RULES, onAdd }) {
  const ids = Object.keys(known).sort((a, b) => ruleBaseName(a).localeCompare(ruleBaseName(b), i18n.locale));
  return openSheet({
    title: t('roster.wr.pickTitle'),
    className: 'sheet--wr',
    content: (body, sheet) => {
      const add = (token) => {
        onAdd?.(token);
        sheet.close();
      };

      const showParams = (id) => {
        const kind = known[id];
        const vals = { x: null, distance: null, only: '' };
        const err = h('p', { class: 'rf__error', role: 'alert', hidden: true });
        const fields = [];
        if (kind === 'moveAction-optional') {
          const sel = h(
            'select',
            { class: 'rf__input', id: 'wr-only' },
            h('option', { value: '' }, t('roster.wr.onlyNone')),
            HEAVY_ONLY.map((a) => h('option', { value: a }, i18n.text('core', 'actions', a, 'name'))),
          );
          sel.addEventListener('change', () => (vals.only = sel.value));
          fields.push(h('div', { class: 'rf' }, h('label', { class: 'rf__label', for: 'wr-only' }, t('roster.wr.onlyLabel')), sel));
        } else {
          const labelKey = { threshold: 'roster.wr.paramThreshold', distance: 'roster.wr.paramDistance' }[kind] || 'roster.wr.paramNumber';
          fields.push(numberField({ label: t(labelKey), value: null, min: kind === 'threshold' ? 2 : 1, max: kind === 'threshold' ? 6 : undefined, onCommit: (v) => (vals.x = v) }));
          if (kind === 'number-distance') fields.push(numberField({ label: t('roster.wr.paramOptDistance'), value: null, required: false, min: 1, onCommit: (v) => (vals.distance = v) }));
        }
        const submit = () => {
          // pick up values typed without blur
          for (const input of body.querySelectorAll('input[type=number]')) input.dispatchEvent(new Event('change'));
          const token = buildToken(id, kind, vals);
          const res = parseWeaponRule(token, known);
          if (!res.ok) {
            err.textContent = t('roster.wr.paramInvalid');
            err.hidden = false;
            return;
          }
          add(token);
        };
        sheet.setTitle(ruleBaseName(id));
        body.replaceChildren(
          h(
            'form',
            { class: 'wr-params', onSubmit: (e) => (e.preventDefault(), submit()) },
            h('div', { class: 'rf-grid' }, fields),
            err,
            h(
              'div',
              { class: 'btn-row' },
              h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => (sheet.setTitle(t('roster.wr.pickTitle')), drawList()) }, icon('back'), t('common.prev')),
              ruleButton(weaponRuleRef(id)),
              h('button', { class: 'btn btn--primary', type: 'submit' }, icon('plus'), t('roster.wr.add')),
            ),
          ),
        );
        body.querySelector('input, select')?.focus();
      };

      const drawList = () => {
        const custom = h('input', { class: 'rf__input', id: 'wr-custom', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: t('roster.wr.customPlaceholder') });
        const teamRules = (team?.teamRules || []).filter((r) => r && r.id);
        body.replaceChildren(
          h(
            'ul',
            { class: 'wr-list' },
            ids.map((id) =>
              h(
                'li',
                { class: 'wr-list__item' },
                h(
                  'button',
                  { class: 'wr-list__pick', type: 'button', onClick: () => (known[id] === 'none' ? add(id) : showParams(id)) },
                  h('span', { class: 'wr-list__name' }, i18n.text('core', 'weaponRules', id, 'name')),
                  h('span', { class: 'wr-list__short muted small' }, i18n.text('core', 'weaponRules', id, 'short') || ''),
                ),
                ruleButton(weaponRuleRef(id)),
              ),
            ),
          ),
          teamRules.length ? h('h3', { class: 'section-title' }, t('roster.wr.teamRules')) : null,
          teamRules.length
            ? h(
                'ul',
                { class: 'wr-list' },
                teamRules.map((r) => h('li', { class: 'wr-list__item' }, h('button', { class: 'wr-list__pick', type: 'button', onClick: () => add(`*${r.id}`) }, h('span', { class: 'wr-list__name' }, r.name || r.id), h('code', { class: 'muted small' }, `*${r.id}`)))),
              )
            : null,
          h('h3', { class: 'section-title' }, t('roster.wr.custom')),
          h(
            'form',
            { class: 'wr-custom', onSubmit: (e) => (e.preventDefault(), custom.value.trim() && add(custom.value.trim())) },
            h('div', { class: 'rf' }, h('label', { class: 'rf__label', for: 'wr-custom' }, t('roster.wr.customLabel')), custom, h('p', { class: 'rf__hint' }, t('roster.wr.customHint'))),
            h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'submit' }, icon('plus'), t('roster.wr.add'))),
          ),
        );
      };
      drawList();
    },
  });
}
