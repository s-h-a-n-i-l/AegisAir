import * as T from "/three.module.js";

export const finishes = {
  cobalt: 0x1748cc,
  ember: 0xdb4212,
  jade: 0x007e6b,
  plum: 0x834394,
  gold: 0xcd8712,
  graphite: 0x364552,
};
const tau = Math.PI * 2;

// A small machined-parts library. Geometry and materials are shared per study.
export function sculpture(spec, index) {
  const root = new T.Group();
  const moving = new T.Group();
  root.add(moving);
  const paint = (color, metalness, roughness) => new T.MeshStandardMaterial({ color, metalness, roughness });
  const enamel = paint(finishes[spec.finish], 0.34, 0.22);
  const steel = paint(0xbfc5c5, 0.8, 0.31);
  const dark = paint(0x202529, 0.65, 0.36);
  const porcelain = paint(0xf5f3e8, 0.18, 0.27);
  const marker = paint(0xff5724, 0.14, 0.32);
  const shapes = new Map();
  function part(parent, type, args, mat, x = 0, y = 0, z = 0) {
    const key = type + args.join(",");
    if (!shapes.has(key)) shapes.set(key, new T[type](...args));
    const mesh = new T.Mesh(shapes.get(key), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const ring = (parent, r, t, mat, z = 0) => part(parent, "TorusGeometry", [r, t, 16, 96], mat, 0, 0, z);
  const disc = (parent, r, h, mat, z = 0) => {
    const obj = part(parent, "CylinderGeometry", [r, r, h, 64], mat, 0, 0, z);
    obj.rotation.x = Math.PI / 2;
    return obj;
  };
  const box = (parent, x, y, z, mat) => part(parent, "BoxGeometry", [x, y, z], mat);
  const bead = (parent, r, mat, x, y, z) => part(parent, "SphereGeometry", [r, 24, 16], mat, x, y, z);
  function radial(parent, n, r, fn) {
    for (let i = 0; i < n; i++) {
      const angle = (i * tau) / n;
      const g = new T.Group();
      g.rotation.z = angle;
      g.position.set(r * Math.cos(angle), r * Math.sin(angle), 0);
      parent.add(g);
      fn(g, i, angle);
    }
  }

  const n = spec.count;
  const twist = (spec.twist * Math.PI) / 180;
  const phase = (index * 2.39996323) % tau;
  const variation = 0.5 + 0.5 * Math.sin(phase);
  // Different bearing dimensions, mounting patterns and orientations per edition.
  root.rotation.set(-0.38 - 0.34 * variation, 0.45 + 0.33 * Math.cos(phase), phase);
  if (spec.form === "vault" || spec.form === "rotor") {
    disc(root, 0.53, 1.08, dark);
    for (const side of [-1, 1]) {
      disc(root, 0.46, 0.16, steel, 0.55 * side);
      disc(root, 0.34, 0.09, enamel, 0.64 * side);
      ring(root, 0.28, 0.018, porcelain, 0.69 * side);
      disc(root, 0.104, 0.035, marker, 0.69 * side);
      ring(root, 1.52, 0.035, steel, 0.26 * side);
    }
    if (spec.form === "rotor") {
      radial(moving, n, 1, (g, i) => {
        box(g, 1.07, Math.min(0.38, 3.2 / n), 0.54, i === 0 ? porcelain : enamel).rotation.x =
          0.24 + twist * 0.72;
        bead(g, 0.043, steel, 0.36, 0, 0.29);
      });
    } else {
      radial(moving, n, 1.04, (g, i) => {
        const arc = (tau / n) * 0.84;
        const path = new T.Shape();
        path.absarc(0, 0, 1.48, -arc / 2, arc / 2, false);
        path.absarc(0, 0, 0.61, arc / 2, -arc / 2, true);
        path.closePath();
        const plate = part(
          g,
          "ExtrudeGeometry",
          [path, { depth: 0.44, bevelSegments: 3, bevelSize: 0.018, bevelThickness: 0.02 }],
          i % 4 === 0 ? porcelain : enamel,
          -1.04,
          0,
          -0.22,
        );
        plate.position.z += Math.cos(i * 2 + phase) * twist * 0.2;
        bead(g, 0.055, dark, 0.21, 0, 0.29 + Math.cos(i * 2 + phase) * twist * 0.2);
      });
    }
  } else if (spec.form === "relay") {
    bead(root, 0.47, enamel, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const g = new T.Group();
      moving.add(g);
      g.rotation.set(i * 0.7, twist * i, phase + i * 0.45);
      const r = 0.74 + i * 0.27;
      ring(g, r, 0.043, i % 2 ? steel : dark);
      radial(g, Math.ceil(n / 4), r, (h, j) =>
        bead(h, 0.105 + (j % 2) * 0.04, j === 0 ? marker : enamel, 0, 0, 0),
      );
    }
  } else if (spec.form === "lattice") {
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++)
        for (let k = 0; k < 5; k++) {
          const d = Math.hypot(i - 2, j - 2, k - 2);
          if (d > 2.85 || (i * 7 + j * 13 + k * 5 + index) % 7 === 0) continue;
          const block = box(
            moving,
            0.42,
            0.42,
            0.42,
            d < 1.2 ? marker : (i + j * 2 + k + n) % 4 ? enamel : steel,
          );
          block.position.set(i - 2, j - 2, k - 2).multiplyScalar(0.55);
          block.rotation.y = twist * (k - 2) * 0.19;
          block.scale.setScalar(0.74 + 0.24 * Math.cos(phase + i + j + k));
        }
  } else if (spec.form === "helix") {
    disc(root, 0.062, 3.1, steel);
    for (let i = 0; i < n; i++) {
      const a = i / (n - 1),
        z = 2.85 * (a - 0.5);
      const rod = box(moving, 1.85, 0.065, 0.062, steel);
      rod.position.z = z;
      rod.rotation.z = a * (tau + twist * 4);
      for (const side of [-1, 1])
        bead(rod, 0.155, side > 0 ? enamel : i % 4 ? dark : marker, side * 0.92, 0, 0);
    }
    root.rotation.x = -1.05;
  } else {
    disc(root, 0.15, 3.1, dark);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const r = 0.38 + Math.sin(Math.PI * t) * (0.74 + 0.25 * variation);
      const face = part(
        moving,
        "CylinderGeometry",
        [r, r, 1.8 / n, 6],
        i % 5 === 0 ? steel : enamel,
        0,
        0,
        (t - 0.5) * 2.65,
      );
      face.rotation.set(Math.PI / 2, t * (twist + 1.12), 0);
    }
    root.rotation.x = -1.13;
  }
  const trim = new T.Group();
  root.add(trim);
  if (spec.detail === "satellites") {
    radial(trim, 3 + (index % 5), 1.72, (g, i) => {
      bead(g, 0.08 + 0.035 * Math.sin(i + phase), i % 2 ? marker : steel, 0, 0, 0.28 * Math.cos(i));
      ring(g, 0.145, 0.012, dark, 0.28 * Math.cos(i));
    });
  } else if (spec.detail === "ribbons") {
    for (let i = 0; i < 3; i++) {
      const path = [];
      for (let j = 0; j <= 128; j++) {
        const angle = (tau * j) / 128;
        const wave = Math.sin(angle * (2 + (index % 4)) + phase + i * 0.34);
        const r = 1.68 + 0.11 * wave;
        path.push(new T.Vector3(r * Math.cos(angle), r * Math.sin(angle), wave * (0.5 + twist * 0.2)));
      }
      part(
        trim,
        "TubeGeometry",
        [new T.CatmullRomCurve3(path), 128, 0.018, 8, true],
        i === 0 ? enamel : steel,
      );
    }
  } else if (spec.detail === "calipers") {
    radial(trim, 3 + (index % 4), 1.78, (g, i) => {
      box(g, 0.15, 0.32, 0.14, i === 0 ? marker : dark);
      for (const y of [-0.12, 0.12]) box(g, 0.23, 0.038, 0.2, steel).position.y = y;
      bead(g, 0.045, porcelain, 0, 0, 0.065);
    });
  }
  ring(root, 1.91, 0.005, steel);
  radial(root, 48, 1.91, (g, i) =>
    box(g, i % 6 === 0 ? 0.11 : 0.04, 0.011, 0.009, i % 6 === 0 ? dark : steel),
  );
  bead(root, 0.051, marker, 1.91, 0, 0);
  root.userData.animate = (t) => {
    trim.rotation.z = -t * 0.17;
    moving.rotation.z = spec.motion === "pendulum" ? Math.sin(t * 0.84) * (1 + twist) : t * 0.26;
    if (spec.motion === "precession") moving.rotation.x = 0.32 * Math.sin(t * 0.87 + phase);
    if (spec.motion === "pulse") moving.scale.setScalar(0.93 + 0.07 * Math.cos(t * 1.6));
    if (spec.form === "relay")
      moving.children.forEach((g, i) => (g.rotation.y = twist * i + t * 0.24 * (i % 2 ? 1 : -1)));
    if (spec.form === "lattice") moving.rotation.y = t * 0.23;
  };
  root.userData.release = () => {
    for (const shape of shapes.values()) shape.dispose();
    for (const mat of [steel, dark, enamel, marker, porcelain]) mat.dispose();
  };
  return root;
}

export function studio(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.1, 80);
  camera.position.z = 9;
  const room = new T.Scene();
  room.background = new T.Color(0x555960);
  for (const [x, y, z, power] of [
    [-3, 4, 2, 5],
    [4, 1, -2, 3],
    [0, -3, -4, 1.6],
  ]) {
    const panel = new T.Mesh(
      new T.PlaneGeometry(4, 6),
      new T.MeshBasicMaterial({ color: new T.Color(power, power, power) }),
    );
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.03).texture;
  pmrem.dispose();
  room.children.forEach((p) => {
    p.geometry.dispose();
    p.material.dispose();
  });
  const light = new T.DirectionalLight(0xfff8e9, 2.35);
  light.position.set(-3, 5, 4);
  scene.add(light, new T.HemisphereLight(0xe4eefc, 0xd5c8b5, 0.84));
  const stage = new T.Group();
  scene.add(stage);
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const compact = w <= 760 || w <= h;
    stage.position.set(compact ? 0 : (0.78 * w) / h, compact ? 0.94 : 0, 0);
    stage.scale.setScalar(compact ? Math.min(0.59, (0.99 * w) / h) : Math.min(0.98, (0.64 * w) / h));
  }
  resize();
  addEventListener("resize", resize);
  return { stage, draw: () => renderer.render(scene, camera) };
}
