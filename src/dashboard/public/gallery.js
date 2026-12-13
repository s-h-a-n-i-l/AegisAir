import { watch, release, pauseArt, redraw } from "/art.js";
import { reserve } from "/reserve.js";
const $ = (q) => document.querySelector(q);
const main = $("main"),
  edge = $("#edge");
const random = () => crypto.getRandomValues(new Uint32Array(1))[0];

const make = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches;
function motion() {
  pauseArt(paused);
  document.body.classList.toggle("still", paused);
  $("#motion").textContent = paused ? "Enable motion" : "Pause motion";
}
motion();
reduced.onchange = () => {
  paused = reduced.matches;
  motion();
  syncScroll();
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

// A path is an address, not a layout ID. Equal prefixes become containers.
// Preserve colliding leaves in source order rather than dropping content.
function compose(tree, leaf) {
  const root = { children: new Map(), nodes: [] };
  const insert = (at, name) => {
    let node = root;
    for (const digit of at) {
      if (!node.children.has(digit)) node.children.set(digit, { children: new Map(), nodes: [] });
      node = node.children.get(digit);
    }
    node.nodes.push(name);
  };
  for (const name of ["brand", "title", "intro", "art", "story", "button"]) insert(tree[name], name);
  const used = new Set();
  for (const { kind, at } of tree.widgets) {
    if (!used.has(kind)) insert(at, kind);
    used.add(kind);
  }
  let index = 0;
  function visit(node, depth) {
    const children = [...node.children.keys()].sort();
    if (!depth || node.nodes.length + children.length > 1) {
      const type = tree.boxes[index++ % tree.boxes.length];
      const group = make("div", "box " + type);
      for (const name of node.nodes) group.append(leaf(name));
      for (const key of children) group.append(visit(node.children.get(key), depth + 1));
      return group;
    }
    return children.length ? visit(node.children.get(children[0]), depth + 1) : leaf(node.nodes[0]);
  }
  return visit(root, 0);
}

function luminance(hex) {
  const values = hex
    .slice(1)
    .match(/../g)
    .map((pair) => parseInt(pair, 16) / 255);
  return values.reduce(
    (sum, x, i) =>
      sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4),
    0,
  );
}
function readable(bg, fg) {
  const a = luminance(bg),
    b = luminance(fg);
  if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5) return fg;
  return a > 0.179 ? "#101010" : "#ffffff";
}

// Offsets are relative to the section center. Scroll back to reverse the same path.
function choreography(section, model) {
  const motion = model.motion;
  const copy = section.querySelectorAll(".brand,.heading,.intro,.actions,.story");
  return () => {
    const rect = section.getBoundingClientRect();
    const delta = (rect.top + rect.height / 2 - innerHeight / 2) / ((innerHeight + rect.height) / 2);
    const p = paused ? 0 : Math.min(1, Math.max(0, (Math.abs(delta) - 0.18) / 0.82));
    const ease = motion.easing === "late" ? p * p : motion.easing === "soft" ? p * p * (3 - 2 * p) : p;
    const amount = Math.sign(delta) * ease;
    model.travel = amount;
    const x = motion.text === "slide" ? amount * 54 : 0;
    const y = motion.text === "lift" ? amount * 75 : 0;
    for (const el of copy) {
      el.style.translate = x + "px " + y + "px";
      el.style.opacity = motion.text === "fade" ? String(1 - ease * 0.85) : "1";
    }
  };
}
const tracked = new Map();
const inView = new Set();
const sections = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting && tracked.has(target)) inView.add(target);
    else inView.delete(target);
  }
  syncScroll();
});
let syncFrame;
function syncScroll() {
  if (syncFrame) return;
  syncFrame = requestAnimationFrame(() => {
    syncFrame = 0;
    for (const section of inView) tracked.get(section)();
    redraw();
  });
}
window.addEventListener("scroll", syncScroll, { passive: true });
window.addEventListener("resize", syncScroll);

// Every required block appears once. Keep the proposed order and repair omissions.
function composePage(section, page, blocks) {
  const remaining = new Set(Object.keys(blocks));
  const rows = page.rows.split(" ").map(row => [...row].filter(k => remaining.delete(k))).filter(r => r.length);
  if (remaining.has("H")) rows.unshift(["H"]);
  if (remaining.has("T")) rows.splice(rows[0]?.includes("H") ? 1 : 0, 0, ["T"]);
  if (remaining.has("A")) rows.push(["A"]);
  if (remaining.has("C")) rows.push(["C"]);
  section.dataset.backdrop = page.backdrop;
  section.dataset.frame = page.frame;
  section.dataset.controls = page.controls;
  section.dataset.balance = page.balance;
  if (page.flow === "columns" && rows.length <= 3) {
    section.dataset.flow = "columns";
    section.dataset.tracks = String(rows.length);
  }
  // A small publication mark and edition detail can share one masthead.
  if (page.signature.length < 40) blocks.H.append(make("span", "signature", page.signature));
  for (const row of rows) {
    const band = make("div", "band");
    band.dataset.columns = String(row.length);
    for (const key of row) band.append(blocks[key]);
    section.append(band);
  }
}

function render(site, source) {
  const section = make("section", site.font);
  section.dataset.origin = source;
  section.setAttribute("aria-label", site.brand);
  const sculpture = site.sculpture;
  if (sculpture) section.dataset.motif = sculpture.parts || sculpture.layers ? "custom" : sculpture.motif;
  const model = { sculpture, ink: readable(site.paper, site.ink), motion: site.motion, accent: site.accent, surfaces: site.surfaces, angle: 0, current: site.states.A };
  const canvas = make("canvas", "object");
  canvas.setAttribute("aria-label", (site.artLabel ?? site.title) + " · drag to rotate");
  canvas.tabIndex = 0;
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    model.angle += e.movementX * 0.015;
    redraw();
  };
  canvas.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    model.angle += e.key === "ArrowRight" ? 0.25 : -0.25;
    redraw();
  };
  const story = make("output", "story");
  const button = make("button", "action");
  const alternate = make("button", "alternate");
  const label = (text) => text.replaceAll("_", " ");
  const other =
    site.states.A.alternate === site.states.A.action ? "Take another path" : label(site.states.A.alternate);
  const actions = make("div", "actions");
  actions.append(button, alternate);
  const back = make("button", "back", "↶ Undo");
  const meter = make("progress", "meter");
  meter.max = 3;
  meter.setAttribute("aria-label", "States visited");
  const history = make("ol", "history");
  const dial = make("input", "knob");
  dial.type = "range";
  dial.min = "-180";
  dial.max = "180";
  dial.value = "0";
  dial.setAttribute("aria-label", "Rotate object");
  dial.oninput = () => {
    model.angle = (Number(dial.value) * Math.PI) / 180;
    redraw();
  };
  const stamp = make("span", "stamp", site.brand.slice(0, 2).toUpperCase());
  const stack = [];
  const visited = new Set();
  function enter(key) {
    model.current = site.states[key];
    section.dataset.state = key;
    const { effect, message, action } = model.current;
    const [paper, color] = effect === "invert" ? [site.ink, site.paper] : [site.paper, site.ink];
    section.style.setProperty("--paper", paper);
    section.style.setProperty("--ink", readable(paper, color));
    section.style.setProperty("--accent", site.accent);
    section.style.setProperty("--on-accent", readable(site.accent, color));
    story.hidden = !!site.sculpture && key === "A";
    story.textContent = message;
    button.textContent = label(action);
    alternate.textContent = key === "A" ? other : "↺ Restart";
    visited.add(key);
    meter.value = visited.size;
    back.disabled = !stack.length;
    history.replaceChildren(...stack.slice(-3).map((k) => make("li", "", site.states[k].action)));
    if (!paused && stack.length)
      story.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 330 },
      );
    redraw();
  }
  alternate.onclick = () => {
    if (section.dataset.state !== "A") {
      stack.length = 0;
      visited.clear();
      enter("A");
      return;
    }
    stack.push("A");
    enter(model.current.next === "B" ? "C" : "B");
  };
  button.onclick = () => {
    stack.push(section.dataset.state);
    if (stack.length > 24) stack.shift();
    enter(model.current.next);
  };
  back.onclick = () => enter(stack.pop() ?? "A");
  function leaf(kind) {
    switch (kind) {
      case "brand":
        return make("header", "brand", site.brand);
      case "title": {
        const heading = make("div", "heading");
        const title = make("h2", site.title.length > 25 ? "long" : "", site.title);
        const longest = Math.max(...site.title.split(/\s+/).map((word) => word.length));
        title.style.setProperty("--fit", Math.min(15, 145 / longest) + "cqw");
        heading.append(title);
        return heading;
      }
      case "intro":
        return make("p", "intro", site.intro);
      case "art": {
        const figure = make("figure", "art");
        figure.append(canvas);
        return figure;
      }
      case "story":
        return story;
      case "button":
        return actions;
      case "knob":
        return dial;
      case "back":
        return back;
      case "meter":
        return meter;
      case "history":
        return history;
      case "stamp":
        return stamp;
      case "rule":
        return make("hr", "rule");
      case "clock":
        return make("time", "clock", new Date().toLocaleTimeString());
      case "badge":
        return make("span", "badge", site.brand);
      case "ticker": {
        const ticker = make("div", "ticker");
        ticker.append(make("span", "", (site.title + "   ✦   ").repeat(8)));
        return ticker;
      }
    }
  }
  if (site.layout) {
    section.dataset.layout = site.page ? "authored" : site.layout.composition;
    section.dataset.align = site.layout.align;
    section.dataset.size = site.layout.size;
    const decision = make("div", "decision");
    decision.append(leaf("intro"), story, actions);
    if (site.page) composePage(section, site.page, { H: leaf("brand"), T: leaf("title"), A: leaf("art"), C: decision });
    else section.append(leaf("brand"), leaf("title"), leaf("art"), decision);
  } else section.append(compose(site.tree, leaf));
  enter("A");
  main.append(section);
  watch(canvas, model);
  if (site.motion) {
    tracked.set(section, choreography(section, model));
    sections.observe(section);
  }
  while (main.children.length > 50) {
    const first = main.firstElementChild;
    const { bottom, height } = first.getBoundingClientRect();
    if (bottom >= 0) break;
    release(first.querySelector("canvas"));
    tracked.delete(first);
    inView.delete(first);
    sections.unobserve(first);
    first.remove();
    scrollBy(0, -height);
  }
}

// Keep unconsumed designs through refreshes. Access is optional in private mode.
// Never cache prompts, clicks or any workspace information.
const key = "dream-web:unseen-v7";
let saved = [];
try {
  saved = JSON.parse(localStorage.getItem(key) ?? "[]");
} catch {}
// Bound work even when storage was modified outside this page.
function cacheable(entry) {
  const site = entry?.site;
  if (!site || JSON.stringify(site).length > 6000) return false;
  if (![site.paper, site.ink, site.accent].every((value) => /^#[a-f0-9]{6}$/i.test(value))) return false;
  const tree = site.tree;
  if (!tree || !Array.isArray(tree.widgets) || tree.widgets.length > 4) return false;
  if (
    ![
      tree.intro,
      tree.story,
      tree.art,
      tree.title,
      tree.brand,
      tree.button,
      ...tree.widgets.map((w) => w?.at),
    ].every((path) => typeof path === "string" && /^[1-5]{1,4}$/.test(path))
  )
    return false;
  if (site.sculpture) {
    const parts = site.sculpture.parts;
    if (parts && (!Array.isArray(parts) || parts.length < 2 || parts.length > 5 ||
      !parts.every(p => p && ["coil","flute","fin","cage","gem","lathe","lens","fold"].includes(p.build) &&
        ["accent","gold","silver","ink","enamel"].includes(p.pigment) &&
        ["x","y","z"].includes(p.axis) && ["1","2","3","4","5","6","8","12","16","24"].includes(p.repeat) &&
        [p.size,p.place,p.tilt,p.profile].every(v => typeof v === "string") &&
        /^[1-9]{3}$/.test(p.size) && /^[0-9]{3}$/.test(p.place) && /^[0-9]{3}$/.test(p.tilt) &&
        /^[0-9]{6}$/.test(p.profile)))) return false;
    if (site.page && (typeof site.page.rows !== "string" || !/^[HTAC]{1,3}( [HTAC]{1,3}){1,3}$/.test(site.page.rows))) return false;
    const layers = site.sculpture.layers;
    if (layers && (!Array.isArray(layers) || layers.length < 1 || layers.length > 3 ||
      !layers.every(l => l && typeof l.path === "string" && /^[0-9]{3}( [0-9]{3}){3,6}$/.test(l.path) &&
        typeof l.widths === "string" && /^[0-9]{4}$/.test(l.widths) && ["x","y","z"].includes(l.axis) &&
        ["1","2","3","4","5","6","8","12"].includes(l.copies)))) return false;
    const { motif, finish, symmetry, twist, seed } = site.sculpture;
    return ["bloom", "orbit", "prism", "weave", "vortex", "shell"].includes(motif) &&
      ["pearl", "alloy", "opal"].includes(finish) &&
      Number.isInteger(symmetry) && symmetry >= 3 && symmetry <= 12 &&
      Number.isInteger(twist) && twist >= 0 && twist <= 9 &&
      Number.isInteger(seed) && seed >= 0 && seed <= 65535 &&
      Array.isArray(site.surfaces) && site.surfaces.length === 0;
  }
  return (
    Array.isArray(site.surfaces) &&
    site.surfaces.length <= 3 &&
    site.surfaces.every(
      (part) =>
        typeof part?.points === "string" &&
        /^[0-9]{3}( [0-9]{3}){4,11}$/.test(part.points) &&
        /^[12358]$/.test(part.copies),
    )
  );
}
const pendingSites = Array.isArray(saved) ? saved.slice(0, 10).filter(cacheable) : [];
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify(pendingSites));
  } catch {}
}
const pool = [...reserve];
let failures = 0, offline = 0, live = 0,
  buffered = 0,
  pending = false,
  retryAt = 0;
function counts() {
  $("#state").textContent = live + " live · " + buffered + " cached · " + offline + " offline · " + pendingSites.length + " ready";
}
function fill() {
  const distance = () => edge.getBoundingClientRect().top - innerHeight;
  while (distance() < innerHeight * 0.55 && (pendingSites.length || (failures >= 2 && pool.length))) {
    if (pendingSites.length) {
      const item = pendingSites.shift();
      persist();
      try {
        render(item.site, item.origin);
        if (item.origin === "live") live++;
        else buffered++;
      } catch {
        continue;
      }
    } else {
      const [item] = pool.splice(random() % pool.length, 1);
      render(item, "reserve");
      offline++;
    }
  }
  counts();
}
async function extend() {
  if (document.hidden) return;
  fill();
  if (pending || Date.now() < retryAt || pendingSites.length >= 10) return;
  pending = true;
  edge.textContent = "Dreaming up another website…";
  let responseStatus;
  try {
    const response = await fetch("/api/scene/" + random(), {
      method: "POST",
      headers: { "X-Aegis-Site": "2" },
      signal: AbortSignal.timeout(66000),
    });
    responseStatus = response.status;
    if (!response.ok) throw new Error();
    const site = await response.json();
    failures = 0;
    if (edge.getBoundingClientRect().top < innerHeight * 5 && !pendingSites.length) {
      render(site, "live");
      live++;
    } else {
      pendingSites.push({ site, origin: "live" });
      persist();
    }
    counts();
  } catch {
    if (responseStatus !== 429) failures++;
    retryAt = Date.now() + 3000;
    edge.textContent = "Waiting for the local model · retrying…";
  } finally {
    pending = false;
  }
}
for (const entry of pendingSites) if (entry) entry.origin = "cached";
history.scrollRestoration = "manual";
extend();
setInterval(extend, 500);
