# AGENTS.md

Guidance for AI coding agents (Claude Code, Gemini CLI, Codex, etc.) working in
this repo. `CLAUDE.md` and `GEMINI.md` just import this file, so edit this one.

## Project

Bubble Pop, a game for ages 1 to 4: tap the floating bubbles to free the animals
inside. There's no way to lose. It is served at
`https://mike.pullen.dev/bubble-pop/` by the `mtp13/mike.pullen.dev` hub, which
proxies `/bubble-pop/…` to this repo's Vercel project.

The game is drawn in real-time 3D: soap bubbles drift over a sunny meadow, each
with a 3D animal inside. Popping one plays a pentatonic note, says the animal's
name with the browser's speech synthesis and lets the animal tumble out. Every
25 pops there's a celebration. The mood is bright and gentle: no sudden flashes
and nothing scary.

- **There must never be a build step.** The browser loads `game.js` directly as
  a classic `<script>`, and `game.js` imports the ES modules in `scene/`.
  Runtime libraries are fine when they are self-hosted in `vendor/`.
- Every asset path is **relative** (`style.css`, `fonts/…`, `favicon.png`) so
  the game works both on its own Vercel domain and under `/bubble-pop/` on the
  hub. Never use root-absolute paths like `/style.css`.
- The page loads nothing from third parties. The tests fail on any `http(s)://`
  URL in a `<link>` or `<script>`.

## Commands

```sh
npm test               # node --test tests/*.test.js
npm run format         # prettier --write .
npm run lint           # npm run format:check && npm run lint:html
node --check game.js   # syntax check (CI runs this and sw.js too)
python3 -m http.server 4321
```

CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run lint`, the syntax check
and `npm test` on Node 22 for pull requests and pushes to `master`. Dependabot
opens monthly grouped PRs for the npm dev dependencies and GitHub Actions.

## Layout

| File                                                 | Purpose                                                                                 |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `index.html`                                         | Markup                                                                                  |
| `style.css`                                          | Styles, including the `@font-face` rules                                                |
| `game.js`                                            | Game rules, input, sound, speech and the pop counter                                    |
| `scene/`                                             | three.js renderer (see "How `scene/` works")                                            |
| `sw.js`                                              | Service worker for offline play (see "Offline")                                         |
| `icons/`                                             | 192 and 512 PNG icons, plus a maskable one, for Android installs                        |
| `vendor/`                                            | Self-hosted three.js (one minified ES module) and its MIT license                       |
| `fonts/`                                             | Self-hosted Roboto Mono (woff2) and its `OFL.txt` license                               |
| `favicon.svg`, `favicon.png`, `apple-touch-icon.png` | The game's own icon: SVG, a 48×48 PNG fallback, and an opaque 180×180 iOS icon          |
| `vercel.json`, `.vercelignore`                       | CSP and cache headers, deploy rule, and deploy exclusion list                           |
| `tests/vercel.test.js`                               | Guards the branch-deployment rule (only `master` deploys)                               |
| `manifest.webmanifest`                               | Home-screen manifest: opens full screen (`display: standalone`)                         |
| `tests/site.test.js`                                 | Checks assets, relative paths, scene imports, the CSP, no inline code, and the manifest |

## How `scene/` works

`game.js` owns the bubbles (position and radius in CSS pixels) and passes them
to `scene.render()` each frame. It reports events with `scene.pop()`,
`sparkle()` and `celebrate()`. The scene never changes game state, but its
`names` list is where `game.js` gets the animals from.

| File                         | Purpose                                                           |
| ---------------------------- | ----------------------------------------------------------------- |
| `scene.js`                   | Entry: camera, sizes, quality control, celebration                |
| `animals.js`                 | The 24 animals: shapes, colors, face, fur and how each one leaves |
| `sculpt.js`                  | Turns a list of rounded shapes into one smooth mesh               |
| `critters.js`                | Fur and glossy materials, and the pose (limbs, head, blink)       |
| `cast.js`                    | What the animals do in a bubble and after it pops                 |
| `bubbles.js`                 | Soap film: rainbow colors, reflections, wobble, tearing open      |
| `effects.js`                 | Droplets, stars, hearts, mist, shadows and petals                 |
| `letters.js`                 | The balloon letters that spell "Hooray!"                          |
| `sky.js`, `meadow.js`        | Clouds, sunbeams and rainbow; hills, trees, grass and flowers     |
| `environment.js`, `light.js` | The surroundings that bubbles reflect, and the shared sunlight    |
| `post.js`, `passes.js`       | Bloom, tone mapping and grain; full-screen pass helpers           |
| `random.js`                  | Random helpers                                                    |

- One world unit at `z = 0` is one CSS pixel. Each bubble gets its own depth
  layer so bubbles never cut through each other, and is scaled so that it still
  covers exactly the circle that `game.js` tests taps against.
- Everything is generated at load. There are no image files.
- To add an animal, add an entry to `animals.js`. Check it from the front and
  the back, in a bubble and in the grass: a toddler has to recognise it.
- In shaders, clamp anything passed to `pow()`, and never call `smoothstep()`
  with its first edge above the second. Both are undefined and can differ
  between desktop and Apple GPUs.
- `watchSpeed()` lowers the resolution (and below 0.7 turns off antialiasing) on
  slow devices and puts it back if that didn't help, as with the 30 fps cap in
  iOS Low Power Mode.
- Safari can drop the WebGL context while the game is in the background. The
  `webglcontextrestored` handler rebuilds the generated textures.
- `prefers-reduced-motion: reduce` stops the somersaults, spins and bouncing
  letters, calms the swaying, and cuts down particles.

To update three.js, run this in an empty folder and copy the result over
`vendor/three.module.min.js` (currently 0.188.0):

```sh
npm pack three@<version> && tar xzf three-*.tgz
npx esbuild package/build/three.module.js --bundle --minify --format=esm \
  --legal-comments=inline --outfile=three.module.min.js
```

## Phones and tablets

Young kids play this on iPhones, so `game.js` and `style.css` guard against what
little hands do by accident. Keep these when you change the game:

- **Zoom:** `html { touch-action: manipulation }` stops double-tap zoom, a
  `touchend` handler blocks a second tap within 350 ms (except on links and
  buttons), and `gesturestart` is cancelled to stop Safari's pinch zoom.
  `overscroll-behavior: none` stops pull-to-refresh.
- **Pinches and back swipes:** every `touchstart` outside the links, buttons and
  title card is cancelled, and so is any second finger. Cancelling
  `gesturestart` alone doesn't reliably stop Safari's pinch to the tab overview,
  and a touch at the edge is how its back/forward swipe starts. Once a game
  starts, `guardHistory()` pushes a history entry and re-pushes it on
  `popstate`, so a back swipe that gets through lands back on the game. The ←
  link still leaves.
- **Leaving the app:** no web page can block iOS's own swipe up from the bottom
  (Home and the app switcher). Only Guided Access (Settings > Accessibility)
  does.
- **Sound:** iOS only lets audio start from a finished tap (`touchend`/`click`),
  not `pointerdown`, so `wakeAudio()` resumes the `AudioContext` on every
  finished tap and key press.
- **Speech:** `wakeAudio()` also speaks one silent utterance on the first
  finished tap, which iOS requires before any speech. Turning talking on speaks
  "Talking is on!" from that tap (and unmutes if needed), so it works mid-game.
  `say()` only cancels a busy queue, calls `speechSynthesis.resume()` (iOS can
  leave it paused after an interruption) and keeps a reference to the utterance
  so Safari doesn't drop it.
- **Home screen:** `manifest.webmanifest` (`display: standalone`) and the
  `apple-mobile-web-app-capable` meta let the game be added to the Home Screen,
  where it opens full screen with no browser back swipe or tab overview.

## Offline (`sw.js`)

The game installs as a PWA and plays with no connection. `game.js` registers
`sw.js`, which caches every file in its `FILES` list and then answers requests
network first, so deploys still show up straight away.

- Add every new runtime file to `FILES`; `tests/site.test.js` checks the list.
  The install icons in `icons/` stay out: the game doesn't need them to play.
- Install fetches with `no-cache`, so files the page has just loaded are
  revalidated instead of downloaded again.
- The hub's games share one origin and one CacheStorage, so only touch caches
  whose name starts with `bubble-pop-`.
- Bump the cache number when files are removed or renamed.

## Headers (`vercel.json`)

`/(.*)` gets a strict CSP (`'self'` only, no `'unsafe-inline'`, and
`connect-src 'self'` only so `sw.js` can fetch the game's own files), `nosniff`,
`Referrer-Policy` and `Permissions-Policy`. Because of the CSP, never add an
inline `<script>`, `<style>` or `style=""` attribute (setting `element.style`
from `game.js` is fine). `/`, `index.html`, `game.js`, `sw.js`,
`manifest.webmanifest`, `style.css`, `scene/` and `vendor/` are sent with
`Cache-Control: public, max-age=0, must-revalidate` so updates show up straight
away.

Only `master` deploys (`git.deploymentEnabled`: keep `"**": false` and
`"master": true`), because the Vercel Hobby plan caps deployments at 100/day.
Test on localhost instead.

## Git & GitHub

- `master` is the default branch. Work on a feature branch (`feat/…`, `fix/…`,
  `chore/…`), run `npm run format`, `npm run lint` and `npm test`, then open a
  pull request against `master`. Never push to `master` directly.
- Push once per unit of work: every push to `master` is a Vercel deployment.
