// Team editor: take over the user's own team rules text (e.g. the German team rules from Games Workshop).
// Paste or load the text, check the proposed assignment row by row, then write it into the team on this device.
import { h, fill, add } from '../dom.js';
import { t } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { openSheet } from '../components/sheet.js';
import { toast } from '../components/toast.js';
import { parseTeamCards, proposeMatches, applyCards, CARD_KINDS } from '../../core/team-text.js';

export function openTeamTextImport(session, onDone) {
  const area = h('textarea', { class: 'own-text__input', rows: 8, placeholder: t('roster.ownText.placeholder'), 'aria-label': t('roster.ownText.title') });
  const file = h('input', { type: 'file', accept: '.txt,text/plain', class: 'visually-hidden', onChange: async (ev) => { const f = ev.target.files?.[0]; if (f) area.value = await f.text(); } });
  openSheet({
    title: t('roster.ownText.title'),
    content: (body, sheet) => {
      const input = () =>
        fill(
          body,
          h('p', {}, t('roster.ownText.hint')),
          h('p', { class: 'muted small' }, t('roster.ownText.privacy')),
          area,
          h(
            'div',
            { class: 'btn-row btn-row--end' },
            h('label', { class: 'btn btn--small' }, t('roster.ownText.loadFile'), file),
            h('button', { type: 'button', class: 'btn btn--primary', onClick: () => {
              const cards = parseTeamCards(area.value);
              if (!cards.length) return toast(t('roster.ownText.none'), { tone: 'warn' });
              review(cards, proposeMatches(session.team, cards));
            } }, t('roster.ownText.read')),
          ),
        );
      const review = (cards, rows) => {
        const draw = () => {
          const chosen = rows.filter((r) => r.card != null).length;
          fill(
            body,
            h('p', {}, t('roster.ownText.reviewHint', { n: cards.length })),
            CARD_KINDS.map((kind) => {
              const mine = rows.filter((r) => r.kind === kind);
              const options = cards.map((c, i) => ({ c, i })).filter((x) => x.c.kind === kind);
              if (!mine.length) return null;
              return h(
                'section',
                { class: 'own-match' },
                h('h3', { class: 'section-title' }, t(`roster.ownText.kind.${kind}`), h('span', { class: 'muted small' }, ` · ${t('roster.ownText.found', { n: options.length })}`)),
                mine.map((r) => {
                  const card = r.card == null ? null : cards[r.card];
                  const twice = card && rows.filter((x) => x.card === r.card).length > 1;
                  return h(
                    'div',
                    { class: ['own-match__row', { 'is-off': !card }] },
                    h('span', { class: 'own-match__from' }, r.name),
                    h(
                      'select',
                      { class: 'input own-match__select', 'aria-label': t('roster.ownText.assign', { name: r.name }), onChange: (ev) => { r.card = ev.target.value === '' ? null : Number(ev.target.value); draw(); } },
                      h('option', { value: '', selected: r.card == null }, t('roster.ownText.keep')),
                      options.map((x) => h('option', { value: String(x.i), selected: r.card === x.i }, x.c.name)),
                    ),
                    twice ? h('p', { class: 'small own-match__warn' }, t('roster.ownText.twice')) : null,
                    card ? h('details', { class: 'ability' }, h('summary', {}, t('roster.ownText.preview')), h('div', { class: 'prose', html: renderMarkdown(card.text) })) : null,
                  );
                }),
              );
            }),
            h(
              'div',
              { class: 'btn-row btn-row--end' },
              h('button', { type: 'button', class: 'btn', onClick: input }, t('roster.ownText.back')),
              h('button', { type: 'button', class: 'btn btn--primary', disabled: !chosen, onClick: async () => {
                let n = 0;
                await session.commit((team) => { n = applyCards(team, rows, cards); });
                sheet.close();
                toast(t('roster.ownText.applied', { n }), { tone: 'success' });
                onDone?.();
              } }, t('roster.ownText.apply', { n: chosen })),
            ),
          );
        };
        draw();
      };
      input();
    },
  });
}
