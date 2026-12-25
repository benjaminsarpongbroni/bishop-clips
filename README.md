# Bishop Clips

Drop in a long video. Walk away with a week of captioned vertical clips.

It runs entirely in your browser. There is nothing to install, and your video never leaves your computer.

![Bishop Clips](share.jpg)

**Interviews:** choose *Interview* and each clip opens on the best line, then plays every question with a card and the strongest part of its answer. Reorder, trim, split or add parts in *Edit*.

## Put it online

1. Open this repository's **Settings**, then **Pages**.
2. Under *Branch*, choose `main` and `/ (root)`, then press **Save**.
3. A minute later your link appears at the top of that page. Send it to anyone.

Use Chrome or Edge on a computer.

## What does what

| File | Job |
| --- | --- |
| `app.js`, `style.css` | The screens |
| `pieces.js` | The chess set, carved in code |
| `engine/worker.js` | Speech to text (Whisper) and face finding (YuNet) |
| `engine/moments.js` | Picks the moments and writes the AI brief |
| `engine/faces.js`, `engine/render.js`, `engine/captions.js` | Follows the speaker, cuts the clip, draws the captions |
| `book.js` | The playbook: learns from the views you type in |
| `ai.js` | Optional automatic picks with your own AI key |
| `buffer.js`, `relay/worker.js` | Optional one-click scheduling through your own Buffer |
| `models/` | The speech and face models, in pieces small enough for GitHub |

No keys are stored in this repository. Each person's keys stay in their own browser.

Built with Whisper, ONNX Runtime Web, YuNet, Mediabunny and Three.js. Fonts: Archivo, Montserrat, Anton and Instrument Serif (Open Font License).
