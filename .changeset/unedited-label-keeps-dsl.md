---
"@zenuml/core": patch
---

Leave the DSL as it is when a label is opened and left without an edit. Opening an async message, an async return or the title and leaving it by a click elsewhere, Enter or Tab removed the space after the colon, merged repeated spaces, and called `onContentChange`. An edit now replaces the label only: the spaces around it stay, and renaming the assignee of `b = new B()` no longer rewrites the type.
