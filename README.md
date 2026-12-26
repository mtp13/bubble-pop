# Bubble Pop

Tap the floating soap bubbles to free the animals inside. There's no way to
lose. Made for ages 1 to 4.

**[Play it → mike.pullen.dev/bubble-pop/](https://mike.pullen.dev/bubble-pop/)**

## How to play

Tap or click a bubble. Tapping empty sky makes sparkles. The corner buttons turn
talking and sound off.

Add it to the Home Screen (or install it from the browser menu) to play full
screen. After one visit it also works offline.

## Development

There's no build step. Serve the folder over HTTP:

```sh
python3 -m http.server 4321
```

Then open <http://localhost:4321/>.

| Command          | What it does                                   |
| ---------------- | ---------------------------------------------- |
| `npm ci`         | Install the dev tooling (once)                 |
| `npm test`       | Run the tests with Node's built-in test runner |
| `npm run lint`   | Check formatting (Prettier) and HTML validity  |
| `npm run format` | Format the code with Prettier                  |

## Tech

Plain HTML, CSS and JavaScript with no framework and no build step. The graphics
are real-time 3D, drawn with a self-hosted copy of
[three.js](https://threejs.org/). Deployed to [Vercel](https://vercel.com) with
a strict Content-Security-Policy in `vercel.json`, and served on
[mike.pullen.dev](https://mike.pullen.dev) through that site's proxy rewrites.
Roboto Mono is self-hosted in `fonts/` (SIL OFL 1.1, see `fonts/OFL.txt`).
