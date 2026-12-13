import * as T from "/three.module.js";

const tau = Math.PI * 2;
const { sin, cos, pow } = Math;

// A reusable parametric grid. Only build buffers when a piece enters the viewport.
function patch(uSteps, vSteps, sample) {
  const g = new T.PlaneGeometry(1, 1, uSteps, vSteps);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++)
    pos.setXYZ(i, ...sample(pos.getX(i) + 0.5, pos.getY(i) + 0.5));
  g.computeVertexNormals();
  return g;
}

// Sweep a varying profile along the model's own spline in its local normal frame.
function sweep(layer, twist) {
  const pts = [...new Set(layer.path.split(" "))].map(code =>
    new T.Vector3(...[...code].map(d => (Number(d) - 4.5) / 3)));
  if (pts.length < 2) return null;
  const path = new T.CatmullRomCurve3(pts);
  const steps = 96, frames = path.computeFrenetFrames(steps, false);
  const centers = path.getSpacedPoints(steps);
  const widths = [...layer.widths].map(Number);
  const facet = layer.section === "facet";
  const geo = patch(facet ? 5 : 24, steps, (u, v) => {
    const i = Math.round(v * steps), a = tau * u + v * twist * 0.37;
    const k = Math.min(2, Math.floor(v * 3));
    const w = T.MathUtils.lerp(widths[k], widths[k + 1], v * 3 - k);
    const tip = Math.min(1, v * 16, (1 - v) * 16);
    let r = (0.08 + w * 0.043) * Math.sqrt(tip);
    if (layer.section === "beads") r *= 0.58 + 0.46 * cos(v * tau * 8);
    if (layer.section === "pleat") r *= 1 + 0.27 * sin(u * tau * 6);
    const blade = layer.section === "blade";
    const x = r * (blade ? 1.65 : 1) * cos(tau * u);
    const y = r * (blade ? 0.13 : 1) * sin(tau * u);
    const roll = a - tau * u;
    return centers[i].clone()
      .addScaledVector(frames.normals[i], x * cos(roll) - y * sin(roll))
      .addScaledVector(frames.binormals[i], x * sin(roll) + y * cos(roll)).toArray();
  });
  if (!facet) return geo;
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return flat;
}

// A part is shaped in local space, then positioned and replicated in world space.
function form(part, twist) {
  const radii = Array.from(part.profile, d => 0.045 + Number(d) * 0.052);
  const { build } = part;
  const isCoil = build === "coil", isWing = build === "fin" || build === "fold";
  const sides = build === "gem" ? 6 : build === "cage" ? 16 : 56;
  const rows = isCoil ? 144 : build === "gem" ? 5 : build === "cage" ? 22 : 42;
  const roll = twist * 0.19;
  const geo = patch(isCoil ? 12 : sides, rows, (u, v) => {
    const k = Math.min(4, Math.floor(v * 5)), f = v * 5 - k;
    const r = T.MathUtils.lerp(radii[k], radii[k+1], f*f*(3-2*f));
    const a = u * tau;
    if (isCoil) {
      const angle = v * tau * (2 + twist * 0.52);
      const radius = 0.23 + r * 0.45 + cos(a) * 0.04;
      return [radius * cos(angle), v - 0.5 + sin(a) * 0.04, radius * sin(angle)];
    }
    const cap = Math.sqrt(Math.min(1, v * 38, (1-v) * 38));
    if (isWing) {
      const x = (u * 2 - 1) * r * cap;
      const z = (build === "fold" ? 0.062 * cos(8 * a) : 0.54 * x * x) + v*v*0.2;
      return [x*cos(v*roll)-z*sin(v*roll), v-0.5, x*sin(v*roll)+z*cos(v*roll)];
    }
    const angle = a + v * roll;
    let radius = r * cap;
    if (build === "flute") radius *= 0.91 + 0.09 * cos(14 * a);
    if (build === "lens") radius = (0.34 + 0.32*r) * Math.sqrt(Math.max(0, 4*v*(1-v)));
    return [radius * cos(angle), v - 0.5, radius * sin(angle)];
  });
  if (build === "cage") {
    // Open ribs follow the generated profile. Give them real thickness and highlights.
    const ribs = [];
    for (let j = 0; j < 12; j++) {
      const pts = [];
      for (let i = 0; i <= 32; i++) {
        const t = i / 32, k = Math.min(4, Math.floor(t * 5)), f = t * 5 - k;
        const r = T.MathUtils.lerp(radii[k], radii[k+1], f*f*(3-2*f));
        const a = j * tau / 12 + t * roll;
        pts.push(new T.Vector3(r*cos(a), t - 0.5, r*sin(a)));
      }
      ribs.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 32, 0.021, 7, false));
    }
    for (const [i,r] of radii.entries()) {
      if (i !== 0 && i !== 5 && i !== 2) continue;
      const hoop = new T.TorusGeometry(r,0.024,8,48);
      hoop.rotateX(Math.PI/2);
      hoop.translate(0,i/5-0.5,0);
      ribs.push(hoop);
    }
    geo.dispose();
    const merged = new T.BufferGeometry();
    const vertices = [], normals = [], indices = [];
    for (const rib of ribs) {
      const offset = vertices.length / 3;
      vertices.push(...rib.attributes.position.array);
      normals.push(...rib.attributes.normal.array);
      for (const index of rib.index.array) indices.push(index + offset);
      rib.dispose();
    }
    merged.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    merged.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
    merged.setIndex(indices);
    return merged;
  }
  if (build !== "gem") return geo;
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return flat;
}

function assemble(parts, model, ring, materials) {
  const { twist, finish } = model.sculpture;
  const colors = { ink: model.ink, accent: model.accent, gold: "#efb85b", silver: "#c9d6ea", enamel: "#fff5dc" };
  const elements = [];
  const bounds = new T.Box3();
  for (const [j, part] of parts.entries()) {
    const geometry = form(part, twist);
    const metal = ["gold", "silver"].includes(part.pigment);
    const material = new T.MeshPhysicalMaterial({
      color: colors[j > 0 && part.pigment === parts[0].pigment ? (j % 2 ? "silver" : "gold") : part.pigment], side: T.DoubleSide,
      metalness: metal ? 0.91 : finish === "alloy" ? 0.55 : 0.18,
      roughness: metal ? 0.21 : 0.32, clearcoat: 0.72,
      iridescence: finish === "opal" && !metal ? 0.85 : 0,

    });
    materials.push(material);
    const axis = new T.Vector3();
    axis[part.axis] = 1;
    const count = j === 0 ? 1 : Number(part.repeat), transforms = [];
    for (let i = 0; i < count; i++) {
      const m = new T.Object3D();
      m.rotateOnAxis(axis, i * tau / count);
      if (j > 0) {
        m.position.fromArray(Array.from(part.place, d => (Number(d)-5)*0.56));
        if (count > 1 && m.position.clone().cross(axis).length() < 0.8)
          m.position[part.axis === "x" ? "y" : "x"] += 1.75;
        m.position.clampLength(0, 2.05).applyQuaternion(m.quaternion);
      }
      m.rotateX(Number(part.tilt[0])*tau/36);
      m.rotateY(Number(part.tilt[1])*tau/36);
      m.rotateZ(Number(part.tilt[2])*tau/36);
      m.scale.fromArray(Array.from(part.size, d => j === 0 ? 2 + Number(d) * 0.8 : Number(d) * (count > 1 ? 0.54 : 0.8)));
      m.updateMatrix();
      const box = new T.Box3().setFromBufferAttribute(geometry.attributes.position);
      bounds.union(box.applyMatrix4(m.matrix));
      transforms.push(m);
    }
    elements.push({ geometry, material, transforms });
  }
  const center = bounds.getCenter(new T.Vector3());
  let radius = 0;
  const p = new T.Vector3();
  for (const { geometry, transforms } of elements) {
    const pos = geometry.attributes.position;
    for (const m of transforms)
      for (let i=0; i<pos.count; i++)
        radius = Math.max(radius, p.fromBufferAttribute(pos, i).applyMatrix4(m.matrix).distanceTo(center));
  }
  const scale = 1.95 / Math.max(radius, 0.1);
  elements.forEach(({geometry, material, transforms}, j) => {
    ring(geometry, material, transforms.length, (m, angle, time, open, spread, i) => {
      const base = transforms[i];
      m.position.copy(base.position).sub(center).multiplyScalar(scale * (1 + 0.24*spread));
      m.position.y += (j - (elements.length - 1)/2) * spread * 0.33;
      m.scale.copy(base.scale).multiplyScalar(scale);
      m.quaternion.copy(base.quaternion);
      m.rotateZ(open * 0.48 * (j%2 ? -1 : 1));
      m.translateY(open * j * 0.12);
    });
  });
}

export function sculpt(root, model) {
  const { motif, finish, seed, twist, symmetry: n } = model.sculpture;
  const phase = (seed % 97) / 97, curl = twist / 9;
  const body = new T.MeshPhysicalMaterial({
    color: new T.Color(model.accent).lerp(new T.Color(0xffffff), 0.1),
    side: T.DoubleSide, metalness: finish === "pearl" ? 0.25 : 0.76,
    roughness: finish === "alloy" ? 0.21 : 0.31,
    clearcoat: 0.65, iridescence: finish === "opal" ? 1 : 0.12,
    iridescenceIOR: 1.55,
  });
  const trim = new T.MeshStandardMaterial({
    side: T.DoubleSide, color: phase < 0.5 ? 0xffcea0 : 0xd7e4fa, metalness: 0.86, roughness: 0.24,
  });
  const updates = [];
  const matrix = new T.Object3D();
  // One draw call per layer even when symmetry increases.
  function ring(geo, material, count, move) {
    const mesh = new T.InstancedMesh(geo, material, count);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    updates.push((time, open, spread) => {
      for (let i = 0; i < count; i++) {
        matrix.position.set(0, 0, 0);
        matrix.rotation.set(0, 0, 0);
        matrix.scale.setScalar(1);
        move(matrix, tau * i / count, time, open, spread, i);
        matrix.updateMatrix();
        mesh.setMatrixAt(i, matrix.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  const layers = model.sculpture.layers;
  const materials = [];
  if (model.sculpture.parts) {
    assemble(model.sculpture.parts, model, ring, materials);
  } else if (layers) {
    const shapes = layers.map(l => sweep(l, twist));
    let extent = 0.1;
    for (const geo of shapes) {
      if (!geo) continue;
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++)
        extent = Math.max(extent, Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
    layers.forEach((layer, j) => {
      const geo = shapes[j];
      if (!geo) return;
      const direction = new T.Vector3();
      direction[layer.axis] = 1;
      ring(geo, j % 2 ? trim : body, Number(layer.copies), (m, a, t, open, spread) => {
        m.rotateOnAxis(direction, a + (j % 2 ? -1 : 1) * (t * 0.12 + open * 0.94));
        m.rotateX(0.15 * sin(t + j) + open * 0.4);
        m.translateY(spread * 0.38 * (j % 2 ? -1 : 1));
        m.scale.setScalar(1.94 / extent);
      });
    });
  } else if (motif === "bloom" || motif === "vortex") {
    const spiral = motif === "vortex";
    const petal = patch(12, 32, (u, v) => {
      const x = u * 2 - 1, w = pow(Math.max(0, sin(Math.PI * v)), 0.68);
      const r = 0.16 + 1.79 * v, a = v * v * (spiral ? 2 + curl : 0.42 * curl);
      const width = x * w * (spiral ? 0.25 : 0.47);
      return [width * cos(a) + r * sin(a), r * cos(a) - width * sin(a),
        0.32 * v * v + w * (0.23 * x * x + 0.065 * cos(x * 5)) + curl * x * v * 0.35];
    });
    for (let j = 0; j < 3; j++) {
      ring(petal, j === 1 ? trim : body, 2 * n - j, (m, a, t, open, spread) => {
        m.rotateZ(a + j * 0.54 + t * (j === 1 ? -0.09 : 0.07) + spread * j);
        m.translateY(0.18 * spread);
        m.rotateX(j * 0.21 + open * 0.87 + 0.06 * sin(1.6 * t + j));
        m.scale.setScalar(1 - j * 0.19);
      });
    }
  } else if (motif === "orbit") {
    for (let j = 0; j < 4; j++) {
      const r = 0.8 + 0.34 * j;
      const orbit = new T.Group();
      orbit.add(new T.Mesh(new T.TorusGeometry(r, j % 2 ? 0.04 : 0.10, 16, 128), j % 2 ? trim : body));
      const moon = new T.Mesh(new T.SphereGeometry(0.13 + 0.07 * phase, 28, 18), j % 2 ? body : trim);
      moon.position.x = r;
      orbit.add(moon);
      root.add(orbit);
      updates.push((t, open, spread) => {
        orbit.rotation.set(j * 0.85 + open, t * (0.2 + j * 0.06) + curl * j, t * 0.42 + j * n);
        orbit.position.z = (j - 1.5) * spread * 0.48;
      });
    }
  } else if (motif === "shell") {
    const shell = patch(144, 56, (u, v) => {
      const a = u * tau + v * curl * 2, b = v * Math.PI;
      const r = pow(Math.max(0, sin(b)), 0.64) * (1.29 + 0.21 * cos(a * n + b * 2) + 0.065 * cos(a * n * 3));
      return [r * cos(a), 1.8 * cos(b), r * sin(a)];
    });
    ring(shell, body, 1, (m, a, t, open, spread) => {
      m.rotation.set(0.3, t * 0.33, 0.38 + open);
      m.scale.set(1 + spread * 0.18, 1 - spread * 0.25, 1);
    });
    ring(new T.TorusGeometry(1.87, 0.018, 8, 112), trim, 3, (m, a, t, open) =>
      m.rotation.set(0.4 * sin(t + a), 0.52 + open, a, "ZXY"));
  } else if (motif === "weave") {
    const loops = 2 + n % 3;
    const knot = new T.TorusKnotGeometry(1.06, 0.11 + curl * 0.11, 240, 16, loops, loops + 1);
    ring(knot, body, 1, (m, a, t, open) => m.rotation.set(t * 0.15, open, phase));
    ring(knot, trim, 1, (m, a, t, open, spread) => {
      m.scale.setScalar(0.76 + spread * 0.18);
      m.rotation.set(-t * 0.16, 1.2, open);
    });
  } else {
    const spike = new T.OctahedronGeometry(1);
    for (let j = 0; j < 3; j++) {
      ring(spike, j === 1 ? trim : body, n + 3, (m, a, t, open, spread, i) => {
        m.rotateZ(a + j + t * (0.1 + j * 0.04));
        m.rotateX((j - 1) * 0.85 + open);
        m.translateY(0.99 + spread * 0.36);
        m.rotateY(curl * a);
        m.scale.set(0.24, 0.72 + 0.28 * sin(t + i + phase), 0.26);
      });
    }
  }
  if (!model.sculpture.parts && !layers && motif !== "shell" && motif !== "weave")
    root.add(new T.Mesh(new T.IcosahedronGeometry(motif === "orbit" ? 0.58 : 0.35, 3), trim));

  // A single point cloud with GPU-computed drift and soft edges.
  const dust = new T.BufferGeometry(), xyz = [];
  for (let i = 0; i < 156; i++) {
    const a = 2.39996 * i, z = 2 * i / 155 - 1;
    const r = Math.sqrt(1 - z * z) * (1.8 + 0.38 * sin(i * 12 + phase));
    xyz.push(cos(a) * r, sin(a) * r, z * 1.9);
  }
  dust.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  const glow = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, scatter: { value: 0 }, tint: { value: new T.Color(model.accent) } },
    transparent: true, depthWrite: false,
    vertexShader: `uniform float time, scatter;
      void main(){
        float f = sin(position.x * 10. + time * 1.4);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * (1. + .04*f + .11*scatter), 1.);
        gl_PointSize = 3.5 + 1.8*f;
      }`,
    fragmentShader: `uniform vec3 tint;
      void main(){
        gl_FragColor = vec4(tint, .8*(1.-smoothstep(.08,.5,length(gl_PointCoord-.5))));
        #include <colorspace_fragment>
      }`,
  });
  const particles = new T.Points(dust, glow);
  particles.visible = !model.sculpture.parts;
  root.add(particles);
  const pose = { open: 0, spread: 0, turn: 0 };
  let effect, tween;
  return {
    draw(t, next, paused) {
      if (next !== effect) {
        tween?.kill();
        const target = { open: next === "bloom" ? 1 : 0, spread: next === "split" ? 1 : 0,
          turn: next === "split" ? 1.5 : next === "bloom" ? -0.8 : 0 };
        if (paused || !effect) Object.assign(pose, target);
        else tween = window.gsap.to(pose, { ...target, duration: 1.15, ease: "power3.inOut" });
        effect = next;
      }
      if (paused) tween?.progress(1);
      root.rotation.z += pose.turn;
      particles.rotation.y = t * 0.15;
      glow.uniforms.time.value = t;
      glow.uniforms.scatter.value = pose.spread;
      for (const update of updates) update(t, pose.open, pose.spread);
    },
    release() {
      tween?.kill();
      const geometries = new Set();
      root.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry) geometries.add(o.geometry);
      });
      for (const geo of geometries) geo.dispose();
      for (const material of [glow, body, trim, ...materials]) material.dispose();
    },
  };
}
