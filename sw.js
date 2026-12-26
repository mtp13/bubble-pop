"use strict";

// Offline play. Network first, so a new deploy shows up on the next online
// launch; the cache only answers when the network can't. Every URL is relative
// to this file, so it works on its own domain and under /bubble-pop/.

// The hub's games share one origin, and so one CacheStorage: only ever touch
// caches that start with PREFIX. Bump the number to drop files no longer used.
const PREFIX = "bubble-pop-";
const CACHE = `${PREFIX}v1`;

// Everything the game needs to start with no connection.
const FILES = [
  "./",
  "style.css",
  "game.js",
  "scene/animals.js",
  "scene/bubbles.js",
  "scene/cast.js",
  "scene/critters.js",
  "scene/effects.js",
  "scene/environment.js",
  "scene/letters.js",
  "scene/light.js",
  "scene/meadow.js",
  "scene/passes.js",
  "scene/post.js",
  "scene/random.js",
  "scene/scene.js",
  "scene/sculpt.js",
  "scene/sky.js",
  "vendor/three.module.min.js",
  "fonts/roboto-mono-latin-700-normal.woff2",
  "manifest.webmanifest",
  "favicon.svg",
  "favicon.png",
  "apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          FILES.map((file) => new Request(file, { cache: "reload" })),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function respond(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  let response;
  try {
    response = await fetch(request, { cache: "no-cache" });
    if (response.status === 200) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    if (response.status < 500) return response;
  } catch {
    // offline
  }
  const cached = await cache.match(request, {
    ignoreSearch: request.mode === "navigate",
  });
  return cached ?? response ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  if (method === "GET" && url.startsWith(self.registration.scope)) {
    event.respondWith(respond(event));
  }
});
