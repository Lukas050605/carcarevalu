/* Shop & Clean: Beim Klick auf die Kachel öffnet sich der Kofferraum und die Kamera zoomt hinein. */
(() => {
  'use strict';
  const tile = document.querySelector('.tile[data-service="shop"]');
  if (!tile || !document.body.animate) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* Maße beziehen sich auf assets/shop-clean.webp (924 × 616). */
  const RATIO = 924 / 616;
  const FOCUS_X = 0.68;             // Kofferraum-Mitte, bleibt auf schmalen Bildschirmen im Bild
  const BAG_X = .75, BAG_Y = .5;    // Zoom-Ziel: Einkaufstüte
  const BAG = BAG_X * 100 + '% ' + BAG_Y * 100 + '%';

  const css = `
  .ks{position:fixed;inset:0;z-index:50;overflow:hidden;background:#0d0c0a;pointer-events:none}
  .ks-scene{position:absolute;perspective:1300px;will-change:transform}
  .ks-scene::before,.ks-scene::after{content:"";position:absolute;left:0;right:0;z-index:2;pointer-events:none}
  .ks-scene::before{top:-1px;height:19%;background:linear-gradient(#0d0c0a 45%,rgba(13,12,10,0))}
  .ks-scene::after{bottom:-1px;height:12%;background:linear-gradient(rgba(13,12,10,0),#0d0c0a)}
  .ks-scene img{position:absolute;inset:0;width:100%;height:100%;display:block}
  .ks-light{position:absolute;left:43%;top:12%;width:57%;height:68%;
    background:radial-gradient(60% 55% at 62% 40%,rgba(255,214,150,.55),rgba(255,190,120,.12) 55%,transparent 75%);
    mix-blend-mode:screen;opacity:0}
  .ks-lidwrap{position:absolute;inset:0}
  .ks-lid{position:absolute;left:40.9%;top:7.3%;width:59.1%;height:73.5%;transform-origin:50% 0;
    clip-path:polygon(0.4% 0%,100% 0%,100% 100%,26.4% 100%,14.3% 96%,9.2% 78.4%,5.1% 45.3%,1.8% 14.3%);
    background:
      linear-gradient(100deg,rgba(255,196,128,.26),transparent 22%),
      linear-gradient(180deg,rgba(255,255,255,.10),transparent 18%),
      linear-gradient(180deg,#2e2d2f 0%,#45444a 34%,#2a292c 62%,#18171a 100%);
    box-shadow:inset 0 -14px 26px rgba(0,0,0,.55);backface-visibility:hidden}
  .ks-lid::before{content:"";position:absolute;left:10%;right:0;top:63%;height:2.6%;
    background:linear-gradient(90deg,#5a0b08,#ff3b2a 18%,#ff5a3f 50%,#d61f16 85%,#5a0b08);
    box-shadow:0 0 18px 4px rgba(255,50,30,.55);border-radius:3px}
  .ks-lid::after{content:"";position:absolute;left:47%;top:72%;width:16%;height:1.6%;border-radius:3px;
    background:linear-gradient(90deg,#8d8a84,#e4e0d6,#8d8a84);opacity:.75}
  .ks-veil{position:absolute;inset:0;background:#f8f6f0;opacity:0}`;

  let busy = false;

  function layout(scene) {
    const vw = innerWidth, vh = innerHeight;
    /* Hochformat: nicht bis zur vollen Höhe aufblasen, damit Rücklicht und Klappe im Bild bleiben */
    const tall = vw < vh;
    const w = Math.max(vw, vh * RATIO * (tall ? .6 : 1)), h = w / RATIO;
    const fx = tall ? .52 : FOCUS_X;
    const left = Math.min(0, Math.max(vw - w, vw / 2 - fx * w));
    const top = (vh - h) / 2;
    Object.assign(scene.style, {width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px'});
    /* Verschiebung, die die Tüte beim Zoom in die Bildmitte holt */
    return {dx: vw / 2 - (left + BAG_X * w), dy: vh / 2 - (top + BAG_Y * h)};
  }

  function go(href) {
    try { if (window.top !== window) { window.top.location.href = href; return; } } catch {}
    location.href = href;
  }

  tile.addEventListener('click', e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduced.matches) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    const href = tile.href;
    const fallback = setTimeout(() => go(href), 4000);

    if (!document.getElementById('ks-style')) {
      const style = document.createElement('style');
      style.id = 'ks-style';
      style.textContent = css;
      document.head.append(style);
    }
    const r = tile.getBoundingClientRect();
    const box = document.createElement('div');
    box.className = 'ks';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<div class="ks-scene"><img src="' + tile.querySelector('.photo').currentSrc +
      '" alt=""><div class="ks-light"></div><div class="ks-lidwrap"><div class="ks-lid"></div></div></div><div class="ks-veil"></div>';
    const scene = box.querySelector('.ks-scene');
    const shift = layout(scene);
    const pic = scene.querySelector('img');
    (pic.decode ? pic.decode().catch(() => {}) : Promise.resolve()).then(() => start(box, scene, r, href, fallback, shift));
  });

  function start(box, scene, r, href, fallback, shift) {
    const mv = f => 'translate(' + shift.dx * f + 'px,' + shift.dy * f + 'px) ';
    document.body.append(box);
    const radius = getComputedStyle(tile).borderTopLeftRadius || '18px';

    const ease = 'cubic-bezier(.65,0,.2,1)';
    const inset = 'inset(' + r.top + 'px ' + (innerWidth - r.right) + 'px ' + (innerHeight - r.bottom) + 'px ' + r.left + 'px round ' + radius + ')';

    /* 1. Kachel wächst auf Vollbild */
    box.animate([{clipPath: inset}, {clipPath: 'inset(0px 0px 0px 0px round 0px)'}],
      {duration: 560, easing: ease, fill: 'both'});
    box.querySelector('.ks-lidwrap').animate([{opacity: 0}, {opacity: 1}], {duration: 380, easing: 'ease-out', fill: 'both'});
    /* 2. Klappe öffnet sich, Innenlicht geht an */
    box.querySelector('.ks-lid').animate([
      {transform: 'rotateX(0deg)', filter: 'brightness(1)', opacity: 1, offset: 0},
      {transform: 'rotateX(0deg) translateY(-.4%)', filter: 'brightness(1)', opacity: 1, offset: .12},
      {transform: 'rotateX(62deg)', filter: 'brightness(.75)', opacity: 1, offset: .7},
      {transform: 'rotateX(86deg)', filter: 'brightness(.55)', opacity: 0, offset: 1}
    ], {duration: 1100, delay: 450, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'both'});
    box.querySelector('.ks-light').animate([{opacity: 0}, {opacity: 1, offset: .45}, {opacity: .55}],
      {duration: 1300, delay: 700, easing: 'ease-out', fill: 'both'});
    /* 3. Kamera: leicht angeschnitten (offene Klappe oben liegt im dunklen Verlauf), dann Zoom in den Kofferraum */
    scene.style.transformOrigin = BAG;
    scene.animate([
      {transform: mv(0) + 'scale(1.06)', filter: 'blur(0px)'},
      {transform: mv(0) + 'scale(1.1)', filter: 'blur(0px)', offset: .46},
      {transform: mv(.55) + 'scale(1.6)', filter: 'blur(0px)', offset: .7},
      {transform: mv(1) + 'scale(2.5)', filter: 'blur(1.5px)'}
    ], {duration: 2500, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'both'});
    /* 4. Weich in die Shop & Clean-Seite überblenden */
    box.querySelector('.ks-veil').animate([{opacity: 0}, {opacity: 1}],
      {duration: 420, delay: 2150, easing: 'ease-in', fill: 'both'})
      .finished.then(() => { clearTimeout(fallback); go(href); }, () => {});
  }

  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    document.querySelector('.ks')?.remove();
    busy = false;
  });
})();
