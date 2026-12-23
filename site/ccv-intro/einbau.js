/* Direkt nach <body> einbinden (ohne defer), damit das Intro vor der Startseite erscheint. */
(() => {
  'use strict';
  if (window.self !== window.top || location.hash || document.querySelector('#ccv-willkommen')) return;
  if (!/^\/(index\.html?)?$/.test(location.pathname)) return;
  const key = 'ccv-intro-v1';
  try { if (sessionStorage.getItem(key)) return; } catch {}
  const url = new URL('./index.html', document.currentScript.src);
  if (url.origin !== location.origin) return;
  const dialog = document.createElement('dialog');
  if (!dialog.showModal) return;
  dialog.id = 'ccv-willkommen';
  dialog.setAttribute('aria-label','CarCareValu – Fahrzeugpflege');
  dialog.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;padding:0;border:0;margin:0;background:#000';
  const frame = document.createElement('iframe');
  frame.title = 'CarCareValu – Intro und Auswahl';
  frame.style.cssText = 'display:block;border:0;width:100%;height:100%;max-width:none';
  const root = document.documentElement;
  const previous = root.style.overflow;
  let fertig = false;
  // Klappt das Laden nicht, wird nach 5 Sekunden einfach die Startseite gezeigt
  const notfall = setTimeout(() => { if (!fertig) dialog.close(); }, 5000);
  const bereit = () => {
    if (fertig) return;
    let doc;
    try { doc = frame.contentDocument; } catch { return; }
    if (!doc?.getElementById('portal') || !doc.querySelector('.choices')) return;
    fertig = true;
    clearTimeout(notfall);
    for (const a of doc.links) {
      if (a.classList.contains('home')) {
        a.addEventListener('click', event => { event.preventDefault(); dialog.close(); });
      } else {
        a.target = '_top';
      }
    }
    frame.focus();
    try { sessionStorage.setItem(key,'1'); } catch {}
  };
  window.ccvIntroBereit = bereit; // ruft das Intro selbst auf, sobald es bedienbar ist
  frame.addEventListener('load', bereit, {once:true});
  dialog.addEventListener('close', () => {
    clearTimeout(notfall);
    root.style.overflow = previous;
    dialog.remove();
  }, {once:true});
  frame.src = url.href;
  dialog.append(frame);
  document.body.append(dialog);
  dialog.showModal();
  root.style.overflow = 'hidden';
})();
