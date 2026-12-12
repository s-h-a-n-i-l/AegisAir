import * as T from "/three.module.js";

// One shared WebGL context. Each visible page gets a lightweight bitmap,
// never its own renderer, animation loop or WebGL context.
let renderer;
function spatial(ctx, kind, rng, colors) {
  renderer ??= new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(1000, 1000, false);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 40);
  camera.position.z = 8;
  const light = new T.DirectionalLight(0xfff8ef, 3.4);
  light.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight(colors[2], 5);
  rim.position.set(3, 2, -3);
  scene.add(light, rim, new T.HemisphereLight(0xffffff, 0x665577, 1.25));
  const group = new T.Group();
  scene.add(group);
  group.rotation.set(rng() - 0.5, rng() - 0.5, rng() * Math.PI);
  const material = (color) => new T.MeshStandardMaterial({ color, roughness: 0.23, metalness: 0.39 });
  const mats = [material(colors[2]), material(colors[3]), material(colors[1])];
  const count = 14 + Math.floor(rng() * 23);
  const geometry =
    kind === "crystal"
      ? new T.OctahedronGeometry(0.55)
      : kind === "portal"
        ? new T.TorusGeometry(1.32, 0.05 + rng() * 0.08, 12, 100)
        : new T.TorusKnotGeometry(1.26, 0.15 + rng() * 0.22, 280, 24, 2 + Math.floor(rng() * 3), 5);
  for (let i = 0; i < (kind === "vortex" ? 1 : count); i++) {
    const mesh = new T.Mesh(geometry, mats[i % 3]);
    const t = i / count;
    if (kind === "crystal") {
      mesh.rotation.set(rng() * 6, rng() * 6, rng() * 6);
      mesh.scale.set(0.25 + rng(), 1 + rng() * 2, 0.7);
      mesh.position.set(Math.cos(t * 6.28) * rng() * 1.35, Math.sin(t * 6.28) * rng() * 1.35, rng() - 0.5);
    }
    if (kind === "portal") {
      mesh.rotation.set(t * 1.4, t * 2.3, t * 3);
      mesh.position.z = t * 2 - 1;
      mesh.scale.setScalar(0.34 + t);
    }
    group.add(mesh);
  }
  renderer.render(scene, camera);
  ctx.drawImage(renderer.domElement, -500, -500);
  geometry.dispose();
  mats.forEach((m) => m.dispose());
}

export function paint(canvas, kind, seed, colors) {
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const [paper, ink, accent, second] = colors;
  const c = canvas.getContext("2d");
  canvas.width = canvas.height = 1000;
  c.translate(500, 500);
  function disk(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  function fade(a, b) {
    const gradient = c.createLinearGradient(-250, -500, 250, 500);
    gradient.addColorStop(0, a);
    gradient.addColorStop(1, b);
    return gradient;
  }
  c.fillStyle = fade(second, paper);
  c.fillRect(-500, -500, 1000, 1000);
  const phase = rng() * 6;
  if (kind === "eclipse" || kind === "terrain") {
    c.fillStyle = fade(kind === "eclipse" ? "#090c27" : second, accent);
    c.fillRect(-500, -500, 1000, 1000);
    for (let i = 0; i < 600; i++) disk(rng() * 1000 - 500, rng() * 620 - 500, rng() * 1.8, "#fff9");
    const x = rng() * 280 - 140;
    const rad = 125 + rng() * 135;
    disk(x, -90, rad, fade("#fffce1", second));
    if (kind === "eclipse") {
      disk(x + rad * 0.25, -115, rad * 0.98, fade("#141530", accent));
      c.save();
      c.rotate(-0.28);
      for (let i = 0; i < 18; i++) {
        c.strokeStyle = "#fff9";
        c.lineWidth = rng() * 2;
        c.beginPath();
        c.ellipse(x, -80, rad * 1.9 + i * 4, rad * 0.27 + i * 1.2, 0, 0, Math.PI);
        c.stroke();
      }
      c.restore();
    }
    for (let j = 0; j < 10; j++) {
      c.beginPath();
      c.moveTo(-500, 500);
      const offset = rng() * 12;
      for (let x = -500; x <= 500; x += 3) {
        const y =
          20 +
          j * 48 +
          Math.sin(x * 0.009 + offset) * 55 +
          Math.cos(x * 0.025 + phase) * 17 +
          Math.sin(x * 0.063 + offset) * 5 +
          rng() * 3;
        c.lineTo(x, y);
      }
      c.lineTo(500, 500);
      c.fillStyle = fade(accent, "#0c1026");
      c.globalAlpha = 0.28 + j * 0.075;
      c.fill();
    }
  } else if (kind === "botanical") {
    const petals = 6 + Math.floor(rng() * 13);
    c.rotate(phase);
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < petals; i++) {
        c.save();
        c.rotate((i * 2 * Math.PI) / petals + j * 0.61);
        const size = 445 - j * 77;
        const g = c.createLinearGradient(0, 0, 0, -size);
        g.addColorStop(0, ink);
        g.addColorStop(0.56, j % 2 ? second : accent);
        g.addColorStop(1, "#fff4cf");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(-size * 0.42, -size * 0.61, -size * 0.1, -size, 0, -size);
        c.bezierCurveTo(size * 0.34, -size * 0.88, size * 0.17, -size * 0.27, 0, 0);
        c.fill();
        c.restore();
      }
    }
    for (let i = 0; i < 440; i++)
      disk(
        Math.sqrt(i) * 3.6 * Math.cos(i * 2.4),
        Math.sqrt(i) * 3.6 * Math.sin(i * 2.4),
        3.2,
        i % 3 ? ink : second,
      );
  } else if (kind === "metropolis") {
    disk(-125, -142, 270, accent);
    for (let j = 0; j < 4; j++) {
      for (let x = -540; x < 500; ) {
        const w = 40 + rng() * 100,
          y = -350 + j * 175 + rng() * 270;
        c.fillStyle = j % 2 ? paper : ink;
        c.fillRect(x, y, w, 900);
        c.fillStyle = j % 2 ? ink : paper;
        c.beginPath();
        c.moveTo(x + w, y);
        c.lineTo(x + w + 25, y + 18);
        c.lineTo(x + w + 25, 500);
        c.lineTo(x + w, 500);
        c.fill();
        for (let a = x + 9; a < x + w - 6; a += 13)
          for (let b = y + 10; b < 500; b += 21) {
            c.fillStyle = rng() < 0.3 ? accent : second;
            c.fillRect(a, b, 5, 11);
          }
        x += w + 15;
      }
    }
  } else if (kind === "tides") {
    for (let j = 0; j < 210; j++) {
      c.strokeStyle = [ink, accent, second, paper][Math.floor(j / 28) % 4];
      c.lineWidth = 1 + (j % 6);
      c.beginPath();
      for (let x = -510; x <= 510; x += 4)
        c.lineTo(
          x,
          -640 + j * 6 + 150 * Math.cos(x * 0.006 + phase + j * 0.028) + 60 * Math.sin(x * 0.011 + j * 0.02),
        );
      c.stroke();
    }
  } else {
    disk(0, 0, 415, fade(paper, second));
    try {
      spatial(c, kind, rng, colors);
    } catch {
      for (let i = 0; i < 80; i++) {
        c.rotate(0.095);
        c.strokeStyle = ink;
        c.strokeRect(-210 + i, -290, 420, 570 - i);
      }
    }
  }
  c.globalAlpha = 1;
  const img = c.getImageData(0, 0, 1000, 1000);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 22;
    for (let k = 0; k < 3; k++) img.data[i + k] += n;
  }
  c.putImageData(img, 0, 0);
}
