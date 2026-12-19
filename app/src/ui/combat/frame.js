// Assistant container: a full-height bottom sheet with a sticky header (step progress, who acts, tools), a scrolling
// body and a footer for the primary actions (bottom third, one-handed). Closing (×, back gesture, Escape, backdrop)
// cancels; once there is progress, the player confirms the cancel first and the assistant reopens otherwise.

import { h, icon } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { getData } from '../../core/data-service.js';
import { openSheet } from '../components/sheet.js';
import { confirmDialog } from '../components/dialog.js';
import { ruleButton, linkTerms, diagramButton } from '../rule-view.js';
import { cIcon, md, whoBanner } from './widgets.js';
import { helpTips } from '../game/parts.js';

/**
 * @param {{ title: string, iconName: string, render: (api) => { head?, body: any[], pad?, foot: any[], key: string }, hasProgress: () => boolean }} o
 * @returns {Promise<any>} resolves with api.finish(value) or null on cancel
 */
export function openAssistant({ title, iconName, render, hasProgress, onDispose }) {
  return new Promise((resolve) => {
    const head = h('div', { class: 'cbt-head' });
    const body = h('div', { class: 'cbt-body' });
    const root = h('div', { class: 'cbt' }, head, body);
    const foot = h('div', { class: 'cbt-foot' });
    let sheet = null;
    let finished = false;
    let lastKey = null;
    let disposers = [];

    const dispose = () => {
      for (const d of disposers.splice(0)) d();
    };

    const api = {
      rerender() {
        if (finished) return;
        dispose();
        const view = render(api);
        head.replaceChildren(...[].concat(view.head || []).filter(Boolean));
        body.replaceChildren(...[].concat(view.body || []).flat(Infinity).filter(Boolean));
        // pad (dice keypad) sits right above the primary actions: bottom third, one-handed
        foot.replaceChildren(...[].concat(view.pad || [], view.foot || []).flat(Infinity).filter(Boolean));
        foot.hidden = !foot.childElementCount;
        if (view.key !== lastKey && sheet) {
          sheet.body.scrollTop = 0;
          lastKey = view.key;
        }
      },
      /** Register a cleanup that runs before the next render (e.g. key listeners). */
      onRerender(fn) {
        disposers.push(fn);
      },
      finish(value) {
        if (finished) return;
        finished = true;
        dispose();
        onDispose?.();
        sheet?.close();
        resolve(value);
      },
      cancel() {
        sheet?.close();
      },
    };

    async function onClosed() {
      if (finished) return;
      dispose();
      if (!hasProgress()) {
        finished = true;
        onDispose?.();
        resolve(null);
        return;
      }
      const yes = await confirmDialog({ title: t('combat.cancelTitle'), message: t('combat.cancelMsg'), confirmLabel: t('combat.cancelConfirm'), cancelLabel: t('combat.cancelKeep'), danger: true });
      if (yes) {
        finished = true;
        onDispose?.();
        resolve(null);
      } else mount();
    }

    function mount() {
      lastKey = null;
      sheet = openSheet({ title: h('span', { class: 'cbt-title' }, cIcon(iconName), title), className: 'sheet--combat', content: root, footer: foot, onClose: onClosed });
      api.rerender();
    }
    mount();
  });
}

/** Step ids of a core procedure (from the pack), e.g. 'shoot' → ['select-weapon', …]. */
export function procedureSteps(procId, fallback) {
  const r = getData()?.catalog?.resolve(`core/procedures:${procId}`, 'core');
  const steps = r?.entity?.steps?.map((s) => s.id);
  return steps?.length ? steps : fallback;
}

/**
 * Header: step progress (n/N + name), the rule text of the current step (expandable), Regel button for the whole
 * procedure, who acts, and tools (step back, dice mode).
 * steps: [{ id, label, text? }], current: id, sub: label of the sub-step or null,
 * help: newcomer tips of the step ({ now, watch } refs from game/help.js; hidden when the newcomer mode is off)
 */
export function renderHead({ procRef, steps, current, sub, who, tools, help }) {
  const idx = Math.max(0, steps.findIndex((s) => s.id === current));
  const step = steps[idx];
  const bar = h(
    'ol',
    { class: 'cbt-progress', 'aria-hidden': 'true' },
    steps.map((s, i) => h('li', { class: { 'is-done': i < idx, 'is-active': i === idx } })),
  );
  // Sticky part: what happens now (step) and who acts. The rest scrolls with the body.
  const head = [
    h(
      'div',
      { class: 'cbt-step' },
      h(
        'div',
        { class: 'cbt-step__row' },
        h(
          'div',
          { class: 'cbt-step__titles' },
          h('span', { class: 'cbt-step__num' }, t('combat.stepOf', { n: idx + 1, total: steps.length }), sub ? h('span', { class: 'cbt-step__sub' }, ` · ${sub}`) : null),
          h('h3', { class: 'cbt-step__name', 'aria-live': 'polite' }, step?.label || ''),
        ),
        procRef && h('div', { class: 'cbt-step__help' }, diagramButton(procRef), ruleButton(procRef)),
      ),
      bar,
    ),
    who ? (who instanceof Node ? who : whoBanner(who)) : null,
  ];
  const top = [
    tools ? h('div', { class: 'cbt-tools' }, tools) : null,
    help ? helpTips(help) : null,
    step?.text ? h('details', { class: 'cbt-step__rule' }, h('summary', {}, icon('book'), t('combat.stepRule')), linkTerms(md(step.text))) : null,
  ];
  return { head, top };
}

/** Standard tools: step back (local undo) and dice-mode switch for this combat. */
export function renderTools({ canUndo, onUndo, diceMode, onDiceMode }) {
  return [
    h('button', { class: 'btn btn--small btn--ghost', type: 'button', disabled: !canUndo, onClick: onUndo }, icon('undo'), t('combat.undo')),
    h(
      'div',
      { class: 'cbt-mode', role: 'group', 'aria-label': t('combat.diceMode') },
      ['physical', 'virtual'].map((m) =>
        h('button', { class: ['cbt-mode__btn', { 'is-on': diceMode === m }], type: 'button', 'aria-pressed': diceMode === m ? 'true' : 'false', onClick: () => onDiceMode(m) }, i18n.t(`settings.diceMode.${m}`)),
      ),
    ),
  ];
}
