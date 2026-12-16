// restaurant.js — warm stylized 1996 burger restaurant (architecture, decor, lighting,
// menu boards, registers, kitchen, booths, storefront, suburban exterior).
//
// export function restaurant(scene) -> Array<[minX,maxX,minZ,maxZ]> solid rects (furniture + counter)
// Coordinates: Y up, meters. Room x -9..9, z -8..8, floor 0, ceiling 4.6.
import * as THREE from './vendor/three.module.min.js';

const BRAND = "McDonald’s";
const BRAND_SUB = 'BURGERS · FRIES · SHAKES';
const ROOM = { x0: -9, x1: 9, z0: -8, z1: 8, h: 4.6 };
const SERIF = '"Cooper Black","Georgia",serif';
const SANS = '"Arial Black","Helvetica Neue",Arial,sans-serif';

// ---------- canvas texture helpers ----------
function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function noise(g, w, h, n, a, col = '0,0,0') {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${col},${(Math.random() * a).toFixed(3)})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function text(g, s, x, y, size, color, font = SANS, align = 'center', stroke) {
  g.font = `${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
  if (stroke) { g.lineWidth = size * 0.14; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(s, x, y); }
  g.fillStyle = color; g.fillText(s, x, y);
}

function emblem(g,cx,cy,r){
  g.save();
  g.translate(cx,cy);g.scale(r,r);
  g.fillStyle='#ffcb05';g.beginPath();
  g.moveTo(-1.08,.22);
  g.bezierCurveTo(-1.04,-1.74,-.34,-1.85,0,-.66);
  g.bezierCurveTo(.34,-1.85,1.04,-1.74,1.08,.22);
  g.lineTo(.8,.22);
  g.bezierCurveTo(.78,-1.63,.23,-1.64,.115,.1);
  g.lineTo(-.115,.1);
  g.bezierCurveTo(-.23,-1.64,-.78,-1.63,-.8,.22);
  g.closePath();g.fill();g.restore();
}

// illustrated food icons for the menu boards
function drawBurger(g, x, y, s, layers = 1, cheese = true) {
  g.save(); g.translate(x, y); g.scale(s, s);
  const bun = (yy, top) => {
    const gr = g.createLinearGradient(0, yy - 20, 0, yy + 14);
    gr.addColorStop(0, '#f2a23a'); gr.addColorStop(1, '#b8641c');
    g.fillStyle = gr; g.beginPath();
    if (top) { g.ellipse(0, yy, 46, 26, 0, Math.PI, 0); g.lineTo(46, yy + 6); g.lineTo(-46, yy + 6); }
    else { rrect(g, -44, yy, 88, 16, 8); }
    g.fill();
    if (top) { g.fillStyle = '#fff3cf'; for (let i = 0; i < 9; i++) g.fillRect(-30 + (i * 37) % 60, yy - 18 + (i * 11) % 16, 4, 2); }
  };
  let yy = 34;
  bun(yy, false);
  for (let l = 0; l < layers; l++) {
    yy -= 11; g.fillStyle = '#5a2b12'; rrect(g, -46, yy, 92, 12, 6); g.fill();
    if (cheese) { yy -= 3; g.fillStyle = '#ffcb2e'; g.beginPath(); g.moveTo(-46, yy); g.lineTo(46, yy); g.lineTo(30, yy + 9); g.lineTo(-10, yy + 5); g.lineTo(-38, yy + 10); g.fill(); }
    if (l < layers - 1) { yy -= 10; g.fillStyle = '#e0a043'; rrect(g, -44, yy, 88, 10, 5); g.fill(); }
  }
  yy -= 5; g.fillStyle = '#5fbf3a'; g.beginPath(); g.moveTo(-48, yy + 4);
  for (let i = -48; i <= 48; i += 8) g.quadraticCurveTo(i + 4, yy - 4, i + 8, yy + 4);
  g.fill();
  bun(yy - 2, true);
  g.restore();
}
function drawFries(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#f6c23c';
  for (let i = -5; i <= 5; i++) { g.save(); g.translate(i * 6, -20); g.rotate(i * 0.05); g.fillRect(-3, -28 - (i * 7 & 7), 6, 40); g.restore(); }
  g.fillStyle = '#d62300'; g.beginPath(); g.moveTo(-34, -18); g.lineTo(34, -18); g.lineTo(26, 34); g.lineTo(-26, 34); g.fill();
  emblem(g, 0, 14, 12);
  g.restore();
}
function drawCup(g, x, y, s, col = '#d62300') {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#fafafa'; g.beginPath(); g.moveTo(-26, -30); g.lineTo(26, -30); g.lineTo(20, 36); g.lineTo(-20, 36); g.fill();
  g.fillStyle = col; g.fillRect(-24, -6, 47, 18);
  g.fillStyle = '#eee'; rrect(g, -29, -38, 58, 9, 4); g.fill();
  g.strokeStyle = '#e8e8e8'; g.lineWidth = 4; g.beginPath(); g.moveTo(6, -38); g.lineTo(14, -60); g.stroke();
  g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(7, -40); g.lineTo(14, -58); g.stroke();
  g.restore();
}
function drawPie(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#d98a2b'; rrect(g, -40, -14, 80, 28, 10); g.fill();
  g.fillStyle = '#9c4a12'; for (let i = -3; i <= 3; i++) g.fillRect(i * 10 - 2, -8, 4, 16);
  g.restore();
}
function drawNuggets(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#f4d36a'; rrect(g, -38, -10, 76, 40, 6); g.fill();
  g.fillStyle = '#c9771f';
  [[-20, -14], [2, -18], [22, -12], [-8, -24]].forEach(([a, b]) => { g.beginPath(); g.ellipse(a, b, 15, 11, 0.3, 0, 7); g.fill(); });
  g.restore();
}

function menuBoardTex(kind) {
  return tex(1024, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3b1d10'); bg.addColorStop(1, '#22100a');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffc61a'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#d62300'; g.fillRect(20, 20, w - 40, 78);
    const title = { a: 'SANDWICHES', b: 'EXTRA VALUE MEALS', c: 'FRIES · DRINKS · DESSERTS' }[kind];
    text(g, title, w / 2, 60, 50, '#ffe27a', SERIF, 'center', '#6b1200');
    const item = (x, y, name, price, icon, desc) => {
      g.fillStyle = 'rgba(255,240,200,0.07)'; rrect(g, x, y, 470, 92, 12); g.fill();
      icon(x + 62, y + 48);
      text(g, name, x + 128, y + 30, 26, '#fff4dc', SANS, 'left');
      if (desc) text(g, desc, x + 128, y + 66, 16, '#d9b98a', SANS, 'left');
      text(g, price, x + 458, y + 32, 27, '#ffc61a', SERIF, 'right');
    };
    if (kind === 'a') {
      item(30, 112, 'Hamburger', '.69', (x, y) => drawBurger(g, x, y, 0.85, 1, false), '100% beef, pickle, onion');
      item(524, 112, 'Cheeseburger', '.79', (x, y) => drawBurger(g, x, y, 0.85, 1), 'Melty American cheese');
      item(30, 214, 'Big Mac', '1.99', (x, y) => drawBurger(g, x, y, 0.9, 2), 'Two patties, special sauce');
      item(524, 214, 'Quarter Pounder', '1.89', (x, y) => drawBurger(g, x, y, 0.95, 1), 'Lettuce, tomato, mayo');
      item(30, 316, 'Crispy Fish', '1.49', (x, y) => { g.fillStyle = '#f0b84a'; rrect(g, x - 40, y - 18, 80, 36, 18); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - 30, y - 4, 60, 8); }, 'Tartar sauce, half slice');
      item(524, 316, 'McNuggets', '1.69', (x, y) => drawNuggets(g, x, y, 0.9), '6 piece with dip');
      g.fillStyle = '#ffc61a'; g.fillRect(30, 424, w - 60, 4);
      text(g, 'ADD CHEESE .20   ·   SUPER SIZE ANY MEAL .39', w / 2, 462, 28, '#ffe8b0', SANS);
    } else if (kind === 'b') {
      const meals = [['#1', 'Big Mac', '3.49'], ['#2', 'Quarter Deluxe', '3.39'], ['#3', '2 Cheeseburgers', '2.99'],
        ['#4', 'Crispy Fish', '2.99'], ['#5', '9pc Nuggets', '3.29'], ['#6', 'Grilled Chicken', '3.59']];
      meals.forEach(([n, name, p], i) => {
        const x = 30 + (i % 3) * 325, y = 112 + Math.floor(i / 3) * 170;
        g.fillStyle = 'rgba(255,240,200,0.08)'; rrect(g, x, y, 310, 158, 14); g.fill();
        g.fillStyle = '#ffc61a'; g.beginPath(); g.arc(x + 36, y + 34, 26, 0, 7); g.fill();
        text(g, n, x + 36, y + 35, 26, '#6b1200', SERIF);
        drawBurger(g, x + 120, y + 92, 0.7, i === 0 ? 2 : 1, i !== 3);
        drawFries(g, x + 205, y + 96, 0.62); drawCup(g, x + 262, y + 100, 0.62, i % 2 ? '#1f5fbf' : '#d62300');
        text(g, name, x + 200, y + 30, 24, '#fff4dc', SANS);
        text(g, p, x + 290, y + 140, 30, '#ffc61a', SERIF, 'right');
      });
      text(g, 'Every meal: sandwich, medium fries & medium soft drink', w / 2, 468, 26, '#ffe8b0', SANS);
    } else {
      item(30, 112, 'French Fries', '.69', (x, y) => drawFries(g, x, y, 0.8));
      item(524, 112, 'Soft Drinks', '.69', (x, y) => drawCup(g, x, y, 0.8), 'Cola · Orange · Root beer');
      item(30, 214, 'Thick Shakes', '1.29', (x, y) => drawCup(g, x, y, 0.8, '#e86aa8'), 'Vanilla · Chocolate · Strawberry');
      item(524, 214, 'Baked Apple Pie', '.69', (x, y) => drawPie(g, x, y, 0.9), '2 for 1.00');
      item(30, 316, 'Soft Serve Cone', '.49', (x, y) => { g.fillStyle = '#e0a957'; g.beginPath(); g.moveTo(x - 16, y - 4); g.lineTo(x + 16, y - 4); g.lineTo(x, y + 38); g.fill(); g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(x, y - 14, 18, 14, 0, 0, 7); g.ellipse(x, y - 30, 11, 10, 0, 0, 7); g.fill(); });
      item(524, 316, 'Hot Coffee', '.59', (x, y) => drawCup(g, x, y, 0.75, '#6b3a1a'), 'Free refills');
      g.fillStyle = '#ffc61a'; g.fillRect(30, 424, w - 60, 4);
      text(g, 'BREAKFAST SERVED UNTIL 10:30 AM', w / 2, 462, 30, '#ffe8b0', SERIF);
    }
    noise(g, w, h, 2500, 0.06, '255,255,255');
  });
}

// ---------- main ----------
export function restaurant(scene) {
  const colliders = [];
  const root = new THREE.Group(); root.name = 'restaurant'; scene.add(root);
  const solid = (x0, x1, z0, z1) => colliders.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]);

  const M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.75, metalness: 0 }, o));

  // ---- textures ----
  const floorTex = tex(256, 256, (g, w, h) => {
    const s = w / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#e9dcc0' : '#a8442c'; g.fillRect(i * s, j * s, s, s);
    }
    noise(g, w, h, 4000, 0.12);
    g.strokeStyle = 'rgba(70,45,30,0.5)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
  }, [18 / 1.2, 12.2 / 1.2]);
  const kitchenFloorTex = tex(128, 128, (g, w, h) => {
    g.fillStyle = '#8e3a26'; g.fillRect(0, 0, w, h); noise(g, w, h, 2500, 0.18);
    g.strokeStyle = '#5a2a1c'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  }, [18 / 0.4, 4 / 0.4]);
  const wallpaperTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#f1dfb4'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) { g.fillStyle = '#e6c98e'; g.fillRect(x + 26, 0, 12, h); g.fillStyle = '#cf7a3a'; g.fillRect(x + 30, 0, 4, h); }
    g.fillStyle = 'rgba(214,35,0,0.35)';
    for (let y = 16; y < h; y += 64) for (let x = 0; x < w; x += 64) { g.beginPath(); g.arc(x + 4, y, 5, 0, 7); g.fill(); }
    noise(g, w, h, 1500, 0.05);
  }, [6, 1]);
  const brickTex = tex(256, 128, (g, w, h) => {
    g.fillStyle = '#d9c9a8'; g.fillRect(0, 0, w, h);
    const bh = 16, bw = 64;
    for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++) {
      const x = c * bw + (r % 2) * 32, y = r * bh;
      const t = 0.8 + Math.random() * 0.25;
      g.fillStyle = `rgb(${Math.floor(176 * t)},${Math.floor(78 * t)},${Math.floor(48 * t)})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
    noise(g, w, h, 3000, 0.15);
  }, [8, 1]);
  const tileTex = tex(128, 128, (g, w, h) => {
    g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (j === 1) ? '#d62300' : '#f4efe3'; g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
    noise(g, w, h, 600, 0.08);
  }, [18 / 1.0, 3.6 / 1.0]);
  const ceilTex = tex(128, 128, (g, w, h) => {
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, 0.1);
    g.strokeStyle = '#c9bfa6'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  }, [18 / 0.6, 16 / 0.6]);
  const woodTex = tex(256, 64, (g, w, h) => {
    g.fillStyle = '#9b6435'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${60 + Math.random() * 40},30,10,${0.2 + Math.random() * 0.3})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 6, w * 0.6, y - 6, w, y + 2); g.stroke(); }
  });
  const laminateTex = tex(256, 128, (g, w, h) => {
    g.fillStyle = '#efe2c2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = ['rgba(214,35,0,.35)', 'rgba(40,90,160,.3)', 'rgba(255,198,26,.5)', 'rgba(80,60,40,.25)'][i % 4]; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 1 + Math.random() * 2); }
    g.fillStyle = '#c99a4b'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
  });
  const vinylTex = tex(128, 128, (g, w, h) => {
    g.fillStyle = '#b3241a'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 3, 0, 4, h); }
    noise(g, w, h, 800, 0.1);
  });
  const counterFrontTex = tex(512, 128, (g, w, h) => {
    g.fillStyle = '#7a4524'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? '#8c532c' : '#6f3d1f'; g.fillRect(x, 0, 14, h); }
    g.fillStyle = '#d62300'; g.fillRect(0, 14, w, 18); g.fillStyle = '#ffc61a'; g.fillRect(0, 34, w, 8);
    g.fillStyle = '#3a2416'; g.fillRect(0, h - 14, w, 14);
  }, [5, 1]);
  const steelTex = tex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#c9ccd0'); gr.addColorStop(0.5, '#eef0f2'); gr.addColorStop(1, '#b4b8bd');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.2})`; g.fillRect(0, Math.random() * h, w, 1); }
  });
  const shingleTex = tex(256, 128, (g, w, h) => {
    g.fillStyle = '#4b2f1f'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 12; c++) { const t = 0.75 + Math.random() * 0.4; g.fillStyle = `rgb(${Math.floor(120 * t)},${Math.floor(74 * t)},${Math.floor(42 * t)})`; g.fillRect(c * 22 + (r % 2) * 11, r * 16, 20, 14); }
  }, [20, 3]);
  const grassTex = tex(256, 256, (g, w, h) => { g.fillStyle = '#6e9a3c'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, 0.25, '30,60,10'); noise(g, w, h, 4000, 0.2, '200,220,120'); }, [60, 60]);
  const asphaltTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4a4e'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, 0.25); noise(g, w, h, 3000, 0.12, '255,255,255');
  }, [10, 6]);
  const roadTex = tex(256, 64, (g, w, h) => {
    g.fillStyle = '#3c3c40'; g.fillRect(0, 0, w, h); noise(g, w, h, 4000, 0.2);
    g.fillStyle = '#e8c840'; g.fillRect(0, 30, w, 2); g.fillRect(0, 34, w, 2);
  }, [20, 1]);
  const skyTex = tex(16, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#5f8fd0'); gr.addColorStop(0.45, '#9fc3e8'); gr.addColorStop(0.52, '#f6d8a8'); gr.addColorStop(1, '#e8b883');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });

  // ---- materials ----
  const mat = {
    floor: M({ map: floorTex, roughness: 0.45 }),
    kfloor: M({ map: kitchenFloorTex, roughness: 0.6 }),
    wallpaper: M({ map: wallpaperTex, roughness: 0.9 }),
    brick: M({ map: brickTex, roughness: 0.95 }),
    tile: M({ map: tileTex, roughness: 0.35 }),
    ceil: M({ map: ceilTex, roughness: 1 }),
    wood: M({ map: woodTex, roughness: 0.6 }),
    woodDark: M({ color: 0x5a3219, roughness: 0.6 }),
    laminate: M({ map: laminateTex, roughness: 0.4 }),
    vinyl: M({ map: vinylTex, roughness: 0.45 }),
    vinylY: M({ color: 0xe0a92a, roughness: 0.5 }),
    counterFront: M({ map: counterFrontTex, roughness: 0.6 }),
    steel: M({ map: steelTex, metalness: 0.7, roughness: 0.32 }),
    chrome: M({ color: 0xdfe3e8, metalness: 0.9, roughness: 0.18 }),
    black: M({ color: 0x1d1b1a, roughness: 0.5 }),
    beige: M({ color: 0xd8cdb3, roughness: 0.6 }),
    red: M({ color: 0xd62300, roughness: 0.55 }),
    yellow: M({ color: 0xffc61a, roughness: 0.45 }),
    bronze: M({ color: 0x3b2a1e, metalness: 0.5, roughness: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xcfe6ee, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0, depthWrite: false }),
    light: new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
    neonY: new THREE.MeshBasicMaterial({ color: 0xffd23a }),
    neonR: new THREE.MeshBasicMaterial({ color: 0xff4a2a }),
    oil: M({ color: 0xc8901c, roughness: 0.1, metalness: 0.2 }),
    plant: M({ color: 0x3f7f32, roughness: 0.8 }),
    plantDark: M({ color: 0x2f5f2a, roughness: 0.8 }),
    trunk: M({ color: 0x5e4129, roughness: 0.9 }),
    terracotta: M({ color: 0xb2603a, roughness: 0.9 }),
    concrete: M({ color: 0xbdb7aa, roughness: 0.95 }),
    extWall: M({ map: brickTex.clone(), roughness: 0.95 }),
    roofTop: M({ color: 0x6d6a64, roughness: 1 }),
  };
  mat.extWall.map.repeat.set(10, 2); mat.extWall.map.needsUpdate = true;

  // ---- instancing batcher ----
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const unitCone = new THREE.ConeGeometry(0.5, 1, 10);
  const unitSphere = new THREE.SphereGeometry(0.5, 14, 10);
  const geos = { box: unitBox, cyl: unitCyl, cone: unitCone, sph: unitSphere };
  const batches = new Map();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  // add(shape, material, sx, sy, sz, x, yBottom, z, rotY, rotX, rotZ)
  function add(shape, m, sx, sy, sz, x, y, z, ry = 0, rx = 0, rz = 0) {
    const key = shape + '|' + m.uuid;
    let b = batches.get(key); if (!b) { b = { shape, m, list: [] }; batches.set(key, b); }
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y + sy / 2, z); _s.set(sx, sy, sz);
    b.list.push(new THREE.Matrix4().compose(_p, _q, _s));
  }
  const box = (m, sx, sy, sz, x, y, z, ry, rx, rz) => add('box', m, sx, sy, sz, x, y, z, ry, rx, rz);
  const cyl = (m, r, h, x, y, z, rx, rz) => add('cyl', m, r * 2, h, r * 2, x, y, z, 0, rx, rz);
  function flush() {
    for (const b of batches.values()) {
      const im = new THREE.InstancedMesh(geos[b.shape], b.m, b.list.length);
      b.list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere?.(); im.frustumCulled = false;
      root.add(im);
    }
  }
  // single textured plane helper
  function plane(m, w, h, x, y, z, ry = 0, rx = 0) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z); p.rotation.set(rx, ry, 0, 'YXZ'); root.add(p); return p;
  }
  function slab(m, w, h, d, x, y, z) { // unique textured box (center coords)
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); root.add(b); return b;
  }

  // =========================================================
  // ARCHITECTURE
  // =========================================================
  // floors: dining (z -3.2..8 + under counter) and kitchen (z -8..-4.2)
  plane(mat.floor, 18, 12.2, 0, 0, 1.9, 0, -Math.PI / 2);
  // Bake the soft floor shadows into one transparent layer.
  const shade=tex(1536,1024,(g,w,h)=>{
    g.scale(w/18,h/12.2);
    g.translate(9,4.2);
    g.fillStyle='#291106';
    g.shadowColor='#291106';g.shadowBlur=35;
    for(const x of [-5,5])for(const z of [-1,2,5]){
      g.globalAlpha=.18;g.fillRect(x-1,z-1.1,2,2.2);
      g.globalAlpha=.42;
      for(const side of [-1,1])g.fillRect(x-1.06,z+side*.87-.27,2.12,.54);
    }
    g.globalAlpha=.6;g.fillRect(-7,-4.2,14,1.06);
  });
  plane(new THREE.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}),18,12.2,0,.003,1.9,0,-Math.PI/2);
  plane(mat.kfloor, 18, 3.8, 0, 0.001, -6.1, 0, -Math.PI / 2);
  plane(mat.ceil, 18, 16, 0, ROOM.h, 0, 0, Math.PI / 2);

  // recessed ceiling light panels (flush, keep train clearance)
  for (let x = -6; x <= 6; x += 4) for (const z of [-1, 2.5, 6]) { box(mat.light, 1.2, 0.02, 0.6, x, ROOM.h - 0.03, z); box(mat.beige, 1.3, 0.015, 0.7, x, ROOM.h - 0.025, z); }
  for (let x = -7; x <= 7; x += 2.8) box(mat.light, 1.2, 0.02, 0.5, x, ROOM.h - 0.03, -6); // kitchen fluorescents

  // --- back wall (kitchen, tiled) ---
  plane(mat.tile, 18, 3.6, 0, 1.8, -7.99);
  const wpBack = mat.wallpaper.clone(); wpBack.map = wallpaperTex.clone(); wpBack.map.repeat.set(9, 0.6); wpBack.map.needsUpdate = true;
  plane(wpBack, 18, 1.0, 0, 4.1, -7.99);

  // --- side walls: solid behind counter, windows along dining (z -2.4..7.4) ---
  for (const sx of [-1, 1]) {
    const x = sx * 8.99, ry = -sx * Math.PI / 2;
    // kitchen/behind counter part z -8..-2.6
    const kz0 = -8, kz1 = -2.6, kl = kz1 - kz0;
    const t1 = mat.tile.clone(); t1.map = tileTex.clone(); t1.map.repeat.set(kl, 3.6); t1.map.needsUpdate = true;
    plane(t1, kl - 1.6, 3.6, x, 1.8, -6.1, ry);
    const wk = mat.wallpaper.clone(); wk.map = wallpaperTex.clone(); wk.map.repeat.set(2, 0.6); wk.map.needsUpdate = true;
    plane(wk, 3.8, 1.0, x, 4.1, -6.1, ry);
    // dining solid strip z -4.2..-2.6 gets wallpaper + wainscot (overlay)
    const wp = mat.wallpaper.clone(); wp.map = wallpaperTex.clone(); wp.map.repeat.set(1, 1); wp.map.needsUpdate = true;
    plane(wp, 1.6, 3.6, x - sx * 0.005, 2.8, -3.4, ry);
    const br = mat.brick.clone(); br.map = brickTex.clone(); br.map.repeat.set(1.2, 1); br.map.needsUpdate = true;
    plane(br, 1.6, 1.0, x - sx * 0.006, 0.5, -3.4, ry);
    // window run z -2.6..8: sill wall (brick), header (wallpaper), mullions
    const wl = 8 - -2.6, wc = (8 + -2.6) / 2;
    const br2 = mat.brick.clone(); br2.map = brickTex.clone(); br2.map.repeat.set(wl / 1.2, 1); br2.map.needsUpdate = true;
    plane(br2, wl, 0.95, x, 0.475, wc, ry);
    const wp2 = mat.wallpaper.clone(); wp2.map = wallpaperTex.clone(); wp2.map.repeat.set(wl / 2.4, 0.5); wp2.map.needsUpdate = true;
    plane(wp2, wl, 1.8, x, 3.7, wc, ry);
    plane(mat.glass, wl, 1.85, x, 1.875, wc, ry);
    box(mat.wood, 0.28, 0.05, wl, x - sx * 0.1, 0.95, wc); // sill
    box(mat.bronze, 0.1, 0.1, wl, x, 2.8, wc);
    for (let z = -2.6; z <= 8.01; z += wl / 6) box(mat.bronze, 0.12, 1.9, 0.1, x, 0.95, z);
    // exterior shell
    box(mat.extWall, 0.25, 0.95, 16.5, x + sx * 0.14, 0, 0);
    box(mat.extWall, 0.25, 4.0 - 2.85, 16.5, x + sx * 0.14, 2.85, 0);
    box(mat.extWall, 0.25, 2.0, 5.4, x + sx * 0.14, 0.95, -5.3);
    // chair rail along dining
    box(mat.woodDark, 0.04, 0.08, 1.6, x - sx * 0.02, 0.98, -3.4);
  }

  // --- front wall (z = 8) with open double door x -1.6..1.6 ---
  const fz = 7.99;
  for (const sx of [-1, 1]) {
    const cx = sx * (1.6 + 7.4 / 2);
    const br = mat.brick.clone(); br.map = brickTex.clone(); br.map.repeat.set(7.4 / 1.2, 1); br.map.needsUpdate = true;
    plane(br, 7.4, 0.95, cx, 0.475, fz, Math.PI);
    plane(mat.glass, 7.4, 1.85, cx, 1.875, fz, Math.PI);
    box(mat.wood, 7.4, 0.05, 0.28, cx, 0.95, fz - 0.1);
    for (let i = 0; i <= 4; i++) box(mat.bronze, 0.1, 1.9, 0.12, sx * (1.6 + i * 1.85), 0.95, fz);
    box(mat.bronze, 7.4, 0.1, 0.1, cx, 2.8, fz);
    box(mat.extWall, 7.4, 0.95, 0.25, cx, 0, fz + 0.14);
    // door jamb posts
    box(mat.bronze, 0.14, 2.6, 0.22, sx * 1.62, 0, fz);
    // open door leaves swung outward against the facade
    const hingeX = sx * 1.6;
    box(mat.bronze, 0.06, 2.5, 1.55, hingeX + sx * 0.08, 0.02, fz + 0.15 + 0.78);
    box(mat.glass, 0.02, 2.2, 1.35, hingeX + sx * 0.08, 0.17, fz + 0.15 + 0.78);
    box(mat.chrome, 0.05, 0.05, 1.2, hingeX + sx * 0.16, 1.0, fz + 0.15 + 0.78);
  }
  const wpF = mat.wallpaper.clone(); wpF.map = wallpaperTex.clone(); wpF.map.repeat.set(9, 0.5); wpF.map.needsUpdate = true;
  plane(wpF, 18, 1.8, 0, 3.7, fz, Math.PI);
  box(mat.bronze, 3.3, 0.18, 0.22, 0, 2.6, fz);
  box(mat.extWall, 18.5, 1.15, 0.25, 0, 2.85, fz + 0.14);
  box(mat.extWall, 18.5, 4.0, 0.25, 0, 0, -8.14);
  // door mat
  box(mat.black, 3, 0.012, 1.4, 0, 0, 7.2);

  // --- wainscot chair rail on front wall interior ---
  box(mat.woodDark, 7.4, 0.08, 0.04, -5.3, 0.95, fz - 0.03);
  box(mat.woodDark, 7.4, 0.08, 0.04, 5.3, 0.95, fz - 0.03);

  // =========================================================
  // SERVICE COUNTER (front z=-3.2, back z=-4.2, x -7..7, h 1)
  // =========================================================
  slab(mat.counterFront, 14, 0.92, 0.02, 0, 0.46, -3.19);
  box(mat.woodDark, 14, 0.92, 0.98, 0, 0, -3.7);
  box(mat.laminate, 14.15, 0.06, 1.08, 0, 0.94, -3.7);
  box(mat.chrome, 14.15, 0.03, 0.03, 0, 0.955, -3.155);
  box(mat.black, 14, 0.08, 0.04, 0, 0, -3.15); // kick plate
  // counter end caps
  for (const sx of [-1, 1]) box(mat.red, 0.06, 0.92, 1.0, sx * 7.0, 0, -3.7);
  solid(-7.08, 7.08, -4.26, -3.14);
  const frontSign=tex(1024,192,(g,w,h)=>{
    g.fillStyle='#be1f15';g.fillRect(0,0,w,h);
    g.strokeStyle='#ffcb05';g.lineWidth=7;g.strokeRect(6,6,w-12,h-12);
    emblem(g,119,136,76);
    text(g,BRAND,584,100,119,'white',SANS);
  });
  plane(new THREE.MeshBasicMaterial({map:frontSign}),3.4,.64,0,.46,-3.155);

  // registers at x -4, 0, 4
  const keyTex = tex(128, 96, (g, w, h) => {
    g.fillStyle = '#d8d0bc'; g.fillRect(0, 0, w, h);
    const cols = ['#d62300', '#ffc61a', '#5f9e3a', '#2f6fbf', '#f2f2f2'];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) { g.fillStyle = cols[(r * 3 + c) % 5]; rrect(g, 6 + c * 15, 6 + r * 17, 12, 13, 2); g.fill(); }
  });
  const screenTex = tex(128, 64, (g, w, h) => {
    g.fillStyle = '#071a0c'; g.fillRect(0, 0, w, h); g.font = '13px monospace'; g.fillStyle = '#4dff7a'; g.textAlign = 'left';
    ['BIG MAC MEAL 3.49', 'L FRY UPG      .39', 'TOTAL        3.88'].forEach((s, i) => g.fillText(s, 6, 18 + i * 17));
  });
  const poleTex = tex(128, 32, (g, w, h) => { g.fillStyle = '#041008'; g.fillRect(0, 0, w, h); g.font = 'bold 20px monospace'; g.fillStyle = '#39e6ff'; g.textAlign = 'center'; g.fillText('$ 3.88', w / 2, 23); });
  const keyMat = M({ map: keyTex, roughness: 0.5 }), scrMat = new THREE.MeshBasicMaterial({ map: screenTex }), poleMat = new THREE.MeshBasicMaterial({ map: poleTex });
  for (const rx of [-4, 0, 4]) {
    const y0 = 0.97, z = -3.75;
    box(mat.beige, 0.5, 0.1, 0.46, rx, y0, z);         // cash drawer
    box(mat.black, 0.46, 0.012, 0.02, rx, y0 + 0.04, z + 0.23);
    box(mat.beige, 0.44, 0.08, 0.32, rx, y0 + 0.1, z - 0.02, 0, -0.18);
    plane(keyMat, 0.4, 0.28, rx, y0 + 0.19, z - 0.02, Math.PI, -Math.PI / 2 + 0.18).rotation.set(-Math.PI / 2 - 0.18, 0, 0); // wait: faces up, employee side
    box(mat.beige, 0.34, 0.22, 0.06, rx, y0 + 0.18, z - 0.24, 0, 0.35);
    plane(scrMat, 0.28, 0.14, rx, y0 + 0.3, z - 0.29, Math.PI, 0).rotation.set(0.35, Math.PI, 0, 'YXZ');
    // customer pole display
    cyl(mat.black, 0.018, 0.32, rx + 0.2, y0, z + 0.12);
    box(mat.black, 0.24, 0.07, 0.05, rx + 0.2, y0 + 0.32, z + 0.12);
    const display=rx===0?new THREE.MeshBasicMaterial({map:tex(128,32,()=>{})}):poleMat;
    if(rx===0){
      scene.userData.register=amount=>{
        const g=display.map.image.getContext('2d');
        g.fillStyle='#041008';g.fillRect(0,0,128,32);
        g.fillStyle='#39e6ff';g.font='bold 22px monospace';g.textAlign='center';
        g.fillText(amount,64,24);display.map.needsUpdate=true;
      };
      scene.userData.register('WELCOME');
    }
    plane(display, 0.21, 0.055, rx + 0.2, y0 + 0.355, z + 0.146, 0);
    // register number placard hanging over counter
    const n = { '-4': 1, '0': 2, '4': 3 }[rx];
    const nt = tex(64, 64, (g) => { g.fillStyle = '#ffc61a'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); text(g, String(n), 32, 35, 40, '#d62300', SERIF); });
    const nm = new THREE.MeshBasicMaterial({ map: nt, transparent: true });
    plane(nm, 0.3, 0.3, rx, 2.25, -3.45, 0);
    box(mat.chrome, 0.01, 0.0 + 0.1, 0.01, rx, 2.4, -3.45);
  }
  // pickup area x 2 stays clear: a small "PICK UP HERE" sign above it
  {
    const pt = tex(256, 64, (g, w, h) => { g.fillStyle = '#d62300'; rrect(g, 0, 0, w, h, 14); g.fill(); text(g, 'PICK UP HERE', w / 2, h / 2 + 2, 30, '#fff', SANS); });
    plane(new THREE.MeshBasicMaterial({ map: pt, transparent: true }), 0.9, 0.22, 2, 2.15, -3.45);
  }
  // tray rails / straw + napkin dispensers at counter ends (not at pickup)
  for (const sx of [-1, 1]) {
    box(mat.chrome, 0.3, 0.32, 0.2, sx * 6.4, 0.97, -3.45);
    box(mat.chrome, 0.12, 0.25, 0.12, sx * 6.0, 0.97, -3.45);
  }
  // queue rails in front of registers
  for (const rx of [-4, 0, 4]) for (const off of [-0.65, 0.65]) {
    cyl(mat.chrome, 0.025, 0.95, rx + off, 0, -2.2);
    cyl(mat.chrome, 0.06, 0.02, rx + off, 0, -2.2);
  }
  for (const rx of [-4, 0, 4]) for (const off of [-0.65, 0.65]) box(mat.chrome, 0.035, 0.035, 0.95, rx + off, 0.92, -2.68);
  // (rails are thin; leave them non-solid so the queue stays walkable)

  // =========================================================
  // MENU BOARDS (hung above counter back edge)
  // =========================================================
  const boardY = 2.95, boardZ = -4.45;
  ['a', 'b', 'c'].forEach((k, i) => {
    const x = (i - 1) * 4.5;
    const mb = new THREE.MeshBasicMaterial({ map: menuBoardTex(k) });
    plane(mb, 4.2, 2.1, x, boardY, boardZ + 0.07);
    box(mat.black, 4.36, 2.24, 0.12, x, boardY - 1.12, boardZ);
    box(mat.yellow, 4.36, 0.05, 0.13, x, boardY + 1.07, boardZ + 0.005);
    cyl(mat.chrome, 0.012, ROOM.h - boardY - 1.12, x - 1.8, boardY + 1.12, boardZ);
    cyl(mat.chrome, 0.012, ROOM.h - boardY - 1.12, x + 1.8, boardY + 1.12, boardZ);
  });
  // backlight glow strip under boards
  box(mat.neonY, 13.6, 0.03, 0.03, 0, boardY - 1.16, boardZ + 0.07);

  // =========================================================
  // KITCHEN EQUIPMENT (rear wall, z -8..-6.5)
  // =========================================================
  const kz = -7.3;
  // soda fountain + ice bin on rear counter (x -8.6..-6.2)
  box(mat.steel, 2.4, 0.9, 1.0, -7.4, 0, kz);
  box(mat.red, 1.6, 0.75, 0.5, -7.4, 0.9, kz - 0.2);
  for (let i = 0; i < 6; i++) { box(mat.yellow, 0.16, 0.08, 0.04, -8.0 + i * 0.24, 1.42, kz + 0.06); cyl(mat.chrome, 0.02, 0.1, -8.0 + i * 0.24, 1.15, kz + 0.1); }
  for (let i = 0; i < 4; i++) cyl(mat.beige, 0.05, 0.4 + i * 0.03, -6.5, 0.9 + i * 0.0, kz - 0.3 + i * 0.13);
  // fryer bank (4 vats) x -5.8..-3.2
  for (let i = 0; i < 4; i++) {
    const x = -5.5 + i * 0.62;
    box(mat.steel, 0.58, 0.88, 0.95, x, 0, kz);
    box(mat.oil, 0.42, 0.02, 0.5, x, 0.89, kz + 0.05);
    box(mat.chrome, 0.2, 0.1, 0.32, x - 0.1, 1.0, kz + 0.1);
    box(mat.chrome, 0.2, 0.1, 0.32, x + 0.1, 1.0, kz + 0.1);
    box(mat.black, 0.03, 0.03, 0.35, x - 0.1, 1.06, kz + 0.4);
    box(mat.black, 0.03, 0.03, 0.35, x + 0.1, 1.06, kz + 0.4);
    box(mat.black, 0.3, 0.12, 0.02, x, 0.7, kz + 0.48);
  }
  // fry dump station with heat lamp
  box(mat.steel, 0.9, 0.9, 0.95, -2.8, 0, kz);
  box(mat.yellow, 0.7, 0.05, 0.6, -2.8, 0.9, kz);
  box(mat.steel, 0.9, 0.12, 0.6, -2.8, 1.7, kz);
  box(mat.neonR, 0.8, 0.02, 0.5, -2.8, 1.69, kz);
  for (const s of [-1, 1]) cyl(mat.chrome, 0.015, 0.75, -2.8 + s * 0.4, 0.95, kz - 0.25);
  // flat-top grill x -2.2..0.2
  box(mat.steel, 2.3, 0.86, 1.0, -1.0, 0, kz);
  box(mat.black, 2.2, 0.06, 0.85, -1.0, 0.86, kz);
  box(mat.steel, 2.3, 0.18, 0.05, -1.0, 0.92, kz - 0.42);
  for (let i = 0; i < 5; i++) cyl(mat.black, 0.03, 0.03, -1.8 + i * 0.4, 0.6, kz + 0.52, Math.PI / 2);
  // exhaust hood over fryers + grill (behind counter, z<-6.3 and well outside train loop)
  box(mat.steel, 6.6, 0.75, 1.3, -3.4, 2.4, -7.35, 0, 0.0);
  box(mat.steel, 6.6, 1.5, 0.9, -3.4, 3.1, -7.55);
  box(mat.black, 6.4, 0.02, 1.1, -3.4, 2.39, -7.35);
  // toaster + bun rack
  box(mat.steel, 0.7, 0.9, 0.95, 0.8, 0, kz);
  box(mat.chrome, 0.5, 0.5, 0.45, 0.8, 0.9, kz - 0.1);
  for (let i = 0; i < 6; i++) box(mat.chrome, 0.6, 0.02, 0.6, 1.6, 0.15 + i * 0.3, -7.6);
  for (let i = 0; i < 5; i++) box(M({ color: 0xd99a4a }), 0.5, 0.08, 0.5, 1.6, 0.47 + i * 0.3, -7.6);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(mat.chrome, 0.03, 1.9, 0.03, 1.6 + s * 0.3, 0, -7.6 + t * 0.3);
  // prep table with heated bin (UHC style) and dressing station
  box(mat.steel, 2.0, 0.9, 1.0, 3.2, 0, kz);
  box(mat.steel, 1.6, 0.6, 0.5, 3.2, 0.95, kz - 0.2);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) box(mat.black, 0.3, 0.12, 0.02, 2.65 + c * 0.37, 1.0 + r * 0.18, kz + 0.06);
  for (let i = 0; i < 6; i++) box([mat.plant, mat.red, mat.yellow, mat.beige, mat.plant, mat.red][i], 0.22, 0.05, 0.2, 2.45 + i * 0.3, 0.9, kz + 0.33);
  // shake / soft-serve machine
  box(mat.steel, 0.9, 1.75, 0.9, 5.0, 0, kz);
  box(mat.chrome, 0.7, 0.35, 0.1, 5.0, 1.0, kz + 0.45);
  for (const s of [-1, 0, 1]) cyl(mat.black, 0.04, 0.12, 5.0 + s * 0.22, 0.85, kz + 0.5);
  box(mat.red, 0.9, 0.12, 0.92, 5.0, 1.75, kz);
  // three-compartment sink
  box(mat.steel, 1.8, 0.9, 0.9, 6.6, 0, kz);
  box(mat.chrome, 1.7, 0.03, 0.7, 6.6, 0.9, kz);
  for (const s of [-1, 0, 1]) { cyl(mat.chrome, 0.015, 0.35, 6.6 + s * 0.55, 0.92, kz - 0.38); box(mat.chrome, 0.02, 0.02, 0.18, 6.6 + s * 0.55, 1.25, kz - 0.29); }
  // reach-in fridge
  box(mat.steel, 1.1, 2.1, 0.9, 8.25, 0, kz + 0.05);
  box(mat.black, 0.03, 0.5, 0.03, 7.8, 1.0, kz + 0.52);
  box(mat.black, 1.0, 0.02, 0.01, 8.25, 1.05, kz + 0.51);
  // shelf with supplies above prep
  box(mat.steel, 4.0, 0.03, 0.4, 4.6, 2.0, -7.8);
  for (let i = 0; i < 12; i++) box(i % 3 ? mat.beige : mat.red, 0.22, 0.25 + (i % 2) * 0.1, 0.25, 2.8 + i * 0.32, 2.03, -7.8);
  // employee: order screen/ticket rail
  box(mat.chrome, 5.5, 0.04, 0.06, 0, 1.6, -6.6);
  for (let i = 0; i < 8; i++) box(M({ color: 0xfaf6e8 }), 0.09, 0.18, 0.005, -2.4 + i * 0.66, 1.42, -6.57);
  // back of counter: under-counter shelving facing kitchen
  box(mat.steel, 14, 0.03, 0.05, 0, 0.45, -4.23);
  // kitchen floor mats
  box(M({ color: 0x2a2624, roughness: 1 }), 6, 0.015, 0.7, -3, 0, -6.15);

  // =========================================================
  // BOOTHS — EXACTLY six tables at x ±5, z -1, 2, 5
  // =========================================================
  const napTex = tex(64, 64, (g) => { g.fillStyle = '#c0c4c8'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(10, 8, 44, 48); });
  const napMat = M({ map: napTex, metalness: 0.5, roughness: 0.35 });
  for (const tx of [-5, 5]) for (const tz of [-1, 2, 5]) {
    // tabletop 2.1 x .86, surface at y .76
    box(mat.laminate, 2.1, 0.04, 0.86, tx, 0.72, tz);
    box(mat.chrome, 2.12, 0.025, 0.88, tx, 0.705, tz);
    cyl(mat.black, 0.05, 0.69, tx, 0.02, tz);
    box(mat.black, 0.7, 0.02, 0.5, tx, 0, tz);
    // napkin dispenser + condiments (not food)
    box(napMat, 0.12, 0.14, 0.1, tx + 0.75 * Math.sign(tx), 0.76, tz);
    cyl(mat.red, 0.025, 0.16, tx + 0.93 * Math.sign(tx), 0.76, tz - 0.05);
    cyl(mat.yellow, 0.025, 0.16, tx + 0.93 * Math.sign(tx), 0.76, tz + 0.05);
    solid(tx - 1.05, tx + 1.05, tz - 0.43, tz + 0.43);
    // benches along x at tz ± .87, facing the table
    for (const sd of [-1, 1]) {
      const bz = tz + sd * 0.87;
      box(mat.woodDark, 2.1, 0.33, 0.48, tx, 0, bz + sd * 0.03);       // base
      box(mat.vinyl, 2.1, 0.12, 0.52, tx, 0.33, bz + sd * 0.01);        // seat (top .45)
      box(mat.vinylY, 2.1, 0.03, 0.03, tx, 0.43, bz - sd * 0.255);      // piping
      box(mat.vinyl, 2.1, 0.68, 0.14, tx, 0.45, bz + sd * 0.26, 0, sd * 0.1); // back cushion
      box(mat.wood, 2.14, 1.22, 0.06, tx, 0, bz + sd * 0.36);           // back shell
      box(mat.woodDark, 2.18, 0.06, 0.12, tx, 1.22, bz + sd * 0.36);    // cap rail
      for (const ex of [-1, 1]) box(mat.wood, 0.05, 1.22, 0.66, tx + ex * 1.07, 0, bz + sd * 0.06); // end panels
      solid(tx - 1.1, tx + 1.1, bz - sd * 0.26, bz + sd * 0.39);
    }
    // pendant-free: a warm wall-sconce style glow above each booth back via small lamp on cap rail
  }

  // =========================================================
  // DECOR
  // =========================================================
  // trash receptacles flanking entry (wood cabinet with THANK YOU flap)
  const tyTex = tex(128, 64, (g, w, h) => { g.fillStyle = '#c9a47a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8d9b8'; rrect(g, 10, 8, w - 20, h - 16, 6); g.fill(); text(g, 'THANK YOU', w / 2, h / 2 + 2, 20, '#7a3a12', SERIF); });
  const tyMat = M({ map: tyTex });
  for (const sx of [-1, 1]) {
    const x = sx * 3.0, z = 7.45;
    box(mat.wood, 0.75, 1.05, 0.6, x, 0, z);
    box(mat.woodDark, 0.85, 0.05, 0.7, x, 1.05, z);
    plane(tyMat, 0.5, 0.25, x, 0.8, z - 0.305, Math.PI);
    box(mat.chrome, 0.6, 0.04, 0.4, x, 1.1, z); // tray stack spot (empty)
    solid(x - 0.43, x + 0.43, z - 0.36, z + 0.36);
  }
  // condiment / straw station near counter end
  for (const sx of [-1, 1]) {
    const x = sx * 8.3, z = -2.9;
    box(mat.wood, 1.0, 0.95, 0.6, x, 0, z, Math.PI / 2);
    box(mat.laminate, 1.05, 0.04, 0.65, x, 0.95, z, Math.PI / 2);
    for (let i = 0; i < 3; i++) box(mat.chrome, 0.18, 0.3, 0.16, x, 0.99, z - 0.3 + i * 0.3);
    solid(x - 0.33, x + 0.33, z - 0.53, z + 0.53);
  }
  // potted plants (fake ficus) in corners by windows
  for (const [x, z] of [[-8.4, 7.3], [8.4, 7.3], [-8.4, 0.5], [8.4, 3.5]]) {
    cyl(mat.terracotta, 0.26, 0.5, x, 0, z);
    cyl(mat.trunk, 0.03, 1.2, x, 0.5, z);
    for (let i = 0; i < 7; i++) add('sph', i % 2 ? mat.plant : mat.plantDark, 0.55, 0.45, 0.55, x + Math.cos(i * 2.4) * 0.22, 1.25 + (i % 3) * 0.22, z + Math.sin(i * 2.4) * 0.22);
    solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3);
  }
  // retro posters on the solid dining wall strips (z ≈ -3.4) and front wall above windows is avoided (train)
  const posterDefs = [
    ['TRY OUR', 'BIG', 'MAC', '#d62300', '#ffc61a', (g) => drawBurger(g, 128, 250, 1.6, 2)],
    ['HOT &', 'GOLDEN', 'FRIES', '#ffc61a', '#d62300', (g) => drawFries(g, 128, 250, 1.6)],
  ];
  posterDefs.forEach(([a, b, c, bg, fg, ic], i) => {
    const pt = tex(256, 384, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.15)'; for (let k = 0; k < 14; k++) { g.beginPath(); g.moveTo(w / 2, 250); g.arc(w / 2, 250, 400, k * 0.45, k * 0.45 + 0.2); g.fill(); }
      text(g, a, w / 2, 40, 30, fg, SANS, 'center', '#3a1a08');
      text(g, b, w / 2, 90, 48, '#fff', SERIF, 'center', '#3a1a08');
      text(g, c, w / 2, 140, 48, '#fff', SERIF, 'center', '#3a1a08');
      ic(g);
      text(g, '1996 · LIMITED TIME', w / 2, 360, 18, fg, SANS);
      noise(g, w, h, 1500, 0.08);
    });
    const sx = i ? 1 : -1;
    const pm = M({ map: pt, roughness: 0.5 });
    plane(pm, 0.8, 1.2, sx * 8.97, 1.85, -3.4, -sx * Math.PI / 2);
    box(mat.woodDark, 0.03, 1.3, 0.9, sx * 8.985, 1.2, -3.4);
  });
  // wall clock on back wall over fridge area (visible over counter)
  {
    const ct = tex(128, 128, (g, w) => {
      g.fillStyle = '#fffbea'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
      g.strokeStyle = '#d62300'; g.lineWidth = 8; g.stroke();
      g.fillStyle = '#222'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.fillRect(64 + Math.cos(a) * 46 - 2, 64 + Math.sin(a) * 46 - 2, 4, 4); }
      g.strokeStyle = '#222'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 26 * Math.cos(-2.1), 64 + 26 * Math.sin(-2.1)); g.stroke();
      g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 40 * Math.cos(-0.6), 64 + 40 * Math.sin(-0.6)); g.stroke();
      emblem(g, 64, 92, 8);
    });
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.35, 32), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.4 }));
    c.position.set(7.0, 3.6, -7.95); root.add(c);
  }
  // "Employees Only" sign + door outline in kitchen side wall
  {
    const et = tex(256, 64, (g, w, h) => { g.fillStyle = '#1f3f8f'; g.fillRect(0, 0, w, h); text(g, 'EMPLOYEES ONLY', w / 2, h / 2 + 2, 26, '#fff', SANS); });
    box(mat.woodDark, 0.05, 2.2, 1.0, 8.96, 0, -5.4);
    plane(M({ map: et }), 0.9, 0.22, 8.92, 2.4, -5.4, -Math.PI / 2);
  }
  // high-chair corner & wet floor sign near trash (charming clutter)
  {
    const wt = tex(128, 128, (g, w, h) => { g.fillStyle = '#ffd21a'; g.fillRect(0, 0, w, h); text(g, 'CAUTION', w / 2, 30, 22, '#111', SANS); text(g, 'WET', w / 2, 70, 30, '#111', SANS); text(g, 'FLOOR', w / 2, 102, 22, '#111', SANS); });
    const wm = M({ map: wt, side: THREE.DoubleSide });
    const sg = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.62), wm); a.position.set(0, 0.3, 0.09); a.rotation.x = -0.28; sg.add(a);
    const b = a.clone(); b.position.z = -0.09; b.rotation.x = 0.28; sg.add(b);
    sg.position.set(-7.6, 0, 6.6); sg.rotation.y = 0.5; root.add(sg);
  }
  // baseboards
  box(mat.woodDark, 18, 0.12, 0.03, 0, 0, -3.13);
  for (const sx of [-1, 1]) box(mat.woodDark, 0.03, 0.12, 12, sx * 8.97, 0, 2.0);

  // =========================================================
  // EXTERIOR: storefront, mansard roof, signage, lot, suburb
  // =========================================================
  // mansard roof band around the building
  const mans = (w, x, z, ry) => {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.9), M({ map: shingleTex, roughness: 0.9, side: THREE.DoubleSide }));
    g.position.set(x, 4.35, z); g.rotation.set(0, ry, 0, 'YXZ'); g.rotateX(-0.42); root.add(g);
  };
  mans(19.4, 0, 8.65, 0); mans(19.4, 0, -8.65, Math.PI); mans(17.4, 9.65, 0, Math.PI / 2); mans(17.4, -9.65, 0, -Math.PI / 2);
  box(mat.roofTop, 18.6, 0.2, 16.6, 0, 5.1, 0);
  box(mat.red, 19.8, 0.22, 0.2, 0, 3.4, 8.95);
  for (const sx of [-1, 1]) box(mat.red, 0.2, 0.22, 17.8, sx * 9.9, 3.4, 0);
  // facade sign on mansard above door
  {
    const ft = tex(1024, 192, (g, w, h) => {
      g.fillStyle = '#d62300'; rrect(g, 0, 0, w, h, 24); g.fill();
      g.strokeStyle = '#ffc61a'; g.lineWidth = 10; rrect(g, 8, 8, w - 16, h - 16, 18); g.stroke();
      emblem(g, 130, 120, 70);
      text(g, BRAND, 581, 88, 102, '#ffffff', SERIF, 'center', '#6b1200');
      text(g, BRAND_SUB, 581, 152, 30, '#fff', SANS);
    });
    const fm = new THREE.MeshBasicMaterial({ map: ft, transparent: true });
    plane(fm, 6.4, 1.2, 0, 4.15, 9.25);
  }
  // entry canopy
  box(mat.red, 4.4, 0.2, 1.6, 0, 2.95, 8.9);
  box(mat.yellow, 4.45, 0.06, 1.65, 0, 2.93, 8.9);
  for (const sx of [-1, 1]) cyl(mat.bronze, 0.05, 2.95, sx * 2.1, 0, 9.6);
  // sidewalk + planters along front
  box(mat.concrete, 22, 0.12, 3.2, 0, -0.1, 9.6);
  for (const sx of [-1, 1]) for (const x of [4, 7]) {
    box(mat.brick, 1.8, 0.45, 0.7, sx * x, 0, 10.6);
    for (let i = 0; i < 3; i++) add('sph', i % 2 ? mat.plant : mat.plantDark, 0.6, 0.45, 0.5, sx * x - 0.55 + i * 0.55, 0.35, 10.6);
  }
  // ground, lot, road
  plane(M({ map: grassTex, roughness: 1 }), 300, 300, 0, -0.05, 0, 0, -Math.PI / 2);
  plane(M({ map: asphaltTex, roughness: 0.95 }), 44, 22, 0, -0.03, 22.2, 0, -Math.PI / 2);
  plane(M({ map: roadTex, roughness: 0.9 }), 300, 9, 0, -0.025, 38, 0, -Math.PI / 2);
  plane(M({ map: roadTex.clone(), roughness: 0.9 }), 300, 9, 26, -0.02, 0, Math.PI / 2, -Math.PI / 2);
  // parking stripes
  for (let i = -9; i <= 9; i++) if (Math.abs(i) > 1) { box(mat.light, 0.1, 0.005, 5, i * 2.6, -0.02, 15.5); box(mat.light, 0.1, 0.005, 5, i * 2.6, -0.02, 25); }
  // parked cars (simple stylized 90s sedans/wagons)
  const carCols = [0x8a1c22, 0x2a4f7a, 0xd8d2c2, 0x2f5a3a, 0x9b8a6a, 0x5a2a5a, 0xb8b8b8];
  const carMats = carCols.map((c) => M({ color: c, metalness: 0.5, roughness: 0.35 }));
  [[-11.7, 15.5], [-6.5, 15.5], [-3.9, 25], [3.9, 15.5], [9.1, 15.5], [14.3, 25], [-14.3, 25]].forEach(([x, z], i) => {
    const m = carMats[i % carMats.length];
    box(m, 1.8, 0.65, 4.5, x, 0.28, z);
    box(m, 1.62, 0.5, 2.4, x, 0.93, z - 0.2);
    box(mat.glass, 1.64, 0.42, 2.2, x, 0.95, z - 0.2);
    for (const a of [-1, 1]) for (const b of [-1, 1]) cyl(mat.black, 0.32, 0.22, x + a * 0.85, 0.32, z + b * 1.4, 0, Math.PI / 2);
    box(mat.chrome, 1.82, 0.12, 0.08, x, 0.35, z + 2.25);
  });
  // tall pole sign by the road
  {
    cyl(M({ color: 0x9a9a9a, metalness: 0.6, roughness: 0.4 }), 0.22, 9, 15, 0, 31);
    const st = tex(512, 512, (g, w, h) => {
      g.fillStyle = '#d62300'; rrect(g, 0, 0, w, h, 40); g.fill();
      g.strokeStyle = '#ffc61a'; g.lineWidth = 14; rrect(g, 10, 10, w - 20, h - 20, 32); g.stroke();
      emblem(g, w / 2, 250, 140);
      text(g, BRAND, w / 2, 340, 66, '#ffe27a', SERIF, 'center', '#6b1200');
      text(g, 'DRIVE THRU', w / 2, 412, 40, '#ffe27a', SERIF, 'center', '#6b1200');
      text(g, 'OPEN 6AM–11PM', w / 2, 470, 28, '#fff', SANS);
    });
    const sm = new THREE.MeshBasicMaterial({ map: st });
    const sb = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.6, 0.5), [mat.red, mat.red, mat.red, mat.red, sm, sm]);
    sb.position.set(15, 10.4, 31); sb.rotation.y = -0.5; root.add(sb);
    const rt = tex(512, 128, (g, w, h) => { g.fillStyle = '#fffbe8'; g.fillRect(0, 0, w, h); text(g, 'NOW SERVING', w / 2, 36, 34, '#d62300', SANS); text(g, 'BREAKFAST', w / 2, 90, 38, '#222', SERIF); });
    const rm = new THREE.MeshBasicMaterial({ map: rt });
    const rb = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.3), [mat.black, mat.black, mat.black, mat.black, rm, rm]);
    rb.position.set(15, 8.0, 31); rb.rotation.y = -0.5; root.add(rb);
  }
  // light poles in lot
  for (const [x, z] of [[-12, 20], [12, 20], [0, 30]]) {
    cyl(mat.bronze, 0.08, 6, x, 0, z);
    box(mat.bronze, 0.8, 0.18, 0.4, x, 6, z);
    box(mat.light, 0.7, 0.02, 0.3, x, 5.99, z);
  }
  // suburban houses across the road and to the sides
  const sidingCols = [0xe8dcc0, 0xc8d6dc, 0xf0e4b0, 0xd8c4b0, 0xb8c8a8, 0xe0e0e0];
  const sidingM = sidingCols.map((c) => M({ color: c, roughness: 0.9 }));
  const roofM = [M({ color: 0x4a3a32, roughness: 1 }), M({ color: 0x3a3e44, roughness: 1 }), M({ color: 0x6a4030, roughness: 1 })];
  const houses = [];
  const doorM = M({ color: 0x5a3a28 }), chimM = M({ color: 0x8a4a3a }), winM = M({ color: 0xf6e2a8, emissive: 0x6a5020, roughness: 0.2 });
  for (let i = -5; i <= 5; i++) houses.push([i * 15 + 3, 52, Math.PI]);
  for (let i = 0; i < 4; i++) { houses.push([-38, -10 + i * 16, Math.PI / 2]); houses.push([44, -12 + i * 16, -Math.PI / 2]); }
  for (let i = -3; i <= 3; i++) houses.push([i * 16, -34, 0]);
  houses.forEach(([x, z, ry], i) => {
    const w = 9 + (i % 3), d = 7, h = 3 + (i % 2) * 2.6;
    box(sidingM[i % sidingM.length], w, h, d, x, 0, z, ry);
    // gable roof via rotated boxes
    const rm = roofM[i % roofM.length];
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const sd of [-1, 1]) {
      const ox = s * sd * d * 0.25, oz = c * sd * d * 0.25;
      box(rm, w + 0.6, 0.18, d * 0.6, x + ox, h + 0.9, z + oz, ry, sd * 0.55, 0);
    }
    box(doorM, 1.0, 2.1, 0.1, x + s * (d / 2 + 0.05), 0, z + c * (d / 2 + 0.05), ry);
    for (const o of [-2.6, 2.6]) box(winM, 1.1, 1.0, 0.1, x + s * (d / 2 + 0.06) + c * o, 1.1, z + c * (d / 2 + 0.06) - s * o, ry);
    if (i % 2) box(chimM, 0.7, 1.8, 0.7, x + c * w * 0.3, h, z - s * w * 0.3);
  });
  // trees (instanced): round deciduous + a few pines
  for (let i = 0; i < 60; i++) {
    const a = i * 2.399, r = 30 + (i * 37 % 60);
    let x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 24 && z > 8 && z < 44) continue; // keep lot/road clear
    if (Math.abs(z - 38) < 6) continue;
    const s = 0.8 + (i % 5) * 0.15;
    cyl(mat.trunk, 0.2 * s, 2.4 * s, x, 0, z);
    if (i % 4 === 0) add('cone', mat.plantDark, 3 * s, 6 * s, 3 * s, x, 1.5 * s, z);
    else { add('sph', i % 2 ? mat.plant : mat.plantDark, 4 * s, 3.6 * s, 4 * s, x, 2.0 * s, z); add('sph', mat.plant, 3 * s, 2.6 * s, 3 * s, x + 0.8, 3.4 * s, z - 0.5); }
  }
  // fences along back
  for (let x = -40; x <= 40; x += 2.5) box(M({ color: 0xe8e2d4 }), 0.08, 1.1, 0.08, x, 0, -22);
  box(M({ color: 0xe8e2d4 }), 80, 0.08, 0.05, 0, 0.9, -22);
  box(M({ color: 0xe8e2d4 }), 80, 0.08, 0.05, 0, 0.5, -22);

  // sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(135, 24, 12), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.renderOrder = -10; root.add(sky);
  // soft clouds
  const cloudTex = tex(128, 64, (g, w, h) => { const gr = g.createRadialGradient(64, 36, 4, 64, 36, 60); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false });
  for (let i = 0; i < 10; i++) {
    const a = i * 0.7 + 0.3, r = 110;
    const c = plane(cloudMat, 50, 18, Math.cos(a) * r, 30 + (i % 3) * 9, Math.sin(a) * r, 0);
    c.lookAt(0, c.position.y, 0);
  }

  flush();

  // =========================================================
  // LIGHTING (warm interior, late-afternoon sun outside)
  // =========================================================
  const hemi = new THREE.HemisphereLight(0xfff0d6, 0x6a4a32, 0.9); root.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b0, 1.6); sun.position.set(-30, 40, 45); sun.target.position.set(0, 0, 0); root.add(sun, sun.target);
  const warm = [[-5, 3.6, 2], [5, 3.6, 2], [0, 3.6, 4.5], [0, 3.6, -1.5]];
  warm.forEach(([x, y, z]) => { const l = new THREE.PointLight(0xffc98a, 10, 13, 1.6); l.position.set(x, y, z); root.add(l); });
  const kit = new THREE.PointLight(0xfff4e0, 8, 11, 1.6); kit.position.set(0, 3.6, -5.8); root.add(kit);
  const menuGlow = new THREE.PointLight(0xffd59a, 3, 6, 1.8); menuGlow.position.set(0, 2.6, -3.6); root.add(menuGlow);

  if (!scene.background) scene.background = new THREE.Color(0x9fc3e8);
  return colliders;
}

