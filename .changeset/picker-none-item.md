---
"@zenuml/core": patch
---

Clear a participant's icon or colour from its picker. The type picker now starts with a "No icon" item and the colour picker with a "No colour" item; choosing one removes the icon or colour and writes the same code the old clear button did. The red × that appeared beside a filled icon or colour slot on hover or keyboard focus is gone, and the slot stays one plain button. Delete or Backspace on a focused filled slot still clears it. Choosing the none item on an empty slot only closes the picker.
