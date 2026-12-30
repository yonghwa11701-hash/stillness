# Stillness

A quiet guided practice with spoken cues, slow breathing and optional headphone tones. Sessions last 5 to 40 minutes. It works offline and has no account or tracking. Your settings stay on your device. GitHub hosts the page and [logs visitors' IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) for security.

**Open it:** https://yonghwa11701-hash.github.io/stillness/

On iPhone, open the link in Safari, tap Share, then Add to Home Screen.

## Limits
- It is not a treatment for ADHD, anxiety or depression.
- Evidence for headphone tones is mixed. In [one large home study](https://doi.org/10.1038/s41598-023-38313-4) they made reasoning worse, so use this before or after studying, not during.
- The words are inspired by the teachings of M. R. Bawa Muhaiyaddeen. They are not quotations from him, and still need checking by someone who knows his practice.
- Playback with the screen locked has not been confirmed on a physical phone.

## Development
`node build.js` packs everything into `index.html`. `node test.js` checks timing and sound (needs ffmpeg). `browser-test.js` checks the page in Chrome or WebKit (needs Playwright). `make_voice.py` records the voice with the open Kokoro-82M model.
