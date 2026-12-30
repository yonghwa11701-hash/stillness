# Stillness

A quiet guided practice with spoken cues, slow breathing and optional headphone tones. Sessions last 5 to 40 minutes. It works offline, has no account and sends nothing anywhere.

**Open it:** https://yonghwa11701-hash.github.io/stillness/

On iPhone, open the link in Safari, tap Share, then Add to Home Screen.

## Limits
- It is not a treatment for ADHD, anxiety or depression.
- Evidence for headphone tones is mixed. In [one large home study](https://doi.org/10.1038/s41598-023-38313-4) they made reasoning worse, so use this before or after studying, not during.
- The words are inspired by the teachings of M. R. Bawa Muhaiyaddeen. They are not quotations from him, and nobody who teaches his practice has checked them yet.
- Playback with the screen locked has not been confirmed on a physical phone.

## Development
`node build.js` packs everything into `index.html`. `node test.js` checks timing and sound (needs ffmpeg). `browser-test.js` checks the page in Chrome or WebKit (needs Playwright). `make_voice.py` records the voice with the open Kokoro-82M model.
