// Inline SVG icons for the combat assistant (static trusted markup, 24×24, currentColor).
const svg = (body) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" focusable="false">${body}</svg>`;

export const COMBAT_ICONS = {
  crit: svg('<path d="M12 2l2.4 6.2 6.6.4-5.1 4.2 1.7 6.4L12 15.6l-5.6 3.6 1.7-6.4L3 8.6l6.6-.4z" fill="currentColor" stroke="none"/>'),
  normal: svg('<path d="M5 12l5 5 9-10"/>'),
  fail: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  accurate: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
  cover: svg('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
  reroll: svg('<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  strike: svg('<path d="M4 20L18 6"/><path d="M14 4h6v6"/><path d="M7 13l4 4"/>'),
  block: svg('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12h6"/>'),
  shoot: svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>'),
  fight: svg('<path d="M4 4l11 11M20 4L9 15"/><path d="M6 18l-2 2M18 18l2 2M13 17l4-4M11 17l-4-4"/>'),
  discard: svg('<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>'),
  hot: svg('<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-3 2-4 2-6 2 1 3 3 3 5"/>'),
  step: svg('<path d="M4 12h16M14 6l6 6-6 6"/>'),
};
