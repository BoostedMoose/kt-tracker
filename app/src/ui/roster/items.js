// Generic editor for lists of { id, name, text, [cost] } items: abilities, unique actions, team/faction rules, ploys, equipment.
//
//   itemsEditor({ items, cost: 'ap'|'cp'|null, costLabel, addLabel, namePlaceholder, idBase,
//                 commit: (mutateList) => Promise, redraw: () => void })
// commit(fn) must apply fn to the live list inside a team draft (see session.commit).

import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { newItemId } from '../../core/roster.js';
import { confirmDialog } from '../components/dialog.js';
import { toast } from '../components/toast.js';
import { textField, numberField, textArea } from './fields.js';
import { rIconButton } from './icons.js';

export function itemsEditor({ items = [], cost = null, costLabel, addLabel, idBase = 'item', commit, redraw, showId = false }) {
  const list = h(
    'ol',
    { class: 'rf-items' },
    items.map((it, i) =>
      h(
        'li',
        { class: 'rf-item' },
        h(
          'div',
          { class: 'rf-item__head' },
          textField({ label: t('roster.item.name'), value: it.name, required: true, cls: 'rf-item__name', onCommit: (v) => commit((l) => (l[i].name = v)) }),
          cost && numberField({ label: costLabel, value: it[cost], min: 0, cls: 'rf-item__cost', onCommit: (v) => commit((l) => (l[i][cost] = v)) }),
        ),
        textArea({ label: t('roster.item.text'), value: it.text, rows: 3, onCommit: (v) => commit((l) => (l[i].text = v)) }),
        h(
          'div',
          { class: 'rf-item__foot' },
          showId ? h('code', { class: 'muted small' }, `*${it.id}`) : h('span'),
          h(
            'div',
            { class: 'rf-item__actions' },
            rIconButton('up', t('roster.action.moveUp'), async () => {
              await commit((l) => l.splice(i - 1, 0, ...l.splice(i, 1)));
              redraw();
            }, { disabled: i === 0 }),
            rIconButton('down', t('roster.action.moveDown'), async () => {
              await commit((l) => l.splice(i + 1, 0, ...l.splice(i, 1)));
              redraw();
            }, { disabled: i === items.length - 1 }),
            rIconButton('trash', t('roster.action.remove'), async () => {
              if (!(await confirmDialog({ message: t('roster.item.removeConfirm', { name: it.name || t('roster.item.unnamed') }), confirmLabel: t('common.remove'), danger: true }))) return;
              await commit((l) => l.splice(i, 1));
              toast(t('roster.item.removed'), { tone: 'success' });
              redraw();
            }, { danger: true }),
          ),
        ),
      ),
    ),
  );
  const add = h(
    'button',
    {
      class: 'btn btn--small',
      type: 'button',
      onClick: async () => {
        await commit((l) => l.push({ id: newItemId(l, `${idBase}-${l.length + 1}`), name: '', text: '', ...(cost ? { [cost]: null } : {}) }));
        redraw({ focusLast: true });
      },
    },
    icon('plus'),
    addLabel,
  );
  return h('div', { class: 'rf-items-wrap' }, items.length ? list : null, h('div', { class: 'btn-row' }, add));
}
