import { sculpture, studio, finishes } from "/sculpture.js";

const get = (id) => document.getElementById(id);
const dialog = document.querySelector("dialog");
get("inspect").onclick = () => dialog.showModal();
get("close").onclick = () => dialog.close();

const stream = new EventSource("/events");
stream.addEventListener("status", (event) => {
  const info = JSON.parse(event.data);
  get("posture").textContent = info.posture;
  get("posture").parentElement.classList.add("connected");
  get("model").textContent = info.models.local;
});
stream.addEventListener("kpi", (event) => {
  const stats = JSON.parse(event.data);
  get("calls").textContent = stats.toolCalls;
  get("blocks").textContent = stats.firewallBlocks;
  get("oracle").textContent = stats.oracleCalls;
});
stream.onerror = () => {
  get("posture").parentElement.classList.remove("connected");
  get("posture").textContent = "Reconnecting";
};

let view;
try {
  view = studio(get("world"));
} catch {
  get("world").hidden = true;
}

const cache = new Map();
const forms = ["rotor", "relay", "prism", "lattice", "vault", "helix"];
const colors = Object.keys(finishes);
const titles = ["Air Lock", "Quiet Orbit", "Signal Stack", "Local Grid", "Closed Circuit", "Twin Paths"];
const preview = (i) => ({
  title: titles[i % 6],
  caption: "A procedural study of the boundary between local work and the outside world.",
  motion: "spin",
  detail: "bare",
  form: forms[i % 6],
  finish: colors[(i * 5 + Math.floor(i / 6)) % 6],
  count: 8 + ((i * 7 + 6) % 15),
  twist: (i * 37 + 42) % 91,
});
let current = 0,
  target = 0,
  position = 0,
  object,
  active,
  loading = false,
  retryAt = 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches;
function source() {
  get("source").textContent =
    (view ? "" : "WebGL unavailable · ") +
    (cache.has(current)
      ? "Generated locally"
      : retryAt > Date.now()
        ? "Procedural preview · retrying"
        : "Procedural preview · generating…");
}
function display() {
  const spec = cache.get(current) ?? preview(current);
  if (active === spec) return;
  active = spec;
  dirty = true;
  get("number").textContent = String(current + 1).padStart(4, "0");
  get("title").textContent = spec.title;
  get("caption").textContent = spec.caption.replace(/([.!?])[,;:]+$/, "$1");
  get("title").classList.toggle("long", spec.title.length > 18);
  get("form").textContent = spec.form + " / " + spec.finish;
  get("parts").textContent = spec.motion + " · " + spec.detail;
  get("previous").disabled = current === 0;
  document.documentElement.style.setProperty(
    "--accent",
    "#" + finishes[spec.finish].toString(16).padStart(6, "0"),
  );
  source();
  if (!view) return;
  if (object) {
    view.stage.remove(object);
    object.userData.release();
  }
  object = sculpture(spec, current);
  view.stage.add(object);
}

// One request at a time, focus first, two studies ahead, fixed memory even
// when the user flings through thousands of virtual pages.
async function replenish() {
  if (loading || document.hidden || dialog.open || Date.now() < retryAt) return;
  if (Math.abs(position - target) > 0.55) return;
  const index = [current, current + 1, current + 2].find((i) => !cache.has(i));
  if (index === undefined) return;
  loading = true;
  try {
    const reply = await fetch("/api/scene/" + index, {
      method: "POST",
      headers: { "X-Aegis-Scene": "1" },
      signal: AbortSignal.timeout(48000),
    });
    if (!reply.ok) throw new Error();
    const spec = await reply.json();
    if (Math.abs(index - current) <= 10) cache.set(index, spec);
    for (const key of cache.keys()) if (Math.abs(key - current) > 10) cache.delete(key);
    if (index === current) display();
  } catch {
    retryAt = Date.now() + 7000;
  } finally {
    loading = false;
    source();
  }
}
setInterval(replenish, 450);
function showPause() {
  get("pause").textContent = paused ? "▶" : "Ⅱ";
  get("pause").setAttribute("aria-label", paused ? "Resume motion" : "Pause motion");
  get("pause").setAttribute("aria-pressed", String(paused));
}
get("pause").onclick = () => {
  paused = !paused;
  showPause();
};
reduced.onchange = () => {
  paused = reduced.matches;
  showPause();
};
function go(index) {
  target = Math.max(0, index);
  if (paused) position = target;
}
get("previous").onclick = () => go(target - 1);
get("next").onclick = () => go(target + 1);
let wheel = 0,
  lastWheel = 0,
  impulse = 0;
addEventListener(
  "wheel",
  (event) => {
    if (dialog.open || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastWheel > 160 || Math.sign(wheel) !== Math.sign(event.deltaY)) wheel = 0;
    lastWheel = now;
    const delta = event.deltaY * (event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 400 : 1);
    wheel += delta;
    impulse = Math.max(-0.6, Math.min(0.6, impulse + delta * 0.002));
    if (Math.abs(wheel) >= 75) {
      go(target + Math.sign(wheel));
      wheel = 0;
    }
  },
  { passive: false },
);
addEventListener("keydown", (event) => {
  if (dialog.open || event.metaKey || event.ctrlKey || event.altKey) return;
  if (["ArrowDown", "PageDown", "ArrowUp", "PageUp", "Home"].includes(event.key)) {
    event.preventDefault();
    go(event.key === "Home" ? 0 : target + (event.key.endsWith("Down") ? 1 : -1));
  }
});
let touch;
addEventListener(
  "touchstart",
  (e) => {
    if (!dialog.open) touch = e.touches[0].clientY;
  },
  { passive: true },
);
addEventListener(
  "touchmove",
  (e) => {
    if (dialog.open || touch === undefined) return;
    const y = e.touches[0].clientY;
    impulse = (touch - y) * 0.006;
    if (Math.abs(touch - y) > 65) {
      go(target + Math.sign(touch - y));
      touch = y;
    }
  },
  { passive: true },
);

let previous = performance.now(),
  time = 0,
  dirty = true;
addEventListener("resize", () => {
  dirty = true;
});
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - previous) / 1000);
  previous = now;
  if (dialog.open || document.hidden) return;
  if (!paused) time += dt;
  position = paused ? target : position + (target - position) * (1 - Math.exp(-dt * 9));
  if (Math.abs(target - position) < 0.001) position = target;
  const nearest = Math.round(position);
  if (current !== nearest) {
    current = nearest;
    display();
    replenish();
    if (!paused)
      document.querySelector("aside").animate(
        [
          { opacity: 0.15, transform: "translateY(16px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 320 },
      );
    dirty = true;
  }
  if (!view || (paused && !dirty)) return;
  dirty = false;
  const offset = position - current;
  impulse *= Math.exp(-dt * 7);
  object.userData.animate(time);
  view.stage.rotation.set(
    0.09 * Math.sin(time * 0.4) + offset * 1.9,
    0.16 * Math.sin(time * 0.35) + offset * 2.4 + (paused ? 0 : impulse),
    offset * 0.65,
  );
  object.position.y = 0.07 * Math.sin(time * 1.1) + offset * 4.2;
  object.scale.setScalar(Math.max(0.001, Math.cos(Math.PI * offset)));
  view.draw();
}
showPause();
display();
replenish();
requestAnimationFrame(frame);
