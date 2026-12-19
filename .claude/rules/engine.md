---
paths:
  - "app/src/engine/**"
  - "tests/**"
---

# Engine rules

- Pure functions over plain JSON state: `(state, action) -> newState`. No DOM, no `window`, no `Date.now()` or
  `Math.random()` inside engine logic. Inject an RNG/clock so tests are deterministic.
- State must stay JSON-serializable: saves, undo history and pass-the-phone all depend on it.
- Every player decision the rules allow is an explicit input (e.g. which success to discard for Obscured,
  strike vs block, re-roll target). The engine may *suggest* an optimal choice but never auto-applies it unless
  the rules make it automatic.
- Encode rules from pack data where feasible (AP costs, weapon rule parameters); hardcode only core procedures.
  Reference the rule id (e.g. `core/weaponRules:lethal`) in code comments where a rule is implemented.
- Tests: one `describe` per procedure. Cover the edge cases the rules call out: crits vs normals, Lethal +
  Rending/Severe/Punishing interactions, Devastating, Piercing (Crits), cover + Obscured, injured, APL caps, ties.
  When a test encodes a rules interpretation, cite the source in a comment.
