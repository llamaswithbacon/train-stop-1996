import * as THREE from './vendor/three.module.min.js';

// ============================================================================
// 1996 McDonald's Train Stop — People, Food, Trays & Drawing Kids
// Coordinate system: Y-up, meters.
// Room: x -9..9, z -8..8, y 0..4.6 | Door: x -1.6..1.6 @ z=8
// Counter: front z=-3.2, depth 1 (z=-3.2..-4.2), x -7..7, height 1.0
// Registers: x=-4, 0 (player), 4 | Pickup tray: (2, 1.0, -3.5)
// Employee aisle: z -4.3..-6.5 | Booths: x=±5, z=-1,2,5 (top y=0.76, bench y=0.45 @ z±0.87)
// ============================================================================

const PICKUP_POS = { x: 2.0, y: 1.0, z: -3.5 };
const TABLE_TOP_Y = 0.76;
const BENCH_TOP_Y = 0.45;
const BENCH_Z_OFFSET = 0.87;

const BOOTHS = [
  { id: 0, x: -5, z: 5 },
  { id: 1, x: 5, z: 5 },
  { id: 2, x: -5, z: 2 },
  { id: 3, x: 5, z: 2 },
  { id: 4, x: -5, z: -1 },
  { id: 5, x: 5, z: -1 },
];

// Deterministic PRNG for consistent warm opening composition & varied cycling patrons
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// ============================================================================
// Shared Geometry Pool & Vertex-Colored Batch Geometry Merger
// ============================================================================

function createGeometryPool() {
  const cache = new Map();
  function get(key, factory) {
    let g = cache.get(key);
    if (!g) {
      g = factory();
      cache.set(key, g);
    }
    return g;
  }

  return {
    box: () => get('box', () => new THREE.BoxGeometry(1, 1, 1)),
    cyl8: () => get('cyl8', () => new THREE.CylinderGeometry(1, 1, 1, 8)),
    cyl10: () => get('cyl10', () => new THREE.CylinderGeometry(1, 1, 1, 10)),
    cyl12: () => get('cyl12', () => new THREE.CylinderGeometry(1, 1, 1, 12)),
    cone8: () => get('cone8', () => new THREE.ConeGeometry(1, 1, 8)),
    sphere8: () => get('sphere8', () => new THREE.SphereGeometry(1, 8, 6)),
    sphere10: () => get('sphere10', () => new THREE.SphereGeometry(1, 10, 8)),
    sphere12: () => get('sphere12', () => new THREE.SphereGeometry(1, 12, 9)),
    hemi10: () => get('hemi10', () => new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    capsule8: () => get('capsule8', () => new THREE.CapsuleGeometry(0.5, 1.0, 3, 8)),
    torusRim: () => get('torusRim', () => new THREE.TorusGeometry(1, 0.14, 5, 12)),
    taperCyl: (rt, rb, segs = 10) => {
      const k = `tc_${rt.toFixed(3)}_${rb.toFixed(3)}_${segs}`;
      return get(k, () => new THREE.CylinderGeometry(rt, rb, 1, segs));
    },
    dispose() {
      for (const g of cache.values()) g.dispose();
      cache.clear();
    },
  };
}

const _tmpMat4 = new THREE.Matrix4();
const _tmpNormMat = new THREE.Matrix3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _tmpColor = new THREE.Color();

/**
 * Merges an array of part descriptors { geom, pos, rot, scale, color }
 * into a single indexed BufferGeometry with linear vertex colors.
 */
function mergeParts(parts) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i].geom;
    const posAttr = g.attributes.position;
    totalVerts += posAttr.count;
    totalIdx += g.index ? g.index.count : posAttr.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;

  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    const g = part.geom;
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const count = posAttr.count;

    if (part.pos) _tmpPos.set(part.pos[0], part.pos[1], part.pos[2]);
    else _tmpPos.set(0, 0, 0);

    if (part.rot) _tmpEuler.set(part.rot[0], part.rot[1], part.rot[2], 'XYZ');
    else _tmpEuler.set(0, 0, 0, 'XYZ');
    _tmpQuat.setFromEuler(_tmpEuler);

    if (part.scale) {
      if (typeof part.scale === 'number') _tmpScale.set(part.scale, part.scale, part.scale);
      else _tmpScale.set(part.scale[0], part.scale[1], part.scale[2]);
    } else {
      _tmpScale.set(1, 1, 1);
    }

    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    _tmpNormMat.getNormalMatrix(_tmpMat4);

    _tmpColor.setHex(part.color !== undefined ? part.color : 0xffffff);
    const cr = _tmpColor.r;
    const cg = _tmpColor.g;
    const cb = _tmpColor.b;

    for (let i = 0; i < count; i++) {
      _tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(_tmpMat4);
      const o3 = (vOffset + i) * 3;
      positions[o3] = _tmpV.x;
      positions[o3 + 1] = _tmpV.y;
      positions[o3 + 2] = _tmpV.z;

      if (normAttr) {
        _tmpV.fromBufferAttribute(normAttr, i).applyMatrix3(_tmpNormMat).normalize();
        normals[o3] = _tmpV.x;
        normals[o3 + 1] = _tmpV.y;
        normals[o3 + 2] = _tmpV.z;
      } else {
        normals[o3] = 0;
        normals[o3 + 1] = 1;
        normals[o3 + 2] = 0;
      }

      colors[o3] = cr;
      colors[o3 + 1] = cg;
      colors[o3 + 2] = cb;
    }

    if (g.index) {
      const idxArr = g.index.array;
      for (let i = 0; i < idxArr.length; i++) {
        indices[iOffset + i] = idxArr[i] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += count;
    }

    vOffset += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingSphere();
  return out;
}

// Helper to offset an array of local part definitions by (dx, dy, dz) and optional yaw
function offsetParts(parts, dx, dy, dz, yaw = 0) {
  if (!yaw) {
    return parts.map((p) => ({
      geom: p.geom,
      color: p.color,
      scale: p.scale,
      rot: p.rot,
      pos: p.pos ? [p.pos[0] + dx, p.pos[1] + dy, p.pos[2] + dz] : [dx, dy, dz],
    }));
  }
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return parts.map((p) => {
    const px = p.pos ? p.pos[0] : 0;
    const py = p.pos ? p.pos[1] : 0;
    const pz = p.pos ? p.pos[2] : 0;
    const rx = px * c + pz * s;
    const rz = -px * s + pz * c;
    const r = p.rot ? [p.rot[0], p.rot[1] + yaw, p.rot[2]] : [0, yaw, 0];
    return {
      geom: p.geom,
      color: p.color,
      scale: p.scale,
      rot: r,
      pos: [rx + dx, py + dy, rz + dz],
    };
  });
}

// ============================================================================
// Procedural 1996 Canvas Textures (Tray Liners & Live Crayon Drawing Sheets)
// ============================================================================

function makeCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function createTrayLinerTexture(variant) {
  const canvas = makeCanvas(512, 360);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm cream 1996 paper stock
  ctx.fillStyle = variant === 2 ? '#fff8e2' : '#fcf4df';
  ctx.fillRect(0, 0, 512, 360);

  // Subtle paper fiber grain
  ctx.fillStyle = 'rgba(180, 145, 95, 0.08)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect((i * 89) % 512, (i * 53) % 360, 14, 2);
  }

  // Retro double border
  ctx.strokeStyle = '#c92a24';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 332);
  ctx.strokeStyle = '#f2b705';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 464, 312);

  // Corner red/gold checkerboard accents
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d42c24' : '#f4be1a';
    ctx.fillRect(32 + i * 28, 30, 22, 8);
    ctx.fillRect(32 + i * 28, 322, 22, 8);
  }

  // Stylized warm 1996 emblem & typography
  if (variant === 0) {
    // Classic Train Stop '96 liner
    ctx.fillStyle = '#c92a24';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(146, 52, 220, 44, 10);
    } else {
      ctx.rect(146, 52, 220, 44);
    }
    ctx.fill();

    ctx.fillStyle = '#ffd13b';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText("TRAIN STOP '96", 256, 82);

    // Golden twin arches doodle
    ctx.strokeStyle = '#f0ad00';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(100, 118, 22, Math.PI, 0);
    ctx.arc(136, 118, 22, Math.PI, 0);
    ctx.stroke();

    // Cute retro locomotive doodle
    ctx.fillStyle = '#2d4a5e';
    ctx.fillRect(156, 178, 175, 42);
    ctx.fillStyle = '#c92a24';
    ctx.fillRect(280, 152, 52, 68);
    ctx.fillRect(166, 154, 18, 24);
    ctx.fillStyle = '#f2b705';
    ctx.fillRect(156, 196, 175, 8);
    // Wheels
    ctx.fillStyle = '#222222';
    for (const wx of [184, 224, 264, 306]) {
      ctx.beginPath();
      ctx.arc(wx, 226, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2b705';
      ctx.beginPath();
      ctx.arc(wx, 226, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#222222';
    }
    // Steam puffs
    ctx.fillStyle = 'rgba(210, 195, 170, 0.75)';
    ctx.beginPath();
    ctx.arc(170, 134, 12, 0, Math.PI * 2);
    ctx.arc(192, 122, 15, 0, Math.PI * 2);
    ctx.arc(218, 116, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7a3520';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('HOT BURGERS  •  GOLDEN FRIES  •  ICE COLD COLA', 256, 285);
  } else if (variant === 1) {
    // 90s Memphis fun liner with retro squiggles & burger sketch
    ctx.strokeStyle = '#1f9aa0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let x = 50; x < 460; x += 24) {
      ctx.lineTo(x, 76 + ((x / 24) % 2 === 0 ? -8 : 8));
    }
    ctx.stroke();

    ctx.fillStyle = '#c92a24';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ALL ABOARD FOR GOOD TIMES!', 256, 134);

    // Simple burger & fries icons
    ctx.fillStyle = '#e09b3e';
    ctx.beginPath();
    ctx.arc(160, 212, 34, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#6b341c';
    ctx.fillRect(124, 214, 72, 12);
    ctx.fillStyle = '#e09b3e';
    ctx.fillRect(128, 228, 64, 14);

    ctx.fillStyle = '#d42c24';
    ctx.fillRect(320, 198, 56, 48);
    ctx.fillStyle = '#ffd13b';
    for (let f = 0; f < 6; f++) {
      ctx.fillRect(325 + f * 8, 174 + (f % 2) * 5, 6, 28);
    }

    ctx.fillStyle = '#4a3022';
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('Serving Smiles Since 1955  •  Spring 1996', 256, 290);
  } else {
    // Kids' Activity Fun Mat
    ctx.fillStyle = '#e0352b';
    ctx.font = 'bold 26px Comic Sans MS, cursive, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText("KIDS' FUN EXPRESS!", 256, 76);

    // Fun maze box on left
    ctx.strokeStyle = '#2574a9';
    ctx.lineWidth = 4;
    ctx.strokeRect(56, 108, 160, 150);
    ctx.beginPath();
    ctx.moveTo(56, 148); ctx.lineTo(176, 148);
    ctx.moveTo(96, 188); ctx.lineTo(216, 188);
    ctx.moveTo(56, 226); ctx.lineTo(156, 226);
    ctx.stroke();

    // Smiling sun on right
    ctx.fillStyle = '#f8c316';
    ctx.beginPath();
    ctx.arc(375, 165, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(364, 158, 4, 0, Math.PI * 2);
    ctx.arc(386, 158, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(375, 168, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    ctx.fillStyle = '#2a8f4c';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('COLOR & DRAW YOUR OWN TRAIN!', 256, 296);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a kid's waxy crayon drawing sheet whose CanvasTexture updates live
 * as the kid's crayon moves across the paper!
 */
function createLiveDrawingSheet(themeIndex, primaryHex) {
  const canvas = makeCanvas(256, 192);
  if (!canvas) {
    return {
      texture: null,
      drawDot() {},
      resetBase() {},
    };
  }
  const ctx = canvas.getContext('2d');

  function paintBase() {
    ctx.fillStyle = '#fffdf5';
    ctx.fillRect(0, 0, 256, 192);
    // Faint border line
    ctx.strokeStyle = '#e8dfd0';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, 244, 180);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (themeIndex === 0) {
      // Green hilly grass + yellow sun + red train doodle
      ctx.strokeStyle = '#47a846';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(14, 164);
      ctx.quadraticCurveTo(88, 142, 156, 162);
      ctx.quadraticCurveTo(206, 174, 242, 156);
      ctx.stroke();

      // Yellow sun
      ctx.fillStyle = '#ffd12a';
      ctx.beginPath();
      ctx.arc(212, 40, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5a618';
      ctx.lineWidth = 4;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(212 + Math.cos(a) * 24, 40 + Math.sin(a) * 24);
        ctx.lineTo(212 + Math.cos(a) * 32, 40 + Math.sin(a) * 32);
        ctx.stroke();
      }

      // Kid's crayon train
      ctx.fillStyle = '#e03c32';
      ctx.fillRect(42, 114, 88, 34);
      ctx.fillStyle = '#2d72d2';
      ctx.fillRect(102, 86, 36, 62);
      ctx.fillStyle = '#333333';
      ctx.beginPath();
      ctx.arc(60, 150, 11, 0, Math.PI * 2);
      ctx.arc(92, 150, 11, 0, Math.PI * 2);
      ctx.arc(122, 150, 11, 0, Math.PI * 2);
      ctx.fill();
    } else if (themeIndex === 1) {
      // Rainbow + stick family
      const colors = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#3a86ff'];
      colors.forEach((col, idx) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(128, 128, 86 - idx * 8, Math.PI, 0);
        ctx.stroke();
      });

      // Stick people holding hands
      ctx.strokeStyle = '#7b2cbf';
      ctx.lineWidth = 4;
      for (const sx of [86, 128, 168]) {
        ctx.beginPath();
        ctx.arc(sx, 118, 9, 0, Math.PI * 2);
        ctx.moveTo(sx, 127); ctx.lineTo(sx, 154);
        ctx.moveTo(sx - 12, 138); ctx.lineTo(sx + 12, 138);
        ctx.moveTo(sx, 154); ctx.lineTo(sx - 9, 172);
        ctx.moveTo(sx, 154); ctx.lineTo(sx + 9, 172);
        ctx.stroke();
      }
    } else {
      // Happy burger, blue sky clouds, stars & tracks
      ctx.strokeStyle = '#6e472b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(16, 164); ctx.lineTo(240, 164);
      ctx.moveTo(16, 174); ctx.lineTo(240, 174);
      ctx.stroke();

      // Big fun crayon burger
      ctx.fillStyle = '#f2a43b';
      ctx.beginPath();
      ctx.arc(96, 108, 30, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#47a846';
      ctx.fillRect(62, 108, 68, 7);
      ctx.fillStyle = '#73381d';
      ctx.fillRect(64, 115, 64, 11);
      ctx.fillStyle = '#f2a43b';
      ctx.fillRect(68, 126, 56, 12);

      // Puffy blue clouds
      ctx.fillStyle = '#5eb6f2';
      ctx.beginPath();
      ctx.arc(180, 48, 16, 0, Math.PI * 2);
      ctx.arc(198, 44, 18, 0, Math.PI * 2);
      ctx.arc(214, 50, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  paintBase();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  let prevX = null;
  let prevY = null;
  let strokeCount = 0;

  return {
    texture,
    drawDot(u, v, colorCss = primaryHex) {
      if (!ctx) return;
      const x = clamp(u, 0.08, 0.92) * 256;
      const y = clamp(v, 0.08, 0.92) * 192;
      ctx.strokeStyle = colorCss;
      ctx.fillStyle = colorCss;
      ctx.lineWidth = 4.5;
      ctx.globalAlpha = 0.72;
      if (prevX !== null && Math.hypot(x - prevX, y - prevY) < 42) {
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;
      prevX = x;
      prevY = y;
      strokeCount++;
      if (strokeCount > 240) {
        paintBase();
        strokeCount = 0;
        prevX = null;
        prevY = null;
      }
      texture.needsUpdate = true;
    },
    resetBase() {
      paintBase();
      prevX = null;
      prevY = null;
      strokeCount = 0;
      texture.needsUpdate = true;
    },
  };
}

// ============================================================================
// Detailed Food & Tray Builders (Vertex-Colored Single-Draw-Call Parts)
// ============================================================================

function buildTrayBaseParts(pool, trayColor = 0xb82924) {
  const rimH = 0.017;
  const w = 0.44;
  const d = 0.31;
  const t = 0.014;
  return [
    // Flat bottom
    { geom: pool.box(), pos: [0, 0.004, 0], scale: [w - 0.02, 0.008, d - 0.02], color: trayColor },
    // 4 raised sloped rims
    { geom: pool.box(), pos: [0, rimH * 0.5, d * 0.5 - t * 0.5], rot: [0.35, 0, 0], scale: [w, rimH, t], color: trayColor },
    { geom: pool.box(), pos: [0, rimH * 0.5, -d * 0.5 + t * 0.5], rot: [-0.35, 0, 0], scale: [w, rimH, t], color: trayColor },
    { geom: pool.box(), pos: [w * 0.5 - t * 0.5, rimH * 0.5, 0], rot: [0, 0, -0.35], scale: [t, rimH, d], color: trayColor },
    { geom: pool.box(), pos: [-w * 0.5 + t * 0.5, rimH * 0.5, 0], rot: [0, 0, 0.35], scale: [t, rimH, d], color: trayColor },
    // Molded side grip handles
    { geom: pool.box(), pos: [w * 0.5 + 0.004, rimH - 0.002, 0], scale: [0.012, 0.005, 0.11], color: trayColor },
    { geom: pool.box(), pos: [-w * 0.5 - 0.004, rimH - 0.002, 0], scale: [0.012, 0.005, 0.11], color: trayColor },
  ];
}

function buildBurgerParts(pool) {
  const parts = [
    // Wax paper cradle half-wrap beneath burger
    { geom: pool.box(), pos: [0, 0.003, 0], rot: [0, 0.25, 0], scale: [0.115, 0.003, 0.115], color: 0xf7e7b4 },
    // Bottom bun
    { geom: pool.cyl12(), pos: [0, 0.014, 0], scale: [0.049, 0.018, 0.049], color: 0xd99b43 },
    // Juicy seared beef patty
    { geom: pool.cyl12(), pos: [0, 0.029, 0], scale: [0.052, 0.015, 0.052], color: 0x5c2e16 },
    // Melted cheddar cheese slice tilted so corners peek out
    { geom: pool.box(), pos: [0, 0.038, 0], rot: [0, 0.42, 0.03], scale: [0.094, 0.005, 0.094], color: 0xf7b21b },
    // Crisp green lettuce leaves
    { geom: pool.cyl8(), pos: [0.018, 0.043, 0.012], rot: [0.1, 0.2, -0.08], scale: [0.036, 0.005, 0.032], color: 0x56a832 },
    { geom: pool.cyl8(), pos: [-0.018, 0.043, -0.014], rot: [-0.08, 0.7, 0.1], scale: [0.036, 0.005, 0.032], color: 0x62b83a },
    { geom: pool.cyl8(), pos: [-0.015, 0.043, 0.018], rot: [0.08, 0.3, 0.06], scale: [0.032, 0.005, 0.032], color: 0x4b992b },
    // Juicy tomato peek
    { geom: pool.cyl10(), pos: [0.012, 0.047, -0.012], scale: [0.034, 0.005, 0.034], color: 0xd93226 },
    // Golden domed top bun
    { geom: pool.hemi10(), pos: [0, 0.047, 0], scale: [0.050, 0.036, 0.050], color: 0xde9a3c },
  ];
  // 10 tiny sesame seeds on top bun
  const seeds = [
    [0, 0.082, 0], [0.022, 0.077, 0.014], [-0.024, 0.076, 0.012],
    [0.014, 0.078, -0.022], [-0.018, 0.077, -0.020], [0.033, 0.069, -0.006],
    [-0.033, 0.069, 0.005], [0.004, 0.072, 0.032], [-0.008, 0.073, -0.031],
    [0.024, 0.070, 0.024],
  ];
  for (let i = 0; i < seeds.length; i++) {
    parts.push({
      geom: pool.box(),
      pos: seeds[i],
      rot: [0.2 * (i % 3), i * 0.7, 0.15],
      scale: [0.005, 0.0025, 0.003],
      color: 0xfef3cf,
    });
  }
  return parts;
}

function buildFriesParts(pool) {
  const parts = [
    // Classic tapered red scoop fry carton
    { geom: pool.taperCyl(0.042, 0.029, 10), pos: [0, 0.046, 0], scale: [1.05, 0.092, 0.68], color: 0xd12620 },
    // Back taller collar of carton
    { geom: pool.box(), pos: [0, 0.076, -0.019], rot: [-0.14, 0, 0], scale: [0.074, 0.052, 0.010], color: 0xc2201b },
    // Stylized golden twin-arch motif on front of carton
    { geom: pool.torusRim(), pos: [-0.010, 0.046, 0.025], rot: [0, 0, 0], scale: [0.011, 0.016, 0.006], color: 0xffc824 },
    { geom: pool.torusRim(), pos: [0.010, 0.046, 0.025], rot: [0, 0, 0], scale: [0.011, 0.016, 0.006], color: 0xffc824 },
  ];
  // 15 individual crispy golden fries fanning out
  const frySpecs = [
    [-0.024, 0.092, -0.006, -0.10, 0.1, 0.18, 0.068, 0xf7c53b],
    [-0.016, 0.098, 0.004, 0.12, -0.2, 0.11, 0.076, 0xfad04b],
    [-0.008, 0.102, -0.008, -0.08, 0.0, 0.05, 0.080, 0xeeb92b],
    [0.001, 0.104, 0.002, 0.06, 0.2, -0.02, 0.082, 0xfcd553],
    [0.010, 0.100, -0.005, -0.11, -0.1, -0.07, 0.078, 0xf4c032],
    [0.019, 0.095, 0.005, 0.14, 0.1, -0.15, 0.072, 0xfad24d],
    [0.026, 0.090, -0.004, -0.06, 0.2, -0.22, 0.066, 0xebba2d],
    [-0.020, 0.094, 0.010, 0.18, 0.3, 0.14, 0.064, 0xf6c438],
    [-0.010, 0.096, 0.011, 0.16, -0.1, 0.06, 0.068, 0xf9ce45],
    [0.004, 0.097, 0.010, 0.19, 0.1, -0.04, 0.067, 0xf1bc2c],
    [0.015, 0.093, 0.011, 0.21, -0.2, -0.13, 0.062, 0xfad04a],
    [-0.013, 0.101, -0.013, -0.16, 0.1, 0.08, 0.074, 0xf8c93e],
    [0.000, 0.105, -0.012, -0.14, -0.1, 0.00, 0.079, 0xffd759],
    [0.013, 0.099, -0.012, -0.18, 0.2, -0.09, 0.073, 0xeeba2a],
    [-0.003, 0.092, 0.015, 0.24, 0.0, 0.02, 0.056, 0xf5c234],
  ];
  for (let i = 0; i < frySpecs.length; i++) {
    const f = frySpecs[i];
    parts.push({
      geom: pool.box(),
      pos: [f[0], f[1], f[2]],
      rot: [f[3], f[4], f[5]],
      scale: [0.0085, f[6], 0.0085],
      color: f[7],
    });
  }
  return parts;
}

function buildColaParts(pool) {
  return [
    // Classic tapered red cup
    { geom: pool.taperCyl(0.040, 0.028, 12), pos: [0, 0.066, 0], scale: [1, 0.132, 1], color: 0xcc2521 },
    // Crisp white & gold 90s cup bands
    { geom: pool.taperCyl(0.0365, 0.0335, 12), pos: [0, 0.078, 0], scale: [1.015, 0.026, 1.015], color: 0xfbf7ec },
    { geom: pool.taperCyl(0.034, 0.0325, 12), pos: [0, 0.061, 0], scale: [1.015, 0.010, 1.015], color: 0xf7be1e },
    // White snap-on lid & rim
    { geom: pool.cyl12(), pos: [0, 0.134, 0], scale: [0.0425, 0.008, 0.0425], color: 0xf5f5f2 },
    { geom: pool.cyl12(), pos: [0, 0.139, 0], scale: [0.036, 0.005, 0.036], color: 0xeeeeea },
    // Tilted striped straw
    { geom: pool.cyl8(), pos: [0.007, 0.168, 0.003], rot: [0.08, 0, -0.18], scale: [0.0036, 0.068, 0.0036], color: 0xf8f8f6 },
    { geom: pool.cyl8(), pos: [0.009, 0.178, 0.004], rot: [0.08, 0, -0.18], scale: [0.0039, 0.016, 0.0039], color: 0xd92924 },
  ];
}

function buildNuggetsParts(pool) {
  const parts = [
    // Warm cream/gold bottom box
    { geom: pool.box(), pos: [0, 0.016, 0], scale: [0.112, 0.032, 0.084], color: 0xf0c954 },
    // Dark inner recess
    { geom: pool.box(), pos: [0, 0.031, 0], scale: [0.102, 0.005, 0.074], color: 0xb58d2d },
    // Propped-open hinged lid
    { geom: pool.box(), pos: [0, 0.056, -0.052], rot: [-1.15, 0, 0], scale: [0.112, 0.010, 0.084], color: 0xf4cf5d },
    // Red retro label stripe on front
    { geom: pool.box(), pos: [0, 0.017, 0.0425], scale: [0.078, 0.013, 0.002], color: 0xcf2b24 },
    // Dipping sauce tub right beside the box
    { geom: pool.box(), pos: [0.084, 0.009, 0.014], rot: [0, 0.2, 0], scale: [0.036, 0.018, 0.028], color: 0xf5f2ea },
    // Sauce inside tub (warm tangy BBQ)
    { geom: pool.box(), pos: [0.084, 0.017, 0.014], rot: [0, 0.2, 0], scale: [0.031, 0.004, 0.023], color: 0x8a2c17 },
    // Peeled-back sauce foil lid
    { geom: pool.box(), pos: [0.089, 0.021, -0.001], rot: [-0.45, 0.2, 0], scale: [0.035, 0.002, 0.015], color: 0xd94b27 },
  ];
  // 6 golden crispy nuggets nestled inside
  const nugs = [
    [-0.030, 0.038, -0.014, 0.2, 0.4, 0.1, 0xd48d2a],
    [0.002, 0.039, -0.016, -0.1, 1.1, 0.2, 0xc98223],
    [0.031, 0.038, -0.012, 0.15, 0.6, -0.1, 0xd99430],
    [-0.026, 0.039, 0.016, -0.2, 0.8, 0.15, 0xce8826],
    [0.005, 0.040, 0.015, 0.1, 0.2, -0.2, 0xdba038],
    [0.032, 0.038, 0.016, 0.05, 1.3, 0.1, 0xc77e20],
  ];
  for (let i = 0; i < nugs.length; i++) {
    const n = nugs[i];
    parts.push({
      geom: pool.sphere8(),
      pos: [n[0], n[1], n[2]],
      rot: [n[3], n[4], n[5]],
      scale: [0.017, 0.010, 0.013],
      color: n[6],
    });
  }
  return parts;
}

function buildKidsMealBoxParts(pool) {
  return [
    // Cheerful red gable-top kids' meal box
    { geom: pool.box(), pos: [0, 0.055, 0], scale: [0.125, 0.11, 0.095], color: 0xd92924 },
    // Gable roof slopes
    { geom: pool.box(), pos: [0, 0.124, 0.022], rot: [-0.52, 0, 0], scale: [0.124, 0.008, 0.058], color: 0xd92924 },
    { geom: pool.box(), pos: [0, 0.124, -0.022], rot: [0.52, 0, 0], scale: [0.124, 0.008, 0.058], color: 0xd92924 },
    // Golden twin arch handle on top
    { geom: pool.torusRim(), pos: [-0.018, 0.140, 0], scale: [0.018, 0.022, 0.009], color: 0xffc71f },
    { geom: pool.torusRim(), pos: [0.018, 0.140, 0], scale: [0.018, 0.022, 0.009], color: 0xffc71f },
    // Fun yellow side stripe
    { geom: pool.box(), pos: [0, 0.048, 0.048], scale: [0.092, 0.032, 0.002], color: 0xffd038 },
  ];
}

function buildTrayExtrasParts(pool) {
  return [
    // Folded white napkins
    { geom: pool.box(), pos: [-0.145, 0.013, 0.088], rot: [0, 0.14, 0], scale: [0.090, 0.007, 0.075], color: 0xfaf7f0 },
    // Two little red ketchup packets
    { geom: pool.box(), pos: [-0.155, 0.018, 0.072], rot: [0, 0.55, 0], scale: [0.038, 0.005, 0.020], color: 0xcf251f },
    { geom: pool.box(), pos: [-0.128, 0.018, 0.095], rot: [0, -0.25, 0], scale: [0.038, 0.005, 0.020], color: 0xcf251f },
  ];
}

function buildTakeoutBagParts(pool) {
  return [
    // Kraft brown paper bag
    { geom: pool.box(), pos: [0, 0.11, 0], scale: [0.16, 0.22, 0.10], color: 0xb88b58 },
    // Folded top cuff
    { geom: pool.box(), pos: [0, 0.215, 0.005], rot: [0.18, 0, 0], scale: [0.162, 0.038, 0.032], color: 0xa87c4b },
    // Retro red/gold printed front stripe
    { geom: pool.box(), pos: [0, 0.115, 0.051], scale: [0.11, 0.044, 0.002], color: 0xc92a24 },
    { geom: pool.box(), pos: [0, 0.115, 0.052], scale: [0.07, 0.018, 0.002], color: 0xf7c222 },
  ];
}

function normalizeFoodName(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('burg') || s.includes('mac') || s.includes('sand')) return 'burger';
  if (s.includes('frie') || s.includes('fry') || s.includes('chip')) return 'fries';
  if (s.includes('cola') || s.includes('soda') || s.includes('coke') || s.includes('drink') || s.includes('shake')) return 'cola';
  if (s.includes('nug') || s.includes('chick') || s.includes('tend')) return 'nuggets';
  return 'burger';
}

// Compute neat non-overlapping slots on a 0.44 x 0.31 tray
function layoutTrayItems(itemNames) {
  const items = itemNames.map(normalizeFoodName);
  if(items.length>4 || new Set(items).size<items.length) return items.slice(0,6).map((type,i)=>({type,x:(i%3-1)*.13,z:i<3?-.058:.058,yaw:0})); 
  const placements = [];
  const usedSlots = new Set();

  // Preferred canonical slots for the 4 menu staples
  const preferred = {
    burger: [[-0.045, 0.035, 0.12], [-0.125, -0.048, -0.25], [0.075, 0.045, 0.2]],
    fries: [[-0.125, -0.052, 0.15], [-0.035, -0.062, -0.1], [0.055, -0.062, 0.2]],
    cola: [[0.145, -0.068, 0], [0.145, 0.052, 0], [-0.148, -0.065, 0]],
    nuggets: [[0.068, 0.038, -0.14], [-0.055, -0.048, 0.18], [0.058, -0.055, -0.1]],
  };
  const fallbackSlots = [
    [-0.045, 0.035, 0.1],
    [-0.125, -0.052, 0.15],
    [0.145, -0.068, 0],
    [0.068, 0.038, -0.12],
    [-0.025, -0.060, 0.05],
    [0.135, 0.055, -0.2],
  ];

  for (let i = 0; i < items.length && i < 6; i++) {
    const type = items[i];
    const candidates = preferred[type] || fallbackSlots;
    let chosen = null;
    for (let c = 0; c < candidates.length; c++) {
      const key = `${candidates[c][0].toFixed(2)}_${candidates[c][1].toFixed(2)}`;
      if (!usedSlots.has(key)) {
        usedSlots.add(key);
        chosen = candidates[c];
        break;
      }
    }
    if (!chosen) {
      for (let f = 0; f < fallbackSlots.length; f++) {
        const key = `${fallbackSlots[f][0].toFixed(2)}_${fallbackSlots[f][1].toFixed(2)}`;
        if (!usedSlots.has(key)) {
          usedSlots.add(key);
          chosen = fallbackSlots[f];
          break;
        }
      }
    }
    if (chosen) {
      placements.push({ type, x: chosen[0], z: chosen[1], yaw: chosen[2] });
    }
  }
  return placements;
}

/**
 * Builds a complete food tray group (2 draw calls: 1 merged tray+food mesh + 1 liner plane,
 * or optionally per-item submeshes when animateReveal=true for the player's order assembly!).
 */
function createFoodTray(pool, mats, linerMats, itemNames, opts = {}) {
  const {
    trayColor = 0xb82924,
    linerIndex = 0,
    includeKidsBox = false,
    animateReveal = false,
  } = opts;

  const group = new THREE.Group();
  const placements = layoutTrayItems(itemNames);
  const ownedGeoms = [];

  // Textured retro 1996 paper liner plane flush on tray floor
  const linerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.255),
    linerMats[linerIndex % linerMats.length]
  );
  linerMesh.rotation.x = -Math.PI / 2;
  linerMesh.position.y = 0.0096;
  linerMesh.receiveShadow = true;
  group.add(linerMesh);
  ownedGeoms.push(linerMesh.geometry);

  const itemMeshes = [];

  if (!animateReveal) {
    // Ultra-batched: 1 single draw call for tray + napkins + ketchup + all food items!
    const allParts = [
      ...buildTrayBaseParts(pool, trayColor),
      ...buildTrayExtrasParts(pool),
    ];
    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const foodParts = getFoodPartsByType(pool, pl.type);
      allParts.push(...offsetParts(foodParts, pl.x, 0.010, pl.z, pl.yaw));
    }
    if (includeKidsBox) {
      allParts.push(...offsetParts(buildKidsMealBoxParts(pool), 0.115, 0.010, -0.055, -0.22));
    }
    const geom = mergeParts(allParts);
    ownedGeoms.push(geom);
    const mesh = new THREE.Mesh(geom, mats.vertex);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  } else {
    // Player pickup tray: tray base + individual pop-in food meshes for assembly animation
    const baseGeom = mergeParts([
      ...buildTrayBaseParts(pool, trayColor),
      ...buildTrayExtrasParts(pool),
    ]);
    ownedGeoms.push(baseGeom);
    const baseMesh = new THREE.Mesh(baseGeom, mats.vertex);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const g = mergeParts(getFoodPartsByType(pool, pl.type));
      ownedGeoms.push(g);
      const m = new THREE.Mesh(g, mats.vertex);
      m.position.set(pl.x, 0.010, pl.z);
      m.rotation.y = pl.yaw;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      itemMeshes.push(m);
    }
  }

  return {
    group,
    itemMeshes,
    dispose() {
      for (let i = 0; i < ownedGeoms.length; i++) ownedGeoms[i].dispose();
    },
  };
}

function getFoodPartsByType(pool, type) {
  switch (type) {
    case 'fries': return buildFriesParts(pool);
    case 'cola': return buildColaParts(pool);
    case 'nuggets': return buildNuggetsParts(pool);
    case 'burger':
    default:
      return buildBurgerParts(pool);
  }
}

// ============================================================================
// Crayon Box, Scattered Crayons & Drawing Sheet Prop Builder
// ============================================================================

const CRAYON_COLORS = [0xe0322b, 0x2574d4, 0x35a847, 0xf7c522, 0xf27920, 0x8a3ec7];

function createCrayonSetup(pool, mats, themeIndex, heldCrayonHex, heldCrayonCss) {
  const group = new THREE.Group();

  const liveSheet = createLiveDrawingSheet(themeIndex, heldCrayonCss);
  const sheetMat = liveSheet.texture
    ? new THREE.MeshStandardMaterial({ map: liveSheet.texture, roughness: 0.92, metalness: 0.0 })
    : new THREE.MeshStandardMaterial({ color: 0xfffcf2, roughness: 0.92, metalness: 0.0 });

  const sheetGeom = new THREE.PlaneGeometry(0.30, 0.22);
  const sheetMesh = new THREE.Mesh(sheetGeom, sheetMat);
  sheetMesh.rotation.x = -Math.PI / 2;
  sheetMesh.position.set(0, 0.003, 0);
  sheetMesh.receiveShadow = true;
  group.add(sheetMesh);

  // Batch crayon box + 5 scattered crayons beside the paper into 1 draw call
  const propParts = [
    // Classic yellow & green 8-pack crayon box
    { geom: pool.box(), pos: [0.21, 0.011, -0.04], rot: [0, -0.28, 0], scale: [0.068, 0.018, 0.088], color: 0xf5c828 },
    { geom: pool.box(), pos: [0.21, 0.0205, -0.04], rot: [0, -0.28, 0], scale: [0.068, 0.002, 0.036], color: 0x298c44 },
    // Crayon tips peeking out of box
    { geom: pool.cyl8(), pos: [0.194, 0.011, 0.008], rot: [Math.PI / 2, 0, -0.28], scale: [0.0045, 0.022, 0.0045], color: 0xe0322b },
    { geom: pool.cyl8(), pos: [0.205, 0.011, 0.005], rot: [Math.PI / 2, 0, -0.28], scale: [0.0045, 0.022, 0.0045], color: 0xf27920 },
    { geom: pool.cyl8(), pos: [0.216, 0.011, 0.002], rot: [Math.PI / 2, 0, -0.28], scale: [0.0045, 0.022, 0.0045], color: 0x2574d4 },
  ];

  const scattered = [
    [0.185, 0.0045, 0.065, 0.42, CRAYON_COLORS[1]],
    [0.225, 0.0045, 0.045, -0.65, CRAYON_COLORS[2]],
    [-0.195, 0.0045, 0.032, 0.88, CRAYON_COLORS[3]],
    [-0.215, 0.0045, -0.028, -0.25, CRAYON_COLORS[4]],
    [0.165, 0.0045, -0.095, 1.12, CRAYON_COLORS[5]],
  ];
  for (let i = 0; i < scattered.length; i++) {
    const s = scattered[i];
    const col = s[4] === heldCrayonHex ? CRAYON_COLORS[0] : s[4];
    // Wax cylinder + paper wrapper + pointed tip
    propParts.push(
      { geom: pool.cyl8(), pos: [s[0], s[1], s[2]], rot: [0, s[3], Math.PI / 2], scale: [0.0045, 0.072, 0.0045], color: col },
      { geom: pool.cyl8(), pos: [s[0], s[1], s[2]], rot: [0, s[3], Math.PI / 2], scale: [0.0048, 0.044, 0.0048], color: 0x222222 },
      { geom: pool.cone8(), pos: [s[0] + Math.cos(s[3]) * 0.041, s[1], s[2] - Math.sin(s[3]) * 0.041], rot: [0, s[3], -Math.PI / 2], scale: [0.0045, 0.013, 0.0045], color: col }
    );
  }

  const propsGeom = mergeParts(propParts);
  const propsMesh = new THREE.Mesh(propsGeom, mats.vertex);
  propsMesh.castShadow = true;
  propsMesh.receiveShadow = true;
  group.add(propsMesh);

  return { group, liveSheet };
}

// ============================================================================
// Detailed Stylized 3D People Builder (Articulated, Warm, Expressive 1996 Look)
// ============================================================================

const SKIN_TONES = [0xf4c7a3, 0xe8b08a, 0xd4966e, 0xa86b45, 0x7a482c, 0xf7d5b8];
const HAIR_COLORS = [0x2a1d17, 0x4f3220, 0x7d4c27, 0xc79546, 0x993e24, 0x1b191c, 0xc8c7c4];

function buildHeadParts(pool, cfg) {
  const {
    skin = 0xf4c7a3,
    hair = 0x3b2418,
    hairStyle = 'shortNeat',
    isKid = false,
    glasses = false,
    hatColor = 0xc92a24,
    scrunchieColor = 0xf24e8a,
    blush = isKid,
  } = cfg;

  const headScale = isKid ? 1.14 : 1.0;
  const r = 0.118 * headScale;
  const parts = [
    // Warm stylized head
    { geom: pool.sphere12(), pos: [0, r * 0.95, 0], scale: [r * 0.92, r * 1.06, r * 0.96], color: skin },
    // Soft jaw / chin fullness
    { geom: pool.sphere8(), pos: [0, r * 0.50, r * 0.16], scale: [r * 0.56, r * 0.44, r * 0.62], color: skin },
    // Cute rounded ears
    { geom: pool.sphere8(), pos: [r * 0.88, r * 0.92, -0.005], scale: [r * 0.22, r * 0.28, r * 0.18], color: skin },
    { geom: pool.sphere8(), pos: [-r * 0.88, r * 0.92, -0.005], scale: [r * 0.22, r * 0.28, r * 0.18], color: skin },
    // Sculpted small nose
    { geom: pool.sphere8(), pos: [0, r * 0.86, r * 0.94], scale: [r * 0.16, r * 0.17, r * 0.18], color: skin },
    // Glossy expressive eyes
    { geom: pool.sphere8(), pos: [r * 0.34, r * 1.02, r * 0.905], scale: [r * 0.13, r * 0.15, r * 0.10], color: 0x1c1715 },
    { geom: pool.sphere8(), pos: [-r * 0.34, r * 1.02, r * 0.905], scale: [r * 0.13, r * 0.15, r * 0.10], color: 0x1c1715 },
    // Tiny white eye catchlights (soulful Pixar-like spark!)
    { geom: pool.sphere8(), pos: [r * 0.38, r * 1.07, r * 0.987], scale: [r * 0.045, r * 0.045, r * 0.045], color: 0xffffff },
    { geom: pool.sphere8(), pos: [-r * 0.30, r * 1.07, r * 0.987], scale: [r * 0.045, r * 0.045, r * 0.045], color: 0xffffff },
    // Expressive eyebrows
    { geom: pool.box(), pos: [r * 0.35, r * 1.23, r * 0.80], rot: [0, 0, -0.08], scale: [r * 0.28, r * 0.055, r * 0.06], color: hair },
    { geom: pool.box(), pos: [-r * 0.35, r * 1.23, r * 0.80], rot: [0, 0, 0.08], scale: [r * 0.28, r * 0.055, r * 0.06], color: hair },
    // Warm friendly smile (curved 3-piece arc)
    { geom: pool.box(), pos: [0, r * 0.56, r * 0.84], scale: [r * 0.24, r * 0.048, r * 0.05], color: 0x9e3b38 },
    { geom: pool.box(), pos: [r * 0.15, r * 0.60, r * 0.81], rot: [0, 0.3, 0.38], scale: [r * 0.13, r * 0.044, r * 0.045], color: 0x9e3b38 },
    { geom: pool.box(), pos: [-r * 0.15, r * 0.60, r * 0.81], rot: [0, -0.3, -0.38], scale: [r * 0.13, r * 0.044, r * 0.045], color: 0x9e3b38 },
  ];

  if (blush) {
    parts.push(
      { geom: pool.sphere8(), pos: [r * 0.52, r * 0.78, r * 0.76], scale: [r * 0.18, r * 0.11, r * 0.07], color: 0xe88b82 },
      { geom: pool.sphere8(), pos: [-r * 0.52, r * 0.78, r * 0.76], scale: [r * 0.18, r * 0.11, r * 0.07], color: 0xe88b82 }
    );
  }

  if (glasses) {
    parts.push(
      { geom: pool.torusRim(), pos: [r * 0.35, r * 1.02, r * 0.93], scale: [r * 0.24, r * 0.22, r * 0.12], color: 0xb88b3b },
      { geom: pool.torusRim(), pos: [-r * 0.35, r * 1.02, r * 0.93], scale: [r * 0.24, r * 0.22, r * 0.12], color: 0xb88b3b },
      { geom: pool.box(), pos: [0, r * 1.04, r * 0.95], scale: [r * 0.22, r * 0.04, r * 0.04], color: 0xb88b3b }
    );
  }

  // Distinct 1996 3D Hairstyles & Hats
  if (hairStyle === 'crewCap') {
    // Hair back peek
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 0.98, -r * 0.22], scale: [r * 0.96, r * 0.86, r * 0.88], color: hair },
      // Peaked 1996 fast-food uniform cap
      { geom: pool.hemi10(), pos: [0, r * 1.24, 0], scale: [r * 1.02, r * 0.72, r * 1.04], color: hatColor },
      // Dark curved visor brim
      { geom: pool.box(), pos: [0, r * 1.26, r * 0.96], rot: [0.16, 0, 0], scale: [r * 1.48, r * 0.10, r * 0.92], color: 0x242126 },
      // Golden arches emblem on cap front
      { geom: pool.torusRim(), pos: [-r * 0.14, r * 1.54, r * 0.89], scale: [r * 0.16, r * 0.22, r * 0.09], color: 0xffc824 },
      { geom: pool.torusRim(), pos: [r * 0.14, r * 1.54, r * 0.89], scale: [r * 0.16, r * 0.22, r * 0.09], color: 0xffc824 }
    );
  } else if (hairStyle === 'bob') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.20, -r * 0.21], scale: [r * 1.06, r * 0.95, r * 1.05], color: hair },
      { geom: pool.capsule8(), pos: [r * 0.84, r * 0.65, 0.0], rot: [0.08, 0, -0.14], scale: [r * 0.62, r * 0.62, r * 0.72], color: hair },
      { geom: pool.capsule8(), pos: [-r * 0.84, r * 0.65, 0.0], rot: [0.08, 0, 0.14], scale: [r * 0.62, r * 0.62, r * 0.72], color: hair },
      { geom: pool.sphere8(), pos: [0, r * 0.76, -r * 0.62], scale: [r * 0.95, r * 0.72, r * 0.56], color: hair },
      // Soft side bangs
      { geom: pool.box(), pos: [r * 0.18, r * 1.48, r * 0.68], rot: [0.35, 0, -0.2], scale: [r * 1.05, r * 0.25, r * 0.45], color: hair }
    );
  } else if (hairStyle === 'ponytail') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.22, -r * 0.21], scale: [r * 1.02, r * 0.90, r * 1.02], color: hair },
      // 90s scrunchie
      { geom: pool.torusRim(), pos: [0, r * 1.22, -r * 1.02], rot: [0.35, 0, 0], scale: [r * 0.30, r * 0.30, r * 0.38], color: scrunchieColor },
      // Bouncy ponytail
      { geom: pool.capsule8(), pos: [0, r * 0.80, -r * 1.32], rot: [0.42, 0, 0], scale: [r * 0.56, r * 0.82, r * 0.56], color: hair }
    );
  } else if (hairStyle === 'pigtails') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.20, -r * 0.21], scale: [r * 1.04, r * 0.88, r * 1.02], color: hair },
      // Bangs
      { geom: pool.box(), pos: [0, r * 1.48, r * 0.65], rot: [0.32, 0, 0], scale: [r * 1.24, r * 0.24, r * 0.46], color: hair },
      // Left & right scrunchies + bouncy pigtails
      { geom: pool.torusRim(), pos: [r * 1.02, r * 1.15, -r * 0.16], rot: [0, Math.PI / 2, 0], scale: [r * 0.24, r * 0.24, r * 0.34], color: scrunchieColor },
      { geom: pool.torusRim(), pos: [-r * 1.02, r * 1.15, -r * 0.16], rot: [0, Math.PI / 2, 0], scale: [r * 0.24, r * 0.24, r * 0.34], color: scrunchieColor },
      { geom: pool.capsule8(), pos: [r * 1.22, r * 0.84, -r * 0.20], rot: [0.1, 0, 0.34], scale: [r * 0.44, r * 0.58, r * 0.44], color: hair },
      { geom: pool.capsule8(), pos: [-r * 1.22, r * 0.84, -r * 0.20], rot: [0.1, 0, -0.34], scale: [r * 0.44, r * 0.58, r * 0.44], color: hair }
    );
  } else if (hairStyle === 'curtains') {
    // Classic 90s center-part floppy hair
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.24, -r * 0.12], scale: [r * 1.05, r * 0.88, r * 1.05], color: hair },
      { geom: pool.sphere8(), pos: [r * 0.58, r * 1.32, r * 0.48], rot: [0, 0, -0.32], scale: [r * 0.62, r * 0.44, r * 0.65], color: hair },
      { geom: pool.sphere8(), pos: [-r * 0.58, r * 1.32, r * 0.48], rot: [0, 0, 0.32], scale: [r * 0.62, r * 0.44, r * 0.65], color: hair }
    );
  } else if (hairStyle === 'curlyPuff') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.36, -r * 0.12], scale: [r * 1.18, r * 0.96, r * 1.14], color: hair },
      { geom: pool.sphere8(), pos: [r * 0.72, r * 1.24, 0.05], scale: [r * 0.62, r * 0.64, r * 0.62], color: hair },
      { geom: pool.sphere8(), pos: [-r * 0.72, r * 1.24, 0.05], scale: [r * 0.62, r * 0.64, r * 0.62], color: hair },
      { geom: pool.sphere8(), pos: [0, r * 1.66, 0.10], scale: [r * 0.76, r * 0.52, r * 0.76], color: hair }
    );
  } else if (hairStyle === 'backwardsCap') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.12, -r*.23], scale: [r * 0.98, r * 0.80, r * 0.98], color: hair },
      // Front bangs peeking out
      { geom: pool.box(), pos: [0, r * 1.36, r * 0.76], rot: [0.35, 0, 0], scale: [r * 1.10, r * 0.22, r * 0.36], color: hair },
      // Cap dome
      { geom: pool.hemi10(), pos: [0, r * 1.24, -0.01], scale: [r * 1.04, r * 0.74, r * 1.06], color: hatColor },
      // Backwards brim
      { geom: pool.box(), pos: [0, r * 1.26, -r * 0.96], rot: [-0.14, 0, 0], scale: [r * 1.40, r * 0.11, r * 0.90], color: hatColor }
    );
  } else if (hairStyle === 'silverWave') {
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.22, -r * 0.12], scale: [r * 1.06, r * 0.88, r * 1.04], color: 0xd0d0cc },
      { geom: pool.sphere8(), pos: [r * 0.74, r * 1.05, 0.02], scale: [r * 0.44, r * 0.54, r * 0.60], color: 0xd0d0cc },
      { geom: pool.sphere8(), pos: [-r * 0.74, r * 1.05, 0.02], scale: [r * 0.44, r * 0.54, r * 0.60], color: 0xd0d0cc }
    );
  } else {
    // shortNeat
    parts.push(
      { geom: pool.sphere10(), pos: [0, r * 1.22, -r * 0.21], scale: [r * 1.02, r * 0.84, r * 1.02], color: hair },
      { geom: pool.box(), pos: [r * 0.16, r * 1.54, r * 0.45], rot: [0.22, 0, -0.1], scale: [r * 1.15, r * 0.28, r * 0.65], color: hair }
    );
  }

  return parts;
}

function buildTorsoParts(pool, cfg) {
  const {
    shirt = 0x3b6e8c,
    accent = 0xf2c249,
    pants = 0x33475b,
    skin = 0xf4c7a3,
    outfit = 'casual',
    apron = false,
    apronColor = 0x8f2222,
    tieColor = null,
    isCrew = false,
    isKid = false,
  } = cfg;

  const w = isKid ? 0.28 : 0.34;
  const h = isKid ? 0.35 : 0.46;
  const d = isKid ? 0.18 : 0.21;

  const parts = [
    // Pelvis / hips block
    { geom: pool.box(), pos: [0, 0.04, 0], scale: [w * 0.90, 0.13, d * 0.94], color: pants },
    // Main upper torso
    { geom: pool.box(), pos: [0, 0.09 + h * 0.5, 0], scale: [w, h, d], color: shirt },
    // Rounded shoulder cap
    { geom: pool.cyl10(), pos: [0, 0.09 + h * 0.86, 0], rot: [0, 0, Math.PI / 2], scale: [d * 0.48, w * 1.02, d * 0.48], color: shirt },
    // Neck
    { geom: pool.cyl8(), pos: [0, 0.09 + h + 0.04, 0], scale: [0.052, 0.095, 0.052], color: skin },
    // Shirt collar
    { geom: pool.cyl10(), pos: [0, 0.09 + h + 0.01, 0], scale: [0.072, 0.04, 0.072], color: isCrew ? 0xf7c529 : accent },
  ];

  if (isCrew) {
    // 1996 McDonald's crew uniform horizontal chest band + name badge
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.62, d * 0.505], scale: [w * 0.98, 0.048, 0.006], color: accent },
      // Rectangular gold/white crew name tag
      { geom: pool.box(), pos: [w * 0.24, 0.09 + h * 0.72, d * 0.515], scale: [0.072, 0.030, 0.006], color: 0xf7d859 },
      { geom: pool.box(), pos: [w * 0.24, 0.09 + h * 0.72, d * 0.520], scale: [0.056, 0.014, 0.004], color: 0x222222 }
    );
  } else if (outfit === 'windbreaker') {
    // Iconic 90s colorblock chevron windbreaker
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.64, d * 0.506], scale: [w * 1.01, h * 0.24, 0.010], color: accent },
      { geom: pool.box(), pos: [0, 0.09 + h * 0.44, d * 0.506], scale: [w * 1.01, h * 0.14, 0.010], color: 0xf6f6f4 },
      { geom: pool.box(), pos: [0, 0.09 + h * 0.50, d * 0.514], scale: [0.014, h * 0.96, 0.006], color: 0x28282b }
    );
  } else if (outfit === 'denim') {
    // Open denim jacket over cream tee
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.50, d * 0.505], scale: [w * 0.34, h * 0.96, 0.008], color: accent },
      { geom: pool.box(), pos: [w * 0.28, 0.09 + h * 0.68, d * 0.51], scale: [0.065, 0.065, 0.008], color: shirt },
      { geom: pool.box(), pos: [-w * 0.28, 0.09 + h * 0.68, d * 0.51], scale: [0.065, 0.065, 0.008], color: shirt }
    );
  } else if (outfit === 'overalls') {
    // Cute kid denim overalls bib + straps + brass buttons over striped tee
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.34, d * 0.508], scale: [w * 0.68, h * 0.56, 0.012], color: pants },
      { geom: pool.box(), pos: [w * 0.24, 0.09 + h * 0.72, d * 0.508], scale: [0.042, h * 0.45, 0.012], color: pants },
      { geom: pool.box(), pos: [-w * 0.24, 0.09 + h * 0.72, d * 0.508], scale: [0.042, h * 0.45, 0.012], color: pants },
      { geom: pool.sphere8(), pos: [w * 0.24, 0.09 + h * 0.58, d * 0.52], scale: [0.013, 0.013, 0.008], color: 0xe6b83c },
      { geom: pool.sphere8(), pos: [-w * 0.24, 0.09 + h * 0.58, d * 0.52], scale: [0.013, 0.013, 0.008], color: 0xe6b83c },
      // Horizontal tee stripe
      { geom: pool.box(), pos: [0, 0.09 + h * 0.76, d * 0.503], scale: [w * 0.99, 0.036, 0.005], color: accent }
    );
  } else if (outfit === 'flannel') {
    // 90s plaid flannel stripes
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.50, d * 0.505], scale: [w * 0.26, h * 0.96, 0.008], color: 0xf7f2e8 },
      { geom: pool.box(), pos: [0, 0.09 + h * 0.68, d * 0.503], scale: [w * 1.01, 0.026, 0.006], color: accent },
      { geom: pool.box(), pos: [0, 0.09 + h * 0.35, d * 0.503], scale: [w * 1.01, 0.026, 0.006], color: accent }
    );
  } else {
    // Classic sweater/tee belt & chest stripe
    parts.push(
      { geom: pool.box(), pos: [0, 0.095, 0], scale: [w * 0.94, 0.032, d * 0.98], color: 0x3b2a20 }
    );
  }

  if (tieColor !== null) {
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.58, d * 0.515], scale: [0.034, h * 0.56, 0.008], color: tieColor }
    );
  }

  if (apron) {
    parts.push(
      { geom: pool.box(), pos: [0, 0.09 + h * 0.28, d * 0.515], scale: [w * 0.84, h * 0.74, 0.010], color: apronColor },
      // Apron waist tie band
      { geom: pool.box(), pos: [0, 0.14, 0], scale: [w * 1.04, 0.034, d * 1.04], color: apronColor },
      // Apron neck strap
      { geom: pool.box(), pos: [0, 0.09 + h * 0.74, d * 0.512], scale: [w * 0.42, 0.022, 0.008], color: apronColor }
    );
  }

  return parts;
}

/**
 * Builds a complete articulated 3D person with 10 clean batched meshes
 * (torso, head, 2 upper arms, 2 forearms+hands, 2 thighs, 2 shins+shoes).
 */
function createPerson(pool, mats, cfg) {
  const isKid = Boolean(cfg.isKid);
  const scale = cfg.scale !== undefined ? cfg.scale : isKid ? 0.68 : 1.0;
  const skin = cfg.skin !== undefined ? cfg.skin : SKIN_TONES[0];
  const shirt = cfg.shirt !== undefined ? cfg.shirt : 0x3b6e8c;
  const sleeve = cfg.sleeve !== undefined ? cfg.sleeve : shirt;
  const pants = cfg.pants !== undefined ? cfg.pants : 0x33475b;
  const shoe = cfg.shoe !== undefined ? cfg.shoe : 0xeae6dc;
  const shortSleeve = Boolean(cfg.shortSleeve);

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  root.add(pelvis);

  // Standing hip height in unscaled units = 0.86m (thigh 0.39 + shin+shoe 0.47 = 0.86)
  const hipH = 0.86 * scale;
  const thighLen = 0.39 * scale;
  const shinLen = 0.47 * scale;
  const torsoH = (isKid ? 0.35 : 0.46) * scale;
  const shoulderY = (0.09 + (isKid ? 0.35 : 0.46) * 0.84) * scale;
  const shoulderX = (isKid ? 0.175 : 0.215) * scale;
  const upperArmLen = 0.24 * scale;
  const forearmLen = 0.24 * scale;
  const hipX = (isKid ? 0.075 : 0.095) * scale;

  pelvis.position.y = hipH;

  // Torso pivot (allows leaning forward when drawing/eating/serving)
  const torso = new THREE.Group();
  pelvis.add(torso);
  const torsoGeom = mergeParts(buildTorsoParts(pool, cfg));
  const torsoMesh = new THREE.Mesh(torsoGeom, mats.vertex);
  torsoMesh.scale.setScalar(scale);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Head pivot
  const head = new THREE.Group();
  head.position.set(0, (0.09 + (isKid ? 0.35 : 0.46) + 0.075) * scale, 0);
  torso.add(head);
  const headGeom = mergeParts(buildHeadParts(pool, cfg));
  const headMesh = new THREE.Mesh(headGeom, mats.vertex);
  headMesh.scale.setScalar(scale);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Arm builder (upper arm + elbow pivot + forearm + hand)
  function makeArm(side) {
    const sh = new THREE.Group();
    sh.position.set(side * shoulderX, shoulderY, 0);
    torso.add(sh);

    const uaParts = [
      { geom: pool.sphere8(), pos: [0, 0, 0], scale: [0.055, 0.055, 0.055], color: sleeve },
      { geom: pool.cyl8(), pos: [0, -0.12, 0], scale: [0.047, 0.24, 0.047], color: shortSleeve ? skin : sleeve },
    ];
    if (shortSleeve) {
      uaParts.push({ geom: pool.cyl8(), pos: [0, -0.065, 0], scale: [0.054, 0.13, 0.054], color: sleeve });
    }
    const uaMesh = new THREE.Mesh(mergeParts(uaParts), mats.vertex);
    uaMesh.scale.setScalar(scale);
    uaMesh.castShadow = true;
    sh.add(uaMesh);

    const elbow = new THREE.Group();
    elbow.position.set(0, -upperArmLen, 0);
    sh.add(elbow);

    const faColor = shortSleeve ? skin : sleeve;
    const faParts = [
      { geom: pool.sphere8(), pos: [0, 0, 0], scale: [0.042, 0.042, 0.042], color: faColor },
      { geom: pool.cyl8(), pos: [0, -0.105, 0], scale: [0.040, 0.21, 0.040], color: faColor },
      // Rounded warm hand
      { geom: pool.sphere8(), pos: [0, -0.23, 0.008], scale: [0.042, 0.048, 0.038], color: skin },
    ];
    const faMesh = new THREE.Mesh(mergeParts(faParts), mats.vertex);
    faMesh.scale.setScalar(scale);
    faMesh.castShadow = true;
    elbow.add(faMesh);

    const handMount = new THREE.Group();
    handMount.position.set(0, -forearmLen, 0.02 * scale);
    elbow.add(handMount);

    return { shoulder: sh, elbow, handMount };
  }

  // Leg builder (thigh + knee pivot + shin + 90s sneaker/loafer)
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * hipX, 0, 0);
    pelvis.add(hip);

    const thighMesh = new THREE.Mesh(
      mergeParts([
        { geom: pool.sphere8(), pos: [0, 0, 0], scale: [0.072, 0.072, 0.072], color: pants },
        { geom: pool.taperCyl(0.072, 0.058, 8), pos: [0, -0.195, 0], scale: [1, 0.39, 1], color: pants },
      ]),
      mats.vertex
    );
    thighMesh.scale.setScalar(scale);
    thighMesh.castShadow = true;
    hip.add(thighMesh);

    const knee = new THREE.Group();
    knee.position.set(0, -thighLen, 0);
    hip.add(knee);

    const shinMesh = new THREE.Mesh(
      mergeParts([
        { geom: pool.sphere8(), pos: [0, 0, 0], scale: [0.056, 0.056, 0.056], color: pants },
        { geom: pool.taperCyl(0.056, 0.048, 8), pos: [0, -0.19, 0], scale: [1, 0.38, 1], color: pants },
        // Sock cuff
        { geom: pool.cyl8(), pos: [0, -0.395, 0], scale: [0.045, 0.05, 0.045], color: 0xf4f2ec },
        // Shoe upper
        { geom: pool.box(), pos: [0, -0.435, 0.036], scale: [0.094, 0.056, 0.185], color: shoe },
        // Chunky 90s white rubber sole (bottom at y = -0.470!)
        { geom: pool.box(), pos: [0, -0.461, 0.038], scale: [0.098, 0.018, 0.192], color: 0xf5f3ed },
      ]),
      mats.vertex
    );
    shinMesh.scale.setScalar(scale);
    shinMesh.castShadow = true;
    knee.add(shinMesh);

    return { hip, knee };
  }

  const armL = makeArm(1);
  const armR = makeArm(-1);
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Front carry mount for trays / takeout bags (relative to torso)
  const carryMount = new THREE.Group();
  carryMount.position.set(0, (0.09 + (isKid ? 0.16 : 0.21)) * scale, 0.36 * scale);
  torso.add(carryMount);

  return {
    root,
    pelvis,
    torso,
    head,
    armL,
    armR,
    legL,
    legR,
    carryMount,
    scale,
    isKid,
    hipH,
    torsoH,
    phase: cfg.phase || 0,
  };
}

// ============================================================================
// Pose & Animation Helpers
// ============================================================================

function applyStandingWalkPose(p, walkBlend, walkCycle, carrying, dtRate = 1) {
  const s = p.scale;
  const stride = Math.sin(walkCycle) * 0.58 * walkBlend;
  const bob = Math.abs(Math.cos(walkCycle)) * 0.032 * walkBlend * s;

  p.pelvis.position.y = p.hipH + bob;
  p.torso.rotation.x = 0.04 * walkBlend;
  p.torso.rotation.y = Math.sin(walkCycle) * 0.06 * walkBlend;
  p.torso.rotation.z = Math.cos(walkCycle) * 0.025 * walkBlend;

  // Legs swing with natural knee bend on lift
  p.legL.hip.rotation.x = stride;
  p.legR.hip.rotation.x = -stride;
  p.legL.knee.rotation.x = Math.max(0, -Math.cos(walkCycle)) * 0.55 * walkBlend;
  p.legR.knee.rotation.x = Math.max(0, Math.cos(walkCycle)) * 0.55 * walkBlend;

  if (carrying === 'tray') {
    // Both arms bent cleanly forward holding the tray by its handles
    p.armL.shoulder.rotation.set(-0.62, 0.12, -0.06);
    p.armL.elbow.rotation.set(-0.92, 0, 0);
    p.armR.shoulder.rotation.set(-0.62, -0.12, 0.06);
    p.armR.elbow.rotation.set(-0.92, 0, 0);
  } else if (carrying === 'bag') {
    p.armL.shoulder.rotation.set(-stride * 0.55, 0, -0.06);
    p.armL.elbow.rotation.set(-0.18, 0, 0);
    p.armR.shoulder.rotation.set(-0.35, 0, 0.08);
    p.armR.elbow.rotation.set(-0.85, 0, 0);
  } else {
    p.armL.shoulder.rotation.set(-stride * 0.65, 0, -0.07);
    p.armL.elbow.rotation.set(-0.15 - Math.max(0, stride) * 0.25, 0, 0);
    p.armR.shoulder.rotation.set(stride * 0.65, 0, 0.07);
    p.armR.elbow.rotation.set(-0.15 - Math.max(0, -stride) * 0.25, 0, 0);
  }

  p.head.rotation.y = Math.sin(p.phase * 0.7) * 0.12 * (1 - walkBlend * 0.5);
  p.head.rotation.x = 0.02;
  void dtRate;
}

function applySeatedDinerPose(p, t, mode, lookBias = 0) {
  const s = p.scale;
  const ph = p.phase;

  // Seated hip rests cleanly on bench top y=0.45
  p.pelvis.position.y = BENCH_TOP_Y + (p.isKid ? 0.172 : 0.062 * s);
  p.torso.rotation.z = Math.sin(t * 0.9 + ph) * 0.02;

  if (p.isKid) {
    // Kids dangle & happily kick their legs under the bench!
    p.legL.hip.rotation.x = -1.48;
    p.legR.hip.rotation.x = -1.48;
    p.legL.knee.rotation.x = 1.38 + Math.sin(t * 2.6 + ph) * 0.24;
    p.legR.knee.rotation.x = 1.38 - Math.sin(t * 2.6 + ph + 0.5) * 0.24;
  } else {
    // Adults plant shoes naturally on floor y=0
    p.legL.hip.rotation.x = -1.52;
    p.legR.hip.rotation.x = -1.52;
    p.legL.knee.rotation.x = 1.44;
    p.legR.knee.rotation.x = 1.44;
  }

  if (mode === 'drawing') {
    // Kid leaning enthusiastically over the tabletop paper, right hand scribbling with crayon!
    const drawWave = Math.sin(t * 4.8 + ph);
    const drawWave2 = Math.cos(t * 3.1 + ph * 1.7);

    p.torso.rotation.x = 0.24 + Math.sin(t * 1.4 + ph) * 0.025;
    p.torso.rotation.y = drawWave2 * 0.06;
    p.head.rotation.x = 0.36 + Math.sin(t * 1.8 + ph) * 0.04;
    p.head.rotation.y = drawWave2 * 0.14;
    p.head.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;

    // Left hand steadying the drawing sheet on the table
    p.armL.shoulder.rotation.set(-0.88, -0.18, -0.18);
    p.armL.elbow.rotation.set(-0.72, 0, 0.15);

    // Right arm & hand scribbling dynamically across the drawing paper
    p.armR.shoulder.rotation.set(
      -0.88 + drawWave * 0.10,
      0.18 + drawWave2 * 0.18,
      0.16 + drawWave * 0.06
    );
    p.armR.elbow.rotation.set(-0.76 - drawWave * 0.08, 0, -0.12);
    return;
  }

  // Eating, drinking & chatting cycle for seated patrons
  const cycle = (t * 0.22 + ph) % 1.0;
  const eatPulse = cycle < 0.28 ? Math.sin((cycle / 0.28) * Math.PI) : 0;
  const chatPulse = cycle >= 0.45 && cycle < 0.80 ? Math.sin(((cycle - 0.45) / 0.35) * Math.PI) : 0;

  p.torso.rotation.x = 0.08 + eatPulse * 0.08 + Math.sin(t * 1.2 + ph) * 0.015;
  p.torso.rotation.y = lookBias * 0.14 + Math.sin(t * 0.65 + ph) * 0.05;

  p.head.rotation.y = lookBias * 0.22 + Math.sin(t * 0.9 + ph) * 0.18;
  p.head.rotation.x = 0.08 - eatPulse * 0.06 + Math.sin(t * 2.2 + ph) * 0.04 * chatPulse;
  p.head.rotation.z = Math.sin(t * 1.1 + ph) * 0.04;

  // Left arm resting comfortably near table edge or gesturing in conversation
  p.armL.shoulder.rotation.set(-0.56 - chatPulse * 0.22, -0.16, -0.14);
  p.armL.elbow.rotation.set(-0.82 - chatPulse * 0.28, 0, 0.15);

  // Right arm alternates between resting by tray and lifting a bite/sip toward mouth
  p.armR.shoulder.rotation.set(-0.58 - eatPulse * 0.48, 0.20 + eatPulse * 0.12, 0.14);
  p.armR.elbow.rotation.set(-0.84 - eatPulse * 0.85, 0, -0.14);
}

// ============================================================================
// Main Exported Module: people(scene)
// ============================================================================

export function people(scene) {
  const rng = createRng(19960517);
  const pool = createGeometryPool();

  const rootGroup = new THREE.Group();
  rootGroup.name = 'train-stop-1996-people';
  scene.add(rootGroup);

  // Shared materials (minimizes WebGL shader & state switches)
  const mats = {
    vertex: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.04,
    }),
    metal: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.72,
    }),
    steam: new THREE.MeshStandardMaterial({
      color: 0xfff8ee,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  };

  // Shared 1996 tray liner materials (3 retro variants)
  const linerTextures = [0, 1, 2].map((v) => createTrayLinerTexture(v));
  const linerMats = linerTextures.map((tex) =>
    tex
      ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.0 })
      : new THREE.MeshStandardMaterial({ color: 0xfcf4df, roughness: 0.9, metalness: 0.0 })
  );

  let simTime = 0;

  // ==========================================================================
  // 1. Kitchen Utensils & Sizzling Grill Steam Puffs
  // ==========================================================================

  const spatulaGeom = mergeParts([
    { geom: pool.box(), pos: [0, -0.05, 0.07], scale: [0.020, 0.014, 0.15], color: 0x2a2729 },
    { geom: pool.box(), pos: [0, -0.05, 0.20], scale: [0.012, 0.005, 0.12], color: 0xd8dce0 },
    { geom: pool.box(), pos: [0, -0.06, 0.29], rot: [0.22, 0, 0], scale: [0.088, 0.004, 0.095], color: 0xd8dce0 },
    // Sizzling burger patty resting on spatula!
    { geom: pool.cyl10(), pos: [0, -0.048, 0.29], rot: [0.22, 0, 0], scale: [0.044, 0.013, 0.044], color: 0x5c2e16 },
  ]);

  const fryBasketGeom = mergeParts([
    { geom: pool.box(), pos: [0, -0.04, 0.08], scale: [0.020, 0.016, 0.16], color: 0xd4312a },
    { geom: pool.box(), pos: [0, -0.06, 0.25], scale: [0.13, 0.085, 0.18], color: 0xc2c8cf },
    // Golden fries piled inside basket
    { geom: pool.box(), pos: [0, -0.035, 0.25], scale: [0.11, 0.045, 0.155], color: 0xf4c336 },
  ]);

  const steamPuffs = [];
  const steamGeom = pool.sphere8();
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(steamGeom, mats.steam);
    m.position.set(-2.2 + (i % 4) * 1.4, 1.05, -6.42);
    rootGroup.add(m);
    steamPuffs.push({
      mesh: m,
      baseX: i < 4 ? -2.4 + i * 0.48 : 1.5 + (i - 4) * 0.48,
      baseZ: -6.42,
      offset: i * 0.41,
      speed: 0.42 + (i % 3) * 0.12,
    });
  }

  // Order ticket visual that pops up when order(items) starts
  const ticketMesh = new THREE.Mesh(
    mergeParts([
      { geom: pool.box(), pos: [0, 0, 0], scale: [0.09, 0.13, 0.004], color: 0xfffdf5 },
      { geom: pool.box(), pos: [0, 0.025, 0.003], scale: [0.065, 0.010, 0.002], color: 0xd42c24 },
      { geom: pool.box(), pos: [0, 0.0, 0.003], scale: [0.055, 0.008, 0.002], color: 0x333333 },
      { geom: pool.box(), pos: [0, -0.025, 0.003], scale: [0.060, 0.008, 0.002], color: 0x333333 },
    ]),
    mats.vertex
  );
  ticketMesh.position.set(1.2, 1.38, -5.35);
  ticketMesh.visible = false;
  rootGroup.add(ticketMesh);

  // ==========================================================================
  // 2. Staff Behind Counter & In Kitchen (Employee Aisle z = -4.3 .. -6.5)
  // ==========================================================================

  const staffConfigs = [
    // Center Cashier (x=0) — welcomes the player at center register
    {
      role: 'cashierCenter',
      x: 0.0,
      z: -4.64,
      yaw: 0,
      skin: SKIN_TONES[1],
      hair: HAIR_COLORS[1],
      hairStyle: 'crewCap',
      hatColor: 0x8f2020,
      shirt: 0x26384d,
      accent: 0xf7c529,
      pants: 0x22262e,
      shoe: 0x1e1e22,
      isCrew: true,
      shortSleeve: true,
      scale: 0.96,
      blush: true,
      phase: 0.4,
    },
    // Left Cashier (x=-4) — serves cycling patrons at left register
    {
      role: 'cashierLeft',
      x: -4.0,
      z: -4.64,
      yaw: 0,
      skin: SKIN_TONES[3],
      hair: HAIR_COLORS[0],
      hairStyle: 'crewCap',
      hatColor: 0x8f2020,
      shirt: 0x26384d,
      accent: 0xf7c529,
      pants: 0x22262e,
      shoe: 0x1e1e22,
      isCrew: true,
      shortSleeve: true,
      scale: 0.99,
      phase: 1.7,
    },
    // Right Cashier (x=4) — serves cycling patrons at right register
    {
      role: 'cashierRight',
      x: 4.0,
      z: -4.64,
      yaw: 0,
      skin: SKIN_TONES[0],
      hair: HAIR_COLORS[3],
      hairStyle: 'crewCap',
      hatColor: 0x8f2020,
      shirt: 0x26384d,
      accent: 0xf7c529,
      pants: 0x22262e,
      shoe: 0x1e1e22,
      isCrew: true,
      shortSleeve: true,
      scale: 0.94,
      phase: 2.9,
    },
    // Grill Cook — flipping sizzling burgers along rear grill
    {
      role: 'grillCook',
      x: -1.8,
      z: -6.02,
      yaw: Math.PI,
      skin: SKIN_TONES[2],
      hair: HAIR_COLORS[0],
      hairStyle: 'crewCap',
      hatColor: 0x1f4f3c,
      shirt: 0x992525,
      accent: 0xf7c529,
      pants: 0x22262e,
      shoe: 0x1c1c20,
      isCrew: true,
      apron: true,
      apronColor: 0x243b2c,
      shortSleeve: true,
      scale: 1.03,
      phase: 0.9,
    },
    // Fry & Nugget Cook — shaking golden fry basket at rear fryers
    {
      role: 'fryCook',
      x: 2.2,
      z: -6.02,
      yaw: Math.PI,
      skin: SKIN_TONES[4],
      hair: HAIR_COLORS[5],
      hairStyle: 'crewCap',
      hatColor: 0x1f4f3c,
      shirt: 0x992525,
      accent: 0xf7c529,
      pants: 0x22262e,
      shoe: 0x1c1c20,
      isCrew: true,
      apron: true,
      apronColor: 0x8c2222,
      shortSleeve: true,
      scale: 0.98,
      phase: 2.2,
    },
    // Kitchen Expediter / Shift Manager — patrols aisle & delivers player pickup tray to (2, 1.0, -3.5)
    {
      role: 'expediter',
      x: 1.4,
      z: -5.32,
      yaw: 0.4,
      skin: SKIN_TONES[0],
      hair: HAIR_COLORS[2],
      hairStyle: 'shortNeat',
      shirt: 0xdce6f2,
      accent: 0x274060,
      tieColor: 0xb82424,
      pants: 0x252b34,
      shoe: 0x221d1a,
      isCrew: true,
      glasses: true,
      scale: 1.01,
      phase: 3.5,
    },
  ];

  const staff = {};
  for (let i = 0; i < staffConfigs.length; i++) {
    const sc = staffConfigs[i];
    const p = createPerson(pool, mats, sc);
    p.root.position.set(sc.x, 0, sc.z);
    p.root.rotation.y = sc.yaw;
    rootGroup.add(p.root);

    if (sc.role === 'grillCook') {
      const sp = new THREE.Mesh(spatulaGeom, mats.metal);
      sp.castShadow = true;
      p.armR.handMount.add(sp);
    } else if (sc.role === 'fryCook') {
      const fb = new THREE.Mesh(fryBasketGeom, mats.metal);
      fb.castShadow = true;
      p.armR.handMount.add(fb);
    }

    staff[sc.role] = {
      person: p,
      homeX: sc.x,
      homeZ: sc.z,
      x: sc.x,
      z: sc.z,
      yaw: sc.yaw,
      walkCycle: 0,
      busyTimer: 0,
      ringTimer: 0,
    };
  }

  // ==========================================================================
  // 3. Initial Seated Families, Couples & 3 Animated Kids Drawing with Crayons
  // ==========================================================================

  const seatedCharacters = [];
  const drawingKids = [];

  function seatWorldCoords(boothIndex, benchSide, seatSlot) {
    // benchSide: -1 = north bench (z - 0.87, facing +Z yaw=0), +1 = south bench (z + 0.87, facing -Z yaw=PI)
    // seatSlot: -1 = left side of table (-0.50), +1 = right side of table (+0.50)
    const b = BOOTHS[boothIndex];
    return {
      x: b.x + seatSlot * 0.50,
      z: b.z + benchSide * BENCH_Z_OFFSET,
      yaw: benchSide < 0 ? 0 : Math.PI,
      tableX: b.x + seatSlot * 0.48,
      tableZ: b.z + benchSide * 0.21,
    };
  }

  function addSeatedPatron(boothIndex, benchSide, seatSlot, personCfg, opts = {}) {
    const pos = seatWorldCoords(boothIndex, benchSide, seatSlot);
    const p = createPerson(pool, mats, personCfg);
    p.root.position.set(pos.x, 0, pos.z);
    p.root.rotation.y = pos.yaw;
    rootGroup.add(p.root);

    if (opts.trayItems) {
      const tray = createFoodTray(pool, mats, linerMats, opts.trayItems, {
        trayColor: opts.trayColor || 0xb82924,
        linerIndex: opts.linerIndex !== undefined ? opts.linerIndex : boothIndex % 3,
        includeKidsBox: Boolean(opts.includeKidsBox),
      });
      tray.group.position.set(
        pos.tableX + (opts.trayOffsetX || 0),
        TABLE_TOP_Y,
        pos.tableZ + (opts.trayOffsetZ || 0)
      );
      tray.group.rotation.y = pos.yaw + (opts.trayYaw || 0);
      rootGroup.add(tray.group);
    }

    if (opts.drawing) {
      // Held chunky wax crayon in the kid's right hand!
      const crayonHex = opts.crayonHex || 0xe0322b;
      const crayonCss = opts.crayonCss || '#e0322b';
      const heldCrayon = new THREE.Mesh(
        mergeParts([
          { geom: pool.cyl8(), pos: [0, -0.02, 0.035], rot: [-0.95, 0, 0], scale: [0.006, 0.075, 0.006], color: crayonHex },
          { geom: pool.cyl8(), pos: [0, -0.015, 0.030], rot: [-0.95, 0, 0], scale: [0.0064, 0.042, 0.0064], color: 0x222222 },
          { geom: pool.cone8(), pos: [0, -0.048, 0.072], rot: [2.19, 0, 0], scale: [0.006, 0.018, 0.006], color: crayonHex },
        ]),
        mats.vertex
      );
      // Booster cushion places the child's shoulders above the tabletop.
      p.root.position.z -= benchSide*.21;
      const booster=new THREE.Mesh(new THREE.BoxGeometry(.37,.12,.32),new THREE.MeshStandardMaterial({color:0xb93927}));
      booster.position.set(0,.51,-.07);
      p.root.add(booster);

      const setup = createCrayonSetup(pool, mats, opts.drawingTheme || 0, crayonHex, crayonCss);
      setup.group.position.set(pos.tableX-.055, TABLE_TOP_Y+.015, pos.tableZ + benchSide*.066);
      const trayBase=new THREE.Mesh(new THREE.BoxGeometry(.405,.014,.274),new THREE.MeshStandardMaterial({color:0xc32119}));
      trayBase.position.y=-.007;
      setup.group.add(trayBase,heldCrayon);
      setup.group.rotation.y = pos.yaw + (opts.sheetYaw || 0.04);
      rootGroup.add(setup.group);

      drawingKids.push({
        sheet:setup.group,crayon:heldCrayon,
        person: p,
        liveSheet: setup.liveSheet,
        crayonCss,
        drawTimer: 0,
        phase: personCfg.phase || 0,
      });
    }

    seatedCharacters.push({
      person: p,
      mode: opts.drawing ? 'drawing' : 'dining',
      lookBias: opts.lookBias || 0,
    });
  }

  // Booth 0 (-5, 5) — Front-Left: Warm Family A (Mom, Dad, Kid #1 drawing with red crayon)
  addSeatedPatron(0, -1, 1, {
    isKid: true,
    scale: 0.67,
    skin: SKIN_TONES[0],
    hair: HAIR_COLORS[2],
    hairStyle: 'curtains',
    shirt: 0x2fa3a8,
    accent: 0xf7f5ed,
    pants: 0x344c73,
    shoe: 0xd93832,
    shortSleeve: true,
    phase: 0.5,
  }, {
    drawing: true,
    drawingTheme: 0,
    crayonHex: 0xe0322b,
    crayonCss: '#e0322b',
    sheetYaw: 0.06,
  });
  addSeatedPatron(0, -1, -1, {
    scale: 1.02,
    skin: SKIN_TONES[0],
    hair: HAIR_COLORS[1],
    hairStyle: 'shortNeat',
    outfit: 'flannel',
    shirt: 0x8f2c2c,
    accent: 0x294234,
    pants: 0x3b4d63,
    shoe: 0x5c4230,
    phase: 1.1,
  }, {
    trayItems: ['Burger', 'Fries', 'Cola'],
    linerIndex: 0,
    lookBias: 0.6,
  });
  addSeatedPatron(0, 1, 0.2, {
    scale: 0.94,
    skin: SKIN_TONES[1],
    hair: HAIR_COLORS[2],
    hairStyle: 'bob',
    shirt: 0xd67c3b,
    accent: 0xf7ebd2,
    pants: 0x2f435e,
    shoe: 0xeae5db,
    phase: 2.3,
  }, {
    trayItems: ['Burger', 'Cola', 'Fries'],
    trayOffsetX: -0.15,
    linerIndex: 1,
    lookBias: -0.4,
  });

  // Booth 1 (5, 5) — Front-Right: Cozy Grandparents sharing a warm 1996 lunch
  addSeatedPatron(1, -1, -0.35, {
    scale: 0.97,
    skin: SKIN_TONES[5],
    hair: HAIR_COLORS[6],
    hairStyle: 'silverWave',
    glasses: true,
    shirt: 0x4b6e57,
    accent: 0xe8d9b5,
    pants: 0x6b604e,
    shoe: 0x4a382c,
    phase: 0.8,
  }, {
    trayItems: ['Burger', 'Fries', 'Cola'],
    linerIndex: 0,
    lookBias: -0.3,
  });
  addSeatedPatron(1, 1, 0.35, {
    scale: 0.91,
    skin: SKIN_TONES[5],
    hair: HAIR_COLORS[6],
    hairStyle: 'silverWave',
    shirt: 0xc46078,
    accent: 0xf7e9d7,
    pants: 0x3f4352,
    shoe: 0x4d3f39,
    blush: true,
    phase: 3.1,
  }, {
    trayItems: ['Nuggets', 'Cola'],
    linerIndex: 1,
    lookBias: 0.3,
  });

  // Booth 2 (-5, 2) — Mid-Left HERO VIEW: Mom + Kid #2 (pigtails & overalls) drawing with blue crayon!
  addSeatedPatron(2, -1, 1, {
    isKid: true,
    scale: 0.65,
    skin: SKIN_TONES[2],
    hair: HAIR_COLORS[0],
    hairStyle: 'pigtails',
    scrunchieColor: 0xf7c529,
    outfit: 'overalls',
    shirt: 0xf05d43,
    accent: 0xfff3c4,
    pants: 0x365b8c,
    shoe: 0xf2f0eb,
    shortSleeve: true,
    phase: 1.9,
  }, {
    drawing: true,
    drawingTheme: 1,
    crayonHex: 0x2574d4,
    crayonCss: '#2574d4',
    sheetYaw: -0.05,
  });
  addSeatedPatron(2, -1, -1, {
    scale: 0.95,
    skin: SKIN_TONES[2],
    hair: HAIR_COLORS[0],
    hairStyle: 'ponytail',
    scrunchieColor: 0x2eb5a8,
    outfit: 'denim',
    shirt: 0x416896,
    accent: 0xfaf5eb,
    pants: 0x2b3648,
    shoe: 0xedeae4,
    phase: 2.7,
  }, {
    trayItems: ['Burger', 'Nuggets', 'Cola'],
    includeKidsBox: true,
    linerIndex: 2,
    lookBias: 0.5,
  });
  addSeatedPatron(2, 1, -0.1, {
    scale: 1.03,
    skin: SKIN_TONES[3],
    hair: HAIR_COLORS[5],
    hairStyle: 'shortNeat',
    outfit: 'windbreaker',
    shirt: 0x2b7d85,
    accent: 0x803794,
    pants: 0x2e3540,
    shoe: 0xf2f0eb,
    phase: 0.3,
  }, {
    trayItems: ['Burger', 'Fries', 'Cola'],
    linerIndex: 0,
    lookBias: 0.2,
  });

  // Booth 3 (5, 2) — Mid-Right HERO VIEW: Dad + Kid #3 (backwards red cap) drawing with green crayon!
  addSeatedPatron(3, -1, -1, {
    isKid: true,
    scale: 0.69,
    skin: SKIN_TONES[1],
    hair: HAIR_COLORS[3],
    hairStyle: 'backwardsCap',
    hatColor: 0xd12c24,
    shirt: 0x39784a,
    accent: 0xf5d142,
    pants: 0x455978,
    shoe: 0xeae7df,
    phase: 2.5,
  }, {
    drawing: true,
    drawingTheme: 2,
    crayonHex: 0x2f9e44,
    crayonCss: '#2f9e44',
    sheetYaw: 0.04,
  });
  addSeatedPatron(3, 1, -0.5, {
    scale: 1.01,
    skin: SKIN_TONES[1],
    hair: HAIR_COLORS[1],
    hairStyle: 'curtains',
    shirt: 0xba8b34,
    accent: 0x382a1e,
    pants: 0x3a4859,
    shoe: 0x523b2c,
    phase: 1.4,
  }, {
    trayItems: ['Nuggets', 'Fries', 'Cola'],
    includeKidsBox: true,
    linerIndex: 2,
    lookBias: -0.4,
  });

  // ==========================================================================
  // 4. Dynamic Cycling Customers (Entering Door -> Ordering at x=±4 -> Sitting -> Leaving)
  // ==========================================================================

  // Dynamic booth seats available for cycling customers (Booths 4 & 5)
  const dynamicSeats = [
    { boothIndex: 4, benchSide: -1, seatSlot: 1, occupiedBy: null },
    { boothIndex: 4, benchSide: 1, seatSlot: -1, occupiedBy: null },
    { boothIndex: 5, benchSide: -1, seatSlot: -1, occupiedBy: null },
    { boothIndex: 5, benchSide: 1, seatSlot: 1, occupiedBy: null },
  ];

  // Register reservations (NEVER center register x=0 — reserved for player!)
  const registers = [
    { id: 0, x: -4.0, standZ: -2.60, laneX: -2.35, cashierRole: 'cashierLeft', owner: null },
    { id: 1, x: 4.0, standZ: -2.60, laneX: 2.35, cashierRole: 'cashierRight', owner: null },
  ];

  const CYCLING_ARCHETYPES = [
    { hairStyle: 'windbreaker', outfit: 'windbreaker', hair: HAIR_COLORS[0], shirt: 0x26828e, accent: 0xc2387d, pants: 0x2e3b52, shoe: 0xf4f2ec, scale: 0.98 },
    { hairStyle: 'ponytail', outfit: 'casual', hair: HAIR_COLORS[2], shirt: 0x9c3542, accent: 0xf2e4c9, pants: 0x3c5270, shoe: 0xebe8e0, scrunchieColor: 0xf2c249, scale: 0.94 },
    { hairStyle: 'curtains', outfit: 'flannel', hair: HAIR_COLORS[1], shirt: 0x2f6948, accent: 0x1c2b22, pants: 0x454e5c, shoe: 0x4f3b2e, scale: 1.02 },
    { hairStyle: 'curlyPuff', outfit: 'denim', hair: HAIR_COLORS[5], shirt: 0x466d9e, accent: 0xf7d046, pants: 0x2c2e38, shoe: 0xf2f0eb, scale: 0.97 },
    { hairStyle: 'bob', outfit: 'casual', hair: HAIR_COLORS[3], shirt: 0x6b4b8a, accent: 0xf4e8d1, pants: 0x353b47, shoe: 0x473832, glasses: true, scale: 0.95 },
    { hairStyle: 'shortNeat', outfit: 'casual', hair: HAIR_COLORS[4], shirt: 0xc97b32, accent: 0x302924, pants: 0x5c5346, shoe: 0x543c2c, scale: 1.01 },
  ];

  const cyclingCustomers = [];
  let nextArchetypeIdx = 0;
  let spawnCooldown = 2.0;

  function pickRandomOrder() {
    const menus = [
      ['Burger', 'Fries', 'Cola'],
      ['Nuggets', 'Fries', 'Cola'],
      ['Burger', 'Cola'],
      ['Burger', 'Nuggets', 'Cola'],
      ['Fries', 'Cola'],
    ];
    return menus[Math.floor(rng() * menus.length)];
  }

  function createCyclingCustomer(initialState = 'enter', opts = {}) {
    const arch = CYCLING_ARCHETYPES[nextArchetypeIdx % CYCLING_ARCHETYPES.length];
    nextArchetypeIdx++;

    const skin = SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)];
    const cfg = {
      skin,
      hair: arch.hair,
      hairStyle: arch.hairStyle === 'windbreaker' ? 'shortNeat' : arch.hairStyle,
      outfit: arch.outfit,
      shirt: arch.shirt,
      accent: arch.accent,
      pants: arch.pants,
      shoe: arch.shoe,
      scrunchieColor: arch.scrunchieColor,
      glasses: Boolean(arch.glasses),
      scale: arch.scale,
      phase: rng() * Math.PI * 2,
    };

    const person = createPerson(pool, mats, cfg);
    rootGroup.add(person.root);

    // Decide dine-in vs takeout (dine-in if a dynamic seat is free and ~78% chance)
    const freeSeats = dynamicSeats.filter((s) => !s.occupiedBy);
    let targetSeat = null;
    if (opts.forceSeat) {
      targetSeat = opts.forceSeat;
    } else if (freeSeats.length > 0 && !opts.takeout && rng() < 0.78) {
      targetSeat = freeSeats[Math.floor(rng() * freeSeats.length)];
    }

    // Choose an open side register (prefer same side as target booth when free, NEVER x=0!)
    let preferredRegIdx = opts.registerIndex;
    if (preferredRegIdx === undefined) {
      if (targetSeat) {
        preferredRegIdx = BOOTHS[targetSeat.boothIndex].x < 0 ? 0 : 1;
      } else {
        preferredRegIdx = rng() < 0.5 ? 0 : 1;
      }
    }
    let reg = registers[preferredRegIdx];
    if (reg.owner && !registers[1 - reg.id].owner) {
      reg = registers[1 - reg.id];
    }

    const cust = {
      person,
      state: initialState, // 'enter' | 'toRegister' | 'ordering' | 'toSeat' | 'sitting' | 'toExit'
      register: reg,
      seat: targetSeat,
      takeout: !targetSeat,
      orderItems: pickRandomOrder(),
      waypoints: [],
      x: 0,
      z: 9.4,
      yaw: Math.PI,
      walkCycle: rng() * 6,
      walkBlend: 1,
      stateTimer: 0,
      eatDuration: 24 + rng() * 18,
      tray: null,
      bagMesh: null,
      carrying: null,
      removeFlag: false,
    };

    if (targetSeat) targetSeat.occupiedBy = cust;

    if (initialState === 'sitting' && targetSeat) {
      // Already seated eating at t=0 (will finish & cycle out naturally!)
      const pos = seatWorldCoords(targetSeat.boothIndex, targetSeat.benchSide, targetSeat.seatSlot);
      cust.x = pos.x;
      cust.z = pos.z;
      cust.yaw = pos.yaw;
      cust.walkBlend = 0;
      cust.eatDuration = opts.eatDuration || 22;
      cust.tray = createFoodTray(pool, mats, linerMats, cust.orderItems, {
        linerIndex: targetSeat.boothIndex % 3,
      });
      cust.tray.group.position.set(pos.tableX, TABLE_TOP_Y, pos.tableZ);
      cust.tray.group.rotation.y = pos.yaw;
      rootGroup.add(cust.tray.group);
    } else if (initialState === 'ordering') {
      // Already at side register at t=0
      reg.owner = cust;
      cust.x = reg.x;
      cust.z = reg.standZ;
      cust.yaw = Math.PI;
      cust.walkBlend = 0;
      cust.stateTimer = 1.6;
    } else {
      // Entering through front open double doors (x -1.6..1.6 @ z=8)
      const doorX = reg.id === 0 ? -0.55 : 0.55;
      cust.x = doorX;
      cust.z = opts.startZ !== undefined ? opts.startZ : 9.3;
      cust.yaw = Math.PI;
      cust.state = 'toRegister';
      cust.waypoints = [
        { x: doorX, z: 7.45 },
        { x: reg.laneX, z: 6.35 },
        { x: reg.laneX, z: -2.60 },
        { x: reg.x, z: reg.standZ },
      ];
    }

    person.root.position.set(cust.x, 0, cust.z);
    person.root.rotation.y = cust.yaw;
    cyclingCustomers.push(cust);
    return cust;
  }

  function giveCustomerFoodProp(cust) {
    if (cust.takeout) {
      const bagGeom = mergeParts(buildTakeoutBagParts(pool));
      const bagMesh = new THREE.Mesh(bagGeom, mats.vertex);
      bagMesh.position.set(0, -0.22 * cust.person.scale, 0.03);
      bagMesh.castShadow = true;
      cust.person.armR.handMount.add(bagMesh);
      cust.bagMesh = { mesh: bagMesh, geom: bagGeom };
      cust.carrying = 'bag';
    } else {
      cust.tray = createFoodTray(pool, mats, linerMats, cust.orderItems, {
        linerIndex: Math.floor(rng() * 3),
      });
      cust.tray.group.position.set(0, -0.02, 0);
      cust.tray.group.rotation.set(0, 0, 0);
      cust.person.carryMount.add(cust.tray.group);
      cust.carrying = 'tray';
    }
  }

  function buildWaypointsToSeat(cust) {
    const s = cust.seat;
    const b = BOOTHS[s.boothIndex];
    const seatPos = seatWorldCoords(s.boothIndex, s.benchSide, s.seatSlot);
    const aisleX = b.x < 0 ? -3.30 : 3.30;
    const laneX = b.x < 0 ? -2.35 : 2.35;
    const approachZ = b.z + s.benchSide * 0.74;

    const pts = [];
    // Step back from register into lane
    pts.push({ x: cust.register.laneX, z: -2.60 });
    if (Math.sign(cust.register.laneX) !== Math.sign(laneX)) {
      // Cross center aisle mid-room (z=0.55), well clear of the player's center register (x=0, z=-2.6)!
      pts.push({ x: cust.register.laneX, z: 0.55 });
      pts.push({ x: laneX, z: 0.55 });
    }
    pts.push({ x: laneX, z: approachZ });
    pts.push({ x: aisleX, z: approachZ });
    pts.push({ x: seatPos.x, z: seatPos.z });
    return pts;
  }

  function buildWaypointsToExit(cust, fromSeat) {
    const laneX = cust.x < 0 ? -2.35 : 2.35;
    const doorX = cust.x < 0 ? -0.58 : 0.58;
    const pts = [];
    if (fromSeat && cust.seat) {
      const b = BOOTHS[cust.seat.boothIndex];
      const aisleX = b.x < 0 ? -3.30 : 3.30;
      const exitZ = b.z + cust.seat.benchSide * 0.74;
      pts.push({ x: aisleX, z: exitZ });
      pts.push({ x: laneX, z: exitZ });
    } else {
      pts.push({ x: cust.register.laneX, z: -2.60 });
    }
    pts.push({ x: laneX, z: 6.35 });
    pts.push({ x: doorX, z: 7.55 });
    pts.push({ x: doorX, z: 9.65 });
    return pts;
  }

  function disposeCustomer(cust) {
    if (cust.tray) {
      if (cust.tray.group.parent) cust.tray.group.parent.remove(cust.tray.group);
      cust.tray.dispose();
      cust.tray = null;
    }
    if (cust.bagMesh) {
      if (cust.bagMesh.mesh.parent) cust.bagMesh.mesh.parent.remove(cust.bagMesh.mesh);
      cust.bagMesh.geom.dispose();
      cust.bagMesh = null;
    }
    rootGroup.remove(cust.person.root);
    cust.person.root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        obj.geometry.dispose();
      }
    });
    if (cust.register && cust.register.owner === cust) cust.register.owner = null;
    if (cust.seat && cust.seat.occupiedBy === cust) cust.seat.occupiedBy = null;
  }

  // Seed lively initial cycling patrons so Frame 1 already feels alive & welcoming!
  // 1) Two 90s friends seated at Booth 4 (-5, -1) who finish & depart after ~26s and ~32s
  createCyclingCustomer('sitting', { forceSeat: dynamicSeats[0], eatDuration: 26 });
  createCyclingCustomer('sitting', { forceSeat: dynamicSeats[1], eatDuration: 32 });
  // 2) One customer already ordering at Left Register (x=-4), about to carry tray to Booth 5!
  createCyclingCustomer('ordering', { registerIndex: 0, forceSeat: dynamicSeats[2] });
  // 3) One customer walking through the open front double doors right now!
  createCyclingCustomer('enter', { registerIndex: 1, startZ: 7.75, forceSeat: dynamicSeats[3] });

  // ==========================================================================
  // 5. Player Order (10-Second Kitchen Prep -> Pickup Tray at x=2, y=1, z=-3.5)
  // ==========================================================================

  let playerOrder = null;

  function clearPlayerOrder() {
    if (!playerOrder) return;
    if (playerOrder.tray) {
      if (playerOrder.tray.group.parent) {
        playerOrder.tray.group.parent.remove(playerOrder.tray.group);
      }
      playerOrder.tray.dispose();
    }
    ticketMesh.visible = false;
    playerOrder = null;
  }

  function startOrder(items) {
    clearPlayerOrder();

    const list = Array.isArray(items) && items.length > 0 ? items.slice() : ['Burger', 'Fries', 'Cola'];
    const tray = createFoodTray(pool, mats, linerMats, list, {
      trayColor: 0xc42520,
      linerIndex: 0,
      animateReveal: true,
    });
    // Start items scaled to 0 until assembly phase pops them onto the tray
    for (let i = 0; i < tray.itemMeshes.length; i++) {
      tray.itemMeshes[i].scale.setScalar(0.0001);
    }
    tray.group.visible = false;
    rootGroup.add(tray.group);

    // Center cashier reacts immediately
    staff.cashierCenter.ringTimer = 1.8;
    ticketMesh.visible = true;

    playerOrder = {
      active: true,
      elapsed: 0,
      items: list,
      tray,
      attachedToExpediter: false,
      placedOnCounter: false,
    };
  }

  function placePlayerTrayOnCounter() {
    if (!playerOrder || playerOrder.placedOnCounter) return;
    const tray = playerOrder.tray;
    if (tray.group.parent && tray.group.parent !== rootGroup) {
      tray.group.parent.remove(tray.group);
    }
    if (!tray.group.parent) rootGroup.add(tray.group);
    tray.group.visible = true;
    tray.group.position.set(PICKUP_POS.x, PICKUP_POS.y, PICKUP_POS.z);
    tray.group.rotation.set(0, 0, 0);
    tray.group.scale.setScalar(1);
    for (let i = 0; i < tray.itemMeshes.length; i++) {
      tray.itemMeshes[i].scale.setScalar(1);
    }
    playerOrder.attachedToExpediter = false;
    playerOrder.placedOnCounter = true;
    ticketMesh.visible = false;
  }

  // ==========================================================================
  // 6. Per-Step Update Logic
  // ==========================================================================

  function moveStaffToward(st, tx, tz, speed, dt) {
    const dx = tx - st.x;
    const dz = tz - st.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.03) {
      const step = Math.min(dist, speed * dt);
      st.x += (dx / dist) * step;
      st.z += (dz / dist) * step;
      // Keep safely within employee aisle z -4.45..-6.25, x -6.2..6.2
      st.x = clamp(st.x, -6.2, 6.2);
      st.z = clamp(st.z, -6.25, -4.46);
      st.yaw = lerpAngle(st.yaw, Math.atan2(dx, dz), Math.min(1, dt * 8));
      st.walkCycle += dt * 7.5;
      return true;
    }
    return false;
  }

  function updateStaff(dt) {
    const prepActive = Boolean(playerOrder && !playerOrder.placedOnCounter);
    const prepT = playerOrder ? playerOrder.elapsed : 0;

    // --- Center, Left, Right Cashiers ---
    for (const role of ['cashierCenter', 'cashierLeft', 'cashierRight']) {
      const st = staff[role];
      const p = st.person;
      const ph = p.phase;
      st.ringTimer = Math.max(0, st.ringTimer - dt);
      st.busyTimer = Math.max(0, st.busyTimer - dt);

      const activeRing = st.ringTimer > 0 || st.busyTimer > 0;
      p.root.position.set(st.x, 0, st.z);
      p.root.rotation.y = st.yaw;
      p.pelvis.position.y = p.hipH + Math.sin(simTime * 1.9 + ph) * 0.008;
      p.legL.hip.rotation.x = 0;
      p.legR.hip.rotation.x = 0;
      p.legL.knee.rotation.x = 0;
      p.legR.knee.rotation.x = 0;

      // Subtle welcoming posture + register typing when serving
      const sway = Math.sin(simTime * 1.1 + ph) * 0.03;
      p.torso.rotation.set(activeRing ? 0.07 : 0.02, sway, sway * 0.4);
      if (role === 'cashierCenter' && prepActive && prepT > 0.9 && prepT < 2.2) {
        // Center cashier glances back toward kitchen to call the player's order!
        p.head.rotation.y = -0.65;
        p.head.rotation.x = 0.0;
      } else {
        p.head.rotation.y = Math.sin(simTime * 0.8 + ph) * 0.16;
        p.head.rotation.x = activeRing ? 0.12 : 0.03;
      }

      if (activeRing) {
        const tap = Math.sin(simTime * 14 + ph) * 0.14;
        p.armL.shoulder.rotation.set(-0.62, -0.15, -0.12);
        p.armL.elbow.rotation.set(-0.78 + tap, 0, 0);
        p.armR.shoulder.rotation.set(-0.68, 0.18, 0.12);
        p.armR.elbow.rotation.set(-0.82 - tap, 0, 0);
      } else {
        p.armL.shoulder.rotation.set(-0.22, -0.08, -0.10);
        p.armL.elbow.rotation.set(-0.42, 0, 0);
        p.armR.shoulder.rotation.set(-0.24, 0.08, 0.10);
        p.armR.elbow.rotation.set(-0.46 + Math.sin(simTime * 1.4 + ph) * 0.05, 0, 0);
      }
    }

    // --- Grill Cook (Rear Grill Line) ---
    {
      const st = staff.grillCook;
      const p = st.person;
      const hustle = prepActive && prepT >= 1.2 && prepT <= 5.8 ? 1.65 : 1.0;
      const targetX = -1.8 + Math.sin(simTime * 0.35 * hustle) * 0.85;
      const moving = moveStaffToward(st, targetX, -6.02, 1.1 * hustle, dt);
      if (!moving) st.yaw = lerpAngle(st.yaw, Math.PI, Math.min(1, dt * 6));
      p.root.position.set(st.x, 0, st.z);
      p.root.rotation.y = st.yaw;

      const flipCycle = (simTime * 0.85 * hustle) % 1.0;
      const flip = flipCycle < 0.30 ? Math.sin((flipCycle / 0.30) * Math.PI) : 0;
      applyStandingWalkPose(p, moving ? 0.55 : 0, st.walkCycle, null);
      p.torso.rotation.x = 0.12;
      p.head.rotation.x = 0.24;
      p.head.rotation.y = Math.sin(simTime * 1.2) * 0.14;
      // Right hand holds chrome spatula and flips burgers!
      p.armR.shoulder.rotation.set(-0.78 - flip * 0.42, 0.10, 0.12);
      p.armR.elbow.rotation.set(-0.62 - flip * 0.32, 0, flip * 0.75);
      p.armL.shoulder.rotation.set(-0.32, -0.10, -0.10);
      p.armL.elbow.rotation.set(-0.48, 0, 0);
    }

    // --- Fry & Nugget Cook (Rear Fryer Station) ---
    {
      const st = staff.fryCook;
      const p = st.person;
      const hustle = prepActive && prepT >= 1.5 && prepT <= 6.2 ? 1.65 : 1.0;
      const targetX = 2.3 + Math.cos(simTime * 0.32 * hustle) * 0.75;
      const moving = moveStaffToward(st, targetX, -6.02, 1.1 * hustle, dt);
      if (!moving) st.yaw = lerpAngle(st.yaw, Math.PI, Math.min(1, dt * 6));
      p.root.position.set(st.x, 0, st.z);
      p.root.rotation.y = st.yaw;

      const shake = Math.sin(simTime * 11 * hustle) * (Math.sin(simTime * 1.3) > 0.1 ? 0.16 : 0.03);
      applyStandingWalkPose(p, moving ? 0.55 : 0, st.walkCycle, null);
      p.torso.rotation.x = 0.10;
      p.head.rotation.x = 0.20;
      // Right arm shakes golden fry basket
      p.armR.shoulder.rotation.set(-0.75 + shake, 0.08, 0.10);
      p.armR.elbow.rotation.set(-0.68 - shake * 1.2, 0, 0);
      p.armL.shoulder.rotation.set(-0.40, -0.12, -0.12);
      p.armL.elbow.rotation.set(-0.55, 0, 0);
    }

    // --- Kitchen Expediter (Runs 10-Second Player Order Choreography!) ---
    {
      const st = staff.expediter;
      const p = st.person;

      if (playerOrder && !playerOrder.placedOnCounter) {
        const t = playerOrder.elapsed;
        const tray = playerOrder.tray;

        if (t < 1.2) {
          // Notice ticket & turn toward kitchen
          const moving = moveStaffToward(st, 1.2, -5.25, 1.5, dt);
          if (!moving) st.yaw = lerpAngle(st.yaw, -0.6, Math.min(1, dt * 7));
          applyStandingWalkPose(p, moving ? 0.75 : 0, st.walkCycle, null);
          p.head.rotation.y = -0.25;
        } else if (t < 3.2) {
          // Hustle over to grill station to grab hot burger
          const moving = moveStaffToward(st, -0.6, -5.45, 1.85, dt);
          if (!moving) st.yaw = lerpAngle(st.yaw, Math.PI, Math.min(1, dt * 7));
          applyStandingWalkPose(p, moving ? 0.9 : 0, st.walkCycle, null);
          p.armR.shoulder.rotation.set(-0.7, 0.1, 0.1);
          p.armR.elbow.rotation.set(-0.6, 0, 0);
        } else if (t < 5.2) {
          // Hustle to fry/drink station
          const moving = moveStaffToward(st, 2.5, -5.48, 1.95, dt);
          if (!moving) st.yaw = lerpAngle(st.yaw, Math.PI, Math.min(1, dt * 7));
          applyStandingWalkPose(p, moving ? 0.9 : 0, st.walkCycle, null);
          p.armL.shoulder.rotation.set(-0.65, -0.1, -0.1);
          p.armL.elbow.rotation.set(-0.7, 0, 0);
        } else if (t < 7.6) {
          // Assemble ordered items onto the player's red tray at prep pass!
          const moving = moveStaffToward(st, 2.0, -5.35, 1.7, dt);
          if (!moving) st.yaw = lerpAngle(st.yaw, 0, Math.min(1, dt * 7));
          applyStandingWalkPose(p, moving ? 0.8 : 0, st.walkCycle, 'tray');

          if (!playerOrder.attachedToExpediter) {
            if (tray.group.parent) tray.group.parent.remove(tray.group);
            tray.group.visible = true;
            tray.group.position.set(0, -0.02, 0.04);
            tray.group.rotation.set(0, 0, 0);
            p.carryMount.add(tray.group);
            playerOrder.attachedToExpediter = true;
          }
          // Pop each ordered food item onto the tray one by one!
          const count = Math.max(1, tray.itemMeshes.length);
          const localProgress = (t - 5.2) / 2.2;
          for (let i = 0; i < tray.itemMeshes.length; i++) {
            const startAt = i / count;
            const s = smoothstep((localProgress - startAt) * count * 1.4);
            tray.itemMeshes[i].scale.setScalar(Math.max(0.0001, s));
          }
        } else if (t < 8.7) {
          // Carry fully loaded tray forward to the counter edge behind x=2!
          const moving = moveStaffToward(st, PICKUP_POS.x, -4.52, 1.55, dt);
          if (!moving) st.yaw = lerpAngle(st.yaw, 0, Math.min(1, dt * 9));
          applyStandingWalkPose(p, moving ? 0.85 : 0, st.walkCycle, 'tray');
          if (!playerOrder.attachedToExpediter) {
            if (tray.group.parent) tray.group.parent.remove(tray.group);
            tray.group.visible = true;
            tray.group.position.set(0, -0.02, 0.04);
            tray.group.rotation.set(0, 0, 0);
            p.carryMount.add(tray.group);
            playerOrder.attachedToExpediter = true;
          }
          for (let i = 0; i < tray.itemMeshes.length; i++) {
            tray.itemMeshes[i].scale.setScalar(1);
          }
        } else if (t < 9.45) {
          // Smoothly reach across the counter and slide tray onto (2, 1.0, -3.5)!
          st.x = lerp(st.x, PICKUP_POS.x, Math.min(1, dt * 10));
          st.z = lerp(st.z, -4.48, Math.min(1, dt * 10));
          st.yaw = lerpAngle(st.yaw, 0, Math.min(1, dt * 10));
          const u = smoothstep((t - 8.7) / 0.75);

          applyStandingWalkPose(p, 0, st.walkCycle, 'tray');
          p.torso.rotation.x = 0.04 + u * 0.24;
          p.armL.shoulder.rotation.set(-0.62 - u * 0.45, 0.12, -0.06);
          p.armL.elbow.rotation.set(-0.92 + u * 0.42, 0, 0);
          p.armR.shoulder.rotation.set(-0.62 - u * 0.45, -0.12, 0.06);
          p.armR.elbow.rotation.set(-0.92 + u * 0.42, 0, 0);

          if (tray.group.parent !== rootGroup) {
            if (tray.group.parent) tray.group.parent.remove(tray.group);
            rootGroup.add(tray.group);
            playerOrder.attachedToExpediter = false;
          }
          tray.group.visible = true;
          tray.group.position.set(
            PICKUP_POS.x,
            lerp(1.06, PICKUP_POS.y, u),
            lerp(-4.08, PICKUP_POS.z, u)
          );
          tray.group.rotation.set(0, 0, 0);
          for (let i = 0; i < tray.itemMeshes.length; i++) {
            tray.itemMeshes[i].scale.setScalar(1);
          }
        } else {
          // Guaranteed settled on counter at exact (2, 1.0, -3.5) well before 10.0s!
          placePlayerTrayOnCounter();
          applyStandingWalkPose(p, 0, st.walkCycle, null);
          p.head.rotation.x = 0.08;
        }
      } else {
        // Normal patrol between kitchen pass & counters
        const patrolX = Math.sin(simTime * 0.22) * 2.8;
        const patrolZ = -5.28 + Math.cos(simTime * 0.35) * 0.28;
        const moving = moveStaffToward(st, patrolX, patrolZ, 0.95, dt);
        applyStandingWalkPose(p, moving ? 0.65 : 0, st.walkCycle, null);
        if (!moving) st.yaw = lerpAngle(st.yaw, 0, Math.min(1, dt * 4));
      }

      p.root.position.set(st.x, 0, st.z);
      p.root.rotation.y = st.yaw;
    }

    // --- Rising Grill & Fryer Steam Puffs ---
    const steamBoost = prepActive && prepT > 1.0 && prepT < 6.5 ? 1.45 : 1.0;
    for (let i = 0; i < steamPuffs.length; i++) {
      const sp = steamPuffs[i];
      const life = (simTime * sp.speed * steamBoost + sp.offset) % 1.0;
      sp.mesh.position.set(
        sp.baseX + Math.sin(simTime * 2.0 + i) * 0.08,
        1.04 + life * 0.85,
        sp.baseZ + Math.cos(simTime * 1.7 + i) * 0.05
      );
      const rad = (0.04 + life * 0.11) * (1 - life * 0.55);
      sp.mesh.scale.setScalar(Math.max(0.001, rad));
    }
  }

  // Solve a two-link arm in torso coordinates so the hand tracks the crayon tip.
  function reach(p, arm, target, side){
    const origin=arm.shoulder.position;
    const direction=p.torso.worldToLocal(target).sub(origin);
    const length=.24*p.scale;
    const d=Math.min(direction.length(),2*length-.0001);
    direction.normalize();
    const bend=new THREE.Vector3(side*.52,-1,0);
    bend.addScaledVector(direction,-bend.dot(direction)).normalize();
    const upper=direction.clone().multiplyScalar(d/2).addScaledVector(bend,Math.sqrt(length*length-d*d/4));
    const lower=direction.multiplyScalar(d).sub(upper);
    const down=new THREE.Vector3(0,-1,0);
    arm.shoulder.quaternion.setFromUnitVectors(down,upper.normalize());
    lower.applyQuaternion(arm.shoulder.quaternion.clone().invert());
    arm.elbow.quaternion.setFromUnitVectors(down,lower.normalize());
  }
  function updateSeatedAndDrawing(dt) {
    for (let i = 0; i < seatedCharacters.length; i++) {
      const sc = seatedCharacters[i];
      applySeatedDinerPose(sc.person, simTime, sc.mode, sc.lookBias);
    }

    // Live waxy crayon marks appear directly on the drawing sheets!
    for (let i = 0; i < drawingKids.length; i++) {
      const dk = drawingKids[i];
      const a=simTime*2.1+dk.phase;
      const u=.44+Math.sin(a)*.22*Math.cos(a*.37);
      const v=.42+Math.cos(a*1.4)*.16;
      dk.crayon.position.set((u-.5)*.30,.055,(v-.5)*.22-.072);
      reach(dk.person,dk.person.armR,dk.sheet.localToWorld(dk.crayon.position.clone()),-1);
      reach(dk.person,dk.person.armL,dk.sheet.localToWorld(new THREE.Vector3(.14,.034,-.061)),1);
      dk.drawTimer += dt;
      if (dk.drawTimer >= 0.11) {
        dk.drawTimer = 0;
        dk.liveSheet.drawDot(u, v, dk.crayonCss);
      }
    }
  }

  function stepCustomerAlongWaypoints(cust, speed, dt) {
    if (cust.waypoints.length === 0) return true;
    const wp = cust.waypoints[0];
    const dx = wp.x - cust.x;
    const dz = wp.z - cust.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= 0.08) {
      cust.x = wp.x;
      cust.z = wp.z;
      cust.waypoints.shift();
      return cust.waypoints.length === 0;
    }

    const step = Math.min(dist, speed * dt);
    cust.x += (dx / dist) * step;
    cust.z += (dz / dist) * step;
    cust.yaw = lerpAngle(cust.yaw, Math.atan2(dx, dz), Math.min(1, dt * 8));
    cust.walkCycle += dt * (speed * 5.8);
    cust.walkBlend = lerp(cust.walkBlend, 1, Math.min(1, dt * 8));
    return false;
  }

  function updateCyclingCustomers(dt) {
    for (let i = cyclingCustomers.length - 1; i >= 0; i--) {
      const c = cyclingCustomers[i];
      const p = c.person;

      if (c.state === 'toRegister') {
        // If another customer currently owns this register, pause cleanly in queue behind them
        const regBusy = c.register.owner && c.register.owner !== c;
        if (regBusy && c.waypoints.length === 1) {
          // Wait politely in side lane just before turning into register
          c.walkBlend = lerp(c.walkBlend, 0, Math.min(1, dt * 7));
          c.yaw = lerpAngle(c.yaw, Math.PI, Math.min(1, dt * 6));
          applyStandingWalkPose(p, c.walkBlend, c.walkCycle, null);
        } else {
          const arrived = stepCustomerAlongWaypoints(c, 1.32, dt);
          applyStandingWalkPose(p, c.walkBlend, c.walkCycle, null);
          if (arrived) {
            if (!c.register.owner) {
              c.register.owner = c;
              c.state = 'ordering';
              c.stateTimer = 3.2 + rng() * 2.2;
              staff[c.register.cashierRole].busyTimer = c.stateTimer;
            }
          }
        }
      } else if (c.state === 'ordering') {
        c.walkBlend = lerp(c.walkBlend, 0, Math.min(1, dt * 9));
        c.yaw = lerpAngle(c.yaw, Math.PI, Math.min(1, dt * 8));
        applyStandingWalkPose(p, c.walkBlend, c.walkCycle, null);
        // Subtle hand gesture while ordering!
        const gest = Math.sin(simTime * 5.2 + p.phase) * 0.25;
        p.armR.shoulder.rotation.set(-0.55 + gest * 0.4, 0.15, 0.10);
        p.armR.elbow.rotation.set(-0.75 + gest, 0, 0);

        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          if (c.register.owner === c) c.register.owner = null;
          giveCustomerFoodProp(c);

          if (c.takeout || !c.seat) {
            c.state = 'toExit';
            c.waypoints = buildWaypointsToExit(c, false);
          } else {
            c.state = 'toSeat';
            c.waypoints = buildWaypointsToSeat(c);
          }
        }
      } else if (c.state === 'toSeat') {
        const arrived = stepCustomerAlongWaypoints(c, 1.18, dt);
        applyStandingWalkPose(p, c.walkBlend, c.walkCycle, c.carrying);
        if (arrived) {
          const seatPos = seatWorldCoords(c.seat.boothIndex, c.seat.benchSide, c.seat.seatSlot);
          c.x = seatPos.x;
          c.z = seatPos.z;
          c.yaw = seatPos.yaw;
          c.state = 'sitting';
          c.stateTimer = c.eatDuration;
          c.carrying = null;

          // Place tray neatly onto the booth tabletop at y=0.76
          if (c.tray) {
            if (c.tray.group.parent) c.tray.group.parent.remove(c.tray.group);
            c.tray.group.position.set(seatPos.tableX, TABLE_TOP_Y, seatPos.tableZ);
            c.tray.group.rotation.set(0, seatPos.yaw, 0);
            rootGroup.add(c.tray.group);
          }
        }
      } else if (c.state === 'sitting') {
        const seatPos = seatWorldCoords(c.seat.boothIndex, c.seat.benchSide, c.seat.seatSlot);
        c.yaw = lerpAngle(c.yaw, seatPos.yaw, Math.min(1, dt * 8));
        applySeatedDinerPose(p, simTime, 'dining', c.seat.seatSlot * -0.4);

        c.stateTimer -= dt;
        if (c.stateTimer <= 0) {
          // Pick tray back up to clear the booth cleanly as they head out!
          if (c.tray) {
            if (c.tray.group.parent) c.tray.group.parent.remove(c.tray.group);
            c.tray.group.position.set(0, -0.02, 0);
            c.tray.group.rotation.set(0, 0, 0);
            p.carryMount.add(c.tray.group);
            c.carrying = 'tray';
          }
          c.waypoints = buildWaypointsToExit(c, true);
          if (c.seat && c.seat.occupiedBy === c) c.seat.occupiedBy = null;
          c.seat = null;
          c.state = 'toExit';
        }
      } else if (c.state === 'toExit') {
        const arrived = stepCustomerAlongWaypoints(c, 1.32, dt);
        applyStandingWalkPose(p, c.walkBlend, c.walkCycle, c.carrying);
        // Smooth scale tuck only once fully outside the open doors (z > 8.6)
        if (c.z > 8.7) {
          const s = clamp(1 - (c.z - 8.7) / 0.95, 0.01, 1);
          p.root.scale.setScalar(s);
        }
        if (arrived) {
          disposeCustomer(c);
          cyclingCustomers.splice(i, 1);
          continue;
        }
      }

      p.root.position.set(c.x, 0, c.z);
      p.root.rotation.y = c.yaw;
    }

    // Continuously spawn new customers through the open front door
    spawnCooldown -= dt;
    if (spawnCooldown <= 0 && cyclingCustomers.length < 6) {
      createCyclingCustomer('enter');
      spawnCooldown = 7.5 + rng() * 6.5;
    }
  }

  // Run one initial tick(0.016) so every pose is grounded cleanly before frame 1
  function step(dt) {
    simTime += dt;
    if (playerOrder && !playerOrder.placedOnCounter) {
      playerOrder.elapsed += dt;
      if (playerOrder.elapsed >= 9.5) {
        placePlayerTrayOnCounter();
      }
    }
    updateStaff(dt);
    updateSeatedAndDrawing(dt);
    updateCyclingCustomers(dt);
  }

  step(0.016);

  // ==========================================================================
  // Public API: { update(dt), order(items), collect() }
  // ==========================================================================

  return {
    update(dt) {
      if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return;
      // Sub-step large dt values cleanly so both 60fps browsers & coarse test loops stay accurate
      let remaining = Math.min(dt, 2.0);
      while (remaining > 0.0001) {
        const sub = Math.min(remaining, 0.05);
        step(sub);
        remaining -= sub;
      }
    },

    order(items) {
      startOrder(items);
    },

    finishOrder: placePlayerTrayOnCounter,
    collect() {
      clearPlayerOrder();
    },
  };
}



