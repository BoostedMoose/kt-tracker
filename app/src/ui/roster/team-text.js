// Team editor: take over the user's own team rules text (e.g. the German team rules from Games Workshop).
// Paste or load the text, check the proposed assignment row by row, then write it into the team on this device.
import { h, fill, add } from '../dom.js';
import { t } from '../../core/i18n.js';
import { renderMarkdown } from '../../core/markdown.js';
import { openSheet } from '../components/sheet.js';
import { toast } from '../components/toast.js';
import { parseTeamCards, proposeMatches, applyCards, pagesToCardText, kindFromFileName, CARD_KINDS } from '../../core/team-text.js';
import { extractPdfText } from '../../core/pdf-text.js';

/** Read the chosen files (PDF or text) into card text. PDFs are read on the device; nothing is uploaded. */
async function readFiles(files) {
  const parts = [];
  const failed = [];
  for (const f of files) {
    try {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') parts.push(pagesToCardText(await extractPdfText(new Uint8Array(await f.arrayBuffer())), kindFromFileName(f.name)));
      else parts.push(await f.text());
    } catch (err) {
      failed.push({ name: f.name, code: String(err?.message || '') });
    }
  }
  return { text: parts.filter((x) => x.trim()).join('\n\n'), failed };
}

export function openTeamTextImport(session, onDone) {
  const area = h('textarea', { class: 'own-text__input', rows: 8, placeholder: t('roster.ownText.placeholder'), 'aria-label': t('roster.ownText.title') });
  const file = h('input', {
    type: 'file', accept: '.pdf,application/pdf,.txt,text/plain', multiple: true, class: 'visually-hidden',
    onChange: async (ev) => {
      const files = [...(ev.target.files || [])];
      if (!files.length) return;
      const { text, failed } = await readFiles(files);
      if (text) area.value = [area.value.trim(), text].filter(Boolean).join('\n\n');
      ev.target.value = '';
      for (const x of failed) toast(t(x.code === 'pdf-encrypted' ? 'roster.ownText.pdfEncrypted' : 'roster.ownText.pdfFailed', { name: x.name }), { tone: 'warn' });
      if (!failed.length) toast(t(text ? 'roster.ownText.filesRead' : 'roster.ownText.filesEmpty', { n: files.length }), { tone: text ? 'success' : 'warn' });
    },
  });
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
