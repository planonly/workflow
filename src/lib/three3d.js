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
import ICONS from "./icons.json";

const W = 1920, H = 1080;
const RED = "#E3261E", BLUE = "#2F5BFF", CLAY = "#E9E6E1";
const colorOf = (c) => ({ red: RED, blue: BLUE, white: CLAY, clay: CLAY, peach: "#FF9A6B", dark: "#2A2530", soft: "#B9B2BE" })[c] || c || CLAY;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeOut = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const rad = (d) => (d * Math.PI) / 180;

// ---------- materials ----------
const clayMat = (c = CLAY) => new THREE.MeshStandardMaterial({ color: colorOf(c), roughness: 0.82, metalness: 0.02 });
const glossMat = (c) => new THREE.MeshStandardMaterial({ color: colorOf(c), roughness: 0.32, metalness: 0.08, emissive: colorOf(c), emissiveIntensity: 0.12 });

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
  if (look.trousers !== false) {
    const tm = clayMat(SUIT[look.trousers] || suit);
    j.hips.children.forEach((c) => { if (c.isMesh) c.material = tm; });
    [j.legL.hip, j.legR.hip, j.legL.knee, j.legR.knee].forEach((g) => g.children.forEach((c) => { if (c.isMesh && c.geometry.type === "CapsuleGeometry") c.material = tm; }));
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

// ---------- the scene ----------
export async function prepare3d(spec, assets = {}, background = null) {
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  // the 2D background (gradient and light) painted behind the 3D, so depth of field and fog sit on it
  if (background) { const bt = new THREE.CanvasTexture(background); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
  scene.fog = new THREE.Fog(0x0d0b0f, 12, 26);

  // light: a soft key from above left, red and blue rims behind, a low fill
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1214, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-4, 7, 5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 8; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 25 });
  scene.add(key);
  const rimR = new THREE.PointLight(RED, 14, 14, 1.6); rimR.position.set(-3.5, 2.4, -2.5); scene.add(rimR);
  const rimB = new THREE.PointLight(BLUE, 14, 14, 1.6); rimB.position.set(3.5, 2.4, -2.5); scene.add(rimB);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(4, 2, 6); scene.add(fill);

  // the stage: a dark floor that catches light and shadow and fades out at its edge
  const fc = document.createElement("canvas"); fc.width = fc.height = 512;
  const fg = fc.getContext("2d"), rg = fg.createRadialGradient(256, 256, 40, 256, 256, 256);
  rg.addColorStop(0, "rgba(255,255,255,1)"); rg.addColorStop(0.6, "rgba(255,255,255,0.6)"); rg.addColorStop(1, "rgba(255,255,255,0)");
  fg.fillStyle = rg; fg.fillRect(0, 0, 512, 512);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: 0x19151c, roughness: 0.9, metalness: 0, alphaMap: new THREE.CanvasTexture(fc), transparent: true }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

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
      case "spotlight": { obj = new THREE.Group(); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9 * sz, 3.4, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); cone.position.y = 1.7; obj.add(cone); const pool = new THREE.Mesh(new THREE.CircleGeometry(0.95 * sz, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.005; obj.add(pool); const sl = new THREE.SpotLight(0xffffff, 30, 8, 0.4, 0.5, 1.5); sl.position.set(0, 3.6, 0); sl.castShadow = true; sl.target.position.set(0, 0, 0); obj.add(sl); obj.add(sl.target); break; }
      case "text": case "label": { obj = new THREE.Object3D(); labels.push({ anchor: obj, text: p.text, style: p.type === "text" ? "text" : "tag", color: p.color || (p.type === "text" ? "white" : "red"), size: sz, owner: obj }); break; }
      case "card": {
        const img = assets.cards && assets.cards[p.id || `p${i + 1}`] ? await loadImage(assets.cards[p.id || `p${i + 1}`]) : p.image ? await loadImage(p.image) : null;
        const src = img || textCard({ outlet: p.outlet, headline: p.headline, deck: p.deck, date: p.date, light: p.style !== "blue" });
        const aspect = (img ? img.width / img.height : src.width / src.height);
        const wM = (p.w || 2) * sz, hM = wM / aspect;
        const tex = new THREE.Texture(src); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
        // the printed face is lit evenly so the headline always reads; the edges take the scene's light
        const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85 }), side = clayMat("clay");
        obj = new THREE.Mesh(new RoundedBoxGeometry(wM, hM, 0.025, 2, 0.012), [side, side, side, side, front, side]);
        obj.castShadow = true;
        obj.rotation.set(rad(p.rx != null ? p.rx : -6), rad(p.ry != null ? p.ry : (i % 2 ? -18 : 18)), rad(p.rz != null ? p.rz : (i % 2 ? 3 : -3)));
        break;
      }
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

  // camera
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);
  const box = new THREE.Box3();
  items.forEach((it) => box.expandByObject(it.obj));
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -1), new THREE.Vector3(2, 2, 1));
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  // frame everything with room for the title above and the source below
  const fit = Math.max(size.y * 1.42, (size.x / (W / H)) * 1.4, 2.2);
  const dist = fit / (2 * Math.tan(rad(15)));
  centre.y += size.y * 0.06;
  const base = { target: centre.clone(), dist: dist * 1.05, yaw: rad(spec.yaw != null ? spec.yaw : 18), pitch: rad(spec.pitch != null ? spec.pitch : 10) };

  // depth of field
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1); composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  const bokeh = new BokehPass(scene, camera, { focus: base.dist, aperture: 0.0024, maxblur: 0.012 });
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());

  return { renderer, composer, scene, camera, bokeh, items, links, byId, base, spec, canvas, cueAt, labels, screenLabels: [] };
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
    if (obj) { const bx = new THREE.Box3().expandByObject(obj); tg = bx.getCenter(new THREE.Vector3()); const s = bx.getSize(new THREE.Vector3()); d = Math.max(2.4, Math.max(s.y * 1.6, (s.x / (W / H)) * 1.6) / (2 * Math.tan(rad(15)))); tg = tg.clone(); tg.y += s.y * 0.06; }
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
  try { r.composer.dispose(); r.renderer.dispose(); r.renderer.forceContextLoss(); } catch (e) { /* gone */ }
}
