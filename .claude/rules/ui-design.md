---
paths:
  - "app/src/ui/**"
  - "app/css/**"
  - "app/index.html"
---

# UI and design rules

- **Mobile first, one-handed, at the table.** Min tap target 44×44 px. Primary actions in the bottom third.
  Works at 320 px width. No hover-only affordances. Respect `prefers-reduced-motion`.
- **Click-through flow.** At any moment the screen answers "what happens now, who acts, what can they do".
  The current step is always visible (TP / phase / active player / AP left). Every rule shown in-context has a
  one-tap "Regel" sheet with the full paraphrase and its source and confidence badge.
- **Grimdark, modern, readable.** Dark near-black surfaces, bone-coloured text, brass accent, blood-red only for
  damage and danger. Condensed uppercase headings, chamfered corners, subtle texture. Contrast ≥ 4.5:1 for text.
  Player A and Player B keep consistent colours everywhere.
- **Offline and fast.** No external fonts, CDNs or network calls at runtime. System font stack. Inline SVG icons.
- **Undo everywhere.** Every state change goes through the store and can be undone. Destructive actions confirm.
- **Pass-the-phone secrecy.** Secret choices (Tac Op, Primary Op, equipment until reveal) use a hide/reveal screen.
- No rules logic in UI code. Call the engine. No hardcoded strings. Use `t('key')`.
