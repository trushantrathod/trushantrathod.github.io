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
    const src = root.dataset.theme === "dark" ? "assets/art/orbit-day.webp" : "assets/art/orbit-night.webp";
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
      } else if (document.hidden || track.querySelector(".is-hit,.pressed") || track.closest(".nav-away")) {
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
      if (!moving() || (event.pointerType === "touch" && !event.isPrimary)) return;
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
    const sections = list("#home, .project, .room, .bio, .profile, .publication");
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
          if (moving() && entry.boundingClientRect.top > 0) element.classList.add("reveal");
          reveal.unobserve(element);
        }
      },
      { rootMargin: "0px 0px 28px 0px" },
    );
    list("[data-reveal]").forEach((element) => reveal.observe(element));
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
  function setupCharacters() {
    const targets = list(".pixel-target");
    const active = new Map();
    const colors = {
      suit: ["#fff4ff", "#c9a5ff", "#9d70ed", "#5c37ae", "#523e8a", "#57edf6"],
      crab: ["#befff1", "#6cfce2", "#51d3c3", "#18b5ae", "#108186", "#204561"],
      sleepy: ["#fff2ce", "#ffd580", "#faab4d", "#df752f", "#bf4b28", "#753824"],
      monitor: ["#e4ffff", "#79fcff", "#42fcf5", "#2fdfec", "#19a2cd", "#20597e"],
      chef: ["#ffffff", "#ffe4cf", "#e8bb93", "#ffa631", "#9964df", "#743c96"],
      green: ["#d7fff5", "#67eaaa", "#48d3b3", "#279485", "#a3eed4", "#31346a"],
      blue: ["#fff5cc", "#aac7ff", "#76afff", "#3970d8", "#4847b6", "#804ed2"],
    };
    function colorFor(button) {
      if (button.matches(".crab")) return colors.crab;
      if (button.matches(".sleepy")) return colors.sleepy;
      if (button.matches(".screen-friend")) return colors.monitor;
      if (button.matches(".cook")) return colors.chef;
      if (button.closest('[data-id="conscia"]')) return colors.green;
      if (button.matches(".bearer") || button.closest('[data-id="certichain"]')) return colors.blue;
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
      const isDesk = button.matches(".screen-friend,.sleepy");
      const side = button.matches(".crab,.bearer,.sleepy") ? -1 : 1;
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
      const tip = isDesk ? 14 : side * 66;
      const pose = isDesk
        ? "translateY(14%) rotate(" + tip + "deg) scale(.83)"
        : "translate(6%, 17%) rotate(" + tip + "deg) scale(.92)";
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
      button.addEventListener("click", () => hit(button));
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

  setPreferences();
  setupPortrait();
  setupSkills();
  find("#year").textContent = String(new Date().getFullYear());
  setupNavigation();
  setupCoinRun();
  setupCharacters();
  setupLens();
  observeSections();
  setupSky();
  setupDemos();
})();
