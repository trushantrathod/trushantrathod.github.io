"use strict";

(() => {
  const root = document.documentElement;
  const find = (selector, scope = document) => scope.querySelector(selector);
  const list = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const deviceTheme = matchMedia("(prefers-color-scheme: light)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover:hover) and (pointer:fine)");
  const events = new EventTarget();
  const moving = () => root.dataset.motion !== "off" && !document.hidden;
  const formatCount = new Intl.NumberFormat("en-US");
  const visibleElements = new Set();

  function persist(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Storage is optional when the portfolio runs from an extracted ZIP.
    }
  }

  // All effects are short, local samples. Unlock playback only in response
  // to a user gesture, including the first keyboard activation on mobile.
  function setupSounds() {
    const toggle = find(".sound-switch");
    const bank = window.arcadeSamples;
    if (!bank) {
      toggle.hidden = true;
      return () => {};
    }
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    const playing = new Set();
    const buffers = new Map();
    let enabled = true;
    let context;
    let master;
    let generation = 0;
    try {
      enabled = localStorage.getItem("orbit-sound") !== "off";
    } catch {
      // Storage can be restricted in an extracted ZIP or a private tab.
    }

    function paintToggle() {
      toggle.setAttribute("aria-pressed", String(enabled));
      toggle.title = enabled ? "Mute game sounds" : "Enable game sounds";
    }

    function unlock() {
      if (!enabled || !AudioEngine || document.hidden) return;
      try {
        if (!context) {
          context = new AudioEngine({ latencyHint: "interactive" });
          master = context.createGain();
          master.gain.value = 0.65;
          master.connect(context.destination);
        }
        if (context.state !== "running") context.resume().catch(() => {});
      } catch {
        // On devices without Web Audio the native media player is sufficient.
        context = null;
      }
    }

    function bufferFor(name) {
      if (!buffers.has(name)) {
        const bytes = Uint8Array.from(atob(bank[name]), (letter) => letter.charCodeAt(0));
        buffers.set(name, context.decodeAudioData(bytes.buffer));
      }
      return buffers.get(name);
    }

    function silence() {
      // Also cancel any pending decodes and scheduled secondary impacts.
      generation++;
      for (const sound of playing) sound.stop();
      playing.clear();
    }

    function nativeCue(name, level, rate) {
      const player = new Audio("data:audio/mpeg;base64," + bank[name]);
      player.volume = level * 0.65;
      player.playbackRate = rate;
      const handle = { stop: () => player.pause() };
      const remove = () => playing.delete(handle);
      player.onended = player.onerror = remove;
      playing.add(handle);
      player.play()?.catch(remove);
    }

    function cue(name, level = 1, rate = 1, delay = 0) {
      if (!enabled || document.hidden || !bank[name]) return;
      const token = generation;
      const allowed = () => enabled && !document.hidden && token === generation;
      if (!context || context.state !== "running") unlock();
      if (!context) {
        if (!delay) nativeCue(name, level, rate);
        else
          setTimeout(() => {
            if (allowed()) nativeCue(name, level, rate);
          }, delay * 1000);
        return;
      }
      const when = context.currentTime + delay;
      bufferFor(name)
        .then((buffer) => {
          if (!allowed() || context.currentTime - when > 0.45) return;
          const source = context.createBufferSource();
          const gain = context.createGain();
          source.buffer = buffer;
          source.playbackRate.value = rate;
          gain.gain.value = level;
          source.connect(gain);
          gain.connect(master);
          source.onended = () => {
            playing.delete(source);
            source.disconnect();
            gain.disconnect();
          };
          playing.add(source);
          source.start(Math.max(when, context.currentTime));
        })
        .catch(() => {
          if (allowed()) nativeCue(name, level, rate);
        });
    }

    toggle.addEventListener("click", () => {
      enabled = !enabled;
      persist("orbit-sound", enabled ? "on" : "off");
      paintToggle();
      if (!enabled) silence();
      else cue("toggle", 0.55, 1.22);
    });

    // Prepare on press for low latency, but always play on click so a
    // cancelled touch or scroll never triggers a sound.
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (event.target.closest(".pixel-target, .traveler, .mode-switch, .cat-pet, .heart-trigger"))
          unlock();
      },
      { passive: true },
    );
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) silence();
    });
    window.addEventListener("pagehide", silence);
    paintToggle();
    return cue;
  }

  const cue = setupSounds();

  function setMotion(enabled) {
    root.dataset.motion = enabled ? "on" : "off";
    events.dispatchEvent(new Event("motion"));
  }

  // The button always shows the destination, a sun at night and a moon by day.
  let themeWave = null;
  function paintModeButton(name) {
    const control = find(".mode-switch");
    const dark = name === "dark";
    const caption = dark ? "Switch to light mode" : "Switch to dark mode";
    control.title = caption;
    control.setAttribute("aria-label", caption);
    control.dataset.icon = dark ? "sun" : "moon";
    find("use", control).setAttribute("href", dark ? "#i-sun" : "#i-moon");
  }

  function applyPalette(name) {
    root.dataset.theme = name;
    events.dispatchEvent(new Event("palette"));
    find('meta[name="theme-color"]').content = name === "light" ? "#fafaff" : "#09091a";
  }
  function updateTheme(name) {
    themeWave?.cancel();
    paintModeButton(name);
    applyPalette(name);
  }

  // A small sprite sheet gives each voxel a lit top edge, an inset face and a
  // shaded side. Each tile can be drawn with one blit at any screen resolution.
  function cubeSheet(light) {
    const palette = light
      ? [
          ["#f8f9ff", "#dcd9ff", "#b3abe9"],
          ["#fff", "#e9e8ff", "#c7c4fa"],
          ["#decfff", "#bea6f9", "#a289ea"],
          ["#d4feff", "#a1e6f5", "#83c8e7"],
          ["#f5f2ff", "#d1c0ff", "#b1a2f3"],
        ]
      : [
          ["#493080", "#2b2057", "#21164b"],
          ["#2c2756", "#171635", "#130f2d"],
          ["#6446ae", "#412c86", "#32216d"],
          ["#236396", "#204278", "#1b3058"],
          ["#393469", "#25204e", "#1c163f"],
        ];
    const sheet = document.createElement("canvas");
    sheet.width = palette.length * 16;
    sheet.height = 16;
    const ctx = sheet.getContext("2d");
    if (!ctx) return null;
    palette.forEach(([lit, front, side], i) => {
      const x = i * 16;
      ctx.fillStyle = side;
      ctx.fillRect(x, 0, 16, 16);
      ctx.fillStyle = lit;
      ctx.fillRect(x, 0, 16, 2);
      ctx.fillRect(x, 1, 14, 2);
      ctx.fillRect(x, 0, 2, 14);
      ctx.fillStyle = front;
      ctx.fillRect(x + 1, 2, 13, 12);
      ctx.fillStyle = lit;
      ctx.fillRect(x + 2, 3, 3, 1);
    });
    return sheet;
  }

  // Warm the other landscape on intent. No extra image is requested on first paint.
  const nextWorld = new Image();
  nextWorld.decoding = "async";
  function prepareLandscape() {
    const src = root.dataset.theme === "dark" ? "assets/art/meadow.webp" : "assets/art/starlake.webp";
    if (nextWorld.getAttribute("src") === src) return;
    nextWorld.src = src;
    nextWorld.decode?.().catch(() => {});
  }

  function flipTheme() {
    prepareLandscape();
    const current = themeWave?.to || root.dataset.theme;
    const next = current === "dark" ? "light" : "dark";
    themeWave?.cancel();
    persist("orbit-theme", next);
    cue(next === "light" ? "toggle" : "night");
    const button = find(".mode-switch");
    paintModeButton(next);
    if (!moving() || root.dataset.theme === next) {
      applyPalette(next);
      return;
    }
    if (button.animate)
      find("svg", button).animate(
        [
          { transform: "scale(.35) rotate(-100deg)" },
          { transform: "scale(1.17) rotate(10deg)", offset: 0.7 },
          { transform: "scale(1) rotate(0)" },
        ],
        { duration: 340, easing: "ease-out" },
      );

    const canvas = document.createElement("canvas");
    canvas.className = "theme-wave";
    canvas.setAttribute("aria-hidden", "true");
    const w = (canvas.width = innerWidth),
      h = (canvas.height = innerHeight);
    const ctx = canvas.getContext("2d");
    const tiles = cubeSheet(next === "light");
    if (!ctx || !tiles) {
      applyPalette(next);
      return;
    }
    ctx.imageSmoothingEnabled = false;
    const origin = button.getBoundingClientRect();
    const cx = origin.left + origin.width / 2;
    const cy = origin.top + origin.height / 2;
    const size = Math.max(25, Math.ceil(Math.sqrt((w * h) / 740)));
    const radius = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + size;
    const cells = [];
    for (let y = 0; y < h; y += size) {
      for (let x = 0; x < w; x += size) {
        const d = Math.hypot(x + size / 2 - cx, y + size / 2 - cy) / radius;
        const edge = Math.min(1, d * 0.91 + Math.random() * 0.09);
        const color = Math.random() < 0.115 ? 3 : [0, 1, 2, 4][Math.floor(Math.random() * 4)];
        cells.push({ x, y, edge, color });
      }
    }
    document.body.append(canvas);
    let frame = 0,
      changed = false;
    let start;
    // Draw from the button outwards. The old and new palettes meet behind
    // the fully tiled frame, leaving no flash of unstyled text.
    function render(now) {
      start ??= now;
      const t = Math.min(1, Math.max(0, (now - start) / 880));
      if (t >= 0.5 && !changed) {
        applyPalette(next);
        changed = true;
      }
      if (t >= 1) {
        finish();
        return;
      }
      ctx.clearRect(0, 0, w, h);
      for (const cell of cells) {
        const age = t - cell.edge * 0.345;
        const growth = Math.min(age / 0.145, (0.995 - age - 0.345) / 0.145, 1);
        if (growth <= 0) continue;
        const span = Math.ceil(size * Math.min(1, Math.ceil(growth * 8) / 8));
        const inset = Math.floor((size - span) / 2);
        ctx.drawImage(tiles, 16 * cell.color, 0, 16, 16, cell.x + inset, cell.y + inset, span, span);
      }
      frame = requestAnimationFrame(render);
    }
    function cancel() {
      cancelAnimationFrame(frame);
      canvas.remove();
      removeEventListener("resize", finish);
      events.removeEventListener("motion", finish);
      themeWave = null;
    }
    function finish() {
      applyPalette(next);
      cancel();
    }
    themeWave = { to: next, cancel };
    addEventListener("resize", finish);
    events.addEventListener("motion", finish);
    frame = requestAnimationFrame(render);
  }

  function setPreferences() {
    updateTheme(root.dataset.theme);
    const mode = find(".mode-switch");
    mode.addEventListener("click", flipTheme);
    for (const type of ["pointerenter", "focus", "pointerdown"]) {
      mode.addEventListener(type, prepareLandscape, { passive: true });
    }
    deviceTheme.addEventListener("change", (event) => {
      persist("orbit-theme", null);
      updateTheme(event.matches ? "light" : "dark");
    });
    reducedMotion.addEventListener("change", (event) => {
      setMotion(!event.matches);
    });
    document.addEventListener("visibilitychange", () => {
      root.dataset.hidden = String(document.hidden);
      events.dispatchEvent(new Event("motion"));
    });
  }

  // Use one timeline for the runner, coins and rewards. The course and the
  // marching strip have identical widths. Percentage positions stay aligned
  // even if the navbar changes size in the middle of a run.
  function setupCoinRun() {
    const track = find(".track");
    if (!track || !track.animate) return;
    const animations = [];
    const finish = 0.6;
    const duration = 9600;
    const frame = (offset, transform, opacity = 1) => ({ offset, transform, opacity });
    const at = (fraction) => "translateX(" + fraction * 100 + "%)";
    const rise = (height, tilt = 0) => "translateY(" + -height + "px) rotate(" + tilt + "deg)";

    function add(target, frames) {
      const node = typeof target === "string" ? find(target, track) : target;
      const animation = node.animate(frames, { duration, iterations: Infinity, fill: "both" });
      animations.push(animation);
    }

    function collect(slot) {
      // Calculate time from the position in the markup, not elapsed frames.
      const hit = (parseFloat(slot.style.left) / 100) * finish;
      add(find(".token", slot), [
        frame(0, "scale(1)"),
        frame(hit - 0.008, "scale(1)"),
        frame(hit, "scale(1.23)"),
        frame(hit + 0.009, "scale(.25)", 0),
        frame(0.923, "scale(.25)", 0),
        frame(0.958, "scale(1.16)"),
        frame(0.984, "scale(1)"),
        frame(1, "scale(1)"),
      ]);
      add(find("b", slot), [
        frame(0, rise(0), 0),
        frame(hit, rise(0), 0),
        frame(hit + 0.014, rise(5)),
        frame(hit + 0.047, rise(12)),
        frame(hit + 0.078, rise(16), 0),
        frame(1, rise(16), 0),
      ]);
      add(find(".spark", slot), [
        frame(0, "scale(.2)", 0),
        frame(hit, "scale(.2)", 0),
        frame(hit + 0.007, "scale(.7)"),
        frame(hit + 0.02, "scale(1.25)"),
        frame(hit + 0.042, "scale(1.85)", 0),
        frame(1, "scale(1.85)", 0),
      ]);
    }

    function victoryHops(target, delay, high) {
      const start = finish + delay;
      add(target, [
        frame(0, rise(0)),
        frame(start, rise(0)),
        frame(start + 0.031, rise(high, -10)),
        frame(start + 0.041, rise(high, 2)),
        frame(start + 0.069, rise(0)),
        frame(start + 0.081, rise(0)),
        frame(start + 0.111, rise(high * 0.7, 10)),
        frame(start + 0.138, rise(0)),
        frame(1, rise(0)),
      ]);
    }
    function confetti(piece, index) {
      const start = finish + 0.012 + (index % 3) * 0.011;
      const dx = (index - 5) * 6;
      const dy = 18 + ((index * 7) % 17);
      const toss = (x, y, turn) => "translate(" + x + "px," + y + "px) rotate(" + turn + "deg)";
      add(piece, [
        frame(0, "none", 0),
        frame(start, "none", 0),
        frame(start + 0.012, toss(dx * 0.22, -dy * 0.5, 46)),
        frame(start + 0.043, toss(dx * 0.65, -dy, 140)),
        frame(start + 0.066, toss(dx * 0.82, -dy + 3, 210)),
        frame(start + 0.11, toss(dx, -7, 300)),
        frame(start + 0.15, toss(dx * 1.2, 7, 410), 0),
        frame(1, "none", 0),
      ]);
    }
    function createRun() {
      add(".march", [
        frame(0, at(0)),
        frame(finish, at(1)),
        frame(0.89, at(1)),
        frame(0.93, at(1), 0),
        frame(0.94, at(0), 0),
        frame(0.99, at(0)),
        frame(1, at(0)),
      ]);
      list(".pickup", track).forEach(collect);
      victoryHops(".marcher", 0, 11);
      victoryHops(".buddy", 0.027, 8);
      add(".flag", [
        frame(0, "rotate(0deg)"),
        frame(finish, "rotate(0deg)"),
        frame(0.63, "rotate(16deg)"),
        frame(0.66, "rotate(-7deg)"),
        frame(0.7, "rotate(10deg)"),
        frame(0.74, "rotate(0deg)"),
        frame(1, "rotate(0deg)"),
      ]);
      add(".celebrate", [
        frame(0, "scale(.6)", 0),
        frame(0.607, "scale(.6)", 0),
        frame(0.643, "scale(1.1)"),
        frame(0.665, "scale(1)"),
        frame(0.87, "scale(1)"),
        frame(0.913, "scale(.72)", 0),
        frame(1, "scale(.72)", 0),
      ]);
      list(".burst i", track).forEach(confetti);
      // At the first layout the timeline can be null. Animations created in
      // the same task will start at the same time on the next paint.
      const epoch = document.timeline.currentTime;
      if (epoch !== null) for (const anim of animations) anim.startTime = epoch;
    }

    function sync() {
      if (root.dataset.motion === "off") {
        animations.splice(0).forEach((a) => a.cancel());
      } else if (
        document.hidden ||
        track.querySelector(".is-hit,.pressed,.aimed") ||
        track.closest(".nav-away")
      ) {
        animations.forEach((a) => a.pause());
      } else if (!animations.length) {
        createRun();
      } else {
        animations.forEach((a) => a.play());
      }
    }
    events.addEventListener("track", sync);
    events.addEventListener("motion", sync);
    sync();
  }

  // The same links work with the keyboard, ordinary URL fragments and browser history.
  function setupNavigation() {
    const header = find(".topbar");
    const veil = find(".space-veil");
    const landscape = find(".landscape");
    const fill = find(".progress");
    const links = list(".topbar nav a");
    const sections = links.map((link) => find(link.hash));
    let maxScroll = 1;
    let frame = 0;
    let current;
    let positions = [];
    let headerHeight = 0;
    let lastY = Math.max(0, scrollY);
    let direction = 0;
    let travel = 0;

    function setAway(away) {
      if (header.classList.contains("nav-away") === away) return;
      header.classList.toggle("nav-away", away);
      events.dispatchEvent(new Event("track"));
    }

    // Use accumulated motion to filter touchpad jitter and rubber-band scrolling.
    function followScroll(y) {
      const delta = y - lastY;
      lastY = y;
      if (y <= 12) {
        travel = 0;
        setAway(false);
        return;
      }
      if (!delta) return;
      if (Math.sign(delta) !== direction) {
        direction = Math.sign(delta);
        travel = 0;
      }
      travel += Math.abs(delta);
      if (direction < 0 && travel >= 5) setAway(false);
      if (direction > 0 && travel >= 16 && y > 42 && !header.querySelector(":focus-visible")) setAway(true);
    }
    header.addEventListener("focusin", () => setAway(false));
    header.addEventListener("keydown", () => setAway(false));

    function update() {
      frame = 0;
      const y = Math.max(0, Math.min(maxScroll, scrollY));
      followScroll(y);
      const edge = y + headerHeight + Math.min(innerHeight * 0.22, 170);
      let active = 0;
      for (let index = 1; index < sections.length; index++) {
        if (positions[index] <= edge) active = index;
      }
      if (y >= maxScroll - 2) active = sections.length - 1;
      // A deep link near the bottom can land at the scroll limit on a tall screen.
      const requested = links.findIndex((link) => link.hash === location.hash);
      if (requested > 0 && y >= maxScroll - 2 && positions[requested] > y + headerHeight - 4) {
        active = requested;
      }
      if (current !== active) {
        links[current]?.removeAttribute("aria-current");
        links[active].setAttribute("aria-current", "location");
        current = active;
      }
      header.classList.toggle("scrolled", y > 12);
      fill.style.transform = "scaleX(" + Math.min(1, y / maxScroll) + ")";
      // Fade the same background as it passes under smaller body text.
      const fade = Math.min(1, y / Math.max(1, positions[1] * 0.62));
      veil.style.opacity = String(fade);
      // Keep the water reachable on short screens where the hero is taller than the viewport.
      const lift = Math.min(y, Math.max(0, positions[1] - innerHeight));
      landscape.style.transform = lift ? "translateY(-" + lift + "px)" : "none";
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function measure() {
      headerHeight = header.offsetTop + header.offsetHeight;
      maxScroll = Math.max(1, root.scrollHeight - innerHeight);
      positions = sections.map((el) => el.getBoundingClientRect().top + scrollY);
      root.style.setProperty("--bar-offset", headerHeight + "px");
      schedule();
    }
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", measure, { passive: true });
    addEventListener("hashchange", schedule);
    addEventListener("pageshow", measure);
    if ("ResizeObserver" in window) {
      const layout = new ResizeObserver(measure);
      layout.observe(document.body);
      layout.observe(header);
    }
    if (document.fonts) document.fonts.ready.then(measure);
    measure();
  }

  // A stationary hit area keeps the tilt stable when the frame turns.
  function setupPortrait() {
    const portrait = find(".player");
    const surface = find(".tilt-card", portrait);
    let frame = 0;
    let px = 0;
    let py = 0;
    function draw() {
      frame = 0;
      const box = portrait.getBoundingClientRect();
      const normalize = (n) => Math.max(-1, Math.min(1, 2 * n - 1));
      const x = normalize((px - box.left) / box.width);
      const y = normalize((py - box.top) / box.height);
      surface.style.transform =
        "rotateX(" + (-y * 9).toFixed(2) + "deg) rotateY(" + (x * 12).toFixed(2) + "deg) translateZ(8px)";
      surface.style.setProperty("--shine-x", (50 + x * 42).toFixed(1) + "%");
      surface.style.setProperty("--shine-y", (50 + y * 42).toFixed(1) + "%");
      surface.classList.add("lit");
    }
    function track(event) {
      if (
        !moving() ||
        portrait.classList.contains("refilling") ||
        (event.pointerType === "touch" && !event.isPrimary)
      )
        return;
      px = event.clientX;
      py = event.clientY;
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      surface.classList.remove("lit");
      surface.style.removeProperty("transform");
    }
    portrait.addEventListener("pointermove", track, { passive: true });
    portrait.addEventListener("pointerdown", track, { passive: true });
    portrait.addEventListener("pointerup", (event) => {
      if (event.pointerType !== "mouse") reset();
    });
    portrait.addEventListener("pointerleave", reset);
    portrait.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    events.addEventListener("motion", reset);
  }

  const techNotes = {
    C: "Pointers, memory management and low-level programming.",
    "C++": "My language for competitive programming and data structures.",
    Python: "Model training, data preparation and API development.",
    Java: "Object-oriented programming with classes and interfaces.",
    JavaScript: "Browser interactions and asynchronous API calls.",
    TypeScript: "Typed components, requests and response data.",
    SQL: "Joins, aggregations and queries across related tables.",
    "React.js": "Product comparisons in Conscia and live charts in SocialDash.",
    "Next.js": "Routing and rendering React pages on the server.",
    "Node.js": "Backend services for Conscia and CertiChain.",
    "Express.js": "HTTP routes and middleware for Conscia’s product API.",
    FastAPI: "The Python API behind SocialDash’s channel metrics.",
    Flask: "Serving model predictions to Conscia’s web app.",
    "Tailwind CSS": "Responsive layouts and reusable visual styles.",
    "REST APIs": "Paginated product searches and review lookups.",
    TensorFlow: "Training Conscia’s model on 4,800 product records.",
    Keras: "Defining the network that predicts four ethical scores.",
    "Scikit-learn": "Turning product text into TF-IDF features for the model.",
    LangChain: "Connecting prompts, retrievers and language models.",
    NLP: "Combining BERT and VADER to interpret review sentiment.",
    LLMs: "Generating product recommendations and chatbot replies.",
    RAG: "Retrieving relevant documents before generating an answer.",
    "Prompt engineering": "Writing instructions and examples for consistent model responses.",
    PostgreSQL: "Relational data, constraints and transactions.",
    MySQL: "Relational schemas, indexes and reporting queries.",
    MongoDB: "Document collections, filters and aggregation pipelines.",
    Firebase: "Authenticating users and managing access to project data.",
    AWS: "Cloud compute, object storage and access management.",
    Docker: "Packaging applications with their runtime dependencies.",
    Git: "Tracking changes, working on branches and merging features.",
    GitHub: "Source repositories and collaboration on projects.",
    "CI/CD": "Automating build, test and deployment steps.",
    DSA: "Choosing algorithms and data structures for time and memory limits.",
    OOP: "Separating responsibilities into classes and interfaces.",
  };

  function setupSkills() {
    const tooltip = find("#skill-tip");
    const title = find("strong", tooltip);
    const text = find("span", tooltip);
    let active;
    let closing;
    function dismiss() {
      clearTimeout(closing);
      active?.classList.remove("popped");
      active?.removeAttribute("aria-describedby");
      active = null;
      tooltip.hidden = true;
    }
    function deferClose() {
      clearTimeout(closing);
      closing = setTimeout(dismiss, 140);
    }
    function show(item) {
      clearTimeout(closing);
      if (active === item) return;
      dismiss();
      active = item;
      const name = item.textContent.trim();
      title.textContent = name;
      text.textContent = techNotes[name];
      const rect = item.getBoundingClientRect();
      item.setAttribute("aria-describedby", "skill-tip");
      item.classList.add("popped");
      tooltip.hidden = false;
      const width = tooltip.offsetWidth;
      const height = tooltip.offsetHeight;
      const above = rect.top - height - 15;
      const safeTop = find(".topbar").offsetHeight + 6;
      const x = Math.max(10, Math.min(rect.left + rect.width / 2 - width / 2, root.clientWidth - width - 10));
      const y = above >= safeTop ? above : rect.bottom + 14;
      tooltip.style.left = Math.round(x) + "px";
      tooltip.style.top = Math.round(y) + "px";
    }
    list(".skill-items").forEach((group) => {
      const items = list("li", group);
      // One tab stop per group. Arrow keys move within the current row.
      items.forEach((item, i) => {
        item.tabIndex = i === 0 ? 0 : -1;
        item.addEventListener("pointerenter", (e) => {
          if (e.pointerType !== "touch") show(item);
        });
        item.addEventListener("pointerleave", (e) => {
          if (e.pointerType !== "touch" && active === item) deferClose();
        });
        item.addEventListener(
          "pointerdown",
          (e) => {
            if (e.pointerType === "touch") show(item);
          },
          { passive: true },
        );
        item.addEventListener("focus", () => {
          items.forEach((other) => (other.tabIndex = other === item ? 0 : -1));
          show(item);
        });
        item.addEventListener("blur", () => {
          if (active === item) dismiss();
        });
        item.addEventListener("keydown", (event) => {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
          if (!step) return;
          event.preventDefault();
          items[(i + step + items.length) % items.length].focus();
        });
      });
    });
    tooltip.addEventListener("pointerenter", () => clearTimeout(closing));
    tooltip.addEventListener("pointerleave", deferClose);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") dismiss();
    });
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.target.closest(".skill-items li, #skill-tip")) dismiss();
      },
      { passive: true },
    );
    window.addEventListener("scroll", dismiss, { passive: true });
    window.addEventListener("resize", dismiss, { passive: true });
    events.addEventListener("motion", dismiss);
  }
  // No effects are attached to clicks. The reticle is separate from the native cursor.
  function setupLens() {
    const lens = find(".pointer-lens");
    let x = 0;
    let y = 0;
    let frame = 0;
    function render() {
      frame = 0;
      lens.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    }
    function hide() {
      lens.classList.remove("visible", "locked");
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    }
    window.addEventListener(
      "pointermove",
      (event) => {
        if (!finePointer.matches || event.pointerType === "touch" || !moving()) return;
        x = event.clientX;
        y = event.clientY;
        if (!frame) frame = requestAnimationFrame(render);
        if (!lens.classList.contains("visible")) lens.classList.add("visible");
      },
      { passive: true },
    );
    document.addEventListener("pointerover", (event) => {
      if (!finePointer.matches) return;
      lens.classList.toggle("locked", Boolean(event.target.closest("a, button")));
    });
    document.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    finePointer.addEventListener("change", hide);
    events.addEventListener("motion", hide);
  }

  // Animation controllers start only when their section is visible.
  function observeSections() {
    const sections = list("#home, .project, .room, .bio, .profile, .publication, .section-bar");
    const setActive = (section, flag) => {
      section.classList.toggle("paused", !flag);
      if (flag) visibleElements.add(section);
      else visibleElements.delete(section);
    };
    if (!("IntersectionObserver" in window)) {
      sections.forEach((section) => setActive(section, true));
      return;
    }
    const activity = new IntersectionObserver((entries) => {
      entries.forEach((entry) => setActive(entry.target, entry.isIntersecting));
      events.dispatchEvent(new Event("viewport"));
    });
    sections.forEach((section) => activity.observe(section));
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const element = entry.target;
          element.classList.remove("waiting");
          if (moving() && entry.boundingClientRect.bottom > 0) {
            element.classList.add("reveal");
          }
          reveal.unobserve(element);
        }
      },
      { rootMargin: "0px 0px -18px 0px" },
    );
    list("[data-reveal]").forEach((element) => {
      if (moving()) element.classList.add("waiting");
      reveal.observe(element);
    });
  }

  // Paint the dust once. The browser can move each group as one composited
  // layer. Nothing is rendered by a JavaScript timer between pointer events.
  function setupSky() {
    const sky = find("#sky");
    const home = find("#home");
    const layers = list(".stardust", sky);
    let frame = 0;
    let dx = 0;
    let dy = 0;
    let lastWidth = 0;
    let lastHeight = 0;
    function distribute() {
      const w = sky.clientWidth;
      const h = sky.clientHeight;
      if (!w || !h || (lastWidth === w && lastHeight === h)) return;
      lastWidth = w;
      lastHeight = h;
      const count = Math.min(42, Math.max(13, Math.round((w * h) / 24000)));
      // Deterministic positions keep stars near the same landmark on resize.
      layers.forEach((layer, index) => {
        const dots = [];
        for (let i = 1; i <= count; i++) {
          const x = ((i * 0.754877666 + index * 0.33) % 1) * w;
          const y = ((i * 0.56984029 + index * 0.12) % 1) * h * 0.82;
          dots.push(Math.round(x) + "px " + Math.round(y) + "px currentColor");
        }
        layer.style.boxShadow = dots.join(", ");
      });
    }
    function apply() {
      frame = 0;
      sky.style.transform = "translate3d(" + dx + "px," + dy + "px,0)";
    }
    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      dx = 0;
      dy = 0;
      sky.style.removeProperty("transform");
    }
    home.addEventListener(
      "pointermove",
      (event) => {
        if (!moving() || !finePointer.matches || event.pointerType === "touch") return;
        dx = Math.round((event.clientX / innerWidth - 0.5) * 24);
        dy = Math.round((event.clientY / innerHeight - 0.5) * 18);
        if (!frame) frame = requestAnimationFrame(apply);
      },
      { passive: true },
    );
    home.addEventListener("pointerleave", reset);
    events.addEventListener("motion", reset);
    finePointer.addEventListener("change", reset);
    if ("ResizeObserver" in window) new ResizeObserver(distribute).observe(sky);
    else window.addEventListener("resize", distribute);
    distribute();
  }

  // Draw only the bottom strip. The canvas and the original landscape share
  // a horizon, so a fish lands in the same water at any aspect ratio.
  function setupWildlife() {
    const canvas = find(".wildlife"),
      home = find("#home"),
      landscape = find(".landscape");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let W,
      H,
      depth,
      clock = 0,
      previous,
      timer;
    const tau = Math.PI * 2;
    const { cos, sin, round, floor, abs } = Math;
    let compact = false;
    const wrap = (x) => x - Math.floor(x);
    const ease = (x) => x * x * (3 - 2 * x);
    const clamp = (x) => Math.max(0, Math.min(1, x));
    function rect(color, x, y, w = 1, h = 1) {
      ctx.fillStyle = color;
      ctx.fillRect(round(x), round(y), round(w), round(h));
    }
    // Integer stair-steps keep the fishing line and spokes sharp in motion.
    function line(color, x, y, x2, y2, b = 1) {
      const n = Math.max(1, Math.ceil(Math.max(abs(x2 - x), abs(y2 - y))));
      for (let i = 0; i <= n; i++) rect(color, x + ((x2 - x) * i) / n, y + ((y2 - y) * i) / n, b, b);
    }
    function halo(x, y, r, tint) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, tint);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // Draw a reflected sprite in local pixel coordinates.
    function at(x, y, direction, draw) {
      ctx.save();
      ctx.translate(round(x), round(y));
      ctx.scale(direction, 1);
      draw();
      ctx.restore();
    }
    function ripple(x, y, age) {
      if (age < 0 || age > 1) return;
      ctx.save();
      ctx.globalAlpha = 0.87 * (1 - age);
      const r = 3 + age * 12;
      rect("#82dfff", x - r, y, 5);
      rect("#82dfff", x + r - 5, y, 5);
      rect("#61b5ee", x - r * 0.55, y + 2, r * 1.1);
      for (let i = -1; i <= 1; i += 2) {
        const rise = age * 1.7;
        if (rise < 1) {
          rect("#d9ffff", x + i * (1 + rise * 6), y - 16 * rise * (1 - rise), 1, 2);
          rect("#9fecff", x + i * (3 + rise * 7), y - 28 * rise * (1 - rise));
        }
      }
      ctx.restore();
    }
    function leap(t, x, y, dir, height) {
      const jump = 1.08;
      const length = Math.min(W * 0.11, 49);
      ripple(x, y, t);
      ripple(x + dir * length, y, t - jump);
      if (t < 0 || t > jump) return;
      const u = t / jump;
      const px = x + length * dir * u;
      const py = y + 2 - 4 * height * u * (1 - u);
      at(px, py, dir, () => {
        ctx.beginPath();
        ctx.rect(-12, -50, 24, y - py + 50);
        ctx.clip();
        const angle = Math.atan2((2 * u - 1) * 4 * height, length);
        // Fish body, silver belly, top fin and forked flicking tail.
        function spot(color, X, Y, w, h) {
          for (let a = 0; a < w; a++)
            for (let b = 0; b < h; b++)
              rect(
                color,
                (X + a) * cos(angle) - (Y + b) * sin(angle),
                (X + a) * sin(angle) + (Y + b) * cos(angle),
                1.25,
                1.25,
              );
        }
        spot("#1f447c", -4, -1, 9, 4);
        spot("#42cdee", -3, -2, 7, 4);
        spot("#8af7fc", -1, -3, 3, 2);
        spot("#e2fcff", -2, 1, 5, 1);
        spot("#201952", 2, -1, 1, 1);
        const wag = round(sin(t * tau * 4));
        spot("#60c6f4", -5, 0, 2, 1);
        spot("#ffa268", -7, -2 + wag, 2, 2);
        spot("#ffce79", -7, 1 + wag, 2, 2);
      });
    }
    function fisherman(t, water) {
      const u = wrap(t / 36 + 0.22);
      const x = W * (0.88 - u * 0.76);
      ctx.save();
      ctx.globalAlpha = clamp(Math.min(u, 1 - u) * 8);
      const sea = water + sin(2 * t) * 1.1;
      at(x, sea, 1, () => {
        const ink = "#161533",
          cedar = "#9d5c54",
          trim = "#ffd48d";
        // Wake and broken reflections.
        rect("#3775bb", -18, 1, 44);
        rect("#97d9f7", -25, 1, 8);
        rect("#6397db", 17, 1, 11);
        rect("#5d99ce", 24 + sin(3 * t) * 2, 3, 11);
        for (let j = 0; j < 5; j++) {
          rect(j % 2 ? "#d89259" : "#ffbf69", 14 + sin(4 * t + j) * 1.9, j * 2 + 2, Math.max(1, 7 - j));
        }
        // A drifting rowboat, gunwale and seats.
        for (let j = 0; j < 6; j++) {
          rect(ink, -22 + j, -6 + j, 44 - j * 2);
          if (j < 5) rect(j % 2 ? cedar : "#714052", -20 + j, -6 + j, 40 - j * 2);
        }
        rect(ink, -24, -8, 5, 3);
        rect(ink, 19, -8, 5, 3);
        rect(trim, -22, -7, 44);
        rect("#ea9a56", -13, -5, 25);
        rect("#cf8255", -15, -3, 15);
        rect(ink, 2, -9, 7, 2);
        // Seated angler in an indigo coat and straw hat.
        const tug = sin(t * 1.45);
        rect(ink, -5, -11, 12, 4);
        rect("#6962ae", -4, -11, 9, 3);
        rect("#323568", -2, -17, 8, 7);
        rect("#7175d3", 0, -17, 5, 6);
        rect("#aea5ff", 2, -17, 3);
        rect("#ff8963", -2, -18, 7, 2);
        rect(ink, -3, -23, 8, 5);
        rect("#ffc483", -4, -22, 6, 4);
        rect(ink, -3, -21);
        rect(ink, -4, -24, 9, 2);
        rect("#c66d3d", -7, -24, 15, 2);
        rect("#ffce66", -4, -26, 9, 3);
        rect("#ffecab", -2, -27, 5);
        rect("#ffe28b", -7, -24, 14);
        line("#534383", 0, -14, -7, -13 + tug, 3);
        rect("#ffb880", -8, -14 + tug, 3, 2);
        // Rod, curved line and float.
        const end = -25 + tug * 2;
        line("#241832", -4, -10, -24, end);
        line("#f6bc78", -7, -13, -24, end);
        line("#eac99c", -24, end, -30, end - 2);
        line("#b0c3fa", -30, end - 2, -34, -17);
        line("#9ea4dc", -34, -17, -36, tug);
        rect("#ff755d", -37, -1 + tug, 3, 2);
        rect("#ffeaaf", -36, -2 + tug);
        rect("#97dbfc", -40, 2 + tug, 6);
        line(ink, 16, -7, 16, -17);
        rect(ink, 12, -17, 5);
        halo(12, -13, 15, "#ff964db0");
        rect(ink, 10, -16, 5, 7);
        rect("#ee8032", 10, -15, 5, 5);
        rect("#ffe78a", 11, -15, 3, 4);
        rect("#fff6cd", 12, -14, 1, 2);
      });
      ctx.restore();
    }
    function night(t) {
      const water = H - depth * 0.57;
      for (let i = 0; i < 37; i++) {
        const x = W * (0.18 + 0.64 * wrap(i * 0.754 + t * 0.006));
        const y = H - depth * (0.24 + wrap(i * 0.372) * 0.65);
        ctx.globalAlpha = 0.14 + 0.22 * (1 + sin(i + t * 1.8));
        rect("#71c4f4", x, y, 3 + 8 * abs(sin(t * 0.48 + i)));
      }
      ctx.globalAlpha = 1;
      fisherman(t, water);
      leap((t + 0.22) % 9.75, W * 0.24, H - depth * 0.55, 1, 17);
      leap((t + 4.7) % 11.25, W * 0.74, H - depth * 0.33, -1, 21);
      leap((t + 8.3) % 13.7, W * 0.53, H - depth * 0.78, 1, 14);
      // Fireflies follow different loops around each pine grove.
      for (let i = 0; i < 22; i++) {
        const side = i % 2 ? 1 : -1;
        const x =
          (side === 1 ? 0 : W) + side * (W * (0.016 + 0.137 * wrap(i * 0.618)) + sin(t * 0.63 + i) * 6);
        const y = H - depth * (0.52 + 2.1 * wrap(i * 0.398)) + cos(i + t * 0.8) * 4;
        const pulse = (1 + sin(i * 3.21 + t * (1.55 + wrap(i * 0.77)))) / 2;
        ctx.globalAlpha = 0.2 + pulse * 0.8;
        halo(x, y, 3 + pulse * 3, "#dfff7980");
        rect(i % 3 ? "#fff79d" : "#9affdf", x, y, 1 + floor(pulse * 1.4), 1 + floor(pulse * 1.4));
      }
      ctx.globalAlpha = 1;
    }

    function mill(t, x, y) {
      at(x, y, 1, () => {
        if (!compact) ctx.scale(0.86, 0.86);
        const dark = "#594056",
          shade = "#a25a48",
          wood = "#d48c50",
          cream = "#fff0b3";
        // Timber cottage with a shingle roof, dormer and stone foundation.
        rect("#578449", -26, -1, 58, 3);
        rect(dark, -21, -21, 43, 22);
        rect(wood, -20, -19, 40, 18);
        rect("#f2c880", -19, -19, 24, 17);
        rect("#c47843", 5, -19, 15, 18);
        rect("#74424a", 9, -38, 6, 16);
        rect("#a65343", 10, -37, 4, 12);
        rect(dark, 8, -39, 8, 3);
        rect("#eb9861", 8, -39, 8);
        for (let j = 0; j < 15; j++) {
          rect(dark, -24 + j, -20 - j, 49 - j * 2, 2);
          rect(j % 3 ? "#a34146" : "#7e3948", -21 + j, -20 - j, 43 - j * 2);
          rect(j % 3 ? "#e06342" : "#ba4340", -21 + j, -20 - j, 22);
        }
        rect("#ffad69", -10, -34, 23);
        for (let i = 0; i < 12; i++) {
          rect(cream, -19 + i, -19 - i, 23 - 2 * i);
          rect(wood, -19 + i, -19 - i, 2);
          rect(wood, 2 - i, -19 - i, 2);
        }
        rect(dark, -19, -18, 24);
        rect(shade, -19, -17, 2, 16);
        rect(shade, 3, -18, 2, 17);
        rect(shade, -9, -28, 2, 23);
        rect("#753d3d", -13, -12, 10, 12);
        rect("#9f513f", -12, -10, 8, 9);
        rect(wood, -11, -10, 2, 9);
        rect("#fdd466", -6, -6, 1, 1);
        for (const k of [8, 15]) {
          rect(dark, k, -14, 5, 7);
          rect("#76caf5", k + 1, -13, 3, 4);
          rect("#fff6d9", k + 1, -13, 2);
          rect(cream, k - 1, -8, 6);
        }
        rect("#7d7172", -22, -2, 45, 2);
        rect("#dbb294", -14, -2, 11, 2);
        rect("#a38c83", -15, 0, 13, 2);
        for (const k of [-24, 21, 25]) {
          rect("#39644c", k, -4, 5, 5);
          rect("#659342", k - 1, -5, 5, 4);
          rect("#a4d451", k, -6, 3, 3);
          rect("#ffe787", k + 1, -3, 2);
        }
        // Rotate four slatted sails around a fixed axle.
        const hub = -25;
        for (let n = 0; n < 4; n++) {
          const angle = t * 0.72 + (n * Math.PI) / 2 + 0.5;
          const dx = cos(angle),
            dy = sin(angle);
          const slat = (i, off) => [-8 + dx * i - dy * off, hub + dy * i + dx * off];
          for (let r = 5; r < 20; r++) {
            line(r % 4 === 1 ? "#ba7745" : "#ffefbe", ...slat(r, 0), ...slat(r, -4), 1.6);
          }
          line("#93513a", ...slat(0, 0), ...slat(20, 0), 2);
          line("#f5be65", ...slat(6, -4), ...slat(19, -4));
        }
        rect(dark, -10, hub - 2, 5, 5);
        rect("#ffe7a5", -9, hub - 1, 3, 3);
      });
    }
    function grass(x, y, t, flowers) {
      const lean = sin(t * 2 + x * 0.2);
      line("#6c9937", x, y, x - 2 + lean, y - 3);
      line("#56843c", x + 1, y, x + 2 + lean, y - 4);
      line("#a2c841", x, y, x + lean, y - 4);
      if (flowers) {
        rect("#fffce4", x - 2 + lean, y - 5, 3, 3);
        rect("#ffb94c", x - 1 + lean, y - 4);
      }
    }
    // Keep the meadow and its attacks on the same visible, light-mode clock.
    const dragon = find('.flight-path [data-day="dragon"]', home);
    const interval = 3,
      flightSeconds = 0.72;
    const patches = [0.23, 0.437];
    let meadowTime = 0,
      nextShot = interval,
      patch = 0,
      attack = null;

    function clearFire() {
      dragon.classList.remove("breathing");
      dragon.style.removeProperty("--aim");
      attack?.orb?.remove();
      attack = null;
      meadowTime = 0;
      nextShot = interval;
      patch = 0;
    }

    // Map the actual animated snout and the grass into landscape coordinates.
    // Sample the curve once per throw, so scrolling never triggers frame-by-frame layout.
    function throwFlame(m, target, ground) {
      const sky = landscape.getBoundingClientRect();
      const strip = canvas.getBoundingClientRect();
      const x0 = m.a * 47 + m.c * 16 + m.e - sky.left;
      const y0 = m.b * 47 + m.d * 16 + m.f - sky.top;
      const x1 = strip.left - sky.left + target * strip.width;
      const y1 = strip.top - sky.top + ((ground - 2) * strip.height) / H;
      const cx = x0 + (x1 - x0) * 0.6 + Math.sign(m.a) * Math.min(46, sky.width * 0.07);
      const cy = y0 + (y1 - y0) * 0.19;
      const frames = [];
      for (let i = 0; i <= 24; i++) {
        const v = i / 24,
          u = 1 - v;
        const x = u * u * x0 + 2 * u * v * cx + v * v * x1;
        const y = u * u * y0 + 2 * u * v * cy + v * v * y1;
        const angle = Math.atan2(u * (cy - y0) + v * (y1 - cy), u * (cx - x0) + v * (x1 - cx));
        const size = (compact ? 0.73 : 1) * Math.min(1, 0.42 + v * 4);
        frames.push({
          transform: "translate3d(" + x + "px," + y + "px,0) rotate(" + angle + "rad) scale(" + size + ")",
        });
      }
      const orb = document.createElement("span");
      orb.className = "light-fireball";
      orb.setAttribute("aria-hidden", "true");
      for (let j = 0; j < 3; j++) orb.append(document.createElement("i"));
      landscape.append(orb);
      orb.animate(frames, { duration: flightSeconds * 1000, fill: "both" });
      return orb;
    }

    function breathe(ground) {
      const remaining = nextShot - meadowTime;
      const ready = !dragon.hasAttribute("aria-disabled") && !dragon.classList.contains("holding");
      if (!ready || (remaining > 0.26 && remaining < interval - 0.14)) {
        if (dragon.classList.contains("breathing")) dragon.classList.remove("breathing");
      }
      if (remaining > 0.26) return;
      const target = patches[patch] + (patch ? 1 : -1) * 0.055;
      const sprite = ready && find(".sky-sprite", dragon);
      if (sprite && !dragon.classList.contains("breathing")) {
        const m = sprite.getScreenCTM();
        const strip = canvas.getBoundingClientRect();
        const offset = strip.left + target * strip.width - (m.e + 25 * m.a + 15 * m.c);
        dragon.style.setProperty("--aim", m.a * offset < 0 ? "-1" : "1");
        dragon.classList.add("breathing");
      }
      if (remaining > 0) return;
      // Skip missed intervals on a busy device. A popped dragon cannot start a shot.
      nextShot = remaining < -0.35 ? meadowTime + interval : nextShot + interval;
      if (!sprite) return;
      const orb = throwFlame(sprite.getScreenCTM(), target, ground);
      attack = { target, from: patch, land: meadowTime + flightSeconds, orb };
      patch = 1 - patch;
    }

    function burnGrass(x, y, age) {
      if (age < 0 || age >= 1.8) return;
      const strength = ease(clamp(age / 0.12)) * (1 - ease(clamp((age - 0.64) / 0.8)));
      const spread = Math.min(W * 0.042, 26) * (0.28 + 0.72 * ease(clamp(age / 0.46)));
      const flicker = floor(age * 14);
      ctx.save();
      ctx.globalAlpha = 1 - ease(clamp((age - 1.12) / 0.68));
      rect("#774230", x - spread, y, spread * 2, 2);
      rect("#af4820", x - spread * 0.75, y - 1, spread * 1.5, 2);
      if (strength > 0) {
        halo(x, y - 7, 42 * strength, "#ff6900d4");
        // Stagger the outer tongues so the flames spread through the grass.
        for (let j = -4; j <= 4; j++) {
          const base = x + (j * spread) / 4,
            sway = round(sin(j + age * 8) * 2.4);
          const h = round((19 - abs(j) * 2.9 + sin(j * 4.6 + flicker * 1.9) * 4.5) * strength);
          if (h < 1) continue;
          rect("#c4381e", base - 3, y - h * 0.56, 7, h * 0.56 + 1);
          rect("#ff6218", base - 2, y - h * 0.82, 5, h * 0.82);
          rect("#ff7316", base - 1 + sway, y - h, 3, h * 0.45 + 1);
          rect("#ffb614", base - 2, y - h * 0.57, 5, h * 0.57);
          rect("#fff486", base - 1, y - h * 0.34, 3, h * 0.34);
        }
      }
      // A short impact burst followed by drifting embers and wisps of smoke.
      if (age < 0.28) {
        const p = age / 0.28;
        halo(x, y - 4, 26 * (1 - p), "#fffbc3");
        for (let j = -4; j <= 4; j++) {
          const rise = (25 - abs(j) * 3) * p;
          line("#fff3ab", x + j * p * 5, y - rise, x + j * p * 6, y - rise * 1.25, 2);
        }
      }
      for (let j = 0; j < 13; j++) {
        const k = wrap(age * 1.45 + j * 0.647);
        if (k > age * 1.45) continue;
        const px = x + cos(j * 3.5) * spread * 0.84 + sin(j + age * 4) * k * 6 + 6 * k;
        const py = y - k * (21 + (j % 4) * 4);
        if (age > 0.8 && j % 2 === 0) rect("#85503f75", px, py, 3 + k * 2, 3 + k * 2);
        else rect(j % 2 ? "#ff6619" : "#ffcc2e", px, py, 2, 2);
      }
      ctx.restore();
    }

    function herd(t, ground) {
      // Retire the projectile on the same frame as the impact. Animation
      // finish callbacks can arrive late on a busy tab.
      if (attack?.orb && meadowTime >= attack.land) {
        attack.orb.remove();
        attack.orb = null;
      }
      if (moving() && dragon.animate) breathe(ground);
      const age = attack ? meadowTime - attack.land : Infinity;
      const start = attack ? attack.from : patch;
      if (attack) burnGrass(attack.target * W, ground, age);
      const dir = start === 0 ? 1 : -1;
      for (const baby of [false, true]) {
        // The nearer animal reacts first. Feet leave the shadow on each bound.
        const leads = dir > 0 ? baby : !baby;
        const lag = leads ? 0 : 0.085;
        const run = clamp((age - lag) / 0.98);
        const distance = run + 0.048 * sin(run * Math.PI);
        const center = patches[start] + (patches[patch] - patches[start]) * distance;
        const x = W * (center + (baby ? -0.052 : 0.052));
        const y = baby ? H - depth * 0.47 : ground;
        const stride = run * Math.PI * 3;
        const leap = abs(sin(stride)) * (baby ? 6.5 : 8.5);
        const feed = 1 - ease(clamp((age + 0.21 - lag) / 0.19)) + ease(clamp((age - 1.14 - lag) / 0.34));
        const facing = !attack || age < 1.2 ? dir : -dir;
        rect("#638f446e", x - (baby ? 9 : 12), y, baby ? 19 : 26, 2);
        if (run > 0 && run < 1) {
          for (let j = 0; j < 4; j++) {
            const puff = wrap(run * 3 + j / 4);
            rect("#ffdda5a8", x - dir * (8 + 15 * puff), y - puff * (3 + j), 2, 2);
          }
        }
        deer(x, y - leap, t + (baby ? 0.65 : 0), facing, baby, feed, stride);
      }
      if (age > 1.8) attack = null;
    }
    function deer(position, y, t, dir, baby, grazing, stride) {
      const gait = sin(stride * 2);
      const chest = -12 - abs(gait);
      const dark = "#60374a",
        brown = baby ? "#d68441" : "#ae5734",
        tan = "#efac5f",
        milk = "#ffedbe";
      at(position, y, dir, () => {
        if (baby) ctx.scale(0.74, 0.74);
        function legs(a, near) {
          const direction = a > 0 ? 1 : -1;
          const step = direction * (near ? 5 : 3) * gait;
          const lift = abs(sin(stride)) * (near ? 2.3 : 3.5);
          const knee = a + step * 0.5 + direction;
          line(near ? brown : dark, a, chest + 1, knee, -6 - lift, 2);
          line(dark, knee, -6 - lift, a + step, -2 - lift);
          rect("#393144", a + step, -1 - lift, 2, 2);
        }
        legs(-5, false);
        legs(7, false);
        legs(-9, true);
        legs(3, true);
        rect(dark, -11, chest - 2, 19, 6);
        rect(brown, -10, chest - 3, 17, 6);
        rect(tan, -8, chest - 4, 14, 3);
        rect(milk, -6, chest + 2, 11, 2);
        rect(milk, -11, chest - 2, 2, 4);
        if (baby) for (let j = 0; j < 4; j++) rect(milk, -7 + j * 3, chest - 2 + (j % 2), 2);
        line(milk, -10, chest - 2, -14, chest - 4 + sin(t * 6), 2);
        const hx = 9 + grazing * 6,
          hy = chest - 9 + grazing * (16 + abs(sin(t * 4)) * 1.6);
        line(brown, 4, chest - 2, hx - 1, hy, 5);
        line(tan, 5, chest - 3, hx - 1, hy, 3);
        line(milk, 7, chest, hx, hy + 2, 2);
        line(dark, hx, hy, hx - 4, hy - 5 + sin(t * 4), 2);
        line(brown, hx + 1, hy, hx + 3, hy - 5, 2);
        rect(tan, hx - 1, hy - 2, 6, 6);
        rect(brown, hx + 3, hy + 1, 4, 3);
        rect(milk, hx + 2, hy + 3, 4, 1);
        rect("#352739", hx + 3, hy, 1, 2);
        rect("#342237", hx + 6, hy + 2 + grazing, 2, 2);
        if (grazing > 0.8) grass(hx + 7, 1, t, false);
      });
    }
    function day(t) {
      const ground = H - depth * 0.55;
      if (compact) mill(t, W * 0.82, H - depth * 1.24);
      else mill(t, W * 0.748, H - depth * 0.5);
      for (let i = 0; i < 24; i++)
        grass(W * wrap(i * 0.66 + 0.013 * i * i), H - depth * (0.24 + wrap(0.78 * i) * 0.39), t, i % 4 === 0);
      herd(t, ground);
      const phase = wrap(t / 10);
      const hop = Math.max(0, sin(phase * 4 * Math.PI)) * clamp(2 - phase * 4);
      const pos = (1 - cos(phase * tau)) * W * 0.024;
      at(W * 0.627 - pos, ground - 8 * hop, phase < 0.5 ? 1 : -1, () => {
        rect("#78546a", -4, -6, 10, 6);
        rect("#f1d9bc", -4, -6, 9, 5);
        rect("#fff0d5", 4, -6, 3, 3);
        rect("#724e6c", -7, -7, 6, 6);
        rect("#ffe8bf", -7, -7, 5, 5);
        rect("#ffefd9", -6, -13, 2, 6);
        rect("#ebad9a", -5, -12, 1, 4);
        line("#e4bba4", -3, -8, 0, -12 + sin(t * 4), 2);
        rect("#35223a", -6, -6);
        rect("#fceacf", -6, -1, 3);
        rect("#fff3df", 2, -1, 4);
      });
    }
    function render() {
      ctx.clearRect(0, 0, W, H);
      if (root.dataset.theme === "light") day(clock);
      else night(clock);
    }
    function sync(event) {
      clearTimeout(timer);
      const visible = visibleElements.has(home) && !document.hidden;
      if (event?.type === "palette" || !visible || !moving()) {
        previous = null;
        clearFire();
      }
      if (!visible) return;
      if (moving()) tick();
      else render();
    }
    function tick() {
      const now = performance.now();
      if (previous != null) {
        const seconds = (now - previous) / 1000;
        clock += Math.min(0.1, seconds);
        if (root.dataset.theme === "light") meadowTime += seconds;
      }
      previous = now;
      render();
      timer = setTimeout(tick, 1000 / 24);
    }
    function layout() {
      const width = home.clientWidth,
        height = home.offsetHeight;
      if (!width || !height) return;
      if (attack && meadowTime < attack.land) clearFire();
      compact = width <= 740;
      const scale = Math.max(1.08, Math.min(2.75, width / 720));
      const plate = Math.min(height, Math.max(304, width * 0.67));
      landscape.style.height = height + "px";
      landscape.style.setProperty("--plate-height", plate + "px");
      W = canvas.width = round(width / scale);
      H = canvas.height = round(53 + (0.12 * plate) / scale);
      canvas.style.height = round(H * scale) + "px";
      depth = (plate * 0.091) / scale;
      ctx.imageSmoothingEnabled = false;
      render();
    }
    ["viewport", "palette", "motion"].forEach((type) => events.addEventListener(type, sync));
    layout();
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(home);
    else window.addEventListener("resize", layout);
    sync();
  }

  // Everything below is local sample data. No credentials, remote APIs or polling.
  const reviews = [
    ["Packed in ", "recycled paper", "Environment", 86],
    ["They pay ", "fair wages", "Labor rights", 92],
    ["No ", "animal testing", "Animal welfare", 89],
    ["They publish ", "audit reports", "Governance", 78],
  ];
  const subscribers = [15042, 15046, 15051, 15062, 15066, 15074, 15081, 15088, 15092];
  const stages = [
    ["Checking ID", 1],
    ["File matched", 2],
    ["Verified", 3],
    ["Verified", 3],
  ];
  function setupDemos() {
    const review = find('[data-id="conscia"]');
    const audience = find('[data-id="socialdash"]');
    const registry = find('[data-id="certichain"]');
    const phrase = find(".review-phrase", review);
    const topic = find(".metric", review);
    const value = find(".demo-number", review);
    const meter = find(".meter b", review);
    const count = find(".demo-number", audience);
    const gain = find(".delta", audience);
    const verdict = find(".verdict", registry);
    const steps = list(".steps i", registry);

    function showReview(i) {
      const [start, keyword, label, score] = reviews[i % reviews.length];
      const phraseMark = document.createElement("mark");
      phraseMark.textContent = keyword;
      phrase.replaceChildren("“" + start, phraseMark, ".”");
      topic.textContent = label;
      value.textContent = score + "%";
      meter.style.transform = "scaleX(" + score / 100 + ")";
    }
    function showAudience(i) {
      const n = subscribers[i % subscribers.length];
      count.textContent = formatCount.format(n);
      gain.textContent = "+" + (n - 14960) + " today";
    }
    function showRegistry(i) {
      const [text, level] = stages[i % stages.length];
      verdict.textContent = text;
      steps.forEach((step, k) => step.classList.toggle("done", k < level));
    }
    const demonstrations = [
      { card: review, render: showReview, period: 4000, index: 0, still: 0 },
      { card: audience, render: showAudience, period: 2000, index: 0, still: 0 },
      { card: registry, render: showRegistry, period: 1700, index: 0, still: 2 },
    ];
    function sync() {
      for (const d of demonstrations) {
        if (moving() && visibleElements.has(d.card)) {
          if (d.timer) continue;
          d.render(d.index);
          d.timer = setInterval(() => d.render(++d.index), d.period);
        } else {
          clearInterval(d.timer);
          d.timer = null;
          if (root.dataset.motion === "off") d.render(d.still);
        }
      }
    }
    events.addEventListener("motion", sync);
    events.addEventListener("viewport", sync);
    sync();
  }

  // All character targets are independent of the links and demo state.
  // Only allocate the sand effect while a visitor is playing with a sprite.
  // Projectiles use viewport coordinates so the header and the world below it
  // can share a firing path, even when the target moves or the user scrolls.
  function fireAt(target, impact, aim = { x: 0.5, y: 0.5 }) {
    const flight = moving() && target.animate;
    cue("laser", 1, target.matches(".traveler") ? 1.18 : 1.04);
    if (!flight) {
      impact();
      return;
    }
    const bolt = document.createElement("i");
    bolt.className = "pixel-bullet";
    bolt.setAttribute("aria-hidden", "true");
    const locate = () => {
      const bounds = target.getBoundingClientRect();
      return { x: bounds.left + bounds.width * aim.x, y: bounds.top + bounds.height * aim.y };
    };
    const end = locate();
    const start = {
      x: innerWidth * 0.5 + (end.x < innerWidth * 0.5 ? 1 : -1) * Math.min(innerWidth * 0.3, 215),
      y:
        end.y < innerHeight * 0.68
          ? Math.min(innerHeight - 16, end.y + Math.min(445, innerHeight * 0.6))
          : innerHeight - 6,
    };
    const duration = 185 + Math.min(55, Math.hypot(start.x - end.x, start.y - end.y) / 10);
    const clock = performance.now();
    let frame,
      timer,
      done = false;
    function finish() {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      bolt.remove();
      if (moving() && target.isConnected) {
        const point = locate();
        const flash = document.createElement("i");
        flash.className = "pixel-impact";
        flash.setAttribute("aria-hidden", "true");
        flash.style.left = point.x + "px";
        flash.style.top = point.y + "px";
        document.body.append(flash);
        const ring = flash.animate(
          [
            { scale: ".28", opacity: 1 },
            { scale: "1.12", opacity: 1, offset: 0.37 },
            { scale: "1.7", opacity: 0 },
          ],
          205,
        );
        ring.onfinish = ring.oncancel = () => flash.remove();
      }
      impact();
    }
    function update(now) {
      const u = Math.max(0, (now - clock) / duration);
      if (!moving() || u >= 1 || !target.isConnected) {
        finish();
        return;
      }
      const point = locate(),
        dx = point.x - start.x,
        dy = point.y - start.y;
      const x = start.x + dx * u,
        y = start.y + dy * u;
      bolt.style.transform = "translate3d(" + x + "px," + y + "px,0) rotate(" + Math.atan2(dy, dx) + "rad)";
      frame = requestAnimationFrame(update);
    }
    document.body.append(bolt);
    timer = setTimeout(finish, duration + 55);
    update(clock);
  }

  function setupCharacters() {
    const targets = list(".pixel-target");
    const active = new Map();
    const colors = {
      suit: ["#fff4ff", "#c9a5ff", "#9d70ed", "#5c37ae", "#523e8a", "#57edf6"],
      crab: ["#befff1", "#6cfce2", "#51d3c3", "#18b5ae", "#108186", "#204561"],
      green: ["#d7fff5", "#67eaaa", "#48d3b3", "#279485", "#a3eed4", "#31346a"],
      blue: ["#fff5cc", "#aac7ff", "#76afff", "#3970d8", "#4847b6", "#804ed2"],
    };
    function colorFor(button) {
      if (button.closest(".profile:first-child"))
        return ["#ffedc1", "#ffb946", "#e67329", "#9b72f6", "#f8fbff"];
      if (button.closest(".profile:nth-child(2)")) return colors.blue;
      if (button.matches(".crab")) return colors.crab;
      if (button.closest('[data-id="conscia"]')) return colors.green;
      if (button.closest('[data-id="certichain"]')) return colors.blue;
      return colors.suit;
    }

    // A miniature transparent canvas moves with the button, so the grains
    // stay attached to the same floor while scrolling or changing orientation.
    function scatter(button, w, h, side) {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return { draw() {}, clear() {} };
      canvas.className = "sand";
      canvas.setAttribute("aria-hidden", "true");
      const scale = Math.min(2, devicePixelRatio || 1);
      const bw = w * 2.7,
        bh = h * 2.1;
      canvas.width = Math.ceil(bw * scale);
      canvas.height = Math.ceil(bh * scale);
      ctx.scale(scale, scale);
      ctx.imageSmoothingEnabled = false;
      const palette = colorFor(button);
      const grains = [];
      const ground = bh - h * 0.38;
      const step = Math.max(1.65, w / 22);
      const count = Math.min(340, Math.max(76, Math.floor(((w * h) / (step * step)) * 0.7)));
      const wide = w > h * 1.3;
      for (let i = 0; i < count; i++) {
        const offset = Math.random() - 0.5;
        const row = Math.random();
        const spark = i < 10;
        const x = bw / 2 + (spark ? 0 : offset * w * 0.92 + side * 0.055 * w);
        const y = ground - h * (spark ? 0.58 : row * (wide ? 0.75 : 0.79));
        const size = step * (0.62 + Math.random() * 0.85);
        grains.push({
          x,
          y,
          size,
          color: spark ? "#fff3ac" : palette[Math.floor(Math.random() * palette.length)],
          start: spark ? 0 : 196 + row * 305 + Math.random() * 95,
          vx: (Math.random() - 0.5) * w * (spark ? 1.75 : 0.7) + offset * w * 0.32,
          lift: (0.025 + Math.random() * (spark ? 0.86 : 0.16)) * h,
          floor: ground + Math.random() * step * 1.3 - step * 2.8 * (1 - Math.abs(offset * 2)),
          duration: spark ? 265 : 205 + Math.random() * 150,
          sweep: (0.08 + Math.random() * 0.24) * w * side,
          life: spark ? 235 : 845 + Math.random() * 240,
        });
      }
      button.append(canvas);
      function draw(ms) {
        ctx.clearRect(0, 0, bw, bh);
        for (const grain of grains) {
          if (ms < grain.start || ms > grain.life + 170) continue;
          const u = Math.min(1, (ms - grain.start) / grain.duration);
          const fade = Math.max(0, (ms - grain.life) / 170);
          const x = grain.x + grain.vx * u + grain.sweep * fade;
          const y =
            grain.y + (grain.floor - grain.y) * u * u - 4 * grain.lift * u * (1 - u) + fade * fade * h * 0.17;
          const px = Math.ceil(grain.size * (1 - fade));
          ctx.fillStyle = grain.color;
          ctx.fillRect(Math.round(x), Math.round(y), px, px);
        }
      }
      return { draw, clear: () => canvas.remove() };
    }

    function hit(button) {
      if (active.has(button)) return;
      const art = find(".pixel-art", button);
      const { width, height } = button.getBoundingClientRect();
      if (!width || !height) return;
      const isTrack = Boolean(button.closest(".track"));
      cue("burst", 0.9, isTrack ? 1.15 : 1);
      const side = button.matches(".crab") ? -1 : 1;
      let animation, grains, frame, reset;
      // Pause the moving platform itself. Other sprites and project demos keep running.
      button.classList.add("is-hit");
      button.setAttribute("aria-disabled", "true");
      if (isTrack) events.dispatchEvent(new Event("track"));
      const restore = () => {
        if (!active.delete(button)) return;
        clearTimeout(reset);
        cancelAnimationFrame(frame);
        animation?.cancel();
        grains?.clear();
        button.classList.remove("is-hit", "still-hit");
        button.removeAttribute("aria-disabled");
        if (isTrack) events.dispatchEvent(new Event("track"));
      };
      active.set(button, restore);
      if (!moving() || !art.animate) {
        button.classList.add("still-hit");
        reset = setTimeout(restore, 650);
        return;
      }
      const length = 1810;
      const tip = side * 66;
      const pose = "translate(6%, 17%) rotate(" + tip + "deg) scale(.92)";
      const normal = "translate(0,0) rotate(0deg) scale(1)";
      const step = (time, transform, cut = 0, opacity = 1, brightness = 1) => ({
        offset: time / length,
        transform,
        opacity,
        clipPath: "inset(0 0 " + cut + "% 0)",
        filter: "brightness(" + brightness + ")",
      });
      animation = art.animate(
        [
          step(0, normal),
          step(54, "translateY(-9%) scale(1.07)", 0, 1, 2.25),
          step(112, "translateY(-14%) rotate(" + tip * 0.48 + "deg) scale(.97)"),
          step(224, pose),
          step(286, pose, 9),
          step(362, pose, 32),
          step(441, pose, 57, 0.89),
          step(584, pose, 100, 0),
          step(1165, normal, 100, 0),
          step(1230, "translateY(-5%) scale(.72)", 88, 0.65, 2.4),
          step(1420, "translateY(-16%) scale(.92)", 0, 1, 1.48),
          step(1590, "translateY(3%) scale(1.06,.89)"),
          step(1680, "translateY(-5%) scale(.96,1.04)"),
          step(length, normal),
        ],
        { duration: length, fill: "both" },
      );
      // Keep the fall and the first burst on the same frame even on a busy screen.
      if (document.timeline.currentTime !== null) animation.startTime = document.timeline.currentTime;
      grains = scatter(button, width, height, side);
      function paint() {
        const elapsed = animation.currentTime || 0;
        if (elapsed > 1260) {
          grains.clear();
          return;
        }
        grains.draw(elapsed);
        frame = requestAnimationFrame(paint);
      }
      frame = requestAnimationFrame(paint);
      animation.onfinish = restore;
      animation.oncancel = restore;
    }
    for (const button of targets) {
      button.addEventListener("click", () => {
        if (button.hasAttribute("aria-disabled")) return;
        button.classList.add("aimed");
        button.setAttribute("aria-disabled", "true");
        const track = button.closest(".track");
        if (track) events.dispatchEvent(new Event("track"));
        fireAt(button, () => {
          button.classList.remove("aimed");
          button.removeAttribute("aria-disabled");
          hit(button);
          if (track && !active.has(button)) events.dispatchEvent(new Event("track"));
        });
      });
      // Stabilise just the pressed target so small moving characters can be tapped.
      const release = () => {
        if (!button.classList.contains("pressed")) return;
        button.classList.remove("pressed");
        if (button.closest(".track")) events.dispatchEvent(new Event("track"));
      };
      button.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        if (event.isTrusted && button.setPointerCapture) button.setPointerCapture(event.pointerId);
        button.classList.add("pressed");
        if (button.closest(".track")) events.dispatchEvent(new Event("track"));
      });
      button.addEventListener("pointerup", release);
      button.addEventListener("lostpointercapture", release);
      button.addEventListener("pointercancel", release);
    }
    events.addEventListener("motion", () => {
      if (!moving()) for (const restore of Array.from(active.values())) restore();
    });
  }

  // Effects are short-lived and never own a hit area. They follow the
  // containing card even if the visitor scrolls while a shot is in flight.
  const sparks = ["#fff6d5", "#ffe266", "#ff864d", "#ff464f", "#fff"];
  const berry = ["#ffebf6", "#ff94c2", "#ff2555", "#ff6684", "#c90c5f"];
  const frost = ["#f4efff", "#91f6ff", "#ccb6ff", "#9069ff", "#39dcc0"];

  function particleCanvas(host, x, y, radius) {
    const surface = document.createElement("canvas");
    const r = Math.ceil(radius);
    surface.width = surface.height = r * 2;
    surface.className = "particle-fx";
    surface.setAttribute("aria-hidden", "true");
    surface.style.left = x - r + "px";
    surface.style.top = y - r + "px";
    host.append(surface);
    return surface;
  }
  function runEffect(canvas, duration, draw, done) {
    const ctx = canvas.getContext("2d");
    const start = performance.now();
    let raf = 0,
      timeout = 0;
    function finish() {
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
      canvas.remove();
      done?.();
    }
    function step(now) {
      const ms = Math.max(0, now - start);
      if (!ctx || !moving() || ms >= duration || !canvas.isConnected) {
        finish();
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      draw(ctx, ms / duration);
      raf = requestAnimationFrame(step);
    }
    // Draw before hiding the source, even on a slow display. A fallback
    // finishes the effect if the tab stops receiving animation frames.
    timeout = setTimeout(finish, duration + 40);
    step(start);
  }
  function burst(host, x, y, radius, colors, kind) {
    if (!moving()) return;
    const cloud = particleCanvas(host, x, y, radius);
    const heart = kind === "heart",
      blast = kind === "blast";
    const center = cloud.width / 2;
    const grains = Array.from({ length: heart ? 85 : blast ? 67 : 30 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.16 + 0.72 * Math.random()) * center;
      return {
        dx: Math.cos(angle) * speed,
        dy: Math.sin(angle) * speed,
        size: 1 + Math.floor(Math.random() * (heart ? 3 : 5)),
        color: colors[i % colors.length],
        life: 0.5 + Math.random() * 0.5,
      };
    });
    runEffect(cloud, heart ? 790 : blast ? 660 : 395, (ctx, p) => {
      if (blast && p < 0.52) {
        ctx.globalAlpha = 1 - p / 0.52;
        ctx.strokeStyle = colors[1];
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(center, center, center * (0.12 + p * 1.2), 0, 2 * Math.PI);
        ctx.stroke();
      }
      for (const grain of grains) {
        const u = p / grain.life;
        if (u >= 1) continue;
        const travel = 1 - (1 - u) * (1 - u);
        const gx = center + grain.dx * travel * (heart ? 0.72 : 1);
        const gy =
          center +
          grain.dy * travel * (heart ? 0.46 : 1) +
          center * (heart ? 1.46 * u * u - 0.76 * u : 0.35 * u * u);
        const w = Math.max(1, Math.round(grain.size * (1 - u * 0.72)));
        ctx.globalAlpha = Math.min(1, 3 * (1 - u));
        ctx.fillStyle = grain.color;
        ctx.fillRect(Math.round(gx), Math.round(gy), w, w);
      }
    });
  }

  // Sample the supplied photo into a tiny mosaic at the moment of a knockout.
  // Drawing each tile directly also works in an offline file:// tab, where
  // reading the canvas with getImageData may be restricted.
  function crumble(card, done) {
    const source = find(".photo img", card);
    if (!source.naturalWidth) return done();
    const cols = card.clientWidth < 210 ? 32 : 52;
    const rows = Math.round((cols * source.naturalHeight) / source.naturalWidth);
    const sample = document.createElement("canvas");
    sample.width = cols;
    sample.height = rows;
    const brush = sample.getContext("2d");
    if (!brush) return done();
    brush.drawImage(source, 0, 0, cols, rows);
    const surface = document.createElement("canvas");
    surface.className = "portrait-dust";
    surface.width = cols * 10;
    surface.height = rows * 8;
    surface.setAttribute("aria-hidden", "true");
    card.append(surface);
    const grains = Array.from({ length: cols * rows }, (_, i) => {
      const col = i % cols,
        row = Math.floor(i / cols);
      const dx = (col - cols * 0.5) * 5;
      const dy = (row - rows * 0.5) * 5;
      // Continue the tilt and downward momentum of the falling card.
      return {
        col,
        row,
        x: cols * 5 + dx * 0.95 - dy * 0.18,
        y: rows * 3.42 + dx * 0.18 + dy * 0.95,
        delay: (1 - row / rows) * 0.28 + Math.random() * 0.09,
        wind: Math.random() * 60 - 39 + dx * 0.15,
        end: rows * 6.75 + Math.random() * 10 - 20 * (1 - Math.abs(dx) / (cols * 2.5)),
        fade: 0.72 + Math.random() * 0.28,
      };
    });
    runEffect(
      surface,
      950,
      (ctx, p) => {
        ctx.imageSmoothingEnabled = false;
        for (const g of grains) {
          if (p >= g.fade) continue;
          const t = Math.max(0, (p - g.delay) / (g.fade - g.delay));
          const fall = Math.min(1, t * 1.54);
          const drift = Math.max(0, (t - 0.65) / 0.35);
          const x = g.x + g.wind * fall + drift * drift * 49;
          const y = g.y + (g.end - g.y) * fall * fall - 8 * fall * (1 - fall) + drift * 10;
          const w = Math.max(1, Math.ceil(5.3 - t * 4.9));
          ctx.globalAlpha = 1 - drift;
          ctx.drawImage(sample, g.col, g.row, 1, 1, Math.round(x), Math.round(y), w, w);
        }
      },
      done,
    );
  }

  function setupHearts() {
    const card = find(".player");
    const trigger = find(".heart-trigger", card);
    const hearts = list(".health .ico", card);
    const status = find(".heart-status", card);
    const badge = find(".player-tag", card);
    const frame = find(".frame", card);
    const body = find(".tilt-card", card);
    const talk = find(".retort", card);
    const counter = find(".respawn-count", card);
    const gun = find(".blaster", card);
    const home = find("#home");
    const words = [
      ["Nice try!", "You won’t win!"],
      ["Can’t catch me!", "One life left!"],
      ["My turn!", "Not so fast!"],
    ];
    let remaining = hearts.length,
      round = 0;
    let reply, recoil, caption, shake, damage;
    function announce(message) {
      status.textContent = message;
      trigger.setAttribute("aria-label", "Hit portrait. " + message);
    }
    function centerOf(el) {
      const box = el.getBoundingClientRect(),
        area = card.getBoundingClientRect();
      return { x: box.left + box.width / 2 - area.left, y: box.top + box.height / 2 - area.top };
    }
    function countershot(from, to) {
      if (!moving() || !card.animate) return;
      const beam = document.createElement("i");
      beam.setAttribute("aria-hidden", "true");
      beam.className = "pulse-shot incoming";
      card.append(beam);
      const direction = Math.atan2(to.y - from.y, to.x - from.x);
      const pose = (point, scale) =>
        "translate(" + point.x + "px," + point.y + "px) rotate(" + direction + "rad) scale(" + scale + ")";
      const motion = beam.animate(
        [
          { transform: pose(from, 0.45), opacity: 0 },
          { transform: pose(from, 0.85), opacity: 1, offset: 0.1 },
          { transform: pose(to, 1.65), opacity: 1 },
        ],
        { duration: 235, easing: "ease-in" },
      );
      motion.oncancel = motion.onfinish = () => beam.remove();
    }
    function answer() {
      if (!moving() || !visibleElements.has(home)) return releaseTurn();
      const start = centerOf(gun);
      start.x -= gun.clientWidth * 0.36;
      const target = {
        x: -Math.min(card.getBoundingClientRect().left - 12, Math.max(150, card.clientWidth * 0.85)),
        y: card.clientHeight * 1.22,
      };
      cue("laser", 0.85, 0.74);
      cue("blast", 0.4, 1.45, 0.225);
      countershot(start, target);
      burst(card, start.x, start.y, 34, sparks, "muzzle");
      reply = setTimeout(() => {
        if (!moving() || !visibleElements.has(home)) return releaseTurn();
        reply = setTimeout(releaseTurn, 115);
        const screen = document.createElement("div");
        screen.className = "damage-edges";
        screen.setAttribute("aria-hidden", "true");
        document.body.append(screen);
        damage = screen.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], 420);
        damage.oncancel = damage.onfinish = () => screen.remove();
        const amplitude = innerWidth < 600 ? 3 : 6;
        shake = home.animate(
          [
            [0, 0],
            [-1, 0.5],
            [0.85, -0.35],
            [-0.7, -0.4],
            [0.35, 0.4],
            [-0.2, 0],
            [0, 0],
          ].map(([x, y]) => ({
            translate: x * amplitude + "px " + y * amplitude + "px",
          })),
          { duration: 260, easing: "ease-out" },
        );
      }, 226);
    }
    function taunt() {
      talk.textContent = words[round % words.length][hearts.length - remaining - 1];
      talk.hidden = false;
      clearTimeout(caption);
      caption = setTimeout(() => {
        talk.hidden = true;
      }, 1750);
      if (!moving() || !card.animate) return releaseTurn();
      talk.animate(
        [
          { scale: ".7", opacity: 0 },
          { scale: "1.07", offset: 0.66 },
          { scale: "1", opacity: 1 },
        ],
        210,
      );
      if (remaining > 0) {
        gun.animate(
          [
            { opacity: 0, translate: "12px 0" },
            { opacity: 1, translate: "0 0", offset: 0.3 },
            { opacity: 1, translate: "0 0", offset: 0.5 },
            { opacity: 1, translate: "9px -4px", offset: 0.57 },
            { opacity: 1, translate: "0 0", offset: 0.78 },
            { opacity: 0, translate: "10px 0" },
          ],
          850,
        );
        reply = setTimeout(answer, 415);
      }
    }
    function popHeart(heart) {
      const at = centerOf(heart);
      const clone = heart.cloneNode(true);
      clone.classList.remove("spent");
      clone.classList.add("lost-heart");
      clone.style.left = at.x + "px";
      clone.style.top = at.y + "px";
      card.append(clone);
      const rise = clone.animate(
        [
          { transform: "translate(-50%,-50%)" },
          { transform: "translate(-50%,-135%) scale(1.35) rotate(-12deg)", offset: 0.65 },
          { transform: "translate(-50%,-135%) scale(1.6)", opacity: 0 },
        ],
        230,
      );
      rise.oncancel = rise.onfinish = () => clone.remove();
      setTimeout(() => burst(card, at.x, at.y - clone.clientHeight * 0.85, 46, berry, "heart"), 150);
    }
    function reform() {
      counter.hidden = true;
      card.classList.remove("refilling", "vanished");
      badge.textContent = "P1";
      remaining = hearts.length;
      round++;
      firing = false;
      shots.length = 0;
      trigger.removeAttribute("aria-disabled");
      hearts.forEach((heart, i) => {
        heart.classList.remove("spent");
        if (moving() && heart.animate)
          heart.animate([{ scale: ".4" }, { scale: "1.25" }, { scale: "1" }], {
            duration: 255,
            delay: i * 70,
          });
      });
      if (moving() && body.animate)
        body.animate(
          [
            { opacity: 0, scale: ".82", clipPath: "inset(100% -30% 0 -30%)" },
            { opacity: 1, scale: "1.03", clipPath: "inset(-30% -30% -30% -30%)", offset: 0.73 },
            { opacity: 1, scale: "1", clipPath: "inset(-30% -30% -30% -30%)" },
          ],
          390,
        );
      announce("All three hearts restored.");
    }
    function countdown() {
      counter.hidden = false;
      counter.textContent = "Respawn in 3";
      setTimeout(() => {
        counter.textContent = "Respawn in 2";
      }, 1000);
      setTimeout(() => {
        counter.textContent = "Respawn in 1";
      }, 2000);
      setTimeout(reform, 3000);
    }
    function fall() {
      cue("blast", 0.77, 0.93, moving() ? 0.27 : 0.1);
      clearTimeout(reply);
      clearTimeout(caption);
      talk.hidden = true;
      gun.getAnimations?.().forEach((a) => a.cancel());
      card.classList.add("refilling");
      trigger.setAttribute("aria-disabled", "true");
      announce("No hearts left. Respawning in three seconds.");
      if (!moving() || !body.animate) {
        card.classList.add("vanished");
        countdown();
        return;
      }
      const falling = body.animate(
        [
          { translate: "0 0", rotate: "0deg" },
          { translate: "0 -4%", rotate: "-3deg", offset: 0.27 },
          { translate: "0 8%", rotate: "11deg" },
        ],
        { duration: 340, easing: "ease-in", fill: "forwards" },
      );
      let finished = false;
      function dissolve() {
        if (finished) return;
        finished = true;
        falling.cancel();
        if (moving()) crumble(card, countdown);
        else countdown();
        card.classList.add("vanished");
      }
      falling.onfinish = dissolve;
      setTimeout(dissolve, 410);
    }
    // Queue at most the three remaining hearts. Each hit and its reply
    // complete before the next tap is consumed, even on a fast double tap.
    const shots = [];
    let firing = false;
    function nextTurn() {
      if (firing || !shots.length || !remaining) return;
      firing = true;
      const aim = shots[0];
      trigger.classList.add("in-flight");
      fireAt(
        trigger,
        () => {
          trigger.classList.remove("in-flight");
          shots.shift();
          const heart = hearts[--remaining];
          const bounds = card.getBoundingClientRect();
          const area = trigger.getBoundingClientRect();
          const point = {
            x: area.left - bounds.left + area.width * aim.x,
            y: area.top - bounds.top + area.height * aim.y,
          };
          cue("burst", 0.64, 1 + remaining * 0.1);
          const animate = moving() && !!card.animate;
          if (animate) {
            popHeart(heart);
            burst(card, point.x, point.y, Math.min(60, bounds.width * 0.34), sparks, "hit");
            recoil?.cancel();
            recoil = frame.animate(
              [{ scale: "1" }, { scale: ".975", filter: "brightness(1.2)" }, { scale: "1" }],
              200,
            );
          }
          heart.classList.add("spent");
          if (!remaining) {
            trigger.setAttribute("aria-disabled", "true");
            if (animate) setTimeout(fall, 175);
            else fall();
            return;
          }
          announce(remaining + (remaining === 1 ? " heart" : " hearts") + " left.");
          taunt();
        },
        aim,
      );
    }
    function releaseTurn() {
      firing = false;
      if (!visibleElements.has(home) || document.hidden) shots.length = 0;
      nextTurn();
    }
    trigger.addEventListener("click", (event) => {
      if (!remaining || shots.length >= remaining) return;
      const bounds = trigger.getBoundingClientRect();
      const ratio = (n) => Math.max(0.05, Math.min(0.95, n));
      shots.push(
        event.detail
          ? {
              x: ratio((event.clientX - bounds.left) / bounds.width),
              y: ratio((event.clientY - bounds.top) / bounds.height),
            }
          : { x: 0.48, y: 0.65 },
      );
      nextTurn();
    });
    events.addEventListener("motion", () => {
      if (!moving()) {
        clearTimeout(reply);
        shots.length = 0;
        shake?.cancel();
        damage?.cancel();
        recoil?.cancel();
        if (remaining && !trigger.classList.contains("in-flight")) releaseTurn();
      }
    });
  }

  function setupTravelers() {
    // Retain each button and its focus, flight path, hit lock and respawn
    // timer. Only the artwork and accessible name change with the sky.
    const daylightColors = {
      dragon: ["#0d8683", "#20cf9e", "#ff9641", "#fff19c", "#1f3458"],
      eagle: ["#855032", "#cd8747", "#ffbd3d", "#fff8d8", "#34253f"],
      swallow: ["#4bbfff", "#fff3e0", "#ff704b", "#235fd4", "#302453"],
      finch: ["#fab836", "#ffdd4c", "#ef8746", "#fff0b1", "#552e49"],
      hummingbird: ["#25baa8", "#88ffc3", "#776fd5", "#ee518e", "#402856"],
    };
    for (const traveler of list(".traveler")) {
      const ship = find(".ship", traveler);
      const species = traveler.dataset.day;
      const template = find("#day-" + species);
      const dayArt = template.content.firstElementChild.cloneNode(true);
      const nightArt = ship.firstElementChild;
      const nightClasses = Array.from(traveler.classList).filter((token) => token !== "traveler");
      const nightLabel = traveler.getAttribute("aria-label");
      const section = traveler.closest("section").id;
      const places = { about: "About", work: "Projects", journey: "Journey", research: "Research" };
      const dayLabel =
        "Shoot the " + template.dataset.name + (section === "home" ? "" : " near " + places[section]);
      function matchSky() {
        const day = root.dataset.theme === "light";
        if (day === traveler.classList.contains("daylight")) return;
        traveler.classList.toggle("daylight", day);
        for (const token of nightClasses) traveler.classList.toggle(token, !day);
        ship.replaceChildren(day ? dayArt : nightArt);
        traveler.setAttribute("aria-label", day ? dayLabel : nightLabel);
      }
      events.addEventListener("palette", matchSky);
      matchSky();
      function release() {
        traveler.classList.remove("holding");
      }
      traveler.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        traveler.classList.add("holding");
        if (event.isTrusted) traveler.setPointerCapture?.(event.pointerId);
      });
      for (const type of ["pointerup", "lostpointercapture", "pointercancel"]) {
        traveler.addEventListener(type, release);
      }
      traveler.addEventListener("click", () => {
        if (traveler.hasAttribute("aria-disabled")) return;
        traveler.setAttribute("aria-disabled", "true");
        traveler.classList.add("aimed");
        fireAt(traveler, () => {
          traveler.classList.remove("aimed");
          traveler.classList.add("popped");
          const rocket = traveler.classList.contains("rocket");
          const daylight = traveler.classList.contains("daylight");
          if (rocket) cue("blast");
          else if (daylight) cue("burst", 0.78, species === "dragon" ? 0.93 : 1.28);
          else cue("burst", 0.88, 1.08);
          const width = traveler.clientWidth,
            height = traveler.clientHeight;
          if (moving() && ship.animate) {
            const color = daylight ? daylightColors[species] : rocket ? sparks : frost;
            burst(traveler, width / 2, height / 2, rocket ? 72 : 55, color, "blast");
            if (rocket)
              setTimeout(() => {
                if (traveler.classList.contains("rocket"))
                  burst(traveler, width * 0.28, height * 0.6, 42, berry, "blast");
              }, 100);
            ship.animate(
              [
                { scale: 1, opacity: 1 },
                { scale: 1.32, opacity: 1, filter: "brightness(2.2)" },
                { scale: 0.4, opacity: 0 },
              ],
              165,
            );
          }
          setTimeout(() => {
            traveler.classList.remove("popped");
            traveler.removeAttribute("aria-disabled");
            if (moving() && ship.animate)
              ship.animate([{ scale: 0 }, { scale: 1.18, offset: 0.7 }, { scale: 1 }], 345);
          }, 1750);
        });
      });
    }
  }

  // A single clock runs the CRT and cat whenever the desk is in view.
  function setupDesk() {
    const room = find(".room");
    const fur = find(".desk-cat", room).getContext("2d");
    const crt = find(".monitor", room).getContext("2d");
    if (!fur || !crt) return;
    const pet = find(".cat-pet", room);
    const heart = find("svg", pet);
    let tracking = false,
      held = false;
    function placeCat(x, y, width, height) {
      if (x + width / 2 < 0 || x - width / 2 >= 416 || y - height >= 208) return;
      tracking = true;
      const style = pet.style;
      style.left = (x / 416) * 100 + "%";
      style.top = ((y - height / 2) / 208) * 100 + "%";
      style.width = (width / 416) * 100 + "%";
      style.height = (height / 208) * 100 + "%";
    }
    function releasePet() {
      held = false;
    }
    pet.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      held = true;
      if (event.isTrusted) pet.setPointerCapture?.(event.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"])
      pet.addEventListener(type, releasePet);
    pet.addEventListener("click", () => {
      if (pet.hidden || pet.hasAttribute("aria-disabled")) return;
      pet.setAttribute("aria-disabled", "true");
      cue("meow", night ? 0.82 : 1, night ? 0.94 : 1);
      heart.removeAttribute("hidden");
      if (moving() && heart.animate) {
        heart.animate(
          [
            { opacity: 0, transform: "translateY(12px) scale(.5)" },
            { opacity: 1, transform: "translateY(0) scale(1.2)", offset: 0.22 },
            { opacity: 1, transform: "translateY(-7px) scale(1)", offset: 0.63 },
            { opacity: 0, transform: "translateY(-18px) scale(.88)" },
          ],
          830,
        );
      }
      setTimeout(() => {
        pet.removeAttribute("aria-disabled");
        heart.setAttribute("hidden", "");
      }, 850);
    });

    const atlas = new Image();
    atlas.decoding = "async";
    let night = root.dataset.theme === "dark";
    let elapsed = 0,
      previous = null,
      timer = 0;
    // Crops are aligned at the paws, rather than the centre of each pose.
    const poses = [
      [30, 22, 323, 257],
      [415, 27, 322, 251],
      [799, 30, 326, 249],
      [1183, 30, 327, 249],
      [34, 368, 333, 261],
      [463, 352, 220, 280],
      [847, 352, 220, 279],
      [1170, 424, 331, 177],
      [115, 681, 196, 324],
      [414, 698, 319, 306],
      [798, 768, 303, 191],
      [1182, 762, 303, 197],
    ];
    const ease = (t) => t * t * (3 - 2 * t);
    const mix = (a, b, t) => a + (b - a) * ease(t);
    // Render the high resolution poses at the same pixel density as the desk.
    function cat(pose, x, y, w, mirror = false, breath = 0) {
      if (!atlas.naturalWidth) return;
      const [sx, sy, sw, sh] = poses[pose];
      const h = (w * sh) / sw + breath;
      placeCat(x, y, w, h);
      fur.save();
      fur.scale(3, 3);
      fur.translate(x, y);
      if (mirror) fur.scale(-1, 1);
      fur.scale(1, 0.13);
      fur.beginPath();
      fur.arc(0, 0, w * 0.42, 0, Math.PI * 2);
      fur.fillStyle = night ? "#210f29a8" : "#5c221d77";
      fur.fill();
      fur.scale(1, 1 / 0.13);
      fur.drawImage(atlas, sx, sy, sw, sh, -w / 2, -h, w, h);
      fur.restore();
    }
    function walk(t, duration, a, b) {
      const p = t / duration;
      const x = a + (b - a) * p;
      const step = Math.floor(Math.abs(x - a) / 10) % 4;
      const feet = 181 + Math.min(1, (338 - x) / 120) * 4;
      cat(step, x, feet + (step % 2) * 0.7, 78, b > a);
    }
    function morning(t) {
      t %= 19;
      if (t < 1.4) cat(4, 341, 180, 78);
      else if (t < 4.4) walk(t - 1.4, 3, 341, 219);
      else if (t < 4.8) cat(4, 219, 185, 78);
      else if (t < 8.4) {
        const blink = (t > 5.5 && t < 5.7) || (t > 7.8 && t < 8.05);
        cat(blink ? 6 : 5, 220, 185, 52, false, 0.55 * Math.sin(3 * t));
      } else if (t < 8.85) cat(4, 219, 185, 78, true);
      else if (t < 14.35) walk(t - 8.85, 5.5, 219, 471);
      else if (t > 16.25) walk(t - 16.25, 2.75, 471, 341);
    }
    function evening(t) {
      if (t < 1.3) {
        // Paws catch the near edge, then the hind legs push up onto the quilt.
        cat(8, 360, mix(291, 228, Math.min(t / 0.82, 1)), 44);
      } else if (t < 1.97) {
        const u = (t - 1.3) / 0.67;
        cat(9, mix(371, 358, u), mix(218, 181, u), 68);
      } else if (t < 2.63) walk(t - 1.97, 0.66, 357, 337);
      else if (t < 3.1) cat(4, 337, 181, 77);
      else if (t < 3.84) cat(7, 337, 181, 81);
      else {
        const twitch = t % 7.2 < 0.25;
        cat(twitch ? 11 : 10, 337, 181, 75, false, Math.sin(t * 2.35) * 1.05);
      }
    }

    // A 96 by 64 pixel display. Both games are original self-playing loops.
    const px = (x, y, w, h, color) => {
      crt.fillStyle = color;
      crt.fillRect(Math.round(x), Math.round(y), w, h);
    };
    const aqua = "#6ffff4",
      lemon = "#ffdb66",
      coral = "#ff7298",
      violet = "#ab89ff";
    function stars(t) {
      for (let i = 0; i < 18; i++) {
        const x = 99 - ((i * 51 + t * (1 + (i % 4))) % 100);
        px(x, (i * 17 + 2) % 53, i % 3 === 0 ? 2 : 1, 1, i % 3 === 0 ? "#72bdda" : "#456fab");
      }
    }
    function orbitPatrol(t) {
      stars(t * 2);
      const player = 30 + Math.sin(t * 2.7) * 15;
      for (let i = 0; i < 4; i++) {
        const x = 95 - ((t * 28 + i * 28) % 112);
        const y = 30 + Math.sin((t - (x - 21) / 80) * 2.7) * 15;
        if (x < 22) continue;
        px(x, y - 3, 9, 7, violet);
        px(x + 2, y - 5, 5, 11, violet);
        px(x + 1, y - 1, 5, 2, "#341351");
        px(x - 1, y + 4, 2, 3, coral);
        px(x + 8, y + 4, 2, 3, coral);
      }
      for (let d = 0; d < 3; d++) {
        const x = (t * 80 + 30 * d) % 90;
        px(23 + x, 30 + Math.sin((t - x / 80) * 2.7) * 15, 6, 2, lemon);
      }
      px(4, player - 1, 8, 3, coral);
      px(10, player - 6, 5, 13, aqua);
      px(13, player - 3, 6, 7, "#fff");
      px(18, player - 1, 5, 3, aqua);
      px(11, player - 1, 5, 3, "#4f4ecc");
    }
    function jumpQuest(t) {
      stars(t);
      for (let i = 0; i < 6; i++) {
        const x = 113 - ((24 * i + t * 8) % 144);
        const peak = 15 - (i % 3) * 4;
        px(x - 9, 48 - peak, 20, peak, "#384797");
        px(x - 4, 43 - peak, 10, 6, "#585ab1");
      }
      px(0, 48, 96, 16, "#304674");
      px(0, 48, 96, 3, aqua);
      for (let i = 0; i < 12; i++) px((10 * i + t * 36) % 120, 55, 3, 3, "#5b7bce");
      const phase = t % 2;
      // Clear the obstacle and pick up the coin at the top of the jump.
      const y = 48 - 22 * Math.max(0, 1 - Math.pow((phase - 1) / 0.66, 2));
      for (let i = -1; i <= 1; i++) {
        const x = 61 - 36 * phase + i * 72;
        px(x, 38, 9, 10, coral);
        px(x - 1, 37, 11, 3, "#ffc0ee");
        if (x > 25) {
          px(x, 12, 6, 8, lemon);
          px(x + 2, 13, 2, 5, "#fff8ca");
        }
      }
      px(20, y - 15, 12, 8, "#fff");
      px(24, y - 13, 9, 4, "#432158");
      px(27, y - 13, 4, 2, aqua);
      px(19, y - 7, 11, 5, violet);
      px(18, y - 12, 3, 9, lemon);
      px(20, y - 3, 4, 3, "#fff");
      px(27, y - 3, 4, 3, "#fff");
    }
    function sleepy(t) {
      // The computer blinks twice before the lids settle.
      const shut = t > 1.45 || (t > 0.35 && t < 0.61) || (t > 0.95 && t < 1.16);
      crt.shadowColor = "#47f7ff";
      crt.shadowBlur = 5;
      for (const x of [25, 53]) {
        if (shut) {
          px(x, 29, 3, 4, aqua);
          px(x + 3, 32, 11, 3, aqua);
          px(x + 14, 29, 3, 4, aqua);
        } else px(x + 6, 21, 6, 14, aqua);
      }
      px(43, 41, 9, 2, aqua);
      px(41, 39, 3, 2, aqua);
      px(51, 39, 3, 2, aqua);
      if (shut) {
        for (let j = 0; j < 2; j++) {
          const p = (t * 0.32 + j * 0.5) % 1;
          const x = 65 + 12 * p,
            y = 20 - 18 * p;
          crt.globalAlpha = Math.sin(p * Math.PI);
          px(x, y, 8, 2, aqua);
          px(x + 4, y + 2, 2, 2, aqua);
          px(x + 2, y + 4, 2, 2, aqua);
          px(x, y + 6, 8, 2, aqua);
        }
      }
      crt.globalAlpha = 1;
      crt.shadowBlur = 0;
    }
    function paint() {
      const t = moving() ? elapsed : night ? 5.1 : 1;
      tracking = false;
      if (atlas.complete) {
        fur.clearRect(0, 0, fur.canvas.width, fur.canvas.height);
        if (night) evening(t);
        else morning(t);
      }
      pet.hidden = !tracking;
      const asleep = night && t >= 3.84;
      room.classList.toggle("asleep", asleep);
      const scene = night ? "sleep" : t % 16 < 8 ? "jump" : "orbit";
      crt.canvas.dataset.scene = scene;
      px(0, 0, 96, 64, night ? "#053147" : "#101e4a");
      if (night) sleepy(t);
      else if (scene === "jump") jumpQuest(t);
      else orbitPatrol(t % 8);
      for (let y = 1; y < 64; y += 3) px(0, y, 96, 1, "#0005212b");
      return asleep ? 160 : 67;
    }
    function tick() {
      const now = performance.now();
      if (previous !== null && !held && !pet.matches(":focus-visible")) elapsed += (now - previous) / 1000;
      previous = now;
      timer = window.setTimeout(tick, paint());
    }
    function sync() {
      const dark = root.dataset.theme === "dark";
      if (dark !== night) {
        releasePet();
        night = dark;
        elapsed = 0;
        previous = null;
      }
      const visible = visibleElements.has(room) && !document.hidden;
      if (visible && !atlas.src) atlas.src = "assets/art/ginger-tabby.webp";
      if (!visible || !moving()) {
        releasePet();
        clearTimeout(timer);
        timer = 0;
        previous = null;
        if (visible) paint();
      } else if (!timer || previous === null) {
        clearTimeout(timer);
        tick();
      }
    }
    atlas.addEventListener("load", () => {
      if (visibleElements.has(room)) paint();
    });
    ["viewport", "palette", "motion"].forEach((type) => events.addEventListener(type, sync));
    sync();
  }

  setPreferences();
  setupPortrait();
  setupHearts();
  setupSkills();
  find("#year").textContent = String(new Date().getFullYear());
  setupNavigation();
  setupCoinRun();
  setupCharacters();
  setupLens();
  observeSections();
  setupDesk();
  setupTravelers();
  setupSky();
  setupWildlife();
  setupDemos();
})();
