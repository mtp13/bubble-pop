"use strict";

// Bubble Pop: bubbles float up, each with an animal inside. Tap one to pop it
// and the animal says hello. Every tap does something, and there's no losing.
function initGame(scene) {
  const canvas = document.getElementById("game");
  const hud = document.getElementById("count");
  const overlay = document.getElementById("overlay");
  const startBtn = document.getElementById("start-btn");
  const muteBtn = document.getElementById("mute-btn");
  const voiceBtn = document.getElementById("voice-btn");

  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  const store = {
    get(key, fallback) {
      try {
        return localStorage.getItem(key) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, String(value));
      } catch {
        // storage blocked
      }
    },
  };

  const COLORS = [
    "#f87171",
    "#fb923c",
    "#facc15",
    "#4ade80",
    "#38bdf8",
    "#a78bfa",
    "#f472b6",
  ];
  // C major pentatonic: any two notes sound nice together.
  const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];

  // ---------- sound and speech ----------
  let audio = null;
  let muted = store.get("bubble-pop-muted", "0") === "1";
  let talking = store.get("bubble-pop-voice", "1") === "1";

  function tone(freq, duration = 0.35, type = "sine", volume = 0.15) {
    if (muted) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume();
      const t = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + duration);
    } catch {
      // no audio
    }
  }

  function popSound() {
    if (muted) return;
    tone(rand(700, 900), 0.08, "triangle", 0.2);
    setTimeout(() => tone(pick(NOTES), 0.4), 40);
  }

  let lastSpoken = 0;
  let utterance = null;
  let speechReady = false;
  function say(text) {
    if (muted || !talking || !("speechSynthesis" in window)) return;
    const now = performance.now();
    if (now - lastSpoken < 700) return; // don't pile up words on fast taps
    lastSpoken = now;
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
      }
      // iOS can leave the queue paused after an interruption (a call, the
      // screen locking), which silently swallows everything after it.
      speechSynthesis.resume();
      // Keep a reference: Safari can drop an utterance that gets
      // garbage-collected before it finishes.
      utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      utterance.pitch = 1.3;
      speechSynthesis.speak(utterance);
    } catch {
      // no speech
    }
  }

  function updateButtons() {
    muteBtn.textContent = muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    voiceBtn.textContent = talking ? "🗣️" : "🤐";
    voiceBtn.setAttribute(
      "aria-label",
      talking ? "Turn off talking" : "Turn on talking",
    );
  }

  function stopTalking() {
    try {
      speechSynthesis.cancel();
    } catch {
      // no speech
    }
  }
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    store.set("bubble-pop-muted", muted ? "1" : "0");
    updateButtons();
    if (muted) stopTalking();
    else tone(660, 0.15); // confirm straight away, mid-game too
  });
  voiceBtn.addEventListener("click", () => {
    talking = !talking;
    store.set("bubble-pop-voice", talking ? "1" : "0");
    if (talking && muted) {
      // Talking is a sound, so turning it on turns the sound back on too.
      muted = false;
      store.set("bubble-pop-muted", "0");
    }
    updateButtons();
    if (!talking) {
      stopTalking();
      return;
    }
    // Speak right away, from this tap. That confirms it works, and on an
    // iPhone it is what allows the game to talk again mid-game.
    lastSpoken = 0;
    say("Talking is on!");
  });

  // ---------- world ----------
  let width = 0;
  let height = 0;
  let bubbles = [];
  let popped = 0;
  let spawnTimer = 0;
  let playing = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function resize() {
    const oldWidth = width;
    const oldHeight = height;
    width = window.innerWidth;
    height = window.innerHeight;
    for (const b of bubbles) {
      b.x *= width / oldWidth;
      b.y *= height / oldHeight;
    }
    scene.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
  }
  window.addEventListener("resize", resize);

  const baseRadius = () => Math.max(42, Math.min(width, height) * 0.11);

  function spawnBubble(y = height + 80) {
    const r = baseRadius() * rand(0.85, 1.2);
    bubbles.push({
      x: rand(r, width - r),
      y,
      r,
      vy: rand(35, 60),
      wobble: rand(0, TAU),
      color: pick(COLORS),
      name: pick(scene.names),
    });
  }

  function popBubble(b, x, y) {
    bubbles.splice(bubbles.indexOf(b), 1);
    popped++;
    hud.textContent = `🫧 ${popped}`;
    popSound();
    scene.pop(b, x, y, reducedMotion.matches);
    if (popped % 25 === 0) celebrate();
    else say(b.name);
  }

  function celebrate() {
    lastSpoken = 0;
    say("Hooray!");
    [0, 1, 2, 3, 4].forEach((i) =>
      setTimeout(() => tone(NOTES[i + 2], 0.5), i * 120),
    );
    scene.celebrate(reducedMotion.matches);
  }

  function tapEmpty(x, y) {
    tone(pick(NOTES) / 2, 0.3, "sine", 0.08);
    scene.sparkle(x, y, reducedMotion.matches);
  }

  canvas.addEventListener("pointerdown", (ev) => {
    if (!playing) return;
    ev.preventDefault();
    const x = ev.clientX;
    const y = ev.clientY;
    // Be generous: small fingers miss, so the hit area is bigger than the bubble.
    let best = null;
    let bestD = Infinity;
    for (const b of bubbles) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < b.r * 1.3 && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    if (best) popBubble(best, x, y);
    else tapEmpty(x, y);
  });
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());

  startBtn.addEventListener("click", () => {
    overlay.hidden = true;
    playing = true;
    guardHistory();
    tone(NOTES[0], 0.2);
    say("Pop the bubbles!");
  });

  // ---------- loop ----------
  function update(dt) {
    spawnTimer -= dt;
    const target = Math.max(
      4,
      Math.min(9, Math.floor((width * height) / 70000)),
    );
    if (spawnTimer <= 0 && bubbles.length < target) {
      spawnBubble();
      spawnTimer = rand(0.5, 1.2);
    }
    for (const b of bubbles) {
      b.y -= b.vy * dt;
      b.wobble += dt * 1.5;
      b.x += Math.sin(b.wobble) * 20 * dt;
    }
    // Bubbles that float away come back from the bottom.
    bubbles = bubbles.filter((b) => b.y > -b.r * 2);
  }

  let last = performance.now();
  function frame(now) {
    const elapsed = (now - last) / 1000;
    const dt = Math.min(0.05, elapsed);
    last = now;
    update(dt);
    scene.render(bubbles, elapsed, dt, reducedMotion.matches);
    requestAnimationFrame(frame);
  }

  resize();
  updateButtons();
  // Fill the screen with a few bubbles straight away.
  for (let i = 0; i < 5; i++) spawnBubble(rand(height * 0.3, height));
  startBtn.textContent = "Play";
  for (const button of [startBtn, muteBtn, voiceBtn]) button.disabled = false;
  startBtn.focus({ preventScroll: true });
  requestAnimationFrame(frame);

  // ---------- touch-screen kid-proofing ----------
  // Little hands tap fast and start swipes at the very edge of the screen. On
  // an iPhone that zooms the page, or swipes back through history mid-game.
  // style.css also sets `touch-action: manipulation` to stop double-tap zoom.
  let lastTouchEnd = 0;
  document.addEventListener(
    "touchend",
    (ev) => {
      // A second tap within 350 ms is a double tap: don't let it zoom. Links
      // and buttons are left alone so they still click.
      const onControl = ev.target.closest?.("a, button");
      if (ev.timeStamp - lastTouchEnd < 350 && !onControl) ev.preventDefault();
      lastTouchEnd = ev.timeStamp;
    },
    { passive: false },
  );
  // Safari's pinch zoom.
  document.addEventListener("gesturestart", (ev) => ev.preventDefault());
  document.addEventListener(
    "touchstart",
    (ev) => {
      const onControl = ev.target.closest?.("a, button, .overlay");
      if (ev.touches.length > 1 || !onControl) ev.preventDefault();
    },
    { passive: false },
  );

  // Once a game starts, a back swipe that still gets through lands back on the
  // game instead of leaving it. The ← link still leaves.
  let guardingHistory = false;
  function guardHistory() {
    if (guardingHistory) return;
    guardingHistory = true;
    try {
      history.pushState({ inGame: true }, "");
      window.addEventListener("popstate", () =>
        history.pushState({ inGame: true }, ""),
      );
    } catch {
      // history unavailable
    }
  }

  // iPhones only let sound start from a finished tap (touchend or click), not
  // from pointerdown, so wake the audio on every finished tap and key press.
  function wakeAudio() {
    if (muted) return;
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== "running") audio.resume();
    } catch {
      // no audio
    }
    // Speech has the same rule: the first words must come from a finished tap.
    if (!speechReady && "speechSynthesis" in window) {
      speechReady = true;
      try {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        speechSynthesis.speak(u);
      } catch {
        // no speech
      }
    }
  }
  for (const type of ["touchend", "click", "keydown"]) {
    document.addEventListener(type, wakeAudio, true);
  }
}

import("./scene/scene.js")
  .then(({ createScene }) => createScene(document.getElementById("game")))
  .then(initGame)
  .catch((err) => {
    console.error("Bubble Pop could not start:", err);
    document.getElementById("tagline").textContent =
      "The 3D graphics could not start. Try reloading the page.";
    document.getElementById("start-btn").textContent = "Unavailable";
  });

// Offline play. Browsers without service workers (or a blocked one) just play online.
navigator.serviceWorker?.register("sw.js").catch(() => {});
