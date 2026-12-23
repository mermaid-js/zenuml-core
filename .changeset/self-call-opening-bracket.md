---
"@zenuml/core": patch
---

Keep an opening bracket with the text after it when a self-call's label wraps. A line could end in `(`, with the first argument on the next line. A bracket and its content are split only when they are longer than a whole line.
