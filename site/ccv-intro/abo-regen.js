/* Pflege-Abo: Beim Klick auf die Kachel gleiten die Regentropfen nach oben vom Lack, dann öffnet sich die Abo-Seite.
   Die Tropfen-Animation stammt aus Lukas' eigenem Entwurf und rechnet hier direkt mit dem Foto der Kachel. */
(() => {
'use strict';
const tile = document.querySelector('.tile[data-service="abo"]');
if (!tile) return;
const photo = tile.querySelector('.photo'), page = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function* paintRain(canvas, photo, makeCanvas) {
  const W=427,H=284,S=2,N=W*H,top=0,viewH=H;
  const OX=14.35,OY=.91; // Lage der ursprünglichen Vorlage (399 × 265) im ganzen Foto
  const ctx=canvas.getContext('2d',{alpha:false});
  canvas.width=W*S; canvas.height=viewH*S;
  const tex=makeCanvas(W,H),tx=tex.getContext('2d',{willReadFrequently:true});
  tx.drawImage(photo,0,0,W,H);
  const src=tx.getImageData(0,0,W,H).data;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>(x=clamp(x),x*x*(3-2*x));
  const soft=(a,b,x)=>ease((x-a)/(b-a));
  const sq=x=>x*x;
  const mix=(l,r,f)=>l+(r-l)*f;
  let seed=2173;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);

  // Mittelachse der Karosseriefuge. Die Glanzkanten sind fest mit dem Lack verbunden.
  const gap=y=>391-1.487*(y-150)+.00343*sq(y-150);
  const panel=(x,y)=>y-OY<133 ? -100 : x-OX-gap(y-OY);
  const ui=new Float32Array(N),coverage=new Float32Array(N);
  const light=new Float32Array(N);
  for(let i=0;i<N;i++){
    light[i]=.25*src[4*i]+.64*src[4*i+1]+.11*src[4*i+2];
  }
  // Konturen der sichtbaren großen Tropfen, jeweils x, y, Radien und Neigung.
  const outlines=[
    [267,117.1,23.5,20.8,.22],[200,157.8,21,17.4,-.08],[241,182.5,17.7,16,.22],
    [222.2,74.9,18.3,13.4,.15],[148.2,56.2,16.3,11.9,.05],[167.5,85.8,14.7,11.7,.19],
    [334.5,119.7,12.9,12,.29],[150,130.3,12.5,11.1,-.07],[207,113.1,9.7,9,.19],
    [345.8,156.3,10.4,9.2,.35],[54.1,97,21.6,15.2,-.18],[67.8,50.2,12.8,8.5,.19],
    [11.7,27.7,9.8,6.6,.02],[49.1,35.6,7.4,5.9],[35.8,50.1,7.2,5.5],[20.6,64.4,7.8,5.3,-.17],
    [39,19.5,5.5,4.7],[19.9,37.9,5.1,3.8],[5.3,44.1,4.1],[12.5,50,4.1],[2,66.4,5.8],
    [4.1,116.7,7.9,6.1],[9.6,95.3,5.5,4.3],[6.3,128.8,4.4],[2.5,160.4,8.7,9.1],
    [32.9,127.5,5.2,4.8],[54,135.2,5.7,4.5],[69.1,135.2,5,4.6],[75.2,150.5,8.1,6.2],
    [78.7,116.9,6.6,5.6],[93.4,123.7,5.8,5],[94.4,109.5,6.3,4.7],[107.9,141.4,5.1,4.5],
    [110.5,116.4,4.6,3.8],[110.6,124.4,4.4,3.9],[104.2,98.1,3.8],[94.6,87.7,3.8],
    [87.8,64.4,7.9,5.7,.05],[82,32.9,6.8,5.7],[95.7,46.6,7.8,6.4],[103.2,76.8,5.1,3.9],
    [112.5,59.7,5.3,4.5],[118.1,32,7.7,6.9],[124.9,86.5,7.3,5.5,.08],[125.2,136.3,5.2],
    [123.8,155.8,5.7],[135.8,73.6,5.5,4.7],[152.2,152.3,7.5,7.8],[163.7,37.6,8.2,6.4],
    [173.4,118.6,5.2,4.3],[189,129.9,4.4],[211.8,132.7,5.3],[225.4,121.5,4.1],
    [225.3,105.5,3.4],[248.7,55.8,8.6,7.1],[247.6,152.2,4.7],[265.9,152.9,6.1,6.3],
    [277.6,173.7,6.3],[285.7,139.8,4],[298.8,168.3,6.5],[313.4,144.1,5.1],
    [318.6,133.5,5.3],[311.7,110.8,4.8],[301.8,137.6,3.4],[298.6,88.8,6.3,5.2],
    [306.2,96.1,6.9,5.3,.25],[320.4,82.5,8.5,6.8,.23],[321.6,98.4,4.5],[325.5,158.6,4.6],
    [329.4,176.1,5.8],[314.9,186.9,6.6],[299.6,194.7,5.3],[292.2,73.8,4.8],
    [373.6,111.1,8.1,6.3,.44],[387.4,119.6,6.6,5.1,.38],[391.1,139.4,9.1,7.3,.42],
    [374,148.4,4.6],[364.7,155.5,4.7],[365.3,127.5,4.2],[356.5,204,8.4,7.5,.36],
    [376.8,195.6,6.3],[385.8,176.6,5.5],[395.2,200,4.3],[384.2,214.3,5.2],
    [260.5,229.9,6.4],[225.3,247.6,11.2,8.8,.32],[253.3,245.5,5.7],
    [191,199.3,8.8,6.5],[160.3,229,5],[124,202,9.4,7.2],
    [255.2,27.5,8.2,6.5],[190,22.2,6.1],[306.2,30.1,6.4],[321,36.8,5],
    [361,56,4.9],[377,62,5.9],[227.9,19.8,5.7],[200,19.6,4.5]
  ];
  const drops=[];
  function register([x,y,a,b=a*.9,angle=0]){
    const c=Math.cos(angle),s=Math.sin(angle);
    const r=Math.ceil(Math.max(a,b)*1.24+2);
    // Coverage includes the penumbra at the contact line.
    const d={x,y,a,b,angle,c,s,r,phase:rnd()*6.28,spread:rnd(),index:drops.length};
    drops.push(d);
    for(let v=Math.max(0,(y-r)|0);v<Math.min(y+r+1,H);v++)
    for(let u=Math.max(0,(x-r)|0);u<Math.min(x+r+1,W);u++){
      const dx=u+.5-x,dy=v+.5-y,i=v*W+u;
      const k=Math.sqrt(sq((c*dx+s*dy)/a)+sq((c*dy-s*dx)/b));
      coverage[i]=Math.max(coverage[i],1-soft(.91,1.22+.3/a,k));
    }
  }
  outlines.forEach(([x,y,...rest])=>register([x+OX,y+OY,...rest]));
  // Lokale Kontraste im Foto liefern die Ausgangspunkte der feinen Sprühperlen.
  let candidates=[];
  for(let y=3;y<H-4;y++)for(let x=3;x<W-3;x++){
    let j=x+W*y, g=panel(x,y);
    if(ui[j]>.02||coverage[j]>.05||(g>-4&&g<25))continue;
    const h=light[j],l=light[j+W*2+1];
    let score=Math.abs(h-l)+.5*Math.abs(light[j-1]-light[j+1+W])+
      .4*Math.abs(h-light[j-2*W])+.25*Math.abs(h-light[j+2]);
    score/=(.67+Math.min(1,h/175)*.6)*(.35+.65*soft(246,150,y));
    if(score>30)candidates.push([score,x,y]);
  }
  yield;
  candidates.sort((a,b)=>b[0]-a[0]);
  for(let [score,x,y] of candidates){
    if(drops.length>=740)break;
    const a=1.28+Math.min(2.4,score/76)+rnd()*.46;
    const r=Math.ceil(a*1.23);
    let valid=true;
    for(let k=0;k<9;k++){
      const j=x+(Math.cos(k*.7854)*r|0)+(y+(Math.sin(k*.7854)*r|0))*W;
      if(coverage[j]>.04||ui[j]>.5){valid=false;break}
    }
    if(valid&&coverage[x+y*W]<.05)register([x+.6,y+1.15,a,a*(.76+rnd()*.22),.28*rnd()]);
  }
  // Hintergrundbeleuchtung aus den freien Lackflächen interpolieren.
  // Im Diagonalreflex bleibt der Lichtrahmen fest, auch wenn Wasser davorläuft.
  const channelCount=4;
  function blur(data,r) {
    const tmp=new Float32Array(data.length);
    function pass(a,b,w,h,dx,dy){
      const size=2*r+1;
      for(let y=0;y<h;y++)for(let j=y*dy;j<y*dy+channelCount;j++){
        let sum=a[j]*(r+1);
        for(let x=1;x<=r;x++)sum+=a[j+x*dx];
        for(let x=0;x<w;x++){
          b[j+x*dx]=sum/size;
          sum+=a[j+Math.min(w-1,x+r+1)*dx]-a[j+Math.max(0,x-r)*dx];
        }
      }
    }
    pass(data,tmp,W,H,4,4*W);pass(tmp,data,H,W,4*W,4);
  }
  const tone=new Float32Array(N*4);
  for(let i=0;i<N;i++){
    const x=i%W,y=i/W|0,g=panel(x,y);
    let w=(1-ui[i])*(1-coverage[i]*.995)*(g<-4||g>24?1:.06);
    for(let k=0;k<3;k++)tone[4*i+k]=w*src[4*i+k];
    tone[4*i+3]=w;
  }
  for(const r of [6,7,7]){yield;blur(tone,r)}
  const wide=tone.slice();for(const r of [10,11,11]){yield;blur(wide,r)}
  const dry=makeCanvas(W,H),dctx=dry.getContext('2d'),clear=dctx.createImageData(W,H);
  const wet=makeCanvas(W,H),wctx=wet.getContext('2d'),film=wctx.createImageData(W,H);
  const background=clear.data;
  for(let i=0;i<N;i++){
    if(i%(W*24)===0)yield;
    const x=i%W,y=i/W|0,g=panel(x,y),X=x-OX,Y=y-OY;
    const p=4*i,u=ui[i],f=soft(.004,.26,tone[p+3])*.55;
    const beam=90+.046*Math.max(0,X-45)+.00031*sq(X-40);
    const silver=soft(15,295,X)*soft(78,9,Math.abs(Y-beam))*soft(385,326,X);
    const strip=25+Math.min(X,298)*.48+56*Math.exp(-sq((Y-beam)/20))-Math.max(0,Y-beam)*1.46;
    const fit=Math.max(26,strip);
    const diag=Y-(X-268)*.422,glow=soft(227,275,X)*soft(61,32,diag)*soft(0,7,diag);
    const seam=soft(-6,-1.7,g)*soft(26,21,g);
    const grain=(rnd()+rnd()+rnd()-1.5)*(2.1+soft(235,78,y)*4.3);
    const border=1;
    for(let k=0;k<3;k++){
      let color=mix(wide[p+k]/Math.max(wide[p+3],1e-5),tone[p+k]/Math.max(tone[p+3],1e-5),f);
      if(glow>0){
        let sum=0,w=0;
        for(let t=-16;t<=16;t++){
          let nx=x+t,ny=y+t*.422,yi=Math.floor(ny);
          if(nx<0||nx>=W||yi<0||yi>H-2)continue;
          let b=yi*W+nx,weight=(1-.84*coverage[b])*(1-ui[b])*(1-Math.abs(t)/18);
          w+=weight;sum+=weight*mix(src[4*b+k],src[4*(b+W)+k],ny-yi);
        }
        if(w>.2)color=mix(color,sum/w,glow);
      }
      color=mix(color,fit*[1.10,1.005,.92][k],silver*.39);
      color+=grain; 
      if(seam>0){
        let ref=src[p+k];
        if(Y<168){
          const iy=171+(y%3),ix=Math.min(W-1,Math.round(gap(iy)+g+OX));
          ref=mix(ref,src[4*(ix+(iy+1)*W)+k]*1.16,soft(168,155,Y));
        }
        color=mix(color,ref,seam*border);
      }
      background[p+k]=color;
      // The stationary grain is distinct from the moving caustics.
      film.data[p+k]=mix(color,src[p+k],(1-u)*(1-soft(.02,.97,coverage[i]))*border);
    }
    background[p+3]=film.data[p+3]=255;
  }
  dctx.putImageData(clear,0,0);wctx.putImageData(film,0,0);
  // Eine gemeinsame Textur enthält die Tropfen mit ihren echten Lichtbrechungen.
  const A=900,atlas=makeCanvas(A,A),ac=atlas.getContext('2d');
  const sheet=ac.createImageData(A,A),pixel=sheet.data;
  const lit=makeCanvas(A,A),lc=lit.getContext('2d');
  const moving=lc.createImageData(A,A),lens=moving.data;
  let ax=2,ay=2,line=0;
  let finish=0;
  for(let d of drops){
    if(d.index%30===0)yield;
    const {x,y,a,b,r,c,s,spread,phase}=d;
    const w=2*r;
    if(ax+w+3>A){ax=2;ay+=line+3;line=0}
    d.ax=ax;d.ay=ay;line=Math.max(line,w);
    const ox=Math.round(x)-r,oy=Math.round(y)-r;
    d.offsetX=ox-x; d.offsetY=oy-y;
    for(let v=0;v<w;v++)for(let u=0;u<w;u++){
      let i=ox+u,j=oy+v,dx=i+.5-x,dy=j+.5-y;
      if(j<0||j>=H)continue;
      const p=Math.min(W-1,Math.max(0,i))+j*W;
      let nx=(c*dx+s*dy)/a,ny=(c*dy-s*dx)/b;
      const rho=Math.sqrt(sq(nx)+sq(ny));
      let alpha=1-soft(a>=7?.87:.65,1.14+.6/a,rho);
      if(alpha<=0)continue;
      const q=4*(ax+u+A*(ay+v));
      const ref=Math.floor(281+nx*22)+W*Math.floor(118+ny*20);
      let occluded=(i<0||i>=W)?1:ui[p];
      let g=panel(i,j);
      if(g>0&&g<23)occluded=1;
      for(let k=0;k<3;k++){
        // Bei Überdeckung durch Text oder Kalender dient der große Tropfen als Lichtprobe.
        let replacement=src[ref*4+k]*(.50+.32*soft(218,80,y))*(1-soft(.73,1.1,rho))
          +background[p*4+k]*soft(.73,1.1,rho);
        pixel[q+k]=mix(src[p*4+k],replacement,occluded);
        const sample=src[ref*4+k];
        const shade=soft(92,185,y);
        const strength=Math.max(.96*shade,soft(13,5,a)*.88,occluded*.98);
        // Mit dem Einfallswinkel verschieben sich Spiegelung, Brechung und Lichtsaum.
        const rim=Math.exp(-sq((rho-.85)/.08))*Math.max(0,.35*nx-.79*ny)*82;
        const spark=175*Math.exp(-sq((nx+.27)/.43)-sq((ny-.30)/.18));
        const reflection=sample*(.75+.15*spread)+spark+rim+6;
        lens[q+k]=mix(pixel[q+k],reflection,strength);
      }
      pixel[q+3]=255*alpha;
      lens[q+3]=255*alpha*(.55+.41*soft(1,11,a))*(1-soft(.87,1.08,rho));
    }
    ax+=w+3;
    // Große Tropfen lösen sich zuerst. Die Kapillarwirkung hält feine Perlen länger fest.
    const size=soft(1.7,15,a);
    d.delay=(.025+.29*spread)*(1-.75*size)+.028*rnd();
    d.accel=215+35*size+57*rnd()+9*Math.sin(x*.087);
    if(a>=9){d.accel=251+18*Math.sin(x*.059)+.06*y;d.delay=.016+.045*spread}
    if(d.index===8){d.accel=269;d.delay=.018}
    if(d.index===1){d.accel=236;d.delay=.078}
    if(d.index===2){d.accel=242;d.delay=.096}
    d.amplitude=(.85+.22*a)*(.48+.52*rnd());
    d.slope=.037+.032*Math.sin(x*.032)+(rnd()-.5)*.043;
    d.returnDelay=.16*spread+.07*soft(0,200,y);
    d.accel*=a>=8?.79:1;
    if(y>215)d.accel*=1.17;
    d.duration=Math.pow((y+r+2-top)/d.accel,1/1.53);
    finish=Math.max(finish,d.delay+d.duration);
  }
  ac.putImageData(sheet,0,0);lc.putImageData(moving,0,0);
  drops.sort((a,b)=>a.a-b.a);
  const regrow=Math.max(1.70,finish+.41);
  const total=regrow+.78;

  function frame(t){
    if(t>=total)t=0;
    ctx.setTransform(S,0,0,S,0,-top*S);
    ctx.globalAlpha=1;
    const bloom=t>=regrow;
    const grip=bloom?soft(regrow+.12,total,t):1-soft(.022,.31,t);
    ctx.drawImage(dry,0,top,W,H-top,0,top,W,viewH);
    if(grip>.0001){
      ctx.globalAlpha=grip;
      ctx.drawImage(wet,0,top,W,H-top,0,top,W,viewH);
    }
    // Lights and trajectory are evaluated from the clock, independent of the frame rate.
    for(const d of drops){
      const {x,y,a,b,phase,r}=d;
      let alpha=1,xx=x,yy=y,sx=1,sy=1,drift=0,glint=0,lightMix=0;
      if(bloom){
        const m=soft(0,.52,t-regrow-d.returnDelay);
        if(m<=0)continue;
        alpha=soft(.005,.88,m);
        sx=sy=.59+.41*m;
      }else if(t>d.delay){
        const q=t-d.delay;
        if(q>=d.duration)continue;
        const dy=d.accel*Math.pow(q,1.53);
        const running=soft(0,.19,q);
        const pulse=Math.sin(phase+dy*.072);
        const oscillation=d.amplitude*(Math.sin(dy*.043+phase)-Math.sin(phase));
        lightMix=soft(1,15,dy);
        xx=x+dy*d.slope+oscillation;
        yy=y-dy;
        const retreat=1-Math.min(.29,dy*.0014);
        const tension=running*(.079+.026*pulse)+.037*soft(.015,.092,q)*(1-soft(.10,.19,q));
        sx=retreat*(1-tension*.87);
        sy=retreat*(1+tension*1.14);
        drift=running*(-.026-.045*Math.cos(phase+dy*.043));
        glint=running*(.03+.16*soft(1,.01,Math.abs(yy-(83+sq((xx-53)*.021)))/60)
          +.11*soft(100,196,y)+.036*pulse);
      }
      ctx.setTransform(S*sx,0,S*drift,S*sy,S*xx,S*(yy-top));
      if(lightMix<1){
        ctx.globalAlpha=alpha*(1-lightMix*lightMix);
        ctx.drawImage(atlas,d.ax,d.ay,2*r,2*r,d.offsetX,d.offsetY,2*r,2*r);
      }
      if(lightMix>0){
        ctx.globalAlpha=alpha*lightMix;
        ctx.drawImage(lit,d.ax,d.ay,2*r,2*r,d.offsetX,d.offsetY,2*r,2*r);
      }
      if(glint>.03&&a>5){
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha=Math.min(.48,glint);
        ctx.drawImage(lit,d.ax,d.ay,2*r,2*r,d.offsetX,d.offsetY,2*r,2*r);
        ctx.globalCompositeOperation='source-over';
      }
    }
    ctx.resetTransform();ctx.globalAlpha=1;
  }
  return {frame,total,regrow,count:drops.length,finish};
}

const style = document.createElement('style');
style.textContent = '.tile[data-service=abo]{outline:3px solid transparent;outline-offset:5px;transition:transform .38s var(--ease),box-shadow .4s,outline-color .3s}' +
  '.tile.regen{outline-color:#ac7735!important}' +
  '.tile.regen .symbol{background:#e7c68e;color:#1b180f;border-color:#ffe9be}' +
  '.tile.regen .caption::after{transform:scaleX(1)}' +
  '.tile canvas.photo{opacity:0;animation:none!important}.tile.regen canvas.photo{opacity:1}.tile.regen img.photo{opacity:0}' +
  '@media(max-width:600px){.tile[data-service=abo]{outline-width:2.5px;outline-offset:3px}}';
document.head.append(style);

let scene, canvas, work, failed = false, busy = false;
/* Rechnet die Tropfen aus: ganz (beim Klick) oder in kleinen Häppchen, damit nichts stockt */
function prepare(all) {
  if (scene || failed || !photo.naturalWidth) return;
  try {
    if (!work) {
      canvas = document.createElement('canvas');
      canvas.className = 'photo';
      canvas.setAttribute('aria-hidden', 'true');
      work = paintRain(canvas, photo, (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h}));
    }
    const stop = performance.now() + 8;
    let step;
    do step = work.next(); while (!step.done && (all || performance.now() < stop));
    if (!step.done) return void setTimeout(prepare, 24);
    step.value.frame(0);
    photo.after(canvas);
    scene = step.value;
  } catch { failed = true; }
}
/* Erst rechnen, wenn der Intro-Film durch ist und das Gerät Luft hat */
const wait = setInterval(() => {
  if (page.dataset.scene || page.dataset.warten !== undefined || !photo.complete) return;
  clearInterval(wait);
  if (!reduced.matches) setTimeout(prepare, 1200);
}, 300);

function go() {
  let w = window;
  try { if (window.top !== window && window.top.location.origin) w = window.top; } catch {}
  const u = new URL(tile.href);
  w.location.href = w.location.origin + u.pathname + u.search + u.hash;
}
tile.addEventListener('click', e => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduced.matches) return;
  prepare(true);
  if (!scene) return;              // ohne Animation ganz normal weiter
  e.preventDefault();
  if (busy) return;
  busy = true;
  tile.classList.add('regen');
  const end = scene.finish + .12, start = performance.now();
  const fallback = setTimeout(go, end * 1000 + 1200);
  requestAnimationFrame(function step(now) {
    const t = Math.max(0, (now - start) / 1000);
    scene.frame(Math.min(t, scene.finish + .01));
    if (t < end) return requestAnimationFrame(step);
    clearTimeout(fallback);
    go();
  });
});
addEventListener('pageshow', e => {
  if (!e.persisted) return;
  tile.classList.remove('regen');
  if (scene) scene.frame(0);
  busy = false;
});
})();
