---
"@zenuml/core": patch
---

Fix the arrow of a repeated `new X()`. The participant keeps one box, on its first creation, and every later `«create»` arrow now ends on the participant's lifeline or on the activation open there. The HTML view used to stop it half a box short, in empty space.
