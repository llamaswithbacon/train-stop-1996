import * as T from "./vendor/three.module.min.js";

export function railway(scene) {
  const route = new T.Path();
  route.moveTo(-6, -2);
  route.lineTo(6, -2);
  route.absarc(6, -0.5, 1.5, -Math.PI / 2, 0, false);
  route.lineTo(7.5, 5.1);
  route.absarc(6, 5.1, 1.5, 0, Math.PI / 2, false);
  route.lineTo(-6, 6.6);
  route.absarc(-6, 5.1, 1.5, Math.PI / 2, Math.PI, false);
  route.lineTo(-7.5, -0.5);
  route.absarc(-6, -0.5, 1.5, Math.PI, Math.PI * 1.5, false);
  const length = route.getLength(),
    h = 3.49;
  function point(distance, lateral = 0, y = h) {
    const u = (((distance % length) + length) % length) / length;
    const p = route.getPointAt(u),
      t = route.getTangentAt(u);
    return new T.Vector3(p.x - t.y * lateral, y, p.y + t.x * lateral);
  }
  const wood = 0x793a21,
    brass = 0xffbd47,
    black = 0x242833,
    cream = 0xffedbe;
  const materials = new Map();
  function mat(color) {
    if (color.isMaterial) return color;
    if (!materials.has(color))
      materials.set(
        color,
        new T.MeshStandardMaterial({
          color,
          roughness: 0.53,
          metalness: color === brass ? 0.35 : 0.04,
        }),
      );
    return materials.get(color);
  }
  const cube = new T.BoxGeometry(),
    cylinder = new T.CylinderGeometry(1, 1, 1, 20);
  function shape(parent, geo, color, x, y, z, w, a, b, rx = 0, rz = 0) {
    const m = new T.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.scale.set(w, a, b);
    m.rotation.set(rx, 0, rz);
    parent.add(m);
    return m;
  }
  function box(parent, ...args) {
    return shape(parent, cube, ...args);
  }
  function round(parent, c, x, y, z, r, d, rx = 0, rz = 0) {
    return shape(parent, cylinder, c, x, y, z, r, d, r, rx, rz);
  }
  function repeat(n, w, a, b, y, color, offset = 0) {
    const batch = new T.InstancedMesh(cube, mat(color), n),
      o = new T.Object3D();
    for (let i = 0; i < n; i++) {
      const s = (i * length) / n,
        p = point(s, offset, y),
        t = point(s + 0.01).sub(point(s));
      o.position.copy(p);
      o.rotation.y = -Math.atan2(t.z, t.x);
      o.scale.set(w, a, b);
      o.updateMatrix();
      batch.setMatrixAt(i, o.matrix);
    }
    scene.add(batch);
  }
  repeat(256, 0.19, 0.085, 0.48, h - 0.113, wood);
  repeat(184, 0.088, 0.048, 0.54, h - 0.056, 0xba7339);
  for (const side of [-1, 1]) {
    repeat(300, 0.152, 0.041, 0.036, h - 0.018, brass, side * 0.146);
    repeat(300, 0.152, 0.038, 0.029, h - 0.104, brass, side * 0.234);
    repeat(16, 0.026, 1.2, 0.026, 3.99, 0x44312a, side * 0.3);
    repeat(16, 0.088, 0.08, 0.088, 4.54, brass, side * 0.3);
  }
  repeat(16, 0.088, 0.053, 0.68, 3.305, black);
  const state = {
    speed: 1.55,
    cars: 4,
    paint: 0xc62420,
    style: "Steam",
    reverse: false,
  };
  const enamel = new T.MeshStandardMaterial({
    color: state.paint,
    roughness: 0.32,
  });
  const glass = new T.MeshBasicMaterial({ color: 0xffdf91 });
  const cars = [],
    wheels = [],
    batches = [];
  // Keep a transform hierarchy for each axle but draw identical parts together.
  function batchParts() {
    const groups = new Map();
    for (const car of cars)
      car.traverse((part) => {
        if (!part.isMesh) return;
        const key = part.geometry.id + "-" + part.material.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(part);
      });
    for (const parts of groups.values()) {
      const batch = new T.InstancedMesh(
        parts[0].geometry,
        parts[0].material,
        parts.length,
      );
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      batch.frustumCulled = false;
      scene.add(batch);
      batches.push({ batch, parts });
    }
  }
  const panel = document.createElement("canvas");
  panel.width = 256;
  panel.height = 64;
  const ctx = panel.getContext("2d");
  ctx.fillStyle = "#202729";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = "#ffc958";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.font = "bold 38px Georgia";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe19d";
  ctx.fillText("EXPRESS", 128, 46);
  const sign = new T.MeshBasicMaterial({ map: new T.CanvasTexture(panel) });
  sign.map.colorSpace = T.SRGBColorSpace;
  const plane = new T.PlaneGeometry(0.54, 0.136);
  function build() {
    for (const { batch } of batches) {
      scene.remove(batch);
      batch.dispose();
    }
    batches.length = 0;
    cars.length = wheels.length = 0;
    for (let i = 0; i <= state.cars; i++) {
      const g = new T.Group();
      cars.push(g);
      const steam = !i && state.style === "Steam",
        end = i === state.cars;
      box(g, black, 0, 0.157, 0, 0.99, 0.09, 0.375);
      box(g, brass, 0, 0.211, 0, 1, 0.03, 0.39);
      box(g, black, -0.53, 0.129, 0, 0.17, 0.04, 0.06);
      for (const s of [-1, 1]) {
        for (const x of [-0.322, 0, 0.322]) {
          const wheel = new T.Group();
          wheel.position.set(x, 0.087, s * 0.15);
          g.add(wheel);
          wheels.push(wheel);
          round(wheel, black, 0, 0, 0, 0.087, 0.052, Math.PI / 2);
          round(wheel, brass, 0, 0, s * 0.029, 0.068, 0.012, Math.PI / 2);
          round(wheel, 0xa8251b, 0, 0, s * 0.037, 0.055, 0.012, Math.PI / 2);
          for (let k = 0; k < 3; k++)
            box(
              wheel,
              brass,
              0,
              0,
              s * 0.045,
              0.116,
              0.009,
              0.01,
              0,
              (k * Math.PI) / 3,
            );
        }
      }
      if (steam) {
        box(g, enamel, -0.307, 0.409, 0, 0.345, 0.395, 0.36);
        box(g, black, -0.311, 0.624, 0, 0.436, 0.045, 0.438);
        round(g, black, 0.154, 0.357, 0, 0.143, 0.59, 0, Math.PI / 2);
        for (const x of [-0.1, 0.05, 0.34, 0.446])
          round(g, brass, x, 0.357, 0, 0.149, 0.025, 0, Math.PI / 2);
        round(g, black, 0.29, 0.536, 0, 0.063, 0.186);
        round(g, brass, 0.29, 0.626, 0, 0.087, 0.035);
        round(g, brass, 0.009, 0.515, 0, 0.066, 0.088);
        box(g, enamel, 0.487, 0.153, 0, 0.13, 0.13, 0.412, 0, -0.42);
        for (const s of [-1, 1]) {
          box(g, glass, -0.31, 0.485, s * 0.182, 0.206, 0.151, 0.016);
          box(g, brass, -0.31, 0.485, s * 0.195, 0.019, 0.16, 0.014);
          box(g, brass, 0, 0.091, s * 0.21, 0.71, 0.022, 0.018);
        }
      } else {
        box(g, enamel, 0, 0.399, 0, 0.938, 0.357, 0.359);
        box(g, cream, 0, 0.437, 0, 0.949, 0.166, 0.368);
        box(g, black, 0, 0.593, 0, 0.986, 0.058, 0.414);
        box(g, brass, 0, 0.564, 0, 0.964, 0.019, 0.396);
        for (const s of [-1, 1]) {
          for (let k = -2; k <= 2; k++)
            box(g, glass, k * 0.179, 0.443, s * 0.187, 0.139, 0.113, 0.015);
          const label = new T.Mesh(plane, sign);
          label.position.set(0, 0.294, s * 0.183);
          label.rotation.y = s < 0 ? Math.PI : 0;
          g.add(label);
        }
        if (end) {
          box(g, enamel, 0, 0.666, 0, 0.34, 0.137, 0.3);
          box(g, black, 0, 0.75, 0, 0.391, 0.034, 0.348);
          for (const s of [-1, 1])
            box(g, glass, 0, 0.673, s * 0.152, 0.225, 0.069, 0.012);
        }
        if (!i) box(g, 0x263748, 0.479, 0.45, 0, 0.022, 0.136, 0.31);
      }
      if (!i) round(g, glass, 0.49, 0.342, 0, 0.071, 0.08, 0, Math.PI / 2);
    }
    batchParts();
  }
  let distance = 8;
  function update(dt) {
    distance += dt * state.speed * (state.reverse ? -1 : 1);
    cars.forEach((c, i) => {
      const d = distance - i * 1.105,
        front = point(d + 0.32),
        rear = point(d - 0.32);
      c.position.lerpVectors(front, rear, 0.5);
      c.rotation.y = -Math.atan2(front.z - rear.z, front.x - rear.x);
    });
    for (const w of wheels) w.rotation.z = -distance / 0.087;
    for (const car of cars) car.updateMatrixWorld();
    for (const { batch, parts } of batches) {
      parts.forEach((part, i) => batch.setMatrixAt(i, part.matrixWorld));
      batch.instanceMatrix.needsUpdate = true;
    }
  }
  build();
  update(0);
  return {
    state,
    update,
    cars,
    change(values) {
      Object.assign(state, values);
      enamel.color.set(state.paint);
      if ("style" in values || "cars" in values) {
        build();
        update(0);
      }
    },
    follow(camera) {
      const p = point(distance - 1.38, 2.13, 3.04);
      camera.position.copy(p);
      camera.lookAt(point(distance - 0.52, 0, 3.78));
    },
  };
}
