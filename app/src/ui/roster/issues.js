// Validation issues from core/roster.js as readable German messages (roster.err.* / roster.warn.*).
import { h, icon } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';

const fieldLabel = (f) => (f && i18n.has(`roster.stat.${f}Long`) ? i18n.t(`roster.stat.${f}Long`) : f || '');

/** One issue → message string. kind: 'err' | 'warn' */
export function issueText(issue, kind) {
  const key = `roster.${kind}.${issue.code}`;
  const params = { field: fieldLabel(issue.field), token: issue.token ?? '', value: issue.value ?? '', path: issue.path ?? '' };
  return i18n.has(key) ? i18n.t(key, params) : issue.code;
}

function items(list, kind, max) {
  return list.slice(0, max).map((x) =>
    h('li', { class: ['issue', `issue--${kind}`] }, h('span', { class: 'issue__msg' }, issueText(x, kind)), x.path ? h('code', { class: 'issue__path' }, x.path) : null),
  );
}

/**
 * Callout listing errors and warnings. Returns null when there is nothing to show.
 * options: { title, max, open, onlyErrors }
 */
export function issuesPanel({ errors = [], warnings = [] } = {}, { title, max = 30, open = false, onlyErrors = false } = {}) {
  const warns = onlyErrors ? [] : warnings;
  if (!errors.length && !warns.length) return null;
  const danger = errors.length > 0;
  const total = errors.length + warns.length;
  const summary = [errors.length ? tn('roster.issues.errors', errors.length) : null, warns.length ? tn('roster.issues.warnings', warns.length) : null].filter(Boolean).join(' · ');
  return h(
    'details',
    { class: ['callout', 'roster-issues', danger ? 'callout--warn' : 'callout--info'], open },
    h('summary', { class: 'callout__title roster-issues__summary' }, icon(danger ? 'alert' : 'info'), h('span', {}, title || summary), title ? h('span', { class: 'muted small' }, summary) : null),
    h('ul', { class: 'roster-issues__list' }, items(errors, 'err', max), items(warns, 'warn', Math.max(0, max - errors.length))),
    total > max ? h('p', { class: 'muted small' }, t('roster.issues.more', { n: total - max })) : null,
  );
}

/** Issues whose path starts with `prefix` (e.g. "operatives[2]"). */
export function issuesUnder({ errors = [], warnings = [] } = {}, prefix) {
  const m = (x) => x.path === prefix || x.path?.startsWith(`${prefix}.`) || x.path?.startsWith(`${prefix}[`);
  return { errors: errors.filter(m), warnings: warnings.filter(m) };
}
