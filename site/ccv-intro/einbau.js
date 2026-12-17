/* Auf der vorhandenen Startseite per <script src="/ccv-intro/einbau.js" defer></script> einbinden. */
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
  frame.addEventListener('load', () => {
    let doc;
    try { doc = frame.contentDocument; } catch { return; }
    if (!doc?.getElementById('portal') || !doc.querySelector('.choices')) return;
    for (const a of doc.links) {
      if (a.classList.contains('home')) {
        a.addEventListener('click', event => { event.preventDefault(); dialog.close(); });
      } else {
        a.target = '_top';
      }
    }
    const root = document.documentElement;
    const previous = root.style.overflow;
    dialog.addEventListener('close', () => {
      root.style.overflow = previous;
      dialog.remove();
    }, {once:true});
    dialog.showModal();
    root.style.overflow = 'hidden';
    frame.focus();
    try { sessionStorage.setItem(key,'1'); } catch {}
  }, {once:true});
  frame.src = url.href;
  dialog.append(frame);
  document.body.append(dialog);
})();
