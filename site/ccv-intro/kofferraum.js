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
  .ks-shade{position:absolute;left:40.69%;top:7.31%;width:59.31%;height:74.84%;background:#050403;opacity:0;
    -webkit-mask:url(assets/heckklappe.webp) 0 0/100% 100% no-repeat;mask:url(assets/heckklappe.webp) 0 0/100% 100% no-repeat}
  .ks-lid{position:absolute;left:40.69%;top:7.31%;width:59.31%;height:74.84%;transform-origin:50% 0;
    background:url(assets/heckklappe.webp) 0 0/100% 100% no-repeat;backface-visibility:hidden;will-change:transform}
  .ks-veil{position:absolute;inset:0;opacity:0;
    background:linear-gradient(180deg,rgba(13,12,10,.15),rgba(13,12,10,.55)),url(/images/kofferraum-innen.webp) 62% 45%/cover no-repeat #0d0c0a}`;

  let busy = false;

  function layout(scene) {
    const vw = innerWidth, vh = innerHeight;
    /* Hochformat: nicht bis zur vollen Höhe aufblasen, damit Rücklicht und Klappe im Bild bleiben */
    const tall = vw < vh;
    const w = Math.max(vw, vh * RATIO * (tall ? .6 : 1)), h = w / RATIO;
    const fx = tall ? .6 : FOCUS_X;
    const left = Math.min(0, Math.max(vw - w, vw / 2 - fx * w));
    const top = (vh - h) / 2;
    Object.assign(scene.style, {width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px'});
    /* Verschiebung, die die Tüte beim Zoom in die Bildmitte holt */
    return {dx: vw / 2 - (left + BAG_X * w), dy: vh / 2 - (top + BAG_Y * h)};
  }

  function go(href) {
    /* Auf derselben Domain bleiben (www / Vorschau), damit die Shop & Clean-Seite den Übergang fortsetzt */
    let w = window;
    try { if (window.top !== window && window.top.location.origin) w = window.top; } catch {}
    const u = new URL(href);
    try { w.sessionStorage.setItem('ccv-vom-kofferraum', String(Date.now())); } catch {}
    w.location.href = w.location.origin + u.pathname + u.search + u.hash;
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
      '" alt=""><div class="ks-light"></div><div class="ks-shade"></div><div class="ks-lidwrap"><div class="ks-lid"></div></div></div><div class="ks-veil"></div>';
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
    /* Entriegeln: kurzer Ruck nach unten, dann schwingt die Klappe nach oben über die Kamera */
    box.querySelector('.ks-lid').animate([
      {transform: 'translateY(0) rotateX(0deg)', filter: 'brightness(1)', opacity: 1, offset: 0},
      {transform: 'translateY(.35%) rotateX(0deg)', filter: 'brightness(1)', opacity: 1, offset: .08},
      {transform: 'translateY(-.6%) rotateX(4deg)', filter: 'brightness(1.04)', opacity: 1, offset: .2},
      {transform: 'translateY(0) rotateX(38deg)', filter: 'brightness(1.18)', opacity: 1, offset: .58},
      {transform: 'translateY(0) rotateX(64deg)', filter: 'brightness(1.3)', opacity: 1, offset: .86},
      {transform: 'translateY(0) rotateX(72deg)', filter: 'brightness(1.35)', opacity: 0, offset: 1}
    ], {duration: 1250, delay: 420, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both'});
    /* Innenraum ist erst dunkel und wird hell, sobald die Klappe hochgeht */
    box.querySelector('.ks-shade').animate([{opacity: .8}, {opacity: .8, offset: .3}, {opacity: 0}],
      {duration: 1100, delay: 450, easing: 'ease-out', fill: 'both'});
    box.querySelector('.ks-light').animate([{opacity: 0}, {opacity: 1, offset: .45}, {opacity: .55}],
      {duration: 1300, delay: 700, easing: 'ease-out', fill: 'both'});
    /* 3. Kamera: leicht angeschnitten (offene Klappe oben liegt im dunklen Verlauf), dann Zoom in den Kofferraum */
    scene.style.transformOrigin = BAG;
    scene.animate([
      {transform: mv(0) + 'scale(1.06)', filter: 'blur(0px)'},
      {transform: mv(0) + 'scale(1.1)', filter: 'blur(0px)', offset: .46},
      {transform: mv(.55) + 'scale(1.6)', filter: 'blur(0px)', offset: .7},
      {transform: mv(1) + 'scale(2.5)', filter: 'blur(6px)'}
    ], {duration: 2500, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'both'});
    /* 4. Weich in den unscharfen Kofferraum überblenden – genau so beginnt die Shop & Clean-Seite */
    box.querySelector('.ks-veil').animate([{opacity: 0}, {opacity: 1}],
      {duration: 520, delay: 2000, easing: 'ease-in-out', fill: 'both'})
      .finished.then(() => { clearTimeout(fallback); go(href); }, () => {});
  }

  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    document.querySelector('.ks')?.remove();
    busy = false;
  });
})();
