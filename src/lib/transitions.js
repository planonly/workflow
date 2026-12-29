// The house transitions and logos, in the press look, and the one function that draws a frame of any of them.
// The cut is in the middle of a transition. Same code in the viewer and in the MP4.
import { INK, PA, W, H, LEAN, cl, st, mix, io, inn, out, sheets, sheet, cam, mirror, letterF, halftone, smear, mk } from "./fxKit";
import { LOGOS } from "./logoStings";

// sound: its own, made for it (sfx.js); takes: how many versions of that sound there are, so a run of cuts isn't the same one each time
export const FX_KINDS = [
  { kind: "dissolve", label: "Dissolve", seconds: 0.5, sound: "" },
  { kind: "whip", label: "Whip", seconds: 0.5, sound: "whip", takes: 3 },
  { kind: "press", label: "Press", seconds: 0.9, sound: "press", takes: 3 },
  { kind: "zoom", label: "Push in", seconds: 0.55, sound: "zoom" },
  { kind: "print", label: "Print", seconds: 0.9, sound: "print" },
  { kind: "through", label: "Into the F", seconds: 0.8, sound: "through" },
];
// Logos have their own time: the block after one starts later, so nobody is talked over. lead: how much of it runs
// over the end of the block before, tail: over the start of the one after.
export const STINGS = [
  { kind: "opener", label: "Opener", use: "After the cold open: the name and the desk", seconds: 3, lead: 0.3, tail: 0.4 },
  { kind: "next", label: "Next story", use: "Moving on: only the logo", seconds: 1.15, lead: 0.25, tail: 0.35 },
  { kind: "story", label: "Change of story", use: "A bigger break, with the name", seconds: 1.6, lead: 0.3, tail: 0.4 },
  { kind: "topic", label: "Topic", use: "Names the subject", seconds: 1.7, lead: 0.3, tail: 0.4, words: "Congress", suggest: ["Congress", "White House", "Economy", "World", "Courts"] },
  { kind: "tag", label: "Tag", use: "Just in, Developing, Exclusive", seconds: 1.35, lead: 0.25, tail: 0.35, words: "Just in", suggest: ["Just in", "Developing", "Exclusive", "Live", "Update"] },
  { kind: "breaking", label: "Breaking news", use: "Only when it really is", seconds: 2, lead: 0.25, tail: 0.4 },
  { kind: "close", label: "Sign-off", use: "The end of the video", seconds: 3, lead: 0.3, tail: 0 },
];
// kinds from before these were made, on edits already saved
const WAS = { snap: "whip", slab: "press", columns: "press", dots: "print", sheet: "whip", logo: "through" };
export const fxKind = (k) => FX_KINDS.find((x) => x.kind === (WAS[k] || k)) || null;
export const stingKind = (k) => STINGS.find((x) => x.kind === k) || null;

const cache = new Map();
function ht(key, im) { let v = cache.get(key); if (!v) { v = mk(W, H); cache.set(key, v); } halftone(v.getContext("2d"), im); return v; }

// at(c, p, a, b, S): one instant. The cut is at p = 0.5. blur: how much of a frame the shutter stays open
const KINDS={
  // the workhorse: a whip from one shot to the next
  whip:{label:"Whip",seconds:0.5,shutter:1.1,at(c,p,a,b,S,P,gap){
    const k=io(p,5),v=Math.abs(io(cl(p+0.004),5)-io(cl(p-0.004),5))/0.008*gap*(W+300),o=0.018*Math.sin(st(p,0.62,1)*Math.PI)*(1-p),x=-(k+o)*(W+300),z=1.05;
    smear(c,a,v,"a",mix(1,z,st(p,0,0.4)),x);smear(c,b,v,"b",mix(z,1,out(st(p,0.5,1),3)),x+W+300);
    const e=x+W+150,m=(p-0.5)*-900;sheet(c,sheets().ink,e-215+m*0.5,e-20+m*0.5,1);sheet(c,sheets().or,e-60+m*0.75,e+90+m*0.75,0.8);sheet(c,sheets().pa,e+78+m,e+104+m,0.6);}},
  // the house one, into and out of a source clip: three printed sheets sweep through while both shots drift
  press:{label:"Press",seconds:0.9,shutter:0.8,at(c,p,a,b,S){
    const run=(a0,a1)=>-LEAN-60+io(st(p,a0,a1),3.4)*(W+LEAN+120);
    const l1=run(0,0.52),l2=run(0.06,0.60),l3=run(0.13,0.68),t3=run(0.36,0.90),t2=run(0.42,0.95),t1=run(0.48,1);
    if(p<0.62)cam(c,a,1+0.10*inn(st(p,0,0.6),2),90*inn(st(p,0,0.6),2),0);
    c.save();c.beginPath();c.moveTo(-400,-2);c.lineTo(t1+LEAN,-2);c.lineTo(t1,H+2);c.lineTo(-400,H+2);c.closePath();c.clip();const s=out(st(p,0.42,1),3);cam(c,b,mix(1.13,1,s),mix(-110,0,s),0);c.restore();
    // ink leads, orange is the body, paper trims the back; each travels at its own pace
    sheet(c,S.ink,t1,l1,1);sheet(c,S.or,t2-(t2>t1?0:0),l2,1);sheet(c,S.pa,t3,Math.min(l3,t3+Math.max(0,l3-t3)*0.16+46*(1-Math.abs(2*p-1))),0.7);
    const f=st(p,0.2,0.8);if(l2-t2>600){c.save();c.beginPath();c.moveTo(t2+LEAN,0);c.lineTo(l2+LEAN,0);c.lineTo(l2,H);c.lineTo(t2,H);c.closePath();c.clip();letterF(c,mix(420,1560,io(f,1.6)),H/2+20,1550,"rgba(11,11,12,0.13)");c.restore();}}},
  // pushing in: through one shot into the next, one continuous move
  zoom:{label:"Push in",seconds:0.55,shutter:1.0,at(c,p,a,b){
    if(p<0.5)mirror(c,a,1+1.5*inn(st(p,0,0.5),3.4));else mirror(c,b,1-0.55*Math.pow(1-st(p,0.5,1),3.4));
    const f=Math.max(0,1-Math.abs(p-0.5)/0.17);if(f>0){c.save();c.globalCompositeOperation="screen";const g=c.createRadialGradient(W/2,H/2,120,W/2,H/2,1250);g.addColorStop(0,`rgba(255,214,190,${0.42*f})`);g.addColorStop(0.5,`rgba(255,90,38,${0.34*f})`);g.addColorStop(1,"rgba(255,60,10,0)");c.fillStyle=g;c.fillRect(0,0,W,H);c.restore();}}},
  // the picture goes to print, and the next one comes off the press
  print:{label:"Print",seconds:0.9,shutter:0.5,at(c,p,a,b,S,P){
    const x1=-LEAN-80+io(st(p,0,0.44),3)*(W+LEAN+160),x2=-LEAN-80+io(st(p,0.56,1),3)*(W+LEAN+160),za=1+0.05*p,zb=mix(1.06,1,out(st(p,0.45,1),2)),left=(x,fn)=>{c.save();c.beginPath();c.moveTo(-400,-2);c.lineTo(x+LEAN,-2);c.lineTo(x,H+2);c.lineTo(-400,H+2);c.closePath();c.clip();fn();c.restore();};
    const bar=(x)=>{if(x>-LEAN-70&&x<W+70)sheet(c,S.or,x-16,x+26,0.9);};
    if(p<0.5){cam(c,a,za);left(x1,()=>cam(c,P.a,za));bar(x1);}else{cam(c,P.b,zb);left(x2,()=>cam(c,b,zb));bar(x2);}}},
};
Object.assign(KINDS, LOGOS);

let one = null;
// One frame, p from 0 to 1, into any canvas (w x h in its own units; px: device pixels to a unit). A and B: the picture before
// and after, as anything drawable. n: how many instants the shutter averages (fewer while playing live).
export function drawTransition(c, kind, p, w, h, A, B, { fps = 30, n = 14, seconds, words, desk, px = 1 } = {}) {
  if (kind === "dissolve") { c.save(); c.drawImage(A, 0, 0, w, h); c.globalAlpha *= cl(p); c.drawImage(B, 0, 0, w, h); c.restore(); return; }
  const K = KINDS[kind] || KINDS.whip, S = sheets(), span = K.shutter / (fps * (seconds || K.seconds));
  const P = kind === "print" ? { a: p < 0.5 ? ht("a", A) : null, b: p >= 0.5 ? ht("b", B) : null } : null;
  const ow = Math.max(2, Math.round(w * px)), oh = Math.max(2, Math.round(h * px));
  if (!one) one = mk(ow, oh);
  if (one.width !== ow || one.height !== oh) { one.width = ow; one.height = oh; }
  const oc = one.getContext("2d");
  c.save(); c.imageSmoothingQuality = "high";
  // a hard cut hidden in the middle: the two sides never average into each other
  const half = p < 0.5 ? [0, 0.49999] : [0.5, 1], hard = kind === "zoom" || kind === "print";
  for (let i = 0; i < n; i += 1) {
    const q0 = p + span * ((i + 0.5) / n - 0.5), q = hard ? Math.max(half[0], Math.min(half[1], q0)) : cl(q0);
    oc.save(); oc.setTransform(ow / W, 0, 0, oh / H, 0, 0); oc.fillStyle = INK; oc.fillRect(0, 0, W, H);
    K.at(oc, q, A, B, S, P, span / n, { words, desk }); oc.restore();
    c.globalAlpha = 1 / (i + 1); c.drawImage(one, 0, 0, w, h);
  }
  c.restore();
}
