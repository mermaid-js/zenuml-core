---
"@zenuml/core": patch
---

Participant editor: a participant keeps its element when an edit declares it, so clicking another participant right after an edit selects it without the old press-following workaround, which is removed. Visible change: after this change, a press on a participant that the host moves into a group before the press is released no longer selects it.
