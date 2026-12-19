// "Kommt bald" placeholders. Other screens replace these by registering the same id or path.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { href } from '../router.js';

function placeholder({ el, ctx }, title, back) {
  ctx.shell.setHeader({ title, back });
  el.replaceChildren(
    h(
      'section',
      { class: 'panel placeholder' },
      h('span', { class: 'placeholder__icon' }, icon('skull')),
      h('h2', { class: 'panel__title' }, t('placeholder.title')),
      h('p', {}, t('placeholder.body')),
      h('div', { class: 'btn-row' }, h('a', { class: 'btn btn--primary', href: href('/rules') }, icon('rules'), t('placeholder.toRules')), h('a', { class: 'btn btn--ghost', href: href('/') }, t('placeholder.toHome'))),
    ),
  );
}

export const newGamePlaceholder = { id: 'game-new', path: '/game/new', nav: 'game', render: (a) => placeholder(a, t('placeholder.newGame'), '/') };
export const gamePlaceholder = { id: 'game', path: '/game', nav: 'game', render: (a) => placeholder(a, t('placeholder.game'), '/') };
export const teamsPlaceholder = { id: 'teams', path: '/teams', nav: 'teams', render: (a) => placeholder(a, t('placeholder.teams'), null) };

export const notFoundScreen = {
  id: 'not-found',
  path: '/__not-found__',
  render({ el, ctx }) {
    ctx.shell.setHeader({ title: t('app.title'), back: '/' });
    el.replaceChildren(h('section', { class: 'panel' }, h('p', {}, t('error.notFound')), h('a', { class: 'btn', href: href('/') }, t('placeholder.toHome'))));
  },
};
