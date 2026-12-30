'use strict';
// Der MHL-Fuchs: eine Figur, feste Farben und Kleidung, mehrere Posen.
// Übernommen aus der MHL-Plattform, damit er überall gleich aussieht.
// A.fuchs(pose, { groesse, label }) gibt ein fertiges Bild zurück. Bewegung steht in fuchs.css (aus bei „Bewegung reduzieren“).
// Posen: marke (Arme verschränkt), hallo, zeigt, sucht, prueft, jubelt. Nur Kopf: A.fuchsKopf().
(() => {
  const A = window.CCV_FUCHS = {};
  const NS = 'http://www.w3.org/2000/svg';
  let nr = 0;

  // ---------- Bausteine (nur eigene Konstanten, keine Fremddaten) ----------
  const K = '#0B0A09'; // Aussenkante
  const line = (d, w, c, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
  // Hand: Handgelenk bei 0/0, Finger zeigen nach oben
  const hand = (art, x, y, rot, spiegel, u) => {
    const f = { // Finger als Striche
      offen: ['M-11 -30L-17 -52', 'M0 -34L-1 -60', 'M11 -30L15 -53', 'M-14 -14L-31 -25'],
      zeigt: ['M-9 -28L-11 -60', 'M-13 -13L-31 -22'],
      daumen: ['M-10 -11L-35 -9'],
      faust: [],
    }[art];
    const fell = `url(#${u}f)`;
    const ballen = 'M-17 -6C-23 -22 -17 -39 0 -39C17 -39 23 -22 17 -6C10 2 -10 2 -17 -6Z';
    return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${spiegel ? -1 : 1} 1)">
      ${f.map((d) => line(d, art === 'daumen' ? 25 : 21, K)).join('')}<path d="${ballen}" fill="${K}" stroke="${K}" stroke-width="7"/>
      ${f.map((d) => line(d, art === 'daumen' ? 18 : 14, fell)).join('')}<path d="${ballen}" fill="${fell}"/>
      ${f.map((d) => line(d, 3, '#FFC27A', 'opacity=".55" transform="translate(-2.5 -1)"')).join('')}
      ${art === 'offen' ? '<path d="M-9 -12C-10 -22 9 -23 9 -12C8 -5 -8 -5 -9 -12Z" fill="#3A1E10" opacity=".85"/>' : line('M4 -33C13 -32 16 -28 16 -26M5 -24C14 -23 17 -20 17 -18M4 -15C12 -14 15 -12 15 -10', 2.6, '#8A3A08')}
    </g>`;
  };

  // Arm in der Jacke: Schulter, Ellbogen, Handgelenk. Lichtkante immer aussen, Paspel wie auf der Vorlage
  const arm = (s, e, h, u, klasse, innen = {}) => {
    const links = s[0] < 210, d = `M${s[0]} ${s[1]}L${e[0]} ${e[1]}L${h[0]} ${h[1]}`;
    const seg = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l; return (t, q) => `${(a[0] + x * l * t - y * q).toFixed(1)} ${(a[1] + y * l * t + x * q).toFixed(1)}`; };
    const o = seg(s, e), p = seg(e, h), z = links ? 1 : -1;
    return `<g class="fx-arm ${klasse || ''}">
      ${line(d, 55, K)}${line(d, 47, `url(#${u}r)`)}<g transform="translate(${2.6 * z} 1.4)">${line(d, 41.5, `url(#${u}h)`)}</g>
      <circle cx="${s[0] + 6 * z}" cy="${s[1] + 3}" r="24" fill="#121214"/>
      ${line(`M${o(.16, 3 * z)}L${o(.62, 12 * z)}L${o(.92, 4 * z)}`, 4.4, `url(#${u}p)`)}${line(`M${p(.12, 14 * z)}Q${p(.35, 6 * z)} ${p(.74, 13 * z)}`, 4.4, `url(#${u}p)`)}
      ${line(`M${o(.3, -12 * z)}L${o(.55, -11 * z)}`, 8, '#2E3036', 'opacity=".8"')}
      ${line(`M${o(.86, -13 * z)}Q${p(.02, -2 * z)} ${p(.16, 5 * z)}M${p(.3, -14 * z)}Q${p(.36, -6 * z)} ${p(.5, -1 * z)}`, 3.6, '#4A4D55', 'opacity=".85"')}${line(`M${p(.2, -13 * z)}Q${p(.26, -6 * z)} ${p(.36, -3 * z)}`, 2.4, '#C98A5A', 'opacity=".7"')}
      ${line(`M${p(.95, -16)}L${p(.95, 16)}`, 19, K)}${line(`M${p(.95, -15)}L${p(.95, 15)}`, 12, '#1D1E22')}${line(`M${p(.91, -14)}L${p(.91, 14)}M${p(1, -14)}L${p(1, 14)}`, 2, '#565961')}
      ${innen.vorn || ''}</g>`;
  };

  const DEFS = (u) => `<defs>
    <linearGradient id="${u}r" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="410"><stop offset="0" stop-color="#FFF1E2"/><stop offset=".45" stop-color="#FFB266"/><stop offset="1" stop-color="#F26C0C"/></linearGradient>
    <linearGradient id="${u}h" gradientUnits="userSpaceOnUse" x1="100" y1="250" x2="320" y2="430"><stop offset="0" stop-color="#1D1E21"/><stop offset="1" stop-color="#0E0E10"/></linearGradient>
    <linearGradient id="${u}p" gradientUnits="userSpaceOnUse" x1="0" y1="260" x2="0" y2="410"><stop offset="0" stop-color="#FF8F24"/><stop offset="1" stop-color="#E05F08"/></linearGradient>
    <linearGradient id="${u}f" gradientUnits="userSpaceOnUse" x1="-20" y1="-60" x2="20" y2="5"><stop offset="0" stop-color="#FF9A2E"/><stop offset="1" stop-color="#D9570B"/></linearGradient>
    <linearGradient id="${u}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".5" stop-color="#B9BDC4"/><stop offset=".52" stop-color="#7E838C"/><stop offset="1" stop-color="#D9DCE1"/></linearGradient>
    <linearGradient id="${u}l" gradientUnits="userSpaceOnUse" x1="325" y1="238" x2="430" y2="205"><stop offset="0" stop-color="#FFC766" stop-opacity=".85"/><stop offset="1" stop-color="#FFC766" stop-opacity="0"/></linearGradient></defs>`;

  // Ebenen aus der freigegebenen Vorlage, damit Fell, Jacke und Schuhe überall gleich sind
  const bild = (n, x, y, w, h) => `<image href="/images/fuchs/${n}.webp" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const auge = (form, zu, unten, w, froh) => `<g class="fx-lid${froh ? ' zu' : ''}"><path d="${form}" fill="#E8730F" stroke="#E8730F" stroke-width="2"/>${line(froh ? zu : unten, w, K)}</g>`;
  const kopf = (froh) => bild('kopf', 15, 20, 410, 392)
    + auge('M226 228C232 216 248 215 262 221C271 226 276 236 276 247C274 254 264 261 252 260C240 257 230 246 226 228Z', 'M228 247C235 229 260 229 274 251', 'M227 241C236 256 258 262 275 250', 5, froh)
    + auge('M323 270C327 257 336 252 346 255C351 257 351 263 349 267C345 274 336 279 329 278C325 276 323 273 323 270Z', 'M324 273C329 261 343 259 350 267', 'M323 272C331 280 343 276 350 265', 4, froh);
  const ARM_L = bild('arm-links', 23, 377, 154, 256), ARM_R = bild('arm-rechts', 339, 398, 84, 235);
  // Gesten werden im kleineren Raster gezeichnet und an die Schultern gesetzt
  const GL = (x) => `<g transform="translate(-92 7) scale(1.42)">${x}</g>`, GR = (x) => `<g transform="translate(-30 7) scale(1.42)">${x}</g>`;

  // ---------- Gegenstände ----------
  const LUPE = (u) => `<g transform="translate(330 268) rotate(-24)">${line('M0 36V84', 20, K)}${line('M0 40V84', 13, '#F5821F')}<circle r="37" fill="none" stroke="${K}" stroke-width="17"/><circle r="37" fill="#FFE9CF" fill-opacity=".22" stroke="url(#${u}m)" stroke-width="10"/><path class="fx-glanz" d="M-22 -10C-17 -22 -6 -26 4 -25" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>`;
  const BRETT = (u) => `<g transform="translate(150 366) rotate(-7)"><rect x="-54" y="-62" width="108" height="134" rx="10" fill="${K}"/><rect x="-50" y="-58" width="100" height="126" rx="8" fill="#8E4A17"/><rect x="-42" y="-46" width="84" height="106" rx="4" fill="#FBF8F2"/><rect x="-20" y="-66" width="40" height="17" rx="5" fill="url(#${u}m)" stroke="${K}" stroke-width="3"/>
    ${[-24, 2, 28].map((y, i) => `${line(`M-8 ${y}H32`, 5, '#CFC6B6')}<path class="fx-haken h${i}" d="M-34 ${y}L-28 ${y + 7}L-17 ${y - 8}" fill="none" stroke="#E9782A" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>`).join('')}</g>`;
  const LAMPE = (u) => `<path class="fx-strahl" d="M322 238L428 150L440 262Z" fill="url(#${u}l)"/><g transform="translate(316 262) rotate(52)">${line('M0 18V-34', 27, K)}${line('M0 18V-34', 20, '#26282C')}${line('M0 -14V-38', 12, '#FFF3DC')}${line('M-9 6H9', 5, '#F5821F')}</g>`;
  const KONFETTI = () => `<g class="fx-konfetti">${[[56, 120, '#F5821F'], [92, 60, '#fff'], [330, 70, '#FFB45A'], [386, 130, '#F5821F'], [40, 210, '#FFB45A'], [404, 220, '#fff'], [350, 170, '#E9782A'], [70, 270, '#F5821F'], [300, 30, '#F5821F'], [140, 28, '#FFB45A']].map(([x, y, c], i) => `<rect class="k${i}" x="${x}" y="${y}" width="${i % 2 ? 9 : 13}" height="${i % 2 ? 14 : 8}" rx="2" fill="${c}" stroke="${K}" stroke-width="1.6" transform="rotate(${i * 37} ${x} ${y})"/>`).join('')}</g>`;

  const L = [140, 284], R = [282, 284]; // Schultern
  const POSEN = {
    marke: () => ({ vorn: ARM_L + ARM_R }), // Hände in den Taschen, wie auf der Vorlage
    hallo: (u) => ({ vorn: ARM_R + GL(arm(L, [84, 340], [46, 268], u, 'fx-wink', { vorn: hand('offen', 46, 268, -8, true, u) })) }),
    zeigt: (u) => ({ vorn: ARM_L + GR(arm(R, [334, 352], [380, 296], u, 'fx-zeig', { vorn: hand('zeigt', 380, 296, 72, false, u) })) }),
    sucht: (u) => ({ vorn: ARM_L + GR(`<g class="fx-lupe">${LUPE(u)}${arm(R, [342, 398], [368, 352], u, '', { vorn: hand('faust', 368, 352, 0, true, u) })}</g>`) }),
    prueft: (u) => ({ vorn: GL(arm(L, [92, 356], [100, 408], u) + BRETT(u) + hand('faust', 98, 402, 40, false, u)) + GR(`<g class="fx-lampe">${LAMPE(u)}${arm(R, [344, 344], [312, 288], u, '', { vorn: hand('faust', 312, 288, -30, true, u) })}</g>`) }),
    jubelt: (u) => ({ froh: true, hinten: `<g transform="translate(-60 0) scale(1.42)">${KONFETTI()}</g>`, vorn: GL(arm(L, [84, 342], [50, 268], u, 'fx-jubel', { vorn: hand('faust', 50, 268, -6, true, u) })) + GR(arm(R, [334, 360], [378, 312], u, 'fx-daumen', { vorn: hand('daumen', 378, 312, 84, false, u) })) }),
  };

  const svg = (box, inhalt, klasse, o) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', box); s.setAttribute('class', 'fx ' + klasse + (o.klasse ? ' ' + o.klasse : ''));
    if (o.label) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', o.label); } else s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.innerHTML = inhalt; // nur eigene Konstanten, keine Fremddaten
    return s;
  };

  A.fuchs = (pose = 'marke', o = {}) => {
    const u = 'fx' + (++nr), p = (POSEN[pose] || POSEN.marke)(u);
    return svg('-95 0 700 1005', `${DEFS(u)}<ellipse class="fx-schatten" cx="280" cy="984" rx="190" ry="15" fill="#000" opacity=".28"/>${p.hinten || ''}<g class="fx-schwanz">${bild('schweif', 308, 496, 269, 365)}</g>
      <g class="fx-atem">${bild('koerper', 91, 306, 350, 686)}<g class="fx-kopf">${kopf(p.froh)}</g>${bild('kragen', 91, 305, 265, 101)}${p.vorn}</g>`, 'fx-' + pose, o);
  };
  // Nur Oberkörper: für schmale Plätze
  A.fuchsBueste = (pose, o = {}) => { const s = A.fuchs(pose, { ...o, klasse: 'fx-bueste ' + (o.klasse || '') }); s.setAttribute('viewBox', '-95 0 700 632'); return s; };
  // Gesicht für den späteren KI-Assistenten und kleine Plätze
  A.fuchsKopf = (o = {}) => svg('10 15 420 400', `<g class="fx-kopf">${kopf(o.froh)}</g>`, 'fx-nurkopf', o);
})();
