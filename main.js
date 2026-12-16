import * as T from "./vendor/three.module.min.js";
import { restaurant } from "./restaurant.js";
import { people } from "./people.js";
import { railway } from "./railway.js";

const $ = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(68, 1, 0.025, 145);
scene.background = new T.Color(0x94cce8);
const canvas = $("world"),
  renderer = new T.WebGLRenderer({ canvas, antialias: true });
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 79 : 68;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight, false);
}
resize();
addEventListener("resize", resize);
const solids = restaurant(scene),
  train = railway(scene),
  crowd = people(scene);
for (const x of [-7, -4, 4, 7]) solids.push([x - 0.9, x + 0.9, 10.25, 10.95]);
for (const x of [-6.5, 3.9, 9.1])
  solids.push([x - 0.94, x + 0.94, 13.25, 17.75]);
const pos = new T.Vector3(),
  keys = new Set();
let yaw = 0,
  pitch = 0,
  following = false,
  mode = "",
  timer,
  drag = null,
  jx = 0,
  jy = 0;
function view(x, y, z, a = 0, b = 0) {
  following = false;
  pos.set(x, y, z);
  yaw = a;
  pitch = b;
}
view(0, 1.62, 5.9, 0, 0.075);
function notify(message, seconds = 3) {
  clearTimeout(timer);
  $("notice").textContent = message;
  $("notice").hidden = false;
  timer = setTimeout(() => ($("notice").hidden = true), seconds * 1000);
}
$("notice").hidden = true;
function canWalk(x, z) {
  if (
    Math.abs(x) > 8.65 ||
    z > 20 ||
    z < -2.91 ||
    (Math.abs(z - 8) < 0.37 && Math.abs(x) > 1.28)
  )
    return false;
  return !solids.some(
    ([a, b, c, d]) =>
      x > a - 0.21 && x < b + 0.21 && z > c - 0.21 && z < d + 0.21,
  );
}
function move(dt) {
  const key = (k) => Number(keys.has(k));
  let dx = key("d") - key("a") + jx,
    dz = key("s") - key("w") + jy;
  if (dx || dz || keys.size) {
    following = false;
    yaw += (key("arrowleft") - key("arrowright")) * dt * 1.8;
    pitch = T.MathUtils.clamp(
      pitch + (key("arrowup") - key("arrowdown")) * dt * 1.35,
      -1.4,
      1.45,
    );
  }
  if (!dx && !dz) return;
  const step = (dt * 3) / Math.max(1, Math.hypot(dx, dz));
  const x = pos.x + step * (dx * Math.cos(yaw) + dz * Math.sin(yaw)),
    z = pos.z + step * (dz * Math.cos(yaw) - dx * Math.sin(yaw));
  if (canWalk(x, pos.z)) pos.x = x;
  if (canWalk(pos.x, z)) pos.z = z;
  pos.y = 1.62;
}
function hide() {
  mode = "";
  $("panel").hidden = true;
  canvas.focus();
}
$("close").onclick = hide;
function show(name, title, body) {
  mode = name;
  $("panel").hidden = false;
  $("content").innerHTML = "<h2>" + title + "</h2>" + body;
}
function button(id, title, cls = "") {
  return '<button id="' + id + '" class="' + cls + '">' + title + "</button>";
}
function trainPanel() {
  const s = train.state;
  show(
    "train",
    "Model railway",
    '<div class="row">' +
      ["Steam", "Diesel"]
        .map((k) => button(k, k, k === s.style ? "active" : ""))
        .join("") +
      "</div>" +
      '<div class="row"><span>Paint</span>' +
      ["c62420", "15614d", "245a9a", "e69712"]
        .map(
          (c, i) =>
            '<button aria-label="' +
            ["Red", "Green", "Blue", "Yellow"][i] +
            '" class="swatch ' +
            (s.paint === parseInt(c, 16) ? "active" : "") +
            '" style="background:#' +
            c +
            '" data-color="' +
            c +
            '"></button>',
        )
        .join("") +
      "</div>" +
      '<label class="row" for="speed">Speed <output id="speedText">' +
      s.speed.toFixed(1) +
      ' m/s</output></label><input id="speed" type="range" min="0" max="4" step=".05" value="' +
      s.speed +
      '">' +
      '<div class="row"><span>Cars</span>' +
      button("less", "−") +
      s.cars +
      button("more", "+") +
      "</div>" +
      '<div class="row">' +
      button("pause", s.speed ? "Stop" : "Start") +
      button("reverse", "Reverse", s.reverse ? "active" : "") +
      "</div>" +
      button(
        "follow",
        following ? "Back to walking" : "Follow the train",
        "primary wide",
      ) +
      button("whistle", "Blow whistle", "wide") +
      button("sound", railSound ? "Rail sounds on" : "Rail sounds off", "wide"),
  );
  for (const k of ["Steam", "Diesel"])
    $(k).onclick = () => change({ style: k });
  document
    .querySelectorAll("[data-color]")
    .forEach(
      (b) =>
        (b.onclick = () => change({ paint: parseInt(b.dataset.color, 16) })),
    );
  $("speed").oninput = (e) => {
    s.speed = +e.target.value;
    $("speedText").textContent = s.speed.toFixed(1) + " m/s";
    $("pause").textContent = s.speed ? "Stop" : "Start";
  };
  $("less").disabled = s.cars <= 1;
  $("more").disabled = s.cars >= 7;
  $("less").onclick = () => change({ cars: s.cars - 1 });
  $("more").onclick = () => change({ cars: s.cars + 1 });
  $("reverse").onclick = () => change({ reverse: !s.reverse });
  $("pause").onclick = () => change({ speed: s.speed ? 0 : 1.55 });
  $("follow").onclick = () => {
    following = !following;
    hide();
  };
  $("whistle").onclick = () => tone([440, 554, 659], 0.85);
  $("sound").onclick = () => {
    audio ??= new AudioContext();
    audio.resume();
    railSound = !railSound;
    $("sound").textContent = railSound ? "Rail sounds on" : "Rail sounds off";
  };
  function change(values) {
    train.change(values);
    trainPanel();
  }
}
let audio,
  railSound = false,
  travel = 0;
function clatter(dt) {
  travel += train.state.speed * dt;
  if (travel < 0.58) return;
  travel %= 0.58;
  const relative = train.cars[0].position.clone().sub(camera.position);
  const level = 0.12 / Math.max(1, relative.length() * 0.56);
  relative.applyQuaternion(camera.quaternion.clone().invert()).normalize();
  for (const delay of [0, 0.064]) {
    const t = audio.currentTime + delay;
    const hit = audio.createOscillator(),
      gain = audio.createGain(),
      pan = audio.createStereoPanner();
    hit.type = "triangle";
    hit.frequency.setValueAtTime(delay ? 420 : 530, t);
    hit.frequency.exponentialRampToValueAtTime(110, t + 0.05);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    pan.pan.value = relative.x;
    hit.connect(gain).connect(pan).connect(audio.destination);
    hit.start(t);
    hit.stop(t + 0.08);
  }
}
function tone(notes, duration) {
  audio ??= new AudioContext();
  audio.resume();
  for (const n of notes) {
    const osc = audio.createOscillator(),
      volume = audio.createGain(),
      now = audio.currentTime;
    osc.frequency.setValueAtTime(n * 0.92, now);
    osc.frequency.linearRampToValueAtTime(n, now + 0.08);
    volume.gain.setValueAtTime(0.001, now);
    volume.gain.linearRampToValueAtTime(0.065, now + 0.06);
    volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(volume).connect(audio.destination);
    osc.start();
    osc.stop(now + duration);
  }
}
const menu = ["Burger", "Fries", "Cola", "Nuggets"],
  prices = [69, 69, 69, 169],
  qty = [0, 0, 0, 0];
let stage = "menu",
  readyAt = 0,
  ticket = 95;
const money = (n) => "$" + (n / 100).toFixed(2);
function orderPanel() {
  const total = qty.reduce((sum, n, i) => sum + n * prices[i], 0);
  if (stage === "menu") {
    scene.userData.register(total ? money(total) : "WELCOME");
    show(
      "order",
      "Order at the till",
      menu
        .map(
          (item, i) =>
            '<div class="row"><span>' +
            item +
            "<small>" +
            money(prices[i]) +
            "</small></span>" +
            button("minus" + i, "−") +
            qty[i] +
            button("plus" + i, "+") +
            "</div>",
        )
        .join("") +
        '<hr><div class="row">Total <b>' +
        money(total) +
        "</b></div>" +
        button("pay", "Pay &amp; place order", "primary wide") +
        "<p><small>Six items per tray · Simulated payment</small></p>",
    );
    menu.forEach((item, i) => {
      for (const [sign, d] of [
        ["minus", -1],
        ["plus", 1],
      ]) {
        const b = $(sign + i);
        b.disabled = d < 0 ? !qty[i] : qty.reduce((a, b) => a + b, 0) >= 6;
        b.setAttribute("aria-label", (d < 0 ? "Remove " : "Add ") + item);
        b.onclick = () => {
          qty[i] += d;
          orderPanel();
        };
      }
    });
    $("pay").disabled = !total;
    $("pay").onclick = () => {
      ticket++;
      crowd.order(menu.flatMap((item, i) => Array(qty[i]).fill(item)));
      stage = "cooking";
      readyAt = performance.now() + 10000;
      tone([523, 784], 0.36);
      view(1.1, 1.62, -1.37, -0.24, -0.12);
      hide();
      notify("Order #" + ticket + " • Preparing your meal");
    };
  } else {
    const ready = stage === "ready";
    show(
      "order",
      "Ticket #" + ticket,
      "<p>" +
        (ready
          ? "Your tray is ready at the counter."
          : "The kitchen is preparing your food.") +
        "</p><hr>" +
        menu
          .map((item, i) =>
            qty[i]
              ? '<div class="row">' +
                qty[i] +
                " × " +
                item +
                "<b>" +
                money(prices[i] * qty[i]) +
                "</b></div>"
              : "",
          )
          .join("") +
        "<hr><p>Paid " +
        money(total) +
        "</p>" +
        button(
          "pickup",
          ready ? "Collect tray" : "Watch the kitchen",
          "primary wide",
        ),
    );
    $("pickup").onclick = () => {
      if (ready) {
        crowd.collect();
        scene.userData.register("THANK YOU");
        qty.fill(0);
        stage = "menu";
        $("order").querySelector("span").textContent = "Order food";
        notify("Enjoy your meal!");
      } else view(1.1, 1.62, -1.37, -0.24, -0.12);
      hide();
    };
  }
}
function views() {
  const stops = {
    "Dining room": [0, 1.62, 5.9, 0, 0.075],
    "Front counter": [0, 1.62, -1.25, 0, -0.08],
    "Crayon booth": [3.68, 1.34, 2.3, -0.92, -0.46],
    Storefront: [0, 1.62, camera.aspect < 1 ? 18.8 : 15.4, 0, 0.14],
    "Ceiling railway": [0, 1.62, 1.4, 0, 0.55],
  };
  show(
    "views",
    "Look around",
    Object.keys(stops)
      .map((k, i) => button("v" + i, k, "wide"))
      .join("") + button("ride", "Follow the train", "wide primary"),
  );
  Object.values(stops).forEach(
    (v, i) =>
      ($("v" + i).onclick = () => {
        view(...v);
        hide();
      }),
  );
  $("ride").onclick = () => {
    following = true;
    hide();
  };
}
function help() {
  show(
    "help",
    "Welcome to 1996",
    "<p>Walk with <b>W A S D</b> or the touch stick. Drag the scene or use arrow keys to look around.</p><p>Select the train or press <b>T</b> for railway controls. Press <b>E</b> to order or collect food. Use <b>V</b> to jump to a view.</p><p>Walking or dragging exits the train camera. <b>Esc</b> closes this panel.</p><small>Unofficial fan-made scene. Prices and location are fictional.</small>",
  );
}
for (const [name, fn] of Object.entries({
  train: trainPanel,
  order: orderPanel,
  views,
  help,
}))
  $(name).onclick = () => {
    if (mode === name) return hide();
    if (name === "order")
      view(
        stage === "menu" ? 0 : 2,
        1.62,
        -1.42,
        0,
        stage === "ready" ? -0.27 : -0.07,
      );
    fn();
  };
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "escape") {
    following = false;
    hide();
  }
  if (!e.repeat && ["t", "v", "e"].includes(k))
    $({ t: "train", v: "views", e: "order" }[k]).click();
  if (e.target.type === "range" && k.startsWith("arrow")) return;
  if (
    [
      "w",
      "a",
      "s",
      "d",
      "arrowleft",
      "arrowright",
      "arrowup",
      "arrowdown",
    ].includes(k)
  ) {
    keys.add(k);
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => {
  keys.clear();
  jx = jy = 0;
  drag = null;
});
canvas.onpointerdown = (e) => {
  if (drag) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch, mode };
  hide();
};
canvas.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return;
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y;
  if (Math.hypot(x, y) > 4) {
    following = false;
    drag.moved = true;
  }
  yaw = drag.yaw - x * 0.005;
  pitch = T.MathUtils.clamp(drag.pitch - y * 0.005, -1.4, 1.45);
};
canvas.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return;
  if (!drag.moved && !drag.mode) {
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (e.clientX / innerWidth) * 2 - 1,
        1 - (e.clientY / innerHeight) * 2,
      ),
      camera,
    );
    if (ray.intersectObjects(train.cars, true).length) trainPanel();
  }
  drag = null;
};
canvas.onpointercancel = () => (drag = null);
const stick = $("stick");
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId);
  stick.onpointermove(e);
};
stick.onpointermove = (e) => {
  if (!stick.hasPointerCapture(e.pointerId)) return;
  const r = stick.getBoundingClientRect(),
    x = e.clientX - r.left - 53,
    y = e.clientY - r.top - 53,
    f = Math.max(32, Math.hypot(x, y));
  jx = x / f;
  jy = y / f;
  stick.firstChild.style.transform =
    "translate(" + jx * 31 + "px," + jy * 31 + "px)";
};
stick.onlostpointercapture = () => {
  jx = jy = 0;
  stick.firstChild.style.transform = "";
};
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const elapsed = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.09, elapsed);
  last = now;
  move(dt);
  train.update(dt);
  crowd.update(elapsed);
  if (stage === "cooking") {
    const n = Math.ceil((readyAt - now) / 1000);
    if (n <= 0) {
      crowd.finishOrder();
      stage = "ready";
      tone([659, 988], 0.6);
      notify("Order #" + ticket + " ready • Collect at the counter", 5);
      if (mode === "order") orderPanel();
    }
    $("order").querySelector("span").textContent =
      n > 0 ? "Wait " + n + "s" : "Pick up";
  }
  if (following) train.follow(camera);
  else {
    camera.position.copy(pos);
    camera.rotation.set(pitch, yaw, 0, "YXZ");
  }
  if (railSound) clatter(dt);
  renderer.render(scene, camera);
});
