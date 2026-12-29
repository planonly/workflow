// The pieces the house transitions and logos are drawn from: printed sheets, the mark, moving pictures, the halftone.
export const OR="#FF5A26",PA="#F5F3EE",INK="#0B0B0C",W=1920,H=1080;
export const cl=(x)=>Math.max(0,Math.min(1,x)),st=(p,a,b)=>cl((p-a)/(b-a)),mix=(a,b,k)=>a+(b-a)*k;
export const io=(x,n=4)=>(x<0.5?Math.pow(2*x,n)/2:1-Math.pow(2-2*x,n)/2),inn=(x,n=3)=>Math.pow(x,n),out=(x,n=4)=>1-Math.pow(1-x,n);
export const LEAN=230,mk=(w,h)=>Object.assign(document.createElement("canvas"),{width:w,height:h});
let seed=9;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
// PRINTED SHEETS: made once. Each has its own ink, grain, a dot screen fading in from one edge, and a lit leading edge.
let T=null;
export function sheets(){
  if(T)return T;
  const make=(w,c0,c1,dot,grain)=>{const v=mk(w,H),c=v.getContext("2d"),g=c.createLinearGradient(0,0,w,H);g.addColorStop(0,c0);g.addColorStop(1,c1);c.fillStyle=g;c.fillRect(0,0,w,H);
    c.fillStyle=dot;const s=26;for(let r=0,y=0;y<H+s;y+=s*0.5,r++)for(let x=(r%2)*s*0.5;x<w;x+=s){const k=Math.max(0,1-x/(w*0.55)),q=s*0.36*Math.pow(k,1.2);if(q>0.6){c.beginPath();c.arc(x,y,q,0,7);c.fill();}}
    for(let i=0;i<w*H/210;i++){c.fillStyle=rnd()>0.5?`rgba(255,255,255,${grain})`:`rgba(0,0,0,${grain})`;c.fillRect(rnd()*w,rnd()*H,1+rnd()*2.4,1+rnd()*2.4);}
    return v;};
  T={or:make(2700,"#FF6E3C","#EE4410","rgba(190,42,0,0.55)",0.10),ink:make(2700,"#1B1B1E","#0A0A0B","rgba(255,90,38,0.20)",0.07),pa:make(2700,"#FBF9F4","#E9E5DB","rgba(11,11,12,0.13)",0.06)};
  return T;
}
// a slanted sheet from x0 to x1 (at the bottom), with the shadow it throws ahead and behind
export function sheet(c,tex,x0,x1,sh=1){
  if(x1-x0<1)return;const path=()=>{c.beginPath();c.moveTo(x0+LEAN,-2);c.lineTo(x1+LEAN,-2);c.lineTo(x1,H+2);c.lineTo(x0,H+2);c.closePath();};
  if(sh)for(const[x,d]of[[x1,1],[x0,-1]]){c.save();c.transform(1,0,-LEAN/H,1,LEAN,0);const g=c.createLinearGradient(x,0,x+d*150,0);g.addColorStop(0,`rgba(0,0,0,${0.5*sh})`);g.addColorStop(1,"rgba(0,0,0,0)");c.fillStyle=g;c.fillRect(d>0?x:x-150,0,150,H);c.restore();}
  c.save();path();c.clip();c.drawImage(tex,x0,0);
  c.transform(1,0,-LEAN/H,1,LEAN,0);const g=c.createLinearGradient(x1-90,0,x1,0);g.addColorStop(0,"rgba(255,255,255,0)");g.addColorStop(1,"rgba(255,255,255,0.28)");c.fillStyle=g;c.fillRect(x1-90,0,90,H);c.restore();
}
export const cam=(c,im,z=1,dx=0,dy=0)=>{const w=W*z,h=H*z;c.drawImage(im,(W-w)/2+dx,(H-h)/2+dy,w,h);};
// a picture moving sideways too fast for a few instants to blend: smeared first by about the distance between them
const thin=new Map();export function smear(c,im,step,key,z,dx){if(step<10){cam(c,im,z,dx);return;}const w=Math.max(12,Math.round(W/(step*1.15)));let v=thin.get(key);if(!v){v=mk(w,540);thin.set(key,v);}if(v.width!==w)v.width=w;const t=v.getContext("2d");t.imageSmoothingQuality="high";t.drawImage(im,0,0,w,540);cam(c,v,z,dx);}
// the picture with its own mirror images round it, so a fast move never shows an edge
export function mirror(c,im,z,dx=0,dy=0){const w=W*z,h=H*z,x0=(W-w)/2+dx,y0=(H-h)/2+dy;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const x=x0+i*w,y=y0+j*h;if(x>W||y>H||x+w<0||y+h<0)continue;c.save();c.translate(x+(i?w:0),y+(j?h:0));c.scale(i?-1:1,j?-1:1);c.drawImage(im,0,0,w+0.6,h+0.6);c.restore();}}
export function mark(c,x,y,s){c.save();c.translate(x-s/2,y-s/2);c.scale(s/100,s/100);c.fillStyle=OR;c.beginPath();c.moveTo(0,0);c.lineTo(100,0);c.lineTo(100,100);c.lineTo(14,100);c.lineTo(14,86);c.lineTo(0,86);c.closePath();c.fill();c.fillStyle=INK;c.fillRect(30,20,16,60);c.fillRect(30,20,44,15);c.fillRect(30,44,34,13);c.restore();}
export function letterF(c,x,y,s,col){c.save();c.translate(x,y);c.scale(s/100,s/100);c.fillStyle=col;c.fillRect(-22,-30,16,60);c.fillRect(-22,-30,44,15);c.fillRect(-22,-6,34,13);c.restore();}
// HALFTONE: the picture as it would print: paper, orange plate a touch out of register, ink plate on top
let small=null;
export function halftone(c,im,cell=15){
  if(!small)small=mk(1,1);
  const gw=Math.ceil(W/cell)+4,gh=Math.ceil(H/cell)+4;small.width=gw;small.height=gh;const s=small.getContext("2d",{willReadFrequently:true});s.filter="contrast(1.35)";s.drawImage(im,0,0,gw,gh);const d=s.getImageData(0,0,gw,gh).data;
  c.drawImage(sheets().pa,0,0);
  const plate=(col,dx,dy,gain,th,off)=>{c.fillStyle=col;c.beginPath();for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){if((x+y)%2)continue;const i=(y*gw+x)*4,l=(0.3*d[i]+0.59*d[i+1]+0.11*d[i+2])/255,k=cl((1-l-th)*gain);if(k<0.04)continue;const r=cell*1.02*Math.sqrt(k),X=x*cell+dx,Y=y*cell+dy;c.moveTo(X+r,Y);c.arc(X,Y,r,0,6.3);}c.fill();};
  plate("rgba(255,90,38,0.92)",7,-5,0.95,0.12);plate(INK,0,0,1.1,0.42);
}
