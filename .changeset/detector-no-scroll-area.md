---
"@zenuml/core": patch
---

Stop the hidden `zenuml-intersection-detector` elements from adding scrollable space to the page. They were laid over the document at the height it had when the diagram was drawn, so a host that then scaled the diagram down kept an empty area below it, and even an unscaled page could scroll by up to 9px. They are now fixed to the frame. The participant header still follows the outer page's scroll, and it no longer stays behind after a fast scroll.
