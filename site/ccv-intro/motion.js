(() => {
  'use strict';
  const page = document.documentElement;
  const film = document.querySelector('#film');
  const menu = document.querySelector('#portal');
  const skip = document.querySelector('.skip');
  const signature = document.querySelector('#signature');
  const brand = document.querySelector('#brandName');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const theme = document.querySelector('meta[name=theme-color]');
  const interactive = window.matchMedia('(hover: hover) and (pointer: fine)');
  const duration = parseFloat(getComputedStyle(page).getPropertyValue('--film')) || 4350;
  let endIntro, endMove, endCards, flight;

  // Die Funken werden nur im Intro gezeigt. Für den Rest der Seite laufen keine Dauerschleifen.
  const dust = film.querySelector('.dust');
  for (let i = 0; i < 38; i += 1) {
    const point = document.createElement('i');
    point.style.cssText = [
      'left:' + Math.random() * 100 + '%',
      'top:' + (6 + Math.random() * 82) + '%',
      '--size:' + (.6 + Math.random() * 1.65) + 'px',
      '--duration:' + (3 + Math.random() * 4) + 's',
      '--delay:' + (-Math.random() * 5) + 's',
      '--alpha:' + (.15 + Math.random() * .48)
    ].join(';');
    dust.appendChild(point);
  }

  function cancelTimers() {
    clearTimeout(endIntro);
    clearTimeout(endMove);
    clearTimeout(endCards);
    flight?.cancel();
    flight = null;
  }

  function finish() {
    const restoreFocus = film.contains(document.activeElement);
    clearTimeout(endIntro);
    clearTimeout(endMove);
    delete page.dataset.scene;
    theme.setAttribute('content', '#f8f6f0');
    flight?.cancel();
    flight = null;
    menu.removeAttribute('inert');
    if (restoreFocus) menu.querySelector('h1').focus({preventScroll: true});
  }

  function showMenu(quick = false) {
    if (page.dataset.scene !== 'intro') return;
    clearTimeout(endIntro);
    if (quick || reduced.matches || !signature.animate) {
      finish();
      return;
    }
    const a = signature.getBoundingClientRect();
    const b = brand.getBoundingClientRect();
    const dx = (b.left + b.right - a.left - a.right) / 2;
    const dy = (b.top + b.bottom - a.top - a.bottom) / 2;
    const scale = b.width / (a.width || 1);
    page.dataset.scene = 'handoff';
    menu.classList.add('arrive');
    flight = signature.animate([
      {transform:'translate(0,0) scale(1)'},
      {transform:'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')'}
    ], {duration:875, easing:'cubic-bezier(.69,0,.2,1)', fill:'both'});
    endMove = setTimeout(finish, 880);
    endCards = setTimeout(() => menu.classList.remove('arrive'), 1880);
  }

  function play() {
    cancelTimers();
    menu.classList.remove('arrive');
    menu.setAttribute('inert', '');
    window.scrollTo({top:0,left:0,behavior:'instant'});
    page.dataset.scene = 'intro';
    theme.setAttribute('content','#000000');
    endIntro = setTimeout(() => showMenu(), duration);
  }

  skip.addEventListener('click', () => showMenu(true));
  document.addEventListener('keydown', e => {
    if (page.dataset.scene !== 'intro') return;
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      showMenu(true);
    }
  });
  reduced.addEventListener?.('change', () => {
    if (reduced.matches && page.dataset.scene) finish();
  });
  window.addEventListener('pageshow', e => {
    if (e.persisted) {
      cancelTimers();
      menu.classList.remove('arrive');
      finish();
    }
  });
  // Erst starten, wenn Auto und Schrift da sind (höchstens 1,5 s warten) – so läuft die Animation ohne Ruckeln durch
  if (page.dataset.scene === 'intro') {
    const auto = new Image();
    auto.src = 'assets/coupe.webp';
    const da = Promise.all([auto.decode().catch(() => {}), document.fonts ? document.fonts.ready : 0]);
    Promise.race([da, new Promise(ok => setTimeout(ok, 1500))]).then(() => {
      delete page.dataset.warten;
      if (page.dataset.scene === 'intro') play();
    });
  }
  clearTimeout(window.ccvFallback);
  try { if (window.parent !== window) window.parent.ccvIntroBereit?.(); } catch {}

  for (const tile of menu.querySelectorAll('.tile')) {
    let frame = 0;
    tile.addEventListener('pointermove', e => {
      if (!interactive.matches || reduced.matches || e.pointerType === 'touch') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = tile.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        tile.style.setProperty('--tiltX', (0.5 - y) * 3.65 + 'deg');
        tile.style.setProperty('--tiltY', (x - 0.5) * 3.65 + 'deg');
        tile.style.setProperty('--px', x * 100 + '%');
        tile.style.setProperty('--py', y * 100 + '%');
      });
    });
    const reset = () => {
      cancelAnimationFrame(frame);
      for (const key of ['--tiltX','--tiltY','--px','--py']) tile.style.removeProperty(key);
    };
    tile.addEventListener('pointerleave', reset);
    tile.addEventListener('pointercancel', reset);
  }
})();
