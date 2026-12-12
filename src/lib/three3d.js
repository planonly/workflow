// 3D scenes for animations: clay figures and props on a dark stage, lit in
// Founding Press red and blue, with soft shadows and depth of field. Rendered
// with three.js into a transparent canvas that motion.js lays over its own
// background, grain and logo, so 3D and 2D animations share one look.
//
// Everything here is built from code — no downloaded models — so any pose or
// prop is ours to use. Figures are deliberately faceless mannequins: a real
// person is shown by a nameplate or an editor's photo as a flat cut-out head.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import ICONS from "./icons.json";

const W = 1920, H = 1080;
const RED = "#E3261E", BLUE = "#2F5BFF", CLAY = "#E9E6E1";
const colorOf = (c) => ({ red: RED, blue: BLUE, white: CLAY, clay: CLAY, peach: "#FF9A6B", dark: "#2A2530", soft: "#B9B2BE" })[c] || c || CLAY;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const rad = (d) => (d * Math.PI) / 180;

// ---------- materials ----------
// A fine, uneven surface shared by every clay piece, so it reads as something
// modelled by hand rather than smooth plastic.
let clayBump = null;
function clayTexture() {
  if (clayBump) return clayBump;
  const n = 256, c = document.createElement("canvas"); c.width = c.height = n;
  const g = c.getContext("2d"), img = g.createImageData(n, n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * n; i++) { const v = 128 + (rnd() - 0.5) * 70; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  // soft thumb-press blotches over the fine grain
  for (let i = 0; i < 90; i++) { const x = rnd() * n, y = rnd() * n, r = 6 + rnd() * 18, gr = g.createRadialGradient(x, y, 0, x, y, r); const d = rnd() > 0.5 ? 255 : 0; gr.addColorStop(0, `rgba(${d},${d},${d},0.16)`); gr.addColorStop(1, `rgba(${d},${d},${d},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  clayBump = new THREE.CanvasTexture(c); clayBump.wrapS = clayBump.wrapT = THREE.RepeatWrapping; clayBump.repeat.set(3, 3);
  return clayBump;
}
const clayMat = (c = CLAY) => new THREE.MeshPhysicalMaterial({ color: colorOf(c), roughness: 0.62, metalness: 0, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff), clearcoat: 0.06, clearcoatRoughness: 0.6, bumpMap: clayTexture(), bumpScale: 0.15 });
const metalMat = (c = "#2A272D", rough = 0.32) => new THREE.MeshPhysicalMaterial({ color: colorOf(c), roughness: rough, metalness: 0.85, clearcoat: 0.3 });
const woodMat = (c = "#7A2E1C") => new THREE.MeshPhysicalMaterial({ color: colorOf(c), roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25, bumpMap: clayTexture(), bumpScale: 0.15 });
const darkMat = (c = "#141216") => new THREE.MeshPhysicalMaterial({ color: colorOf(c), roughness: 0.45, metalness: 0.1, clearcoat: 0.2 });
const glowMat = (c) => new THREE.MeshBasicMaterial({ color: colorOf(c), toneMapped: false });
const WOOD = { red: "#7A2E1C", wood: "#6A3A22", dark: "#2A1A14", light: "#A0704A" };
// coloured pieces are glazed: glossy, with a touch of glow so bloom catches them
const glossMat = (c) => new THREE.MeshPhysicalMaterial({ color: colorOf(c), roughness: 0.22, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.15, emissive: colorOf(c), emissiveIntensity: 0.22 });

// ---------- text as a texture ----------
function textCanvas(text, { size = 64, weight = 600, color = "#FFFFFF", bg = null, pad = 28, maxWidth = 1400, font = "FP Figtree, system-ui, sans-serif", radius = 999, upper = false } = {}) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const str = upper ? String(text || "").toUpperCase() : String(text || "");
  g.font = `${weight} ${size}px ${font}`;
  const words = str.split(/\s+/), lines = []; let line = "";
  words.forEach((w) => { const nx = line ? `${line} ${w}` : w; if (g.measureText(nx).width > maxWidth && line) { lines.push(line); line = w; } else line = nx; });
  if (line) lines.push(line);
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 2), h = Math.ceil(lines.length * size * 1.2 + pad * 1.4);
  c.width = w; c.height = h;
  g.font = `${weight} ${size}px ${font}`; g.textBaseline = "middle"; g.textAlign = "center";
  if (bg) { g.fillStyle = bg; const r = Math.min(radius, h / 2); g.beginPath(); g.moveTo(r, 0); g.arcTo(w, 0, w, h, r); g.arcTo(w, h, 0, h, r); g.arcTo(0, h, 0, 0, r); g.arcTo(0, 0, w, 0, r); g.closePath(); g.fill(); }
  g.fillStyle = color;
  lines.forEach((l, i) => g.fillText(l, w / 2, pad * 0.7 + size * 0.6 + i * size * 1.2));
  return c;
}
function sprite(canvas, heightM) {
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set((heightM * canvas.width) / canvas.height, heightM, 1);
  return sp;
}

// ---------- the clay figure ----------
// A jointed mannequin about 1.75 m tall. Each joint is a Group so poses are
// just rotations; limbs are capsules so it reads as one smooth clay form.
function capsule(r, len, mat) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 24), mat);
  m.castShadow = true; m.receiveShadow = true; return m;
}
function limb(parent, r, len, mat, y0 = 0) {
  const joint = new THREE.Group(); joint.position.y = y0; parent.add(joint);
  const seg = capsule(r, len, mat); seg.position.y = -len / 2 - r * 0.2; joint.add(seg);
  const end = new THREE.Group(); end.position.y = -len - r * 0.4; joint.add(end);
  // a ball at each joint, like an artist's mannequin
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 20, 14), mat); ball.castShadow = true; ball.userData.joint = true; end.add(ball);
  return { joint, end };
}
// ---------- what makes a figure read as a particular person ----------
// Hair, a suit and tie, glasses, a beard, a build — caricature cues on clay,
// never a facial likeness.
const HAIR_TINT = { white: "#F2EFEA", blond: "#E8D9A8", grey: "#C9C6C2", dark: "#4A4048", brown: "#7A5B48", red: "#B5654A" };
const SUIT = { navy: "#2A3150", charcoal: "#3A3840", black: "#1D1B20", grey: "#7C7A80", blue: "#2F4C9E", tan: "#9C8466", white: "#E9E6E1" };
function addHair(head, look, mat0) {
  const style = look.hair;
  if (!style || style === "none" || style === "bald") return;
  const mat = clayMat(HAIR_TINT[look.hairColor] || look.hairColor || "#E2DDD5");
  const g = new THREE.Group(); g.position.y = 0.06; head.add(g);
  const cap = (phi = 0.62, back = 1.0, scale = [0.97, 1.0, 1.04], y = 0.0) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.112, 40, 24, 0, Math.PI * 2, 0, Math.PI * phi), mat);
    m.scale.set(scale[0], scale[1] * 1.12, scale[2] * back); m.position.y = y; m.castShadow = true; g.add(m); return m;
  };
  const blob = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  switch (style) {
    case "swoop": {
      // swept up at the front, back over the crown, full at the sides
      cap(0.5, 1.02, [1.02, 1.05, 1.08], 0.01);
      const front = blob(0.07, 0.0, 0.105, 0.07, 1.45, 0.62, 0.9); front.rotation.x = -0.5;
      blob(0.06, 0.03, 0.12, 0.0, 1.5, 0.55, 1.5);
      blob(0.045, 0.085, 0.03, -0.02, 0.6, 1.2, 1.5); blob(0.045, -0.085, 0.03, -0.02, 0.6, 1.2, 1.5);
      blob(0.06, 0, 0.02, -0.08, 1.5, 1.1, 0.8);
      break;
    }
    case "short": cap(0.48, 1.0, [1.0, 1.0, 1.03]); break;
    case "balding": { const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 12, 40, Math.PI * 1.3), mat); r.rotation.set(Math.PI / 2, 0, Math.PI * 0.85); r.position.set(0, 0.005, -0.01); r.castShadow = true; g.add(r); break; }
    case "sidepart": { cap(0.5, 1.0, [1.02, 1.02, 1.05], 0.008); blob(0.06, 0.03, 0.1, 0.03, 1.5, 0.5, 1.3); break; }
    case "long": { cap(0.55, 1.04, [1.04, 1.03, 1.08]); const b = blob(0.1, 0, -0.07, -0.05, 1.05, 1.9, 0.6); b.rotation.x = 0.15; blob(0.05, 0.095, -0.06, 0.0, 0.5, 1.8, 1.0); blob(0.05, -0.095, -0.06, 0.0, 0.5, 1.8, 1.0); break; }
    case "bun": { cap(0.55, 1.0, [1.0, 1.0, 1.04]); blob(0.055, 0, 0.07, -0.1); break; }
    case "curly": { for (let i = 0; i < 46; i++) { const a = (i * 2.399) % (Math.PI * 2), h = (i / 46); const y = 0.02 + h * 0.12, rr = 0.11 * Math.sqrt(1 - Math.pow((y - 0.02) / 0.14, 2)) + 0.01; if (Math.cos(a) > 0.55 && y < 0.07) continue; blob(0.032, Math.sin(a) * rr, y, Math.cos(a) * rr * 0.98 - 0.01); } break; }
    case "ponytail": { cap(0.55, 1.0, [1.0, 1.0, 1.04]); const p = blob(0.04, 0, -0.02, -0.13, 0.8, 2.4, 0.8); p.rotation.x = 0.4; break; }
    default: cap(0.5);
  }
}
function addFace(head, look) {
  const g = new THREE.Group(); g.position.y = 0.06; head.add(g);
  if (look.glasses) {
    const fm = new THREE.MeshStandardMaterial({ color: look.glasses === "gold" ? "#C8A25A" : "#2A2630", roughness: 0.4, metalness: 0.4 });
    [-0.038, 0.038].forEach((x) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 10, 32), fm); r.position.set(x, 0.012, 0.1); g.add(r); });
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.024, 8), fm); br.rotation.z = Math.PI / 2; br.position.set(0, 0.016, 0.104); g.add(br);
  }
  // facial hair is tinted only part-way toward the hair colour, so it reads as texture on clay, not a mask
  const tint = new THREE.Color(HAIR_TINT[look.beardColor || look.hairColor] || "#D9D3CA").lerp(new THREE.Color(CLAY), look.beard === "stubble" ? 0.7 : 0.4);
  const fmat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95 });
  if (look.beard === "full" || look.beard === "short" || look.beard === "stubble") {
    // the jaw only: from below the mouth round to the ears, never over the nose
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 16, -Math.PI * 0.25, Math.PI * 1.5, Math.PI * 0.6, Math.PI * 0.32), fmat);
    b.rotation.y = Math.PI / 2 + Math.PI * 0.25 - Math.PI * 0.25;
    b.scale.set(0.93, look.beard === "full" ? 1.3 : 1.1, look.beard === "stubble" ? 1.01 : 1.05); b.position.set(0, -0.004, 0.002); b.castShadow = true; g.add(b);
  }
  if (look.beard === "moustache" || look.beard === "full" || look.moustache) {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 6, 12), fmat); m.rotation.z = Math.PI / 2; m.position.set(0, -0.035, 0.097); g.add(m);
  }
}
function addSuit(j, look) {
  const suit = SUIT[look.suit] || look.suit;
  if (!suit) return;
  const sm = clayMat(suit), shirt = clayMat("#F4F2EE");
  // jacket over the chest and arms; the hands and head stay clay
  j.chest.children.forEach((c) => { if (c.isMesh) c.material = sm; });
  j.spine.children.forEach((c) => { if (c.isMesh) c.material = sm; });
  [j.armL.sh, j.armR.sh, j.armL.el, j.armR.el].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.geometry.type === "CapsuleGeometry") c.material = sm; }));
  [j.armL.sh.parent, j.armR.sh.parent].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.geometry.type === "SphereGeometry") c.material = sm; }));
  // elbow balls
  [j.armL.el.parent, j.armR.el.parent].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.userData.joint) c.material = sm; }));
  if (look.trousers !== false) {
    const tm = clayMat(SUIT[look.trousers] || suit);
    j.hips.children.forEach((c) => { if (c.isMesh) c.material = tm; });
    [j.legL.hip, j.legR.hip, j.legL.knee, j.legR.knee].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.geometry.type === "CapsuleGeometry") c.material = tm; }));
    [j.legL.knee.parent, j.legR.knee.parent].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.userData.joint) c.material = tm; }));
  }
  // the shirt's V at the collar, and the tie
  const v = new THREE.Shape(); v.moveTo(-0.055, 0.36); v.lineTo(0.055, 0.36); v.lineTo(0, 0.2); v.closePath();
  const vm = new THREE.Mesh(new THREE.ShapeGeometry(v), shirt); vm.position.z = 0.123; j.chest.add(vm);
  if (look.tie && look.tie !== "none") {
    const len = look.longTie ? 0.5 : 0.36;
    const t = new THREE.Shape(); t.moveTo(-0.014, 0); t.lineTo(0.014, 0); t.lineTo(0.026, -len + 0.04); t.lineTo(0, -len); t.lineTo(-0.026, -len + 0.04); t.closePath();
    const tm2 = glossMat(look.tie);
    const tie = new THREE.Mesh(new THREE.ExtrudeGeometry(t, { depth: 0.008, bevelEnabled: false }), tm2); tie.position.set(0, 0.345, 0.122); tie.castShadow = true; j.chest.add(tie);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), tm2); knot.scale.set(1.2, 1, 0.7); knot.position.set(0, 0.345, 0.128); j.chest.add(knot);
  }
}
function applyLook(fig, look = {}) {
  const j = fig.userData.joints;
  // build: broad, slight or heavy changes the torso; height scales the whole figure
  const b = { broad: [1.14, 1.08], heavy: [1.24, 1.22], slight: [0.9, 0.9] }[look.build];
  if (b) { j.chest.scale.set(b[0], 1, b[1]); j.spine.children.forEach((c) => { if (c.isMesh) { c.scale.x *= b[0]; c.scale.z *= b[1]; } }); j.hips.children.forEach((c) => { if (c.isMesh) c.scale.z *= b[1]; }); }
  if (look.height) fig.scale.multiplyScalar(Math.max(0.85, Math.min(1.12, +look.height)));
  addHair(j.head, look);
  addFace(j.head, look);
  addSuit(j, look);
}

function buildFigure(opt = {}) {
  const mat = clayMat(opt.color || "clay");
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.98; root.add(hips);
  const pelvis = capsule(0.13, 0.12, mat); pelvis.rotation.z = Math.PI / 2; pelvis.scale.set(1, 1, 0.8); hips.add(pelvis);
  const spine = new THREE.Group(); spine.position.y = 0.06; hips.add(spine);
  const belly = capsule(0.12, 0.18, mat); belly.position.y = 0.14; belly.scale.set(1.05, 1, 0.78); spine.add(belly);
  const chest = new THREE.Group(); chest.position.y = 0.26; spine.add(chest);
  const torso = capsule(0.155, 0.2, mat); torso.position.y = 0.14; torso.scale.set(1.18, 1, 0.75); chest.add(torso);
  const neck = new THREE.Group(); neck.position.y = 0.36; chest.add(neck);
  const neckM = capsule(0.05, 0.06, mat); neckM.position.y = 0.04; neck.add(neckM);
  const head = new THREE.Group(); head.position.y = 0.12; neck.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 32, 24), mat); skull.scale.set(0.9, 1.12, 1); skull.position.y = 0.06; skull.castShadow = true; head.add(skull);
  const arm = (side) => {
    const sh = new THREE.Group(); sh.position.set(side * 0.2, 0.27, 0); chest.add(sh);
    const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.065, 20, 16), mat); shoulderBall.castShadow = true; sh.add(shoulderBall);
    const upper = limb(sh, 0.05, 0.24, mat);
    const fore = limb(upper.end, 0.043, 0.22, mat);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 12), mat); hand.scale.set(0.8, 1.25, 0.55); hand.position.y = -0.04; hand.castShadow = true; fore.end.add(hand);
    return { sh: upper.joint, el: fore.joint, hand: fore.end };
  };
  const leg = (side) => {
    const hp = new THREE.Group(); hp.position.set(side * 0.095, -0.02, 0); hips.add(hp);
    const thigh = limb(hp, 0.075, 0.36, mat);
    const shin = limb(thigh.end, 0.058, 0.36, mat);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.07, 0.24, 3, 0.03), mat); foot.position.set(0, -0.03, 0.06); foot.castShadow = true; shin.end.add(foot);
    return { hip: thigh.joint, knee: shin.joint, foot: shin.end };
  };
  const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1);
  const j = { root, hips, spine, chest, neck, head, skull, armL: L, armR: R, legL: LL, legR: RL };
  root.userData.joints = j;
  return root;
}

// Poses: joint rotations in degrees. x bends forward/back, z swings out.
const POSES = {
  stand: {},
  point: { armR: { sh: [-80, 0, -10], el: [0, 0, 0] }, head: [0, -10, 0] },
  phone: { armR: { sh: [-25, 0, -8], el: [-95, 0, 0] }, head: [25, 0, 0], neck: [10, 0, 0] },
  armsUp: { armL: { sh: [-170, 0, 15], el: [-10, 0, 0] }, armR: { sh: [-170, 0, -15], el: [-10, 0, 0] } },
  shrug: { armL: { sh: [-10, 0, 35], el: [-90, 0, 0] }, armR: { sh: [-10, 0, -35], el: [-90, 0, 0] }, head: [0, 0, 8] },
  crossArms: { armL: { sh: [-30, 0, 8], el: [-110, -40, 0] }, armR: { sh: [-30, 0, -8], el: [-110, 40, 0] } },
  pull: { spine: [-18, 0, 0], armL: { sh: [-75, 0, 8], el: [-10, 0, 0] }, armR: { sh: [-75, 0, -8], el: [-10, 0, 0] }, legL: { hip: [-25, 0, 0], knee: [30, 0, 0] }, legR: { hip: [20, 0, 0], knee: [10, 0, 0] } },
  push: { spine: [18, 0, 0], armL: { sh: [-85, 0, 6], el: [-15, 0, 0] }, armR: { sh: [-85, 0, -6], el: [-15, 0, 0] }, legL: { hip: [-35, 0, 0], knee: [20, 0, 0] }, legR: { hip: [25, 0, 0], knee: [5, 0, 0] } },
  kneel: { hips: { y: -0.42 }, legL: { hip: [-90, 0, 0], knee: [90, 0, 0] }, legR: { hip: [0, 0, 0], knee: [95, 0, 0] }, spine: [5, 0, 0] },
  sit: { hips: { y: -0.46 }, legL: { hip: [-90, 0, 4], knee: [90, 0, 0] }, legR: { hip: [-90, 0, -4], knee: [90, 0, 0] }, armL: { sh: [-30, 0, 5], el: [-50, 0, 0] }, armR: { sh: [-30, 0, -5], el: [-50, 0, 0] } },
  podium: { armL: { sh: [-45, 0, 10], el: [-50, 0, 0] }, armR: { sh: [-45, 0, -10], el: [-50, 0, 0] } },
  puppet: { armL: { sh: [-40, 0, 25], el: [-20, 0, 0] }, armR: { sh: [-40, 0, -25], el: [-20, 0, 0] }, head: [-8, 0, 0], legL: { hip: [-12, 0, 0], knee: [18, 0, 0] } },
  head_down: { head: [35, 0, 0], neck: [15, 0, 0], spine: [8, 0, 0], armL: { sh: [0, 0, 4] }, armR: { sh: [0, 0, -4] } },
  wave: { armR: { sh: [-150, 0, -30], el: [-30, 0, 0] } },
  fallen: { root: { rx: -90, y: 0.14 }, armL: { sh: [-20, 0, 40] }, armR: { sh: [-160, 0, -20] }, legL: { hip: [-10, 0, 6] } },
  walk: {},
};
function setRot(g, v) { if (!g || !v) return; g.rotation.set(rad(v[0] || 0), rad(v[1] || 0), rad(v[2] || 0)); }
function applyPose(fig, name, t = 0) {
  const j = fig.userData.joints, p = POSES[name] || {};
  [j.spine, j.neck, j.head, j.armL.sh, j.armL.el, j.armR.sh, j.armR.el, j.legL.hip, j.legL.knee, j.legR.hip, j.legR.knee].forEach((g) => g.rotation.set(0, 0, 0));
  j.hips.position.y = 0.98; j.root.rotation.x = 0;
  // resting arms hang a little away from the body
  j.armL.sh.rotation.z = rad(6); j.armR.sh.rotation.z = rad(-6); j.armL.el.rotation.x = rad(-8); j.armR.el.rotation.x = rad(-8);
  setRot(j.spine, p.spine); setRot(j.neck, p.neck); setRot(j.head, p.head);
  ["armL", "armR"].forEach((k) => { if (p[k]) { setRot(j[k].sh, p[k].sh); if (p[k].el) setRot(j[k].el, p[k].el); } });
  ["legL", "legR"].forEach((k) => { if (p[k]) { setRot(j[k].hip, p[k].hip); setRot(j[k].knee, p[k].knee); } });
  if (p.hips && p.hips.y) j.hips.position.y = 0.98 + p.hips.y;
  if (p.root) { j.root.rotation.x = rad(p.root.rx || 0); j.hips.position.y = p.root.y != null ? p.root.y : j.hips.position.y; }
  if (name === "walk") {
    const ph = t * Math.PI * 2 * 0.9, s = Math.sin(ph), c2 = Math.cos(ph);
    j.legL.hip.rotation.x = rad(28 * s); j.legR.hip.rotation.x = rad(-28 * s);
    j.legL.knee.rotation.x = rad(Math.max(0, -40 * c2)); j.legR.knee.rotation.x = rad(Math.max(0, 40 * c2));
    j.armL.sh.rotation.x = rad(-22 * s); j.armR.sh.rotation.x = rad(22 * s);
    j.hips.position.y = 0.98 + Math.abs(Math.sin(ph)) * 0.025;
  } else {
    // breathing: a tiny rise and fall, so a still figure is never frozen
    j.chest.rotation.x = rad(Math.sin(t * 1.6) * 0.8);
  }
}
// World position of a named point on a figure: head, handL, handR, footL, footR, chest
function anchor(fig, name) {
  const j = fig.userData.joints, v = new THREE.Vector3();
  const pick = { head: j.skull, handL: j.armL.hand, handR: j.armR.hand, footL: j.legL.foot, footR: j.legR.foot, chest: j.chest, kneeL: j.legL.knee, kneeR: j.legR.knee }[name] || j.skull;
  pick.getWorldPosition(v);
  if (name === "head") v.y += 0.12;
  return v;
}

// A photo of a real person, cut out and stuck on the figure's head — a collage,
// obviously so, never a 3D likeness.
function photoHead(img) {
  const s = 512, c = document.createElement("canvas"); c.width = c.height = s;
  const g = c.getContext("2d");
  g.fillStyle = "#FFFFFF"; g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); g.fill();
  g.save(); g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 14, 0, Math.PI * 2); g.clip();
  const k = Math.max(s / img.width, s / img.height); g.drawImage(img, (s - img.width * k) / 2, (s - img.height * k) / 2 - s * 0.04, img.width * k, img.height * k);
  g.restore();
  return sprite(c, 0.36);
}

// ---------- props ----------
function svgShape(paths, depth, mat) {
  const loader = new SVGLoader();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
  const data = loader.parse(svg);
  const group = new THREE.Group();
  data.paths.forEach((p) => p.toShapes(true).forEach((sh) => {
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.15, bevelSize: 2, bevelSegments: 3 });
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; group.add(m);
  }));
  group.scale.set(1 / 256, -1 / 256, 1 / 256);
  const wrap = new THREE.Group(); wrap.add(group); group.position.set(-0.5, 0.5, 0);
  return wrap;
}
function frameShape(w, h, bar, depth, mat) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath();
  const hole = new THREE.Path(); hole.moveTo(-w / 2 + bar, -h / 2 + bar); hole.lineTo(-w / 2 + bar, h / 2 - bar); hole.lineTo(w / 2 - bar, h / 2 - bar); hole.lineTo(w / 2 - bar, -h / 2 + bar); hole.closePath(); s.holes.push(hole);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }), mat);
  m.castShadow = true; return m;
}
function textCard({ outlet, headline, deck, date, light = true }) {
  const w = 1200, h = 900, c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = light ? "#F4F1EC" : BLUE; g.fillRect(0, 0, w, h);
  const ink = light ? "#16131A" : "#FFFFFF";
  g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "top";
  g.font = `600 34px "FP Serif", Georgia, serif`;
  if ("letterSpacing" in g) g.letterSpacing = "6px";
  g.fillText(String(outlet || "").toUpperCase(), w / 2, 70);
  if ("letterSpacing" in g) g.letterSpacing = "0px";
  if (date) { g.font = `400 26px "FP Serif", Georgia, serif`; g.globalAlpha = 0.6; g.fillText(date, w / 2, 120); g.globalAlpha = 1; }
  const wrap = (text, font, maxW) => { g.font = font; const out = []; let line = ""; String(text || "").split(/\s+/).forEach((wd) => { const nx = line ? `${line} ${wd}` : wd; if (g.measureText(nx).width > maxW && line) { out.push(line); line = wd; } else line = nx; }); if (line) out.push(line); return out; };
  const hl = wrap(headline, `700 74px "FP Serif", Georgia, serif`, w - 160).slice(0, 5);
  let y = 300 - (hl.length - 3) * 30;
  g.font = `700 74px "FP Serif", Georgia, serif`; hl.forEach((l) => { g.fillText(l, w / 2, y); y += 86; });
  if (deck) { g.globalAlpha = 0.75; wrap(deck, `400 34px "FP Figtree", system-ui, sans-serif`, w - 220).slice(0, 3).forEach((l) => { g.font = `400 34px "FP Figtree", system-ui, sans-serif`; g.fillText(l, w / 2, y + 30); y += 46; }); g.globalAlpha = 1; }
  return c;
}
function loadImage(url) {
  return new Promise((resolve) => { if (!url) return resolve(null); const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = url; });
}

// ---------- set pieces ----------
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
const rod = (r, h, mat, x = 0, y = 0, z = 0) => mesh(new THREE.CylinderGeometry(r, r, h, 12), mat, x, y + h / 2, z);
// A cluster of press microphones on short stands, heads angled toward whoever is behind them (−z).
function micCluster(n = 5, h = 0.34, flags = ["red", "dark", "blue", "red", "white", "dark"]) {
  const g = new THREE.Group(), black = metalMat("#18161A", 0.28);
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1) - 0.5, x = u * 0.42, z = Math.abs(u) * 0.08, hh = h * (0.85 + 0.3 * ((k * 37) % 7) / 7);
    const arm = new THREE.Group(); arm.position.set(x, 0, z); g.add(arm);
    arm.add(rod(0.006, hh, black));
    const head = new THREE.Group(); head.position.y = hh; head.rotation.x = rad(-28); head.rotation.z = rad(-u * 30); arm.add(head);
    const body = mesh(new THREE.CapsuleGeometry(0.022, 0.12, 6, 16), black); body.position.y = 0.06; head.add(body);
    const grill = mesh(new THREE.SphereGeometry(0.03, 20, 14), metalMat("#3A363E", 0.55)); grill.position.y = 0.14; head.add(grill);
    const flag = mesh(new RoundedBoxGeometry(0.075, 0.065, 0.075, 2, 0.008), glossMat(flags[k % flags.length])); flag.position.y = 0.075; head.add(flag);
  }
  const base = mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.03, 24), black, 0, 0.015, 0); g.add(base);
  return g;
}
function lectern(col = "red", seal = false) {
  const g = new THREE.Group(), w = woodMat(WOOD[col] || colorOf(col));
  const body = mesh(new RoundedBoxGeometry(0.8, 1.02, 0.45, 3, 0.02), w, 0, 0.51, 0); g.add(body);
  // the slanted reading top
  const top = mesh(new RoundedBoxGeometry(0.9, 0.05, 0.56, 3, 0.015), w, 0, 1.08, 0.01); top.rotation.x = rad(-12); g.add(top);
  // a recessed panel on the front and a plinth
  g.add(mesh(new RoundedBoxGeometry(0.62, 0.7, 0.02, 2, 0.01), woodMat(new THREE.Color(colorOf(WOOD[col] || col)).multiplyScalar(0.7)), 0, 0.55, 0.228));
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.06, 0.55, 2, 0.015), darkMat(), 0, 0.03, 0));
  if (seal) { const ring = mesh(new THREE.TorusGeometry(0.13, 0.012, 12, 48), metalMat("#C8A25A", 0.3), 0, 0.62, 0.245); g.add(ring); g.add(mesh(new THREE.CircleGeometry(0.12, 40), metalMat("#9C7C3E", 0.5), 0, 0.62, 0.242)); }
  g.userData.top = 1.1;
  return g;
}
function desk(col = "wood", w = 1.6) {
  const g = new THREE.Group(), m = woodMat(WOOD[col] || colorOf(col));
  g.add(mesh(new RoundedBoxGeometry(w, 0.05, 0.8, 3, 0.012), m, 0, 0.76, 0));
  [-1, 1].forEach((s) => g.add(mesh(new RoundedBoxGeometry(0.05, 0.74, 0.76, 2, 0.01), m, s * (w / 2 - 0.05), 0.37, 0)));
  g.add(mesh(new RoundedBoxGeometry(w - 0.12, 0.45, 0.03, 2, 0.01), m, 0, 0.5, 0.36));
  g.userData.top = 0.79;
  return g;
}
function chair() {
  const g = new THREE.Group(), m = darkMat("#1E1B20"), leg = metalMat("#3A363E");
  g.add(mesh(new RoundedBoxGeometry(0.5, 0.08, 0.48, 3, 0.03), m, 0, 0.48, 0));
  const back = mesh(new RoundedBoxGeometry(0.48, 0.62, 0.07, 3, 0.03), m, 0, 0.84, -0.22); back.rotation.x = rad(-8); g.add(back);
  g.add(rod(0.025, 0.42, leg)); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, f = mesh(new THREE.BoxGeometry(0.3, 0.025, 0.04), leg, Math.cos(a) * 0.15, 0.02, Math.sin(a) * 0.15); f.rotation.y = -a; g.add(f); }
  return g;
}
function flagTexture(kind, col) {
  const c = document.createElement("canvas"); c.width = 380; c.height = 200; const g = c.getContext("2d");
  if (kind === "us") {
    for (let k = 0; k < 13; k++) { g.fillStyle = k % 2 ? "#F2EFEA" : "#B22234"; g.fillRect(0, (k * 200) / 13, 380, 200 / 13 + 1); }
    g.fillStyle = "#3C3B6E"; g.fillRect(0, 0, 152, (200 * 7) / 13);
    g.fillStyle = "#F2EFEA"; for (let r = 0; r < 9; r++) for (let q = 0; q < (r % 2 ? 5 : 6); q++) { g.beginPath(); g.arc(13 + q * 25 + (r % 2 ? 12 : 0), 9 + r * 11.7, 2.6, 0, Math.PI * 2); g.fill(); }
  } else { g.fillStyle = colorOf(col || "blue"); g.fillRect(0, 0, 380, 200); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function flag(kind = "us", col) {
  const g = new THREE.Group(), gold = metalMat("#C8A25A", 0.3);
  g.add(rod(0.018, 2.5, metalMat("#8A7A5A", 0.35)));
  g.add(mesh(new THREE.SphereGeometry(0.04, 16, 12), gold, 0, 2.53, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.06, 24), darkMat(), 0, 0.03, 0));
  const geo = new THREE.PlaneGeometry(0.95, 0.5, 24, 8);
  const cloth = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: flagTexture(kind, col), roughness: 0.7, sheen: 0.8, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide }));
  cloth.position.set(0.49, 2.2, 0); cloth.castShadow = true; g.add(cloth);
  // the cloth hangs in folds and moves a little
  cloth.userData.base = Float32Array.from(geo.attributes.position.array);
  g.userData.cloth = cloth;
  return g;
}
function waveFlag(cloth, t) {
  const pos = cloth.geometry.attributes.position, b = cloth.userData.base;
  for (let i = 0; i < pos.count; i++) { const x = b[i * 3] + 0.475, y = b[i * 3 + 1]; pos.array[i * 3 + 2] = Math.sin(x * 9 - t * 2.2 + y * 2) * 0.05 * x + Math.sin(x * 4 - t * 1.3) * 0.03 * x; pos.array[i * 3 + 1] = y - x * x * 0.12; }
  pos.needsUpdate = true; cloth.geometry.computeVertexNormals();
}
let tallyN = 0;
function tvCamera(tally = true) {
  const g = new THREE.Group(), black = darkMat("#121014"), metal = metalMat("#2E2B31");
  // tripod
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5, l = mesh(new THREE.CylinderGeometry(0.014, 0.018, 1.42, 8), metal); l.position.set(Math.cos(a) * 0.24, 0.68, Math.sin(a) * 0.24); l.rotation.set(Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36); g.add(l); }
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 16), metal, 0, 1.38, 0));
  const head = new THREE.Group(); head.position.y = 1.5; g.add(head);
  head.add(mesh(new RoundedBoxGeometry(0.24, 0.26, 0.5, 3, 0.03), black, 0, 0.04, 0));
  const lens = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.34, 24), black, 0, 0.02, 0.38); lens.rotation.x = Math.PI / 2; head.add(lens);
  const glass = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 24), new THREE.MeshPhysicalMaterial({ color: 0x0a0d18, metalness: 0.9, roughness: 0.05, clearcoat: 1 }), 0, 0.02, 0.555); glass.rotation.x = Math.PI / 2; head.add(glass);
  head.add(mesh(new RoundedBoxGeometry(0.16, 0.12, 0.14, 2, 0.02), black, 0.0, 0.22, -0.12));
  const handle = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8), metal, -0.08, -0.05, -0.5); handle.rotation.x = rad(70); head.add(handle);
  if (tally) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), glowMat(tallyN++ % 3 ? "#FF3A2A" : "#3CFF6A")); l.position.set(0.09, 0.19, 0.2); head.add(l); }
  return g;
}
function gavel() {
  const g = new THREE.Group(), w = woodMat("#4A2A18");
  g.add(mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.03, 32), w, 0, 0.015, 0));
  const hd = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 20), w, 0, 0.07, 0); hd.rotation.z = Math.PI / 2; g.add(hd);
  const hn = mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.26, 10), w, 0, 0.07, 0.13); hn.rotation.x = Math.PI / 2; g.add(hn);
  g.position.y = 0; return g;
}

// ---------- sets ----------
// The room around the action: built behind and beside it, never framed by the
// camera, mostly in shadow, with small practical lights that the lens turns
// into soft discs. "studio" is the plain lit sweep; the rest go dark and moody.
function bokehTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  gr.addColorStop(0, "rgba(255,255,255,0.42)"); gr.addColorStop(0.62, "rgba(255,255,255,0.5)"); gr.addColorStop(0.8, "rgba(255,255,255,0.62)"); gr.addColorStop(0.9, "rgba(255,255,255,0.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  return new THREE.CanvasTexture(c);
}
function buildSet(scene, set, { aim, span, back, rnd }) {
  const lightsOut = [], bokeh = [], flags = [];
  const add = (o) => { scene.add(o); return o; };
  const disc = (x, y, z, color, size = 0.22, opacity = 0.8) => bokeh.push({ x, y, z, color, size, opacity });
  const practical = (color, intensity, x, y, z, dist = 6) => { const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(x, y, z); lightsOut.push(l); scene.add(l); return l; };
  const side = Math.max(2.4, span * 0.75);
  switch (set) {
    case "press": {
      // a row of TV cameras on tripods behind and to the sides, and the room's lights out of focus
      const spots = [[-1.7, -1.9, 20], [1.8, -2.1, -20], [-3.0, -1.3, 35], [3.1, -1.4, -35], [-0.9, -3.4, 5], [1.1, -3.6, -5]];
      spots.forEach(([x, z, r]) => { const c = tvCamera(); c.position.set(aim.x + x, 0, aim.z + z); c.rotation.y = rad(180 + r); add(c); });
      for (let k = 0; k < 16; k++) disc(aim.x + (rnd() - 0.5) * span * 3, 1.0 + rnd() * 2.6, back + 0.4 + rnd() * 1.5, ["#FFB46A", "#FFD9A8", "#FF3A2A", "#3CFF6A", "#FFB46A"][k % 5], 0.07 + rnd() * 0.12, 0.5 + rnd() * 0.3);
      practical(0xffa860, 3, aim.x - side - 1, 2.2, back + 1);
      practical(0xffa860, 3, aim.x + side + 1, 2.2, back + 1);
      break;
    }
    case "court": {
      // wood panelling, the judge's bench, flags and a seal
      const wood = woodMat("#3A2216");
      for (let k = -9; k <= 9; k++) add(mesh(new RoundedBoxGeometry(0.9, 4.2, 0.12, 2, 0.02), wood, aim.x + k * 0.95, 2.1, back + 0.3));
      add(mesh(new RoundedBoxGeometry(span * 1.6 + 2, 0.12, 0.2, 2, 0.02), woodMat("#2A170F"), aim.x, 1.0, back + 0.42));
      const bench = add(mesh(new RoundedBoxGeometry(Math.min(5, span + 2), 1.25, 0.9, 3, 0.03), woodMat("#4A2A18"), aim.x, 0.62, back + 1.2));
      bench.add(mesh(new RoundedBoxGeometry(Math.min(5, span + 2) + 0.15, 0.06, 1.0, 2, 0.02), woodMat("#5A3420"), 0, 0.64, 0));
      [-1, 1].forEach((sd) => { const f = flag(sd < 0 ? "us" : "solid", "#1F2C5E"); f.position.set(aim.x + sd * (Math.min(5, span + 2) / 2 + 0.6), 0, back + 1.0); add(f); flags.push(f.userData.cloth); });
      add(mesh(new THREE.TorusGeometry(0.55, 0.05, 16, 64), metalMat("#C8A25A", 0.3), aim.x, 2.9, back + 0.42));
      add(mesh(new THREE.CircleGeometry(0.52, 64), metalMat("#5A4520", 0.5), aim.x, 2.9, back + 0.4));
      [-1, 1].forEach((sd) => { practical(0xffb070, 5, aim.x + sd * 3.2, 2.6, back + 0.8, 5); disc(aim.x + sd * 3.2, 2.6, back + 0.6, "#FFB46A", 0.28, 0.9); });
      break;
    }
    case "office": {
      // a window of lit blinds on the back wall, a bookshelf, a lamp
      const win = new THREE.Group(); win.position.set(aim.x - span * 0.3, 1.0, back + 0.35); add(win);
      for (let k = 0; k < 18; k++) win.add(new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.06), glowMat("#36405E")).translateY(k * 0.11));
      win.add(mesh(new RoundedBoxGeometry(2.4, 0.08, 0.08, 2, 0.02), darkMat(), 0, -0.06, 0.02));
      practical(0x8aa0ff, 5, aim.x - span * 0.3, 2, back + 1.5, 7);
      const shelf = new THREE.Group(); shelf.position.set(aim.x + span * 0.5 + 0.6, 0, back + 0.5); add(shelf);
      shelf.add(mesh(new RoundedBoxGeometry(1.4, 2.2, 0.4, 2, 0.02), woodMat("#2A1A14"), 0, 1.1, 0));
      for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) { const h = 0.22 + rnd() * 0.08; shelf.add(mesh(new THREE.BoxGeometry(0.1, h, 0.26), clayMat(["#5A2A22", "#26304A", "#3A3428", "#6A6458"][(k + r) % 4]), -0.55 + k * 0.135, 0.28 + r * 0.5 + h / 2, 0.06)); }
      const lamp = new THREE.Group(); lamp.position.set(aim.x - side - 0.6, 0, aim.z - 1.2); add(lamp);
      lamp.add(rod(0.015, 1.55, metalMat("#2E2B31"))); lamp.add(mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.25, 24, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffe1b0, emissive: 0xffb060, emissiveIntensity: 0.8, side: THREE.DoubleSide, roughness: 0.8 }), 0, 1.6, 0));
      practical(0xffb060, 4, lamp.position.x, 1.5, lamp.position.z, 4);
      for (let k = 0; k < 4; k++) disc(aim.x + (rnd() - 0.5) * span * 3, 1.4 + rnd() * 1.6, back + 0.6, k % 2 ? "#FFC890" : "#9FB2FF", 0.1 + rnd() * 0.08, 0.35);
      break;
    }
    case "street": {
      // night: building fronts with lit windows, street lamps
      for (let k = -4; k <= 4; k++) {
        const w = 1.6 + rnd() * 1.2, h = 3 + rnd() * 4, x = aim.x + k * 2.2;
        const b = add(mesh(new THREE.BoxGeometry(w, h, 1), darkMat("#0F0D12"), x, h / 2, back - 0.2 - rnd() * 1.5));
        for (let r = 0; r < Math.floor(h / 0.7); r++) for (let q = 0; q < Math.floor(w / 0.5); q++) if (rnd() > 0.62) b.add(new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), glowMat(rnd() > 0.3 ? "#FFC27A" : "#B8C8FF")).translateX(-w / 2 + 0.3 + q * 0.5).translateY(-h / 2 + 0.6 + r * 0.7).translateZ(0.51));
      }
      [-1, 1].forEach((sd) => { const x = aim.x + sd * (side + 0.8), z = aim.z - 1; const pole = rod(0.04, 3.4, metalMat("#1E1C20"), x, 0, z); add(pole); add(mesh(new THREE.SphereGeometry(0.1, 16, 12), glowMat("#FFC27A"), x, 3.45, z)); practical(0xffb060, 14, x, 3.3, z, 7); disc(x, 3.45, z, "#FFC27A", 0.4, 0.5); });
      for (let k = 0; k < 10; k++) disc(aim.x + (rnd() - 0.5) * span * 4, 0.8 + rnd() * 2.5, back - 1, ["#FF3A2A", "#3CFF6A", "#FFC27A", "#FFFFFF"][k % 4], 0.1 + rnd() * 0.15, 0.6);
      break;
    }
    case "subway": {
      // a station platform: the yellow edge strip, a train standing at it, tiles and strip lights
      const edge = aim.z - Math.max(1.4, span * 0.25) - 0.6;
      // the platform's edge strip and the dark gap before the train
      add(mesh(new THREE.BoxGeometry(60, 0.012, 0.6), clayMat("#C9A227"), aim.x, 0.006, edge + 0.3));
      add(mesh(new THREE.BoxGeometry(60, 0.02, 0.25), darkMat("#050406"), aim.x, 0.01, edge - 0.12));
      // the train: a long steel car with lit windows and doors
      const car = new THREE.Group(); car.position.set(aim.x, 0, edge - 1.75); add(car);
      const steel = metalMat("#8A8F98", 0.38), trim = darkMat("#1A1A1E");
      car.add(mesh(new RoundedBoxGeometry(22, 2.9, 3, 4, 0.18), steel, 0, 1.55, 0));
      car.add(mesh(new THREE.BoxGeometry(22.1, 0.12, 3.02), glossMat(RED), 0, 1.0, 0));
      for (let k = -9; k <= 9; k++) {
        const x = k * 1.18;
        if (Math.abs(k) % 3 === 1) { // doors
          car.add(mesh(new THREE.BoxGeometry(0.95, 1.95, 0.04), metalMat("#6E737C", 0.3), x, 1.08, 1.5));
          car.add(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.5), glowMat("#E8EEF6")).translateX(x - 0.22).translateY(1.65).translateZ(1.53));
          car.add(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.5), glowMat("#E8EEF6")).translateX(x + 0.22).translateY(1.65).translateZ(1.53));
        } else {
          car.add(new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.6), glowMat("#DDE6F2")).translateX(x).translateY(1.7).translateZ(1.52));
          car.add(mesh(new THREE.BoxGeometry(0.9, 0.05, 0.06), trim, x, 1.38, 1.52));
        }
      }
      car.add(mesh(new THREE.BoxGeometry(22, 0.35, 2.6), darkMat("#0A090B"), 0, 0.17, 0));
      // steel columns along the platform, in the old green-grey
      for (let k = -3; k <= 3; k++) { const x = aim.x + k * 3.4 + 1.7; if (Math.abs(x - aim.x) < 1.2) continue; add(mesh(new THREE.BoxGeometry(0.24, 4, 0.24), metalMat("#3E4A44", 0.55), x, 2, edge + 0.9)); }
      // tiled wall beyond the train
      const tc = document.createElement("canvas"); tc.width = 512; tc.height = 256; const tg = tc.getContext("2d");
      tg.fillStyle = "#4A4740"; tg.fillRect(0, 0, 512, 256);
      for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? -32 : 0; x < 512; x += 64) { tg.fillStyle = `hsl(45, 12%, ${70 + rnd() * 10}%)`; tg.fillRect(x + 2, y + 2, 60, 28); }
      const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace; tt.wrapS = tt.wrapT = THREE.RepeatWrapping; tt.repeat.set(14, 5);
      add(mesh(new THREE.PlaneGeometry(60, 5), new THREE.MeshPhysicalMaterial({ map: tt, roughness: 0.35, clearcoat: 0.5 }), aim.x, 2.5, back + 0.05));
      // fluorescent strips overhead, and the cold light they throw
      for (let k = -4; k <= 4; k++) { const x = aim.x + k * 2.2; add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.08), glowMat("#EAF2FF"))).position.set(x, 3.4, edge + 0.6); disc(x, 3.4, edge + 0.6, "#EAF2FF", 0.16, 0.5); }
      [-1, 0, 1].forEach((k) => practical(0xdfe8ff, 10, aim.x + k * 3, 3.2, edge + 0.8, 8));
      break;
    }
    case "rally": {
      // the backs of a crowd in the foreground, either side of a gap, and stage lights staring into the lens
      const crowdMat = darkMat("#0E0C10");
      const front = aim.z + 2.2;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 18; k++) {
        const x = aim.x + (k - 8.5) * 0.46 + (rnd() - 0.5) * 0.18 + (r % 2) * 0.23;
        if (Math.abs(x - aim.x) < 0.9 + r * 0.25) continue;
        const z = front + r * 0.55, h = 1.25 + rnd() * 0.2 - r * 0.08;
        const sh = add(mesh(new THREE.SphereGeometry(0.24, 16, 10), crowdMat, x, h - 0.32, z)); sh.scale.set(1, 0.55, 0.6);
        add(mesh(new THREE.CylinderGeometry(0.2, 0.22, h - 0.4, 12), crowdMat, x, (h - 0.4) / 2, z));
        add(mesh(new THREE.SphereGeometry(0.105, 14, 10), crowdMat, x, h - 0.1, z));
        if (rnd() > 0.85) { const sign = add(mesh(new THREE.BoxGeometry(0.46, 0.3, 0.02), clayMat(rnd() > 0.5 ? RED : BLUE), x, h + 0.35, z)); sign.add(rod(0.01, 0.4, darkMat(), 0, -0.56, 0)); }
      }
      // a dark backdrop with a truss of lights
      add(mesh(new THREE.BoxGeometry(span * 3 + 4, 0.12, 0.12), metalMat("#1E1C20"), aim.x, 4.3, back + 0.5));
      for (let k = 0; k < 9; k++) { const x = aim.x + (k - 4) * 1.1; add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 16), darkMat(), x, 4.15, back + 0.6)); disc(x, 4.05, back + 0.75, k % 3 === 1 ? "#9FB2FF" : "#FFF2DD", 0.32, 0.9); }
      [-1, 1].forEach((sd) => practical(sd < 0 ? RED : BLUE, 8, aim.x + sd * 2.5, 3, back + 1, 6));
      break;
    }
    default:
  }
  // the soft discs of out-of-focus lights
  if (bokeh.length) {
    const tex = bokehTexture();
    bokeh.forEach((b) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: b.color, transparent: true, opacity: b.opacity * 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); sp.position.set(b.x, b.y, b.z); sp.scale.setScalar(b.size); scene.add(sp); });
  }
  return { flags };
}

// ---------- the scene ----------
export async function prepare3d(spec, assets = {}, background = null) {
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  const scene = new THREE.Scene();
  // the 2D background (gradient and light) painted behind the 3D, so depth of field and fog sit on it
  if (background) { const bt = new THREE.CanvasTexture(background); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
  scene.fog = new THREE.FogExp2(0x0b090d, 0.035);
  // soft studio reflections on every surface
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex; scene.environmentIntensity = 0.22;
  pmrem.dispose();
  const hemi = new THREE.HemisphereLight(0xffffff, 0x120c10, 0.18); scene.add(hemi);
  // lights are placed once the scene's extent is known (below)
  const lights = new THREE.Group(); scene.add(lights);

  const byId = {};
  const items = []; // { obj, start, kind, data }
  const labels = []; // drawn flat over the render, crisp and never blurred
  const cueAt = (cue, fallback) => {
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9$%.' ]/g, " ").split(/\s+/).filter(Boolean);
    const cov = norm(spec.covers), want = norm(cue);
    if (want.length && cov.length) for (let k = 0; k + want.length <= cov.length; k++) if (want.every((w, i) => cov[k + i] === w)) return { frac: k / cov.length };
    return { at: fallback };
  };

  // figures
  for (const [i, f] of (spec.figures || []).slice(0, 8).entries()) {
    const fig = buildFigure({ color: f.color });
    // a saved look for this person, unless the scene gives one
    const saved = assets.looks && f.label ? assets.looks[String(f.label).trim().toLowerCase()] : null;
    applyLook(fig, { ...(saved || {}), ...(f.look || {}) });
    fig.position.set(+f.x || 0, 0, +f.z || 0);
    fig.rotation.y = rad(+f.facing || 0);
    fig.scale.setScalar(+f.scale || 1);
    scene.add(fig);
    const photo = assets.photos && assets.photos[f.id] ? await loadImage(assets.photos[f.id]) : f.photo ? await loadImage(f.photo) : null;
    if (photo) { const ph = photoHead(photo); ph.position.y = 0.06; fig.userData.joints.head.add(ph); fig.userData.joints.skull.visible = false; }
    if (f.label) { const a = new THREE.Object3D(); a.position.set(0, 2.05, 0); fig.add(a); labels.push({ anchor: a, text: f.label, style: "tag", color: f.labelColor || (f.color && f.color !== "clay" && f.color !== "white" ? f.color : null), owner: fig }); }
    byId[f.id || `f${i + 1}`] = fig;
    items.push({ obj: fig, kind: "figure", data: f, cue: cueAt(f.cue, 0.2 + i * 0.3) });
  }

  // props
  for (const [i, p] of (spec.props || []).slice(0, 14).entries()) {
    let obj = null;
    const col = p.color || "red";
    const sz = +p.size || 1;
    switch (p.type) {
      case "frame": obj = frameShape(1.6 * sz, 0.9 * sz, 0.16 * sz, 0.12 * sz, glossMat(col)); obj.rotation.x = rad(p.tilt != null ? p.tilt : -70); break;
      case "icon": { const ic = ICONS[p.icon] || ICONS.warning; obj = svgShape([...ic.line], 0.14 * 256 / sz, glossMat(col)); obj.scale.setScalar(sz); break; }
      case "box": case "block": obj = new THREE.Mesh(new RoundedBoxGeometry(p.w || sz, p.h || sz, p.d || sz, 4, 0.04), p.gloss ? glossMat(col) : clayMat(p.color || "dark")); obj.position.y = (p.h || sz) / 2; break;
      case "podium": { obj = new THREE.Group(); const tiers = p.tiers || [{ h: 0.5 }, { h: 0.75 }, { h: 0.35 }]; tiers.forEach((tt, k) => { const m = new THREE.Mesh(new RoundedBoxGeometry(0.9, tt.h, 0.8, 4, 0.03), clayMat(k === 1 ? col : "dark")); m.position.set((k - 1) * 0.95, tt.h / 2, 0); m.castShadow = m.receiveShadow = true; obj.add(m); }); break; }
      case "stairs": { obj = new THREE.Group(); const n = p.steps || 5; for (let k = 0; k < n; k++) { const m = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.2 * (k + 1), 0.4, 3, 0.02), clayMat(k === n - 1 ? col : "dark")); m.position.set(0, 0.1 * (k + 1), -k * 0.4); m.castShadow = m.receiveShadow = true; obj.add(m); } break; }
      case "wall": obj = new THREE.Mesh(new RoundedBoxGeometry(p.w || 3, p.h || 1.6, 0.2, 4, 0.03), clayMat(p.color || "dark")); obj.position.y = (p.h || 1.6) / 2; break;
      case "ring": obj = new THREE.Mesh(new THREE.TorusGeometry(0.6 * sz, 0.07 * sz, 24, 80), glossMat(col)); break;
      case "pillar": obj = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * sz, 0.22 * sz, p.h || 2, 32), clayMat(p.color || "clay")); obj.position.y = (p.h || 2) / 2; break;
      case "arrow": { const s = new THREE.Shape(); s.moveTo(0, 0.12); s.lineTo(0.6, 0.12); s.lineTo(0.6, 0.28); s.lineTo(1, 0); s.lineTo(0.6, -0.28); s.lineTo(0.6, -0.12); s.lineTo(0, -0.12); s.closePath(); obj = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02 }), glossMat(col)); obj.scale.setScalar(sz); break; }
      case "spotlight": { obj = new THREE.Group(); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9 * sz, 3.4, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); cone.position.y = 1.7; obj.add(cone); const pool = new THREE.Mesh(new THREE.CircleGeometry(0.95 * sz, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.005; obj.add(pool); const sl = new THREE.SpotLight(0xffffff, 45, 0, 0.42, 0.55, 2); sl.position.set(0, 3.6, 0); sl.castShadow = true; sl.target.position.set(0, 0, 0); obj.add(sl); obj.add(sl.target); break; }
      case "text": case "label": { obj = new THREE.Object3D(); labels.push({ anchor: obj, text: p.text, style: p.type === "text" ? "text" : "tag", color: p.color || (p.type === "text" ? "white" : "red"), size: sz, owner: obj }); break; }
      case "card": {
        const img = assets.cards && assets.cards[p.id || `p${i + 1}`] ? await loadImage(assets.cards[p.id || `p${i + 1}`]) : p.image ? await loadImage(p.image) : null;
        const src = img || textCard({ outlet: p.outlet, headline: p.headline, deck: p.deck, date: p.date, light: p.style !== "blue" });
        const aspect = (img ? img.width / img.height : src.width / src.height);
        const wM = (p.w || 2) * sz, hM = wM / aspect;
        const tex = new THREE.Texture(src); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
        // the printed face is lit evenly so the headline always reads; the edges take the scene's light
        const front = new THREE.MeshBasicMaterial({ map: tex, color: 0xdedad4, toneMapped: false }), side = clayMat("clay");
        obj = new THREE.Mesh(new RoundedBoxGeometry(wM, hM, 0.025, 2, 0.012), [side, side, side, side, front, side]);
        obj.castShadow = true;
        obj.rotation.set(rad(p.rx != null ? p.rx : -6), rad(p.ry != null ? p.ry : (i % 2 ? -18 : 18)), rad(p.rz != null ? p.rz : (i % 2 ? 3 : -3)));
        break;
      }
      case "mics": case "microphones": obj = micCluster(Math.max(1, Math.min(8, +p.count || 5)), p.on ? 0.3 : 1.3); break;
      case "lectern": obj = lectern(p.color || "red", !!p.seal); break;
      case "desk": obj = desk(p.color || "wood", p.w || 1.6); break;
      case "chair": obj = chair(); break;
      case "flag": obj = flag(p.flag || (p.color ? "solid" : "us"), p.color); break;
      case "tvcamera": case "camera": obj = tvCamera(); break;
      case "gavel": obj = gavel(); break;
      case "scales": {
        obj = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.6, 24), clayMat("clay")); post.position.y = 0.8; post.castShadow = true; obj.add(post);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.08, 40), clayMat("dark")); base.position.y = 0.04; obj.add(base);
        const beam = new THREE.Group(); beam.position.y = 1.6; obj.add(beam);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.05), clayMat("clay")); bar.castShadow = true; beam.add(bar);
        [-0.9, 0.9].forEach((x, k) => { const pan = new THREE.Group(); pan.position.set(x, 0, 0); beam.add(pan); const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.06, 40), glossMat(k ? "blue" : "red")); dish.position.y = -0.55; dish.castShadow = true; pan.add(dish); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.55, 8), clayMat("soft")); rod.position.y = -0.27; pan.add(rod); });
        obj.userData.beam = beam; obj.userData.tip = +p.tip || 12;
        break;
      }
      default:
    }
    if (!obj) continue;
    obj.position.x += +p.x || 0; obj.position.y += +p.y || 0; obj.position.z += +p.z || 0;
    // "on": stand this prop on top of another (microphones on a lectern, a gavel on a desk)
    const under = p.on && byId[p.on];
    if (under) { const ub = new THREE.Box3().expandByObject(under); obj.position.x = (p.x != null ? +p.x : (ub.min.x + ub.max.x) / 2); obj.position.z = (p.z != null ? +p.z : (ub.min.z + ub.max.z) / 2 + (p.type === "mics" || p.type === "microphones" ? 0.12 : 0)); obj.position.y = (under.userData.top != null ? under.position.y + under.userData.top : ub.max.y) + (+p.y || 0); }
    if (p.rotate != null && p.type !== "card") obj.rotation.y = rad(+p.rotate);
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(obj);
    byId[p.id || `p${i + 1}`] = obj;
    items.push({ obj, kind: p.type, data: p, cue: cueAt(p.cue, 0.15 + i * 0.25) });
  }

  // strings and ropes, rebuilt each frame so they follow the figures
  const links = [];
  for (const l of (spec.links || []).slice(0, 12)) {
    const from = byId[l.from], to = byId[l.to];
    if (!from || !to) continue;
    const mat = glossMat(l.color || (l.type === "rope" ? "clay" : "blue"));
    const group = new THREE.Group(); scene.add(group);
    links.push({ ...l, fromObj: from, toObj: to, group, mat, cue: cueAt(l.cue, null) });
  }

  // camera: a longer lens than before, so the stage compresses and the background falls out of focus
  const FOV = 26;
  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 80);
  const box = new THREE.Box3();
  items.forEach((it) => box.expandByObject(it.obj));
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -1), new THREE.Vector3(2, 2, 1));
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  // frame everything with room for the title above and the source below
  const fit = Math.max(size.y * 1.42, (size.x / (W / H)) * 1.4, 2.2);
  const dist = fit / (2 * Math.tan(rad(FOV / 2)));
  centre.y += size.y * 0.06;
  const base = { target: centre.clone(), dist: dist * 1.05, yaw: rad(spec.yaw != null ? spec.yaw : spec.set && spec.set !== "studio" ? 6 : 18), pitch: rad(spec.pitch != null ? spec.pitch : spec.set && spec.set !== "studio" ? 4 : 8) };

  // ---------- the stage ----------
  // "studio" is a lit sweep in red and blue. Any other set ("press", "court",
  // "office", "street", "rally", "dark") is a dark room lit by one hard light
  // from above, the way a documentary reconstruction is shot.
  const SETS = ["studio", "press", "court", "office", "street", "rally", "subway", "dark"];
  const set = SETS.includes(spec.set) ? spec.set : "studio";
  const mood = spec.light === "studio" || spec.light === "spot" ? spec.light : set === "studio" ? "studio" : "spot";
  const dark = mood === "spot";
  if (dark) { scene.environmentIntensity = 0.05; scene.fog = new THREE.FogExp2(0x060507, 0.05); hemi.intensity = 0.02; renderer.toneMappingExposure = 0.85; }
  const back = box.min.z - (set === "studio" || set === "dark" ? 2.6 : set === "subway" ? Math.max(1.4, Math.max(3, size.x) * 0.25) + 0.6 + 3.8 : 3.6), rCurve = set === "subway" ? 0.3 : 2.4, wide = 60;
  // the profile in (z, y): floor toward the camera, a quarter curve, then the wall
  const prof = [[18, 0]];
  for (let k = 0; k <= 24; k++) { const a = (k / 24) * (Math.PI / 2); prof.push([back + rCurve - Math.sin(a) * rCurve, rCurve - Math.cos(a) * rCurve]); }
  prof.push([back, 14]);
  const vtx = [], idx = [], uvs = [];
  prof.forEach(([z, y], k) => { vtx.push(-wide / 2, y, z, wide / 2, y, z); uvs.push(0, k / prof.length, 1, k / prof.length); });
  for (let k = 0; k < prof.length - 1; k++) { const i0 = k * 2; idx.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3); }
  const cgeo = new THREE.BufferGeometry(); cgeo.setAttribute("position", new THREE.Float32BufferAttribute(vtx, 3)); cgeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); cgeo.setIndex(idx); cgeo.computeVertexNormals();
  const cyc = new THREE.Mesh(cgeo, new THREE.MeshPhysicalMaterial({ color: dark ? 0x0d0b0f : 0x18141b, roughness: set === "street" ? 0.25 : 0.58, metalness: 0, clearcoat: set === "street" ? 0.8 : 0.25, clearcoatRoughness: 0.45, side: THREE.DoubleSide }));
  cyc.receiveShadow = true; scene.add(cyc);
  if (!dark) {
    // a faint ring on the floor under the action, like a stage mark
    const mark = new THREE.Mesh(new THREE.RingGeometry(Math.max(1.4, size.x * 0.55), Math.max(1.42, size.x * 0.55) + 0.012, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2; mark.position.set(centre.x, 0.003, (box.min.z + box.max.z) / 2); scene.add(mark);
  }

  // ---------- light ----------
  const aim = new THREE.Vector3(centre.x, Math.min(1.1, centre.y), (box.min.z + box.max.z) / 2);
  const spot = (color, intensity, pos, angle, penumbra, shadow, at = aim) => {
    const l = new THREE.SpotLight(color, intensity, 0, angle, penumbra, 2);
    l.position.copy(pos); l.target.position.copy(at); lights.add(l); lights.add(l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.02; l.shadow.radius = 6; l.shadow.camera.near = 1; l.shadow.camera.far = 30; }
    return l;
  };
  const span = Math.max(3, size.x);
  let keyFrom;
  if (dark) {
    // one hard light from almost straight above, on the subject ("spotOn") or the middle of the action
    const subj = spec.spotOn && byId[spec.spotOn] ? new THREE.Box3().expandByObject(byId[spec.spotOn]) : null;
    const at = subj ? subj.getCenter(new THREE.Vector3()).setY(0.9) : aim.clone();
    keyFrom = new THREE.Vector3(at.x, 6.8, at.z + 1.6);
    const cone = Math.min(32, Math.max(13, Math.atan((subj ? Math.max(0.7, (subj.max.x - subj.min.x) / 2) : span / 2.2) / 5.8) * 180 / Math.PI + 4));
    spot(0xfff6ec, 260, keyFrom, rad(cone), 0.3, true, at);
    // faint red and blue edges from behind, and a whisper of fill so the shadow side has shape
    spot(RED, 28, new THREE.Vector3(aim.x - span * 0.9, 4.5, aim.z - 4), rad(30), 0.8, false);
    spot(BLUE, 34, new THREE.Vector3(aim.x + span * 0.9, 4.5, aim.z - 4), rad(30), 0.8, false);
    const fill = new THREE.DirectionalLight(0xc8d2ff, 0.06); fill.position.set(aim.x + 4, 2, aim.z + 8); lights.add(fill);
  } else {
    // key: a warm white spot from high front-left; its edge falls off across the floor
    keyFrom = new THREE.Vector3(aim.x - span * 0.7, 7.5, aim.z + 5.5);
    spot(0xfff3e6, 190, keyFrom, rad(28), 0.85, true);
    // red and blue rims from behind, high: they draw a coloured edge round every figure
    spot(RED, 110, new THREE.Vector3(aim.x - span * 0.9, 5.5, aim.z - 4.5), rad(30), 0.7, false);
    spot(BLUE, 130, new THREE.Vector3(aim.x + span * 0.9, 5.5, aim.z - 4.5), rad(30), 0.7, false);
    // washes on the back wall: big pools of red and blue behind the action
    const wash = (color, x) => { const l = new THREE.SpotLight(color, 70, 0, rad(34), 1, 2); l.position.set(x, 1.2, aim.z + 3); l.target.position.set(x * 1.3, 3.2, back); lights.add(l); lights.add(l.target); };
    wash(RED, aim.x - span * 0.6); wash(BLUE, aim.x + span * 0.6);
    // a soft fill from the camera side so shadows never go dead black
    const fill = new THREE.DirectionalLight(0xc8d2ff, 0.28); fill.position.set(aim.x + 4, 2, aim.z + 8); lights.add(fill);
  }
  let ss = 23; const srnd = () => ((ss = (ss * 16807) % 2147483647) / 2147483647);
  const setInfo = buildSet(scene, set, { aim, span, back, rnd: srnd });

  // ---------- atmosphere ----------
  // a shaft of light from the key, and dust drifting through it
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xfff1e0) }, uStrength: { value: dark ? 0.09 : 0.07 } },
    vertexShader: "varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform vec3 uColor; uniform float uStrength; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 2.5); float fall = pow(vY, 1.6); gl_FragColor = vec4(uColor * edge * fall * uStrength, 1.0); }",
  });
  const target = dark ? keyFrom.clone().setY(0) : aim;
  const shaftLen = dark ? 6.8 : 9;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, dark ? Math.max(1.0, Math.tan(rad(16)) * 6.8) : Math.max(1.6, span * 0.45), shaftLen, 48, 1, true), shaftMat);
  const from = keyFrom, dir = (dark ? new THREE.Vector3(0, -1, -0.2).normalize() : target.clone().sub(from).normalize());
  shaft.position.copy(from.clone().add(dir.clone().multiplyScalar(shaftLen / 2)));
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  scene.add(shaft);
  const dustN = 420, dpos = new Float32Array(dustN * 3);
  let ds = 11; const drnd = () => ((ds = (ds * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < dustN; k++) { dpos[k * 3] = aim.x + (drnd() - 0.5) * span * 2.2; dpos[k * 3 + 1] = drnd() * 4.5; dpos[k * 3 + 2] = aim.z + (drnd() - 0.5) * 6; }
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute("position", new THREE.BufferAttribute(dpos, 3));
  const dc = document.createElement("canvas"); dc.width = dc.height = 64; const dg = dc.getContext("2d"), dgr = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
  dgr.addColorStop(0, "rgba(255,255,255,1)"); dgr.addColorStop(0.35, "rgba(255,255,255,0.35)"); dgr.addColorStop(1, "rgba(255,255,255,0)"); dg.fillStyle = dgr; dg.fillRect(0, 0, 64, 64);
  const dust = new THREE.Points(dgeo, new THREE.PointsMaterial({ size: 0.035, map: new THREE.CanvasTexture(dc), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff4e8 }));
  scene.add(dust);

  // ---------- finish ----------
  // ambient occlusion (contact shadows where things meet), depth of field, and a gentle bloom on the lit edges
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1); composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, W, H);
  ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1.5, scale: 1.2, samples: 16 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  // a stray highlight can come out as NaN or infinity; clamp it here, or bloom smears it over the whole frame
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, 0.0, 12.0), clamp(c.a, 0.0, 1.0)); }",
  }));
  const bokeh = new BokehPass(scene, camera, { focus: base.dist, aperture: 0.0011, maxblur: 0.006 });
  composer.addPass(bokeh);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.16, 0.5, 1.25));
  composer.addPass(new OutputPass());

  return { renderer, composer, scene, camera, bokeh, items, links, byId, base, spec, canvas, cueAt, labels, screenLabels: [], dust, envTex, flags: setInfo.flags };
}

// Where the camera is at time t: settle in, drift, and follow the scene's moves.
function cameraAt(r, t, dur) {
  const { base, spec } = r;
  let target = base.target.clone(), dist = base.dist * (1.12 - 0.1 * ease(t / 2.2)), yaw = base.yaw + rad(-6 * ease(t / 2.2)), pitch = base.pitch;
  const moves = (Array.isArray(spec.camera) ? spec.camera : []).map((m) => {
    const c = r.cueAt(m.cue, m.at != null ? +m.at : null);
    const when = c.frac != null ? Math.max(0, c.frac * dur - 0.25) : c.at;
    return when == null ? null : { ...m, when };
  }).filter(Boolean).sort((a, b) => a.when - b.when);
  moves.forEach((m) => {
    if (t < m.when) return;
    const u = ease((t - m.when) / 1.4);
    let tg = base.target, d = base.dist;
    const obj = m.focus != null && m.focus !== "all" ? r.byId[m.focus] : null;
    if (obj) { const bx = new THREE.Box3().expandByObject(obj); tg = bx.getCenter(new THREE.Vector3()); const s = bx.getSize(new THREE.Vector3()); d = Math.max(2.8, Math.max(s.y * 1.6, (s.x / (W / H)) * 1.6) / (2 * Math.tan(rad(13)))); tg = tg.clone(); tg.y += s.y * 0.06; }
    d /= Math.max(0.6, +m.zoom || 1);
    target = target.clone().lerp(tg, u); dist = dist + (d - dist) * u;
    if (m.orbit != null) yaw = yaw + rad(+m.orbit) * u;
  });
  // the slow orbit and hand-held drift that keep it alive
  yaw += rad(4) * (t / Math.max(1, dur)) + rad(0.6) * Math.sin(t * 0.5);
  pitch += rad(0.4) * Math.sin(t * 0.37);
  return { target, dist, yaw, pitch };
}

export function render3d(r, t, dur) {
  // figures and props arrive on their cues: they rise, scale and fade in
  r.items.forEach((it) => {
    const start = it.cue.frac != null ? Math.max(0, it.cue.frac * dur - 0.25) : it.cue.at;
    const p = easeOut((t - start) / 0.7);
    const d = it.data;
    if (!it.basePos) { it.basePos = it.obj.position.clone(); it.baseScale = it.obj.scale.clone(); }
    it.obj.visible = p > 0.001;
    it.obj.position.copy(it.basePos);
    if (it.kind === "figure") {
      // walking figures cross the stage between their start and "walkTo"
      if (d.walkTo) { const u = ease((t - start) / Math.max(1.5, +d.walkTime || 3)); it.obj.position.x = it.basePos.x + ((+d.walkTo[0] || 0) - it.basePos.x) * u; it.obj.position.z = it.basePos.z + ((+d.walkTo[1] || 0) - it.basePos.z) * u; }
      applyPose(it.obj, d.walkTo && t < start + Math.max(1.5, +d.walkTime || 3) ? "walk" : d.pose || "stand", t);
      it.obj.position.y = -0.25 * (1 - p);
      it.obj.traverse((o) => { if (o.material && !o.isSprite) { o.material.transparent = p < 1; o.material.opacity = p; } else if (o.isSprite) o.material.opacity = p; });
    } else {
      it.obj.position.y = it.basePos.y + (d.float ? 0.04 * Math.sin(t * 1.3 + it.basePos.x) : 0) + 0.35 * (1 - p) * (d.type === "card" || d.type === "frame" || d.type === "icon" || d.type === "text" || d.type === "label" ? 1 : -1);
      const s = 0.85 + 0.15 * p; it.obj.scale.set(it.baseScale.x * s, it.baseScale.y * s, it.baseScale.z * s);
      it.obj.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.transparent = true; if (m.userData.baseOpacity == null) m.userData.baseOpacity = m.opacity; m.opacity = m.userData.baseOpacity * p; }); } });
      if (d.type === "scales" && it.obj.userData.beam) {
        const tip = rad(it.obj.userData.tip) * ease((t - start - 0.6) / 1.6);
        it.obj.userData.beam.rotation.z = tip + rad(1.2) * Math.sin(t * 2);
        it.obj.userData.beam.children.forEach((c) => { if (c.type === "Group") c.rotation.z = -it.obj.userData.beam.rotation.z; });
      }
      if (d.spin) it.obj.rotation.y += 0; // reserved
    }
  });
  r.scene.updateMatrixWorld(true);
  // strings from a controller to a figure's head, hands and knees; ropes between hands
  r.links.forEach((l) => {
    l.group.clear();
    const fromIt = r.items.find((x) => x.obj === l.fromObj), toIt = r.items.find((x) => x.obj === l.toObj);
    const shown = Math.min(fromIt ? fromIt.obj.visible : 1, toIt ? toIt.obj.visible : 1);
    if (!shown) return;
    const lstart = l.cue && l.cue.frac != null ? Math.max(0, l.cue.frac * dur - 0.25) : 0.9;
    const grow = ease((t - lstart) / 1.0);
    if (grow <= 0) return;
    const ends = [];
    if (l.type === "rope") {
      const a = l.fromObj.userData.joints ? anchor(l.fromObj, "handR") : l.fromObj.getWorldPosition(new THREE.Vector3());
      const b = l.toObj.userData.joints ? anchor(l.toObj, "handL") : l.toObj.getWorldPosition(new THREE.Vector3());
      ends.push([a, b, 0.018, 0.12]);
    } else {
      // puppet strings: from points under the controller to the figure
      const top = new THREE.Box3().expandByObject(l.fromObj);
      const cx = (top.min.x + top.max.x) / 2, cz = (top.min.z + top.max.z) / 2, y0 = top.min.y;
      const spreadX = (top.max.x - top.min.x) * 0.4, spreadZ = (top.max.z - top.min.z) * 0.4;
      const targets = l.toObj.userData.joints ? ["head", "handL", "handR", "kneeL", "kneeR"] : ["head"];
      targets.forEach((nm, k) => {
        const a = new THREE.Vector3(cx + spreadX * Math.cos(k * 1.3), y0, cz + spreadZ * Math.sin(k * 1.3));
        const b = l.toObj.userData.joints ? anchor(l.toObj, nm) : l.toObj.getWorldPosition(new THREE.Vector3());
        ends.push([a, b, 0.006, -0.05]);
      });
    }
    ends.forEach(([a, b, radius, sag]) => {
      const end = a.clone().lerp(b, grow);
      const mid = a.clone().lerp(end, 0.5); mid.y -= sag * a.distanceTo(end);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, end);
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, radius, 8, false), l.mat); m.castShadow = true;
      l.group.add(m);
    });
  });
  // flags move in a light draught
  (r.flags || []).forEach((c) => waveFlag(c, t));
  r.items.forEach((it) => { if (it.obj.userData.cloth && it.obj.visible) waveFlag(it.obj.userData.cloth, t); });
  // dust drifts slowly upward and sideways
  if (r.dust) { r.dust.position.set(Math.sin(t * 0.21) * 0.15, (t * 0.05) % 0.6, Math.cos(t * 0.17) * 0.1); r.dust.rotation.y = t * 0.01; }
  // camera and focus
  const cam = cameraAt(r, t, dur);
  r.camera.position.set(cam.target.x + cam.dist * Math.sin(cam.yaw) * Math.cos(cam.pitch), cam.target.y + cam.dist * Math.sin(cam.pitch), cam.target.z + cam.dist * Math.cos(cam.yaw) * Math.cos(cam.pitch));
  r.camera.lookAt(cam.target);
  r.bokeh.uniforms.focus.value = cam.dist;
  r.composer.render();
  // where each label sits on screen this frame
  r.camera.updateMatrixWorld();
  r.screenLabels = r.labels.map((l) => {
    const v = l.anchor.getWorldPosition(new THREE.Vector3()).project(r.camera);
    const it = r.items.find((x) => x.obj === l.owner);
    const start = it ? (it.cue.frac != null ? Math.max(0, it.cue.frac * dur - 0.25) : it.cue.at) + 0.3 : 0.5;
    return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, on: v.z < 1, text: l.text, style: l.style, color: l.color, size: l.size || 1, p: easeOut((t - start) / 0.5) };
  });
  return r.canvas;
}

export function dispose3d(r) {
  try { if (r.envTex) r.envTex.dispose(); r.composer.dispose(); r.renderer.dispose(); r.renderer.forceContextLoss(); } catch (e) { /* gone */ }
}
