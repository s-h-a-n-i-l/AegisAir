import { sculpt } from "/studio.js";
import * as T from "/three.module.js";

const V = T.Vector3;
const tau = Math.PI * 2;
const axis = { x: new V(1, 0, 0), y: new V(0, 1, 0), z: new V(0, 0, 1) };

// Coordinates are the model's control mesh, packed as XYZ decimal triples.
// No random numbers, prefabricated models or model-supplied executable code.
function surface(part) {
  const points = [...new Set(part.points.split(" "))].map(
    (code) => new V(...Array.from(code, (d) => (Number(d) - 4.5) / 3.5)),
  );
  if (points.length < 3) return null;
  const n = points.length;
  if (part.method === "sweep") {
    const curve = new T.CatmullRomCurve3(points, false);
    return new T.TubeGeometry(curve, n * 16, 0.13, 16, false);
  }
  if (part.method === "revolve") {
    const profile = points.map((p) => new T.Vector2(Math.hypot(p.x, p.z), p.y));
    return new T.LatheGeometry(profile, 64);
  }
  const positions = [];
  const face = (a, b, c) => positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  function strip(left, right) {
    for (let i = 1; i < left.length; i++) {
      face(left[i - 1], right[i - 1], left[i]);
      face(left[i], right[i - 1], right[i]);
    }
  }
  if (part.method === "hull") {
    // At most twelve vertices. A supporting plane has all other points
    // on one side. Triangulate coplanar facets only once.
    const facets = new Set();
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        for (let k = j + 1; k < n; k++) {
          const a = points[i],
            u = points[j].clone().sub(a);
          const normal = u.clone().cross(points[k].clone().sub(a));
          if (normal.lengthSq() < 1e-10) continue;
          normal.normalize();
          const distances = points.map((p) => normal.dot(p) - normal.dot(a));
          if (Math.min(...distances) < -1e-6 && Math.max(...distances) > 1e-6) continue;
          const plane = points.filter((_, m) => Math.abs(distances[m]) <= 1e-6);
          const key = plane.map((p) => points.indexOf(p)).join(",");
          if (facets.has(key)) continue;
          facets.add(key);
          const center = plane.reduce((v, p) => v.add(p), new V()).divideScalar(plane.length);
          const v = normal.clone().cross(u);
          const angle = (p) => Math.atan2(v.dot(p) - v.dot(center), u.dot(p) - u.dot(center));
          plane.sort((a, b) => angle(a) - angle(b));
          for (let m = 1; m < plane.length - 1; m++) face(plane[0], plane[m], plane[m + 1]);
        }
  } else if (part.method === "fold") {
    for (let i = 2; i < n; i++) face(points[i - 2], points[i - 1], points[i]);
  } else if (part.method === "skin" && n >= 4) {
    const left = new T.CatmullRomCurve3(points.filter((_, i) => i % 2 === 0)).getPoints(80);
    const right = new T.CatmullRomCurve3(points.filter((_, i) => i % 2 === 1)).getPoints(80);
    strip(left, right);
  } else {
    const curve = new T.CatmullRomCurve3(points);
    const path = curve.getPoints(96);
    const normals = curve.computeFrenetFrames(96, false).normals;
    strip(
      path.map((p, i) => p.clone().addScaledVector(normals[i], 0.21)),
      path.map((p, i) => p.clone().addScaledVector(normals[i], -0.21)),
    );
  }
  if (!positions.length) return null;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

let gpu;
function studio() {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(768, 768, false);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.1, 60);
  camera.position.set(0, 0, 8);
  const room = new T.Scene();
  room.background = new T.Color(0x4c5364);
  for (const [x, y, z, intensity] of [
    [-3, 4, 2, 5],
    [4, 1, -2, 3],
    [0, -4, -4, 2],
    [1, 2, 5, 1],
  ]) {
    const panel = new T.Mesh(
      new T.PlaneGeometry(4, 6),
      new T.MeshBasicMaterial({ color: new T.Color(intensity, intensity, intensity) }),
    );
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  const generator = new T.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(room, 0.05).texture;
  generator.dispose();
  room.children.forEach((p) => {
    p.geometry.dispose();
    p.material.dispose();
  });
  const key = new T.DirectionalLight(0xfff4eb, 2.2);
  key.position.set(3, 5, 4);
  scene.add(key, new T.HemisphereLight(0xffffff, 0xa394bd, 0.6));
  return { renderer, scene, camera };
}
const finishes = {
  chrome: { metalness: 0.93, roughness: 0.14 },
  ink: { metalness: 0.22, roughness: 0.65, flatShading: true },
  satin: { metalness: 0.42, roughness: 0.34 },
  glass: { transparent: true, opacity: 0.6, metalness: 0.3, roughness: 0.09, depthWrite: false },
  wire: { wireframe: true, metalness: 0.15, roughness: 0.48 },
};
const active = new Map();
let paused = false,
  clock = 0,
  last = 0,
  frame = 0;
function create(canvas, model) {
  gpu ??= studio();
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d");
  const root = new T.Group(),
    parts = [];
  let radius = 0;
  for (const part of model.surfaces) {
    const geometry = surface(part);
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    radius = Math.max(radius, sphere.center.length() + sphere.radius);
    const material = new T.MeshStandardMaterial({
      color: part.color,
      side: T.DoubleSide,
      ...finishes[part.finish],
    });
    const group = new T.Group();
    for (let i = 0; i < Number(part.copies); i++) {
      const mesh = new T.Mesh(geometry, material);
      mesh.rotateOnAxis(axis[part.axis], (tau * i) / Number(part.copies));
      group.add(mesh);
    }
    root.add(group);
    parts.push({ part, group, geometry, material });
  }
  const piece = model.sculpture && sculpt(root, model);
  const scale = piece ? 1.04 : 2.05 / Math.max(0.1, radius);
  return {
    draw(time) {
      const { renderer, scene, camera } = gpu;
      const state = model.current;
      const effect = state.effect;
      const t = effect === "freeze" ? 0 : time;
      const rect = canvas.getBoundingClientRect();
      const scroll = paused || model.motion ? 0 : (rect.top + rect.height / 2 - innerHeight / 2) / innerHeight;
      root.rotation.set(
        0.26 + scroll * 0.8,
        model.angle + scroll * 0.95 + t * (effect === "twirl" ? 1.8 : 0.09),
        -0.14,
      );
      root.scale.setScalar(
        scale * (effect === "shrink" ? 0.68 : !piece && effect === "bloom" ? 1 + 0.09 * Math.sin(t * 3) : 1),
      );
      if (effect === "mirror") root.scale.x *= -1;
      if (effect === "melt") root.scale.y *= 0.8 + 0.24 * Math.cos(t * 1.8);
      for (const [i, { part, group }] of parts.entries()) {
        const frame = (t * 0.56) % 5;
        const index = Math.floor(frame);
        const mix = (1 - Math.cos((frame - index) * Math.PI)) / 2;
        const angle =
          (Number(part.motion[index]) * (1 - mix) + Number(part.motion[(index + 1) % 5]) * mix - 4.5) * 0.46;
        group.rotation[part.axis] = angle;

        group.position.x = effect === "split" ? (i % 2 ? 1 : -1) * 0.4 : 0;
      }
      const travel = paused ? 0 : model.travel ?? 0;
      const move = travel > 0 ? model.motion?.enter : model.motion?.leave;
      root.position.set(move === "drift" ? travel * 1.25 : 0,
        move === "rise" || move === "sink" ? -travel * 1.4 : 0, 0);
      if (move === "zoom") root.scale.multiplyScalar(1 - 0.72 * Math.abs(travel));
      if (move === "turn") root.rotation.y += travel * 2.7;
      piece?.draw(t, effect, paused);
      scene.add(root);
      renderer.render(scene, camera);
      ctx.clearRect(0, 0, 768, 768);
      ctx.drawImage(renderer.domElement, 0, 0);
      scene.remove(root);
    },
    release() {
      piece?.release();
      for (const { geometry, material } of parts) {
        geometry.dispose();
        material.dispose();
      }
      canvas.width = canvas.height = 1;
    },
  };
}
function tick(now) {
  frame = 0;
  if (!active.size || document.hidden) return;
  if (!paused && now - last < 40) {
    frame = requestAnimationFrame(tick);
    return;
  }
  if (!paused) clock += Math.min(0.08, (now - last) / 1000);
  last = now;
  for (const art of active.values()) art.draw(clock);
  if (!paused) frame = requestAnimationFrame(tick);
}
export function redraw() {
  if (!frame) frame = requestAnimationFrame(tick);
}
export function pauseArt(value) {
  paused = value;
  redraw();
}
const models = new WeakMap();
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!models.has(target)) continue;
    if (isIntersecting && !active.has(target)) {
      try {
        active.set(target, create(target, models.get(target)));
      } catch {
        target.replaceWith(document.createTextNode("3D preview requires WebGL 2"));
        observer.unobserve(target);
      }
    } else if (!isIntersecting) {
      active.get(target)?.release();
      active.delete(target);
    }
  }
  redraw();
});
document.addEventListener("visibilitychange", redraw);
export function watch(canvas, model) {
  models.set(canvas, model);
  observer.observe(canvas);
}
export function release(canvas) {
  observer.unobserve(canvas);
  models.delete(canvas);
  active.get(canvas)?.release();
  active.delete(canvas);
}
