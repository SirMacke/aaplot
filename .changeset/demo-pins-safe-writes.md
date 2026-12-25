---
"aaplot": patch
---

Keep your pins, presets and key safe.

- **Demo mode.** `aaplot --demo` no longer loads or changes your saved pins and presets. Pressing `C` in the demo used to clear your real pins. Pins and presets made in the demo last until you close it.
- **Safe writes.** Pins, presets and the API key are written to a temporary file that then replaces the old one, so a run that is killed halfway no longer leaves an empty file. On Linux and macOS the key file is private (`0600`) from the moment it is created.
- **Failed saves.** When pins or presets cannot be saved, the app shows the error and goes on. It used to end.
