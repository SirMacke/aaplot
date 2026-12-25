---
"aaplot": patch
---

The dashboard says why it shows old data.

- **Footer.** Old data used to read `offline — cached data` whatever the cause. The footer now names it: `saved API key rejected (401)`, `AA_API_KEY rejected (401)`, `API response changed, aaplot may need an update`, `cannot reach the API`, `daily quota used up`, or `offline` for `--offline`. A cause you have to act on is yellow instead of dimmed. On the Media tab the footer also covers the arena on screen, and it says when the cache could not be saved.
- **Key screen.** When the key the API rejected is the one in `AA_API_KEY`, the key screen says so and tells you to fix or unset the variable: a key pasted there would be replaced by `AA_API_KEY` at the next start.
