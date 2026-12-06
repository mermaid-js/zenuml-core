---
"@zenuml/core": patch
---

Participant editor: a participant keeps its element when an edit declares it, and the press-following code is replaced by a smaller check on release. While the participant editor is open, a press on a participant now selects it whenever the diagram moves it or gives it a new element before the release, for example when committing a long display name pushes it aside, or when the host replaces the code during the press and declares, reorders, or moves it into or out of a group. Before, a reorder during the press lost the click, and so did a long display name that pushed a declared participant aside. A press dragged off a participant that did not move still selects nothing, and a press on a participant that the host removes during the press selects nothing.
