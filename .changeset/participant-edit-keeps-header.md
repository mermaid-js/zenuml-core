---
"@zenuml/core": patch
---

Editing a participant in the diagram no longer rewrites the rest of the header. Styling or naming a participant that has no declaration yet, or inserting a new participant, used to rebuild every declaration line and drop `group` blocks, comments, blank lines and widths. Now only the needed declaration lines are added and every other header line stays as written. A participant declared inside a group is now edited in place inside its group. A participant declared more than once at the top level is shown and edited from its first declaration, the one the diagram draws, so a colour or icon chosen in the panel now appears on the diagram.
