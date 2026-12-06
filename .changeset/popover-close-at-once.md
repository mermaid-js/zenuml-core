---
"@zenuml/core": patch
---

Popovers in the editing chrome now close at once. The participant editor, its type and colour pickers, the message menu and the gap insert menu used to shrink and fade out over 120 ms when they closed; they now disappear as soon as they close, and the diagram mask under the participant editor goes away at the same moment. Opening is unchanged: they still fade and scale in over 200 ms, and not at all under reduced motion.
