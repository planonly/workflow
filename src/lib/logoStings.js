// The house logos: full-frame stings with their own time on the timeline ("Into the F" is a transition like any other).
import { OR, PA, INK, W, H, LEAN, cl, st, mix, io, inn, out, sheet, cam, mirror, mark, letterF } from "./fxKit";
const run=(t,t0,d,n=3.6)=>-LEAN-60+io(st(t,t0,t0+d),n)*(W+LEAN+120);
const slant=(c,x0,x1)=>{c.beginPath();c.moveTo(x0+LEAN,-2);c.lineTo(x1+LEAN,-2);c.lineTo(x1,H+2);c.lineTo(x0,H+2);c.closePath();};
const font=(c,s,w=800)=>{c.font=`${w} ${s}px IT, "Inter Tight", sans-serif`;};
const text=(c,s,x,y,size,col,{align="center",track=0,w=800}={})=>{font(c,size,w);c.letterSpacing=track+"px";c.textAlign=align;c.fillStyle=col;c.fillText(s,x+(align==="center"?track/2:0),y);c.letterSpacing="0px";};
const wide=(c,s,size,track=0)=>{font(c,size);c.letterSpacing=track+"px";const w=c.measureText(s).width-track;c.letterSpacing="0px";return w;};
const fit=(c,s,size,max,track=0)=>Math.min(size,size*max/wide(c,s,size,track));
// text rising out of a line
const rise=(c,k,y0,h,fn)=>{if(k<=0)return;c.save();c.beginPath();c.rect(-200,y0,W+400,h);c.clip();c.translate(0,h*(1-out(k,4)));fn();c.restore();};
// the block in any two colours
function block(c,x,y,s,bg,fg){c.save();c.translate(x-s/2,y-s/2);c.scale(s/100,s/100);c.fillStyle=bg;c.beginPath();c.moveTo(0,0);c.lineTo(100,0);c.lineTo(100,100);c.lineTo(14,100);c.lineTo(14,86);c.lineTo(0,86);c.closePath();c.fill();if(fg){c.fillStyle=fg;c.fillRect(30,20,16,60);c.fillRect(30,20,44,15);c.fillRect(30,44,34,13);}c.restore();}
// two sheets close over A, hold, and open on B. lead: the first sheet, body: the one that stays
function stage(c,t,a,b,{close=0,cd=0.46,gap=0.08,open,od=0.44,lead,body,hold},draw){
  const c1=run(t,close,cd),c2=run(t,close+gap,cd),closed=t>=close+gap+cd,o1=hold?-1e4:run(t,open,od),o2=hold?-1e4:run(t,open+gap,od),far=W+LEAN+60;
  if(!closed){const k=inn(st(t,close,close+cd+gap),2);cam(c,a,1+0.1*k,80*k,0);}
  if(!hold&&t>open){c.save();slant(c,-400,o2);c.clip();const s=out(st(t,open,open+od+0.2),3);cam(c,b,mix(1.12,1,s),mix(-110,0,s),0);c.restore();}
  sheet(c,lead,Math.max(o2,-LEAN-60),Math.max(o2,closed?far:c1),1);sheet(c,body,Math.max(o1,-LEAN-60),Math.max(o1,closed?far:c2),1);
  c.save();slant(c,Math.max(o1,-900),closed?4000:c2);c.clip();draw();c.restore();
}
const land=(t,t0,d=0.2,from=1.9)=>({k:st(t,t0,t0+d),z:mix(from,1,out(st(t,t0,t0+d),4))});
const shake=(t,t0,amp)=>{const u=t-t0;return u<0||u>0.35?[0,0]:[amp*Math.exp(-u*13)*Math.sin(u*95),amp*0.6*Math.exp(-u*13)*Math.cos(u*78)];};
const glow=(c,x,y,r,col)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,"rgba(255,90,38,0)");c.fillStyle=g;c.fillRect(0,0,W,H);};
const cap=(s)=>String(s||"").toUpperCase();

export const LOGOS={
  // through the F: it opens onto the next shot
  through:{label:"Through the F",seconds:0.8,shutter:1,at(c,p,a,b){
    const t=p*0.8,s=150*Math.exp(4.75*Math.pow(st(t,0.05,0.72),1.25)),k=st(t,0.02,0.14),za=1+0.14*inn(st(t,0,0.5),2),fx=38,fy=50.5;
    mirror(c,a,za);if(k<=0)return;
    const X=W/2,Y=H/2,sc=s*mix(0.2,1,out(k,3))/100;
    c.save();c.shadowColor="rgba(0,0,0,0.5)";c.shadowBlur=60;c.translate(X,Y);c.scale(sc,sc);c.translate(-fx,-fy);c.fillStyle=OR;c.beginPath();c.moveTo(0,0);c.lineTo(100,0);c.lineTo(100,100);c.lineTo(14,100);c.lineTo(14,86);c.lineTo(0,86);c.closePath();c.fill();c.restore();
    c.save();c.translate(X,Y);c.scale(sc,sc);c.translate(-fx,-fy);c.beginPath();c.rect(30,20,16,60);c.rect(30,20,44,15);c.rect(30,44,34,13);c.clip();c.setTransform(c.canvas.width/W,0,0,c.canvas.height/H,0,0);
    const z=mix(1.35,1,out(st(t,0.25,0.8),3));cam(c,b,z);c.fillStyle=`rgba(11,11,12,${1-st(t,0.12,0.36)})`;c.fillRect(0,0,W,H);c.restore();}},
  // on to the next story: only the block
  next:{label:"Next story",seconds:1.15,shutter:0.8,at(c,p,a,b,S){
    const t=p*1.15,L=land(t,0.3,0.18,2.2),d=1+0.05*st(t,0.4,1.1);
    stage(c,t,a,b,{cd:0.4,gap:0.07,open:0.68,od:0.38,lead:S.ink,body:S.or},()=>{letterF(c,W/2+mix(-500,-380,st(t,0,1.1)),H/2+30,1700,"rgba(11,11,12,0.09)");if(L.k>0){c.globalAlpha=st(L.k,0,.3);block(c,W/2,H/2,330*L.z*d,INK,PA);c.globalAlpha=1;}});}},
  // a change of story, with the name
  story:{label:"Change of story",seconds:1.6,shutter:0.8,at(c,p,a,b,S){
    const t=p*1.6,L=land(t,0.34),d=1+0.045*st(t,0.4,1.3);
    stage(c,t,a,b,{open:1.06,lead:S.or,body:S.ink},()=>{if(L.k>0){glow(c,W/2,H/2-58,900,`rgba(255,90,38,${0.20*L.k*(1-0.6*st(t,0.54,1.1))})`);c.globalAlpha=st(L.k,0,.35);mark(c,W/2,H/2-58,250*L.z*d);c.globalAlpha=1;rise(c,st(t,0.5,0.78),H/2+110,110,()=>text(c,"The Founding Press",W/2,H/2+190,88,PA,{track:-1}));const l=out(st(t,0.56,0.88),4)*790*d;c.fillStyle=OR;c.fillRect(W/2-l/2,H/2+236,l,8);}});}},
  // which subject is next
  topic:{label:"Topic",seconds:1.7,shutter:0.8,at(c,p,a,b,S,P,g,o={}){
    const t=p*1.7,w=cap(o.words||"Congress"),L=land(t,0.32,0.2,1.7);
    stage(c,t,a,b,{open:1.18,lead:S.ink,body:S.pa},()=>{const x=run(t,0.2,0.5,3)*0+mix(-760,350,out(st(t,0.16,0.6),4));sheet(c,S.or,-700,x+130*st(t,0.6,1.7)*0.4,0.8);
      if(L.k>0){c.globalAlpha=st(L.k,0,.35);block(c,262,H/2,230*L.z,INK,PA);c.globalAlpha=1;}
      const s=fit(c,w,230,1190,-4),X=650+26*st(t,0.4,1.7);rise(c,st(t,0.42,0.74),H/2-s*0.52,s*1.02,()=>text(c,w,X,H/2+s*0.31,s,INK,{align:"left",track:-4}));
      const l=out(st(t,0.54,0.9),4)*wide(c,w,s,-4);c.fillStyle=OR;c.fillRect(X+6,H/2+s*0.31+44,l,12);
      rise(c,st(t,0.62,0.86),H/2-s*0.52-70,50,()=>text(c,"THE FOUNDING PRESS",X+8,H/2-s*0.52-34,32,INK,{align:"left",track:4}));});}},
  // just in, developing, exclusive, live
  tag:{label:"Just in",seconds:1.35,shutter:0.8,at(c,p,a,b,S,P,g,o={}){
    const t=p*1.35,w=cap(o.words||"Just in"),L=land(t,0.28,0.16,2),h=250,[sx,sy]=shake(t,0.38,10);
    stage(c,t,a,b,{cd:0.4,gap:0.07,open:0.86,od:0.4,lead:S.or,body:S.ink},()=>{const s=fit(c,w,190,1150,-3),tw=wide(c,w,s,-3)+130,tot=h+tw,x0=W/2-tot/2,k=out(st(t,0.4,0.62),4);c.save();c.translate(sx,sy);glow(c,W/2,H/2,1100,"rgba(255,90,38,0.16)");
      if(k>0){c.save();c.beginPath();c.rect(x0+h-1,H/2-h/2,tw*k+1,h);c.clip();c.fillStyle=PA;c.fillRect(x0+h-1,H/2-h/2,tw+1,h);text(c,w,x0+h+62-(1-k)*300,H/2+s*0.36,s,INK,{align:"left",track:-3});c.restore();}
      if(L.k>0){const cx=mix(W/2,x0+h/2,io(st(t,0.38,0.6),3));c.globalAlpha=st(L.k,0,.3);block(c,cx,H/2,h*L.z,OR,INK);c.globalAlpha=1;}c.restore();});}},
  // breaking news: two hits, one a word
  breaking:{label:"Breaking news",seconds:2.0,shutter:0.7,at(c,p,a,b,S){
    const t=p*2,h1=0.36,h2=0.66,A1=land(t,h1-0.1,0.13,1.7),A2=land(t,h2-0.1,0.13,1.7),q1=shake(t,h1,26),q2=shake(t,h2,34);
    stage(c,t,a,b,{cd:0.34,gap:0.05,open:1.5,od:0.42,lead:S.ink,body:S.or},()=>{c.save();c.translate(q1[0]+q2[0],q1[1]+q2[1]);
      const rows=[[238,-1],[994,1]];for(const[y,d]of rows){font(c,214);c.letterSpacing="-5px";c.textAlign="left";c.fillStyle="rgba(11,11,12,0.13)";const s="BREAKING  ",u=c.measureText(s).width;let x=-u+((d>0?t:3-t)*330)%u;for(;x<W+u;x+=u)c.fillText(s,x,y);c.letterSpacing="0px";}
      const bh=430;if(A1.k>0){c.save();const kk=out(A1.k,3);c.translate(W/2,H/2);c.transform(1,0,-LEAN/H,1,0,0);c.shadowColor="rgba(0,0,0,0.45)";c.shadowBlur=70;c.fillStyle=INK;c.fillRect(-1200,-bh/2*kk,2400,bh*kk);c.restore();}
      const s1=214,tw1=wide(c,"BREAKING",s1,-6),tw2=wide(c,"NEWS",s1,-6),sp=58,mb=230,tot=mb+sp+tw1+sp+tw2,k=Math.min(1,1680/tot),z=1+0.03*st(t,h2,1.7);c.save();c.translate(W/2,H/2);c.scale(k*z,k*z);
      const word=(s,L,x,w,col)=>{if(L.k<=0)return;c.save();c.globalAlpha=st(L.k,0,.4);c.translate(x+w/2,0);c.scale(L.z,L.z);text(c,s,-w/2,s1*0.355,s1,col,{align:"left",track:-6});c.restore();};
      if(A1.k>0){c.globalAlpha=st(A1.k,0,.4);block(c,-tot/2+mb/2,0,mb*A1.z,OR,INK);c.globalAlpha=1;}word("BREAKING",A1,-tot/2+mb+sp,tw1,PA);word("NEWS",A2,-tot/2+mb+sp+tw1+sp,tw2,PA);c.restore();
      c.restore();for(const[h,f]of[[h1,0.45],[h2,0.7]]){const u=t-h;if(u>=0&&u<0.12){c.fillStyle=`rgba(255,246,238,${f*(1-u/0.12)})`;c.fillRect(0,0,W,H);}}});}},
  // the top of the video, after the cold open: name and desk
  opener:{label:"Opener",seconds:3.0,shutter:0.8,at(c,p,a,b,S,P,g,o={}){
    const t=p*3,L=land(t,0.5,0.24,2.4),m=io(st(t,0.92,1.32),3.4),desk=cap(o.desk||"News Desk"),d=1+0.04*st(t,0.7,2.6);
    stage(c,t,a,b,{cd:0.52,gap:0.1,open:2.42,od:0.46,lead:S.or,body:S.ink},()=>{
      letterF(c,W/2+mix(-560,-430,st(t,0,3)),H/2+40,1900,"rgba(255,90,38,0.055)");glow(c,W/2,H/2,1200,`rgba(255,90,38,${0.24*L.k*(1-0.55*st(t,0.75,1.8))})`);
      c.save();c.translate(W/2,H/2);c.scale(d,d);c.translate(-W/2,-H/2);const s=120,nw=wide(c,"The Founding Press",s,-1),B=260,sp=54,tot=B+sp+nw,x0=W/2-tot/2,cx=mix(W/2,x0+B/2,m);
      if(m>0){c.save();c.beginPath();c.rect(cx+B/2,0,W,H);c.clip();text(c,"The Founding Press",x0+B+sp-(1-m)*520,H/2+4,s,PA,{align:"left",track:-1});
        const k=out(st(t,1.26,1.56),4),tw=wide(c,desk,46,5)+56;if(k>0){c.save();c.beginPath();c.rect(x0+B+sp+4,H/2+46,tw*k,76);c.clip();c.fillStyle=OR;c.fillRect(x0+B+sp+4,H/2+46,tw,76);text(c,desk,x0+B+sp+32,H/2+100,46,INK,{align:"left",track:5});c.restore();}
        c.restore();}
      if(L.k>0){c.globalAlpha=st(L.k,0,.35);mark(c,cx,H/2,B*mix(1.25,1,m)*L.z);c.globalAlpha=1;}c.restore();});}},
  // the end of the video
  close:{label:"Sign-off",seconds:3.0,shutter:0.8,at(c,p,a,b,S){
    const t=p*3,L=land(t,0.5,0.3,1.5),d=1+0.03*st(t,0.7,3),f=st(t,2.45,2.95);
    stage(c,t,a,b,{cd:0.6,gap:0.12,hold:true,lead:S.or,body:S.ink},()=>{glow(c,W/2,H/2-70,1000,`rgba(255,90,38,${0.18*L.k*(1-0.4*st(t,0.8,2))})`);if(L.k>0){c.globalAlpha=st(L.k,0,.5);mark(c,W/2,H/2-70,300*L.z*d);c.globalAlpha=1;rise(c,st(t,0.86,1.2),H/2+122,120,()=>text(c,"The Founding Press",W/2,H/2+212,96,PA,{track:-1}));const l=out(st(t,1.0,1.5),4)*200;c.fillStyle=OR;c.fillRect(W/2-l/2,H/2+268,l,8);}});
    if(f>0){c.fillStyle=`rgba(0,0,0,${f})`;c.fillRect(0,0,W,H);}}},
};
