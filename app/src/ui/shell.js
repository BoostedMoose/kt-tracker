// App shell: top bar (back, title, context slot, undo) + main outlet + bottom navigation.
//
//   shell.setHeader({ title, subtitle, back: '/rules' | true | null, context: Node | null })
//     back: route path for the back button, true = history.back(), null/undefined = no back button.
//     context: e.g. the game screen's "WP 2 · Gefechtsphase · Spieler A · 2 AP" strip.
//   shell.main  → the outlet element the router renders into.

import { h, icon, clear } from './dom.js';
import { t } from '../core/i18n.js';
import { navigate, href, onRoute } from './router.js';
import { toast } from './components/toast.js';

const TABS = [
  { id: 'game', path: '/', icon: 'game', label: () => t('nav.game') },
  { id: 'rules', path: '/rules', icon: 'rules', label: () => t('nav.rules') },
  { id: 'teams', path: '/teams', icon: 'teams', label: () => t('nav.teams') },
  { id: 'settings', path: '/settings', icon: 'settings', label: () => t('nav.settings') },
];

const isLabel = (s) => typeof s === 'string' && s && !/^[@\w-]+\/[\w-]+$/.test(s);

export function createShell(root, { store }) {
  const backBtn = h('button', { class: 'icon-btn topbar__back', type: 'button' }, icon('back'));
  const title = h('h1', { class: 'topbar__title' });
  const subtitle = h('p', { class: 'topbar__subtitle' });
  const context = h('div', { class: 'topbar__context' });
  const undoBtn = h('button', { class: 'icon-btn topbar__undo', type: 'button' }, icon('undo'));
  const topbar = h(
    'header',
    { class: 'topbar' },
    h('div', { class: 'topbar__row' }, backBtn, h('div', { class: 'topbar__titles' }, title, subtitle), undoBtn),
    context,
  );
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  const navList = h('ul', { class: 'bottom-nav__list' });
  const nav = h('nav', { class: 'bottom-nav' }, navList);
  root.replaceChildren(topbar, main, nav);

  let backTarget = null;
  let activeTab = null;

  backBtn.addEventListener('click', () => {
    if (backTarget === true) history.back();
    else if (typeof backTarget === 'string') navigate(backTarget);
  });

  const doUndo = () => {
    const label = store.undo();
    if (label === null) return;
    toast(isLabel(label) ? t('toast.undone', { label }) : t('toast.undoneGeneric'), {
      action: {
        label: t('header.redo'),
        onClick: () => {
          const l = store.redo();
          if (l !== null) toast(isLabel(l) ? t('toast.redone', { label: l }) : t('toast.redoneGeneric'));
        },
      },
    });
  };
  undoBtn.addEventListener('click', doUndo);

  function syncUndo() {
    const can = store.canUndo();
    undoBtn.hidden = !can;
    const l = store.undoLabel();
    undoBtn.title = isLabel(l) ? t('toast.undone', { label: l }) : t('header.undo');
  }

  function renderNav() {
    nav.setAttribute('aria-label', t('nav.label'));
    navList.replaceChildren(
      ...TABS.map((tab) =>
        h(
          'li',
          {},
          h(
            'a',
            { class: ['bottom-nav__item', { 'is-active': tab.id === activeTab }], href: href(tab.path), 'aria-current': tab.id === activeTab ? 'page' : null, dataset: { tab: tab.id } },
            icon(tab.icon),
            h('span', { class: 'bottom-nav__label' }, tab.label()),
          ),
        ),
      ),
    );
  }

  const api = {
    main,
    topbar,
    setHeader({ title: tt = '', subtitle: st = '', back = null, context: ctxNode = null } = {}) {
      title.textContent = tt;
      subtitle.textContent = st;
      subtitle.hidden = !st;
      backTarget = back;
      backBtn.hidden = !back;
      clear(context);
      if (ctxNode) context.append(ctxNode);
      context.hidden = !ctxNode;
      document.title = tt && tt !== t('app.title') ? `${tt} · ${t('app.title')}` : t('app.title');
    },
    setActiveTab(id) {
      activeTab = id;
      for (const a of navList.querySelectorAll('.bottom-nav__item')) {
        const on = a.dataset.tab === id;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    },
    /** Re-render static labels after a language change. */
    relabel() {
      backBtn.setAttribute('aria-label', t('header.back'));
      undoBtn.setAttribute('aria-label', t('header.undo'));
      renderNav();
      syncUndo();
    },
  };

  api.relabel();
  store.subscribe(syncUndo);
  onRoute((r) => api.setActiveTab(r?.nav ?? null));
  return api;
}
