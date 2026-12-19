// Small badges shared by rule views and future screens.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { parseYearMonth } from '../../core/util.js';

export const badge = (label, tone = 'neutral', extra = {}) => h('span', { class: ['badge', `badge--${tone}`], ...extra }, label);

/** "unbestätigt" badge for uncertain/unverified entities (missing confidence counts as unverified). */
export function confidenceBadge(entity) {
  const c = entity?.confidence;
  if (c === 'verified') return null;
  return badge([icon('alert'), t('badge.unconfirmed')], 'warn', { title: t(c === 'uncertain' ? 'confidence.uncertain' : 'confidence.unverified') });
}

/** "geändert 11/2026" badge from entity.changed ("YYYY-MM"). */
export function changedBadge(entity) {
  const ym = parseYearMonth(entity?.changed);
  if (!ym) return null;
  const date = ym.month ? `${String(ym.month).padStart(2, '0')}/${ym.year}` : String(ym.year);
  return badge(t('badge.changed', { date }), 'info');
}

export const apBadge = (ap) => (typeof ap === 'number' ? badge(t('badge.ap', { n: ap }), 'brass', { 'aria-label': t('badge.apLong', { n: ap }) }) : null);
export const cpBadge = (cp) => (typeof cp === 'number' ? badge(t('badge.cp', { n: cp }), 'brass', { 'aria-label': t('badge.cpLong', { n: cp }) }) : null);
export const overlayBadge = () => badge(t('badge.overlay'), 'own');
export const importedBadge = () => badge(t('badge.imported'), 'neutral');
