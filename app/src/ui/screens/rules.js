// Rules browser: categories → list → detail, plus full-text search. Works with any pack/collection.
import { h, icon } from '../dom.js';
import { t, tn, i18n } from '../../core/i18n.js';
import { buildSearchIndex, search } from '../../core/search.js';
import { href, setQuery } from '../router.js';
import { apBadge, cpBadge, confidenceBadge, changedBadge } from '../components/badges.js';
import { collectionLabel, packLabel, ruleHref, ruleName, renderRule, isGlossary, glossaryTerms, glossaryTermsView, loadAllLocales } from '../rule-view.js';

const ORDER = ['procedures', 'actions', 'weaponRules', 'concepts', 'orders', 'stats', 'movement', 'terrain', 'ploys', 'equipment', 'markers', 'glossary', 'rules', 'opTypes', 'critOps', 'tacOps', 'killGrade', 'initiativeCards', 'archetypes', 'killzones'];
const ALPHA = new Set(['weaponRules', 'glossary']);
const CATEGORY_ICON = { procedures: 'resume', actions: 'play', weaponRules: 'game', concepts: 'book', orders: 'teams', stats: 'data', movement: 'chevron', terrain: 'data', ploys: 'dice', equipment: 'plus', markers: 'dot' };

const sortCollections = (keys) =>
  [...keys].sort((a, b) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    return collectionLabel(a).localeCompare(collectionLabel(b), i18n.locale);
  });

/** Glossary entries are also found by the term in the other languages and by their abbreviations. */
const glossaryExtra = (e) =>
  isGlossary(e)
    ? glossaryTerms(e)
        .flatMap((x) => [x.name, x.abbr])
        .filter(Boolean)
        .join(' ')
    : '';

let indexCache = { key: null, index: null };
function getIndex(data) {
  // loaded locales are part of the key: glossary terms of other languages become searchable once fetched
  const key = `${data.version}|${i18n.locale}|${Object.keys(data.texts || {}).sort().join(',')}`;
  if (indexCache.key !== key) {
    indexCache = { key, index: buildSearchIndex(data.catalog.entries(), (p, c, id, f) => i18n.text(p, c, id, f), glossaryExtra) };
  }
  return indexCache.index;
}

function ruleRow(res, { showCollection = false } = {}) {
  const e = res.entity;
  const short = i18n.text(res.packId, res.collection, res.id, 'short');
  const marks = [apBadge(e.ap), cpBadge(e.cp), changedBadge(e), confidenceBadge(e)].filter(Boolean);
  return h(
    'li',
    {},
    h(
      'a',
      { class: 'rule-row', href: href(ruleHref(res.packId, res.collection, res.id)) },
      h(
        'span',
        { class: 'rule-row__main' },
        showCollection && h('span', { class: 'rule-row__kicker' }, collectionLabel(res.collection)),
        isGlossary(res) ? glossaryTermsView(res) : h('span', { class: 'rule-row__name' }, ruleName(res)),
        short && h('span', { class: 'rule-row__short' }, short),
        marks.length ? h('span', { class: 'badges badges--compact' }, marks) : null,
      ),
      icon('chevron', 'rule-row__chev'),
    ),
  );
}

export const rulesIndexScreen = {
  id: 'rules',
  path: '/rules',
  nav: 'rules',
  render({ el, query, ctx }) {
    ctx.shell.setHeader({ title: t('rules.title') });
    const data = ctx.data;
    const input = h('input', {
      class: 'search__input',
      id: 'rules-search',
      type: 'search',
      inputmode: 'search',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
      placeholder: t('rules.searchPlaceholder'),
      value: query.q || '',
    });
    const clearBtn = h('button', { class: 'icon-btn search__clear', type: 'button', 'aria-label': t('rules.clearSearch') }, icon('close'));
    const results = h('div', { class: 'rules-body' });

    const categories = () =>
      data.catalog.packs
        .filter((p) => data.catalog.collections(p.id).length)
        .map((p) =>
          h(
            'section',
            { class: 'pack-section' },
            data.catalog.packs.length > 1 && h('h2', { class: 'section-title' }, packLabel(p)),
            h(
              'ul',
              { class: 'category-grid' },
              sortCollections(data.catalog.collections(p.id)).map((c) =>
                h(
                  'li',
                  {},
                  h(
                    'a',
                    { class: 'category', href: href(ruleHref(p.id, c)) },
                    icon(CATEGORY_ICON[c] || 'book', 'category__icon'),
                    h('span', { class: 'category__label' }, collectionLabel(c)),
                    h('span', { class: 'category__count' }, tn('rules.entries', data.catalog.list(p.id, c).length)),
                  ),
                ),
              ),
            ),
          ),
        );

    const update = () => {
      const q = input.value.trim();
      clearBtn.hidden = !q;
      if (!q) {
        results.replaceChildren(...categories());
        return;
      }
      const hits = search(getIndex(data), q);
      results.replaceChildren(
        h('p', { class: 'muted search__count', 'aria-live': 'polite' }, hits.length ? tn('rules.results', hits.length) : t('rules.noResults', { q })),
        hits.length ? h('ul', { class: 'rule-list' }, hits.map((hit) => ruleRow(data.catalog.resolve(hit), { showCollection: true }))) : null,
      );
    };
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setQuery({ q: input.value.trim() });
        update();
      }, 120);
    });
    clearBtn.addEventListener('click', () => {
      input.value = '';
      setQuery({});
      update();
      input.focus();
    });
    el.replaceChildren(
      h('div', { class: 'search', role: 'search' }, h('label', { class: 'visually-hidden', for: 'rules-search' }, t('rules.searchLabel')), icon('search', 'search__icon'), input, clearBtn),
      results,
    );
    update();
    let mounted = true;
    if (data.catalog.packs.some((p) => data.catalog.collections(p.id).includes('glossary'))) {
      loadAllLocales().then(() => mounted && input.value.trim() && update());
    }
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  },
};

export const rulesListScreen = {
  id: 'rules-list',
  path: '/rules/:pack/:coll',
  nav: 'rules',
  render({ el, params, ctx }) {
    const { catalog } = ctx.data;
    const pack = catalog.pack(params.pack);
    ctx.shell.setHeader({ title: collectionLabel(params.coll), subtitle: pack ? packLabel(pack) : '', back: '/rules' });
    let items = catalog.list(params.pack, params.coll).map((entity) => ({ packId: params.pack, collection: params.coll, id: entity.id, entity }));
    if (ALPHA.has(params.coll)) items = items.sort((a, b) => ruleName(a).localeCompare(ruleName(b), i18n.locale));
    el.replaceChildren(items.length ? h('ul', { class: 'rule-list' }, items.map((r) => ruleRow(r))) : h('p', { class: 'muted' }, t('rules.empty')));
  },
};

export const rulesDetailScreen = {
  id: 'rules-detail',
  path: '/rules/:pack/:coll/:id',
  nav: 'rules',
  render({ el, params, ctx }) {
    const r = ctx.data.catalog.resolve(`${params.pack}/${params.coll}:${params.id}`);
    ctx.shell.setHeader({ title: collectionLabel(params.coll), subtitle: r?.pack ? packLabel(r.pack) : '', back: ruleHref(params.pack, params.coll) });
    if (!r) {
      el.replaceChildren(h('section', { class: 'panel' }, h('p', {}, t('rules.notFound', { ref: `${params.pack}/${params.coll}:${params.id}` }))));
      return;
    }
    el.replaceChildren(renderRule({ ...r, pack: r.pack }));
  },
};
