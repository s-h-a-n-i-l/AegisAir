import { paint } from "/art.js";
import { reserve } from "/reserve.js";

const palettes = {
  apricot: ["#ffbc87", "#362316", "#e83a18", "#fff3c8"],
  midnight: ["#101627", "#ecf1ff", "#95abff", "#603eff"],
  ultraviolet: ["#3b14c4", "#fff6ff", "#f9fa70", "#ec60ff"],
  lagoon: ["#0a403d", "#e4ffef", "#80ffbd", "#2f94a1"],
  lichen: ["#e3e5cc", "#243a28", "#70883a", "#ffc674"],
  cherry: ["#a81227", "#fff1d1", "#ffb099", "#ec5019"],
  porcelain: ["#f7f2e6", "#171719", "#c84b25", "#79acde"],
  marine: ["#c8e6fa", "#052863", "#1457d2", "#f9fcff"],
  orchid: ["#f6cef1", "#451936", "#aa2477", "#ed6b41"],
  carbon: ["#16191a", "#e7eadf", "#d1ff4c", "#808486"],
  lemon: ["#f9ed56", "#1a1b10", "#bc3119", "#fa995e"],
  dusk: ["#39283e", "#ffefde", "#ffc255", "#d65387"],
};
const $ = (q) => document.querySelector(q);
const main = $("main"),
  edge = $("#edge");
const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
const choice = (list) => list[random() % list.length];
const make = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches;
function motion() {
  document.body.classList.toggle("still", paused);
  $("#motion").textContent = paused ? "Enable motion" : "Pause motion";
}
motion();
reduced.onchange = () => {
  paused = reduced.matches;
  motion();
};
$("#motion").onclick = () => {
  paused = !paused;
  motion();
};
function menu(open) {
  $("#settings").hidden = !open;
  $("#menu").setAttribute("aria-expanded", String(open));
}
$("#menu").onclick = () => menu($("#settings").hidden);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") menu(false);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("nav")) menu(false);
});
$("#reload").onclick = () => location.reload();
$("#next").onclick = () => {
  menu(false);
  const next = [...main.children].find((n) => n.getBoundingClientRect().top > 8);
  (next ?? edge).scrollIntoView({ behavior: paused ? "instant" : "smooth" });
};

// Each layout has its own reading order. Qwen supplies semantic content and
// selects the layout, control, typography, palette, illustration and ornament.
const structures = {
  panorama: ["art", "brand", "copy", "controls", "ornament"],
  journal: ["brand", "ornament", "copy", "art", "controls"],
  ticket: ["brand", "copy", "controls", "art", "ornament"],
  desktop: ["brand", "art", "copy", "controls", "ornament"],
  poster: ["copy", "art", "brand", "ornament", "controls"],
  directory: ["brand", "ornament", "copy", "controls", "art"],
  console: ["brand", "ornament", "art", "controls", "copy"],
  catalog: ["brand", "copy", "ornament", "controls"],
};
function ornament(spec, seed) {
  const node = make("div", "ornament " + spec.ornament);
  node.setAttribute("aria-hidden", "true");
  const digits = String(seed).padStart(10, "0");
  if (spec.ornament === "barcode") node.append(make("div", "bars"), digits);
  if (spec.ornament === "coordinates")
    node.textContent =
      (seed % 90) +
      "° " +
      digits.slice(1, 3) +
      "′ N   /   " +
      (seed % 180) +
      "° " +
      digits.slice(5, 7) +
      "′ W";
  if (spec.ornament === "seal") node.textContent = "✺";
  if (spec.ornament === "clock")
    node.textContent =
      String(seed % 24).padStart(2, "0") +
      ":" +
      String(Number(digits.slice(3, 5)) % 60).padStart(2, "0") +
      "   ◷";
  if (spec.ornament === "signal")
    for (let i = 0; i < 34; i++) {
      const bar = make("i", "");
      bar.style.height = 5 + (random() % 26) + "px";
      bar.style.animationDelay = -i * 0.07 + "s";
      node.append(bar);
    }
  if (spec.ornament === "ticker")
    node.append(make("span", "", (spec.items.map((item) => item.label).join("  ✳  ") + "  ✳  ").repeat(5)));
  return node;
}

// Discard pixel buffers outside the viewport. Small page metadata survives
// for backscroll, including the visitor's selections.
const images = new WeakMap();
const visible = new Set();
const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        visible.add(target);
        const { kind, seed, colors } = images.get(target);
        paint(target, kind, seed, colors);
      } else {
        visible.delete(target);
        target.width = target.height = 1;
      }
    }
    animate();
  },
  { rootMargin: "400px 0px" },
);
function art(spec, seed) {
  const wrapper = make("div", "art");
  const canvas = make("canvas", "visual");
  canvas.setAttribute("aria-hidden", "true");
  images.set(canvas, { kind: spec.image, seed, colors: palettes[spec.palette] });
  wrapper.append(canvas);
  observer.observe(canvas);
  return wrapper;
}
let scheduled = false;
function animate() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    for (const canvas of visible) {
      const rect = canvas.parentElement.getBoundingClientRect();
      const travel = paused
        ? 0
        : Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - innerHeight / 2) / innerHeight));
      canvas.style.setProperty("--shift", travel.toFixed(3));
    }
  });
}
addEventListener("resize", animate);
addEventListener("scroll", animate, { passive: true });

function controls(spec, seed, section, hero) {
  const ui = make("div", "controls " + spec.control);
  const options = make("div", "options");
  const output = make("output", "result");
  output.setAttribute("aria-live", "polite");
  const items = spec.items;
  const messages = make("div", "messages");
  messages.setAttribute("aria-live", "polite");
  const votes = items.map(() => 0);
  const switches = new Set();
  const readout = make("div", "readout");
  const action = make("button", "draw", "✳  Shuffle");
  const scratch = make("button", "scratch", "Reveal");
  const mode = spec.layout === "catalog" ? "catalog" : spec.control;
  if (mode === "dial" || mode === "steps") ui.append(readout);
  let selected = -1;
  const catalog = spec.layout === "catalog";
  const buttons = items.map(({ label }, i) => {
    const button = make("button", "option");
    if (catalog) {
      const panel = art(spec, seed + i * 71331);
      panel.style.setProperty("--tone", String(i * 63));
      button.append(panel);
    }
    if (mode === "map") {
      button.style.left = 18 + (i % 3) * 28 + "%";
      button.style.top = 20 + (i % 2) * 55 + Math.floor(i / 2) * 4 + "%";
    }
    const line = make("span", "line");
    line.append(
      make("span", "num", "0" + (i + 1)),
      make("span", "label", label),
      make("span", "symbol", "↗"),
    );
    button.append(line);
    button.onclick = () => choose(i);
    options.append(button);
    return button;
  });
  const range = make("input", "dial-input");
  range.type = "range";
  range.min = "0";
  range.max = String(items.length - 1);
  range.step = "1";
  range.value = "0";
  range.setAttribute("aria-label", spec.title);
  range.oninput = () => choose(Number(range.value));
  function choose(i) {
    const clicked = selected >= 0;
    selected = i;
    if (mode === "chat") {
      if (clicked) messages.append(make("p", "sent", items[i].label));
      messages.append(make("p", "received", items[i].result));
      while (messages.children.length > 5) messages.firstChild.remove();
      messages.scrollTop = messages.scrollHeight;
    }
    if (mode === "poll" && clicked) votes[i]++;
    range.value = String(i);
    range.setAttribute("aria-valuetext", items[i].label);
    section.style.setProperty("--turn", String(i));
    const result = items[i].result;
    if (mode === "switches") {
      if (switches.has(i)) switches.delete(i);
      else switches.add(i);
    }
    if (mode === "steps" || mode === "dial") {
      readout.textContent = i + 1 + " / " + items.length + "   ·   " + items[i].label;
    }
    if (mode === "shuffle") {
      scratch.textContent = "✦  " + items[i].label + "  ·  Reveal";
      output.hidden = true;
      scratch.hidden = false;
    }
    buttons.forEach((b, j) => {
      const on = mode === "switches" ? switches.has(j) : i === j;
      b.setAttribute("aria-pressed", String(on));
      if (mode === "poll") {
        const total = votes.reduce((a, b) => a + b, 0);
        b.style.setProperty("--votes", (total ? (votes[j] / total) * 100 : 0) + "%");
        b.querySelector(".num").textContent = votes[j] + " ×";
      }
      b.querySelector(".symbol").textContent =
        spec.control === "switches"
          ? on
            ? "●"
            : "○"
          : spec.control === "accordion"
            ? i === j
              ? "−"
              : "+"
            : i === j
              ? "✓"
              : "↗";
    });
    output.textContent =
      mode === "switches" ? [...switches].map((k) => items[k].result).join("  /  ") : result;
    if (mode === "accordion") buttons[i].after(output);
    if (!paused)
      output.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 250 },
      );
    if (!catalog && mode !== "map") {
      const canvas = hero.firstChild;
      const data = images.get(canvas);
      data.seed = seed + i * 33461;
      if (visible.has(canvas)) paint(canvas, data.kind, data.seed, data.colors);
    }
  }
  if (mode === "dial") {
    ui.append(range);
    const scale = make("div", "scale");
    scale.setAttribute("aria-hidden", "true");
    ui.append(scale);
  }
  if (mode === "steps") {
    const bar = make("div", "actions");
    for (const direction of [-1, 1]) {
      const btn = make("button", "step", direction < 0 ? "←" : "→");
      btn.setAttribute("aria-label", direction < 0 ? "Previous choice" : "Next choice");
      btn.onclick = () => choose((selected + direction + items.length) % items.length);
      bar.append(btn);
    }
    ui.append(bar);
  }
  if (mode === "shuffle") {
    action.onclick = () => choose((selected + 1 + (random() % (items.length - 1))) % items.length);
    scratch.onclick = () => {
      scratch.hidden = true;
      output.hidden = false;
      action.focus();
    };
    ui.append(action, scratch);
  }
  if (mode === "chat") ui.append(messages);
  if (mode === "map") hero.append(options);
  else if (!["steps", "shuffle", "dial"].includes(mode)) ui.append(options);
  if (mode !== "chat") ui.append(output);
  choose(0);
  return ui;
}
function render(spec, source) {
  const seed = random();
  const section = make("section", spec.layout + " " + spec.type);
  if (spec.control === "map" && spec.layout !== "catalog") section.classList.add("map-site");
  section.dataset.origin = source;
  section.dataset.layout = spec.layout;
  section.setAttribute("aria-label", spec.brand);
  const colors = palettes[spec.palette];
  ["--paper", "--ink", "--accent", "--alt"].forEach((key, i) => section.style.setProperty(key, colors[i]));
  const brand = make("div", "brand");
  brand.append(make("span", "mark", choice(["✳", "◈", "✤", "✷", "◉", "◐", "⁂", "✽"])), spec.brand);
  const copy = make("div", "copy");
  const title = make("h2", spec.title.length > 23 ? "long" : "", spec.title);
  copy.append(title, make("p", "intro", spec.intro));
  const hero = spec.layout === "catalog" ? null : art(spec, seed);
  const nodes = {
    brand,
    copy,
    art: hero,
    ornament: ornament(spec, seed),
    controls: controls(spec, seed, section, hero),
  };
  for (const key of structures[spec.layout]) section.append(nodes[key]);
  main.append(section);
  while (main.children.length > 50) {
    const first = main.firstElementChild;
    if (first.getBoundingClientRect().bottom >= 0) break;
    {
      const height = first.getBoundingClientRect().height;
      first.querySelectorAll("canvas").forEach((c) => {
        observer.unobserve(c);
        visible.delete(c);
      });
      first.remove();
      scrollBy(0, -height);
    }
  }
}

const pool = [...reserve];
const recent = [];
let live = 0,
  buffered = 0,
  pending = false,
  retryAt = 0;
function append(site, source) {
  render(site, source);
  if (source === "reserve") buffered++;
  recent.unshift(site);
  $("#menu").title = live + " sites generated live · " + buffered + " from the Qwen reserve";
  recent.length = Math.min(3, recent.length);
  $("#state").textContent = live + " live · " + buffered + " pre-generated by Qwen";
}
function fromPool() {
  if (!pool.length) return;
  const scores = pool.map((s) =>
    recent.reduce(
      (sum, r, i) =>
        sum +
        (3 - i) *
          ((s.layout === r.layout) * 4 +
            (s.image === r.image) * 3 +
            (s.palette === r.palette) * 2 +
            (s.control === r.control)),
      0,
    ),
  );
  const best = choice(pool.filter((_, i) => scores[i] === Math.min(...scores)));
  pool.splice(pool.indexOf(best), 1);
  append(best, "reserve");
}
async function extend() {
  if (document.hidden) return;
  const distance = () => edge.getBoundingClientRect().top - innerHeight;
  // Give the live model the first available slot beyond the initial viewport.
  while (pool.length && distance() < innerHeight * 0.16) fromPool();
  if (pending || Date.now() < retryAt || distance() > innerHeight * 5) return;
  pending = true;
  edge.textContent = "Dreaming up another website…";
  try {
    const response = await fetch("/api/scene/" + random(), {
      method: "POST",
      headers: { "X-Aegis-Site": "1" },
      signal: AbortSignal.timeout(48000),
    });
    if (!response.ok) throw new Error();
    const spec = await response.json();
    live++;
    append(spec, "live");
  } catch {
    retryAt = Date.now() + 2400;
    edge.textContent = "Waiting for the local model · retrying…";
  } finally {
    pending = false;
  }
}
history.scrollRestoration = "manual";
extend();
setInterval(extend, 350);
