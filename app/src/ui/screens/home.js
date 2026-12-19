// Home: the "Spiel" tab hub.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { hasActiveGame } from '../../core/settings.js';
import { href } from '../router.js';
import { packLabel } from '../rule-view.js';
import { mapIcon } from './mapgen.js';

function tile({ to, iconName, iconNode, label, hint, primary = false, disabled = false }) {
  const inner = [h('span', { class: 'tile__icon' }, iconNode || icon(iconName)), h('span', { class: 'tile__text' }, h('span', { class: 'tile__label' }, label), hint && h('span', { class: 'tile__hint' }, hint)), icon('chevron', 'tile__chev')];
  return disabled
    ? h('div', { class: ['tile', 'is-disabled', { 'tile--primary': primary }], 'aria-disabled': 'true' }, inner)
    : h('a', { class: ['tile', { 'tile--primary': primary }], href: href(to) }, inner);
}

export const homeScreen = {
  id: 'home',
  path: '/',
  nav: 'game',
  render({ el, ctx }) {
    ctx.shell.setHeader({ title: t('app.title'), subtitle: t('app.tagline') });
    const draw = () => {
      const active = hasActiveGame(ctx.store.getState());
      const packs = ctx.data.catalog.packs;
      el.replaceChildren(
        h(
          'div',
          { class: 'stack' },
          h(
            'div',
            { class: 'tiles' },
            tile({ to: '/game/new', iconName: 'play', label: t('home.newGame'), hint: t('home.newGameHint'), primary: !active }),
            tile({ to: '/game', iconName: 'resume', label: t('home.continue'), hint: active ? t('home.continueHint') : t('home.continueNone'), primary: active, disabled: !active }),
          ),
          // tools used before a game
          h('div', { class: 'tiles tiles--tool' }, tile({ to: '/map', iconNode: mapIcon(), label: t('home.map'), hint: t('home.mapHint') })),
          h(
            'div',
            { class: 'tiles tiles--secondary' },
            tile({ to: '/rules', iconName: 'rules', label: t('home.rules'), hint: t('home.rulesHint') }),
            tile({ to: '/teams', iconName: 'teams', label: t('home.teams'), hint: t('home.teamsHint') }),
            tile({ to: '/settings', iconName: 'settings', label: t('home.settings'), hint: t('home.settingsHint') }),
          ),
          h(
            'section',
            { class: 'baseline' },
            h('h2', { class: 'section-title' }, t('home.baseline')),
            h(
              'ul',
              { class: 'baseline__list' },
              packs.map((p) => h('li', {}, h('strong', {}, packLabel(p)), p.baseline ? ` · ${p.baseline}` : '', p.version ? ` · ${p.importVersion || p.version}` : '')),
            ),
          ),
        ),
      );
    };
    draw();
    ctx.onCleanup(ctx.store.subscribe(draw));
  },
};
