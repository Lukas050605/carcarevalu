/* CCV Shop & Clean – das CarCareValu-Coupé (3D-Modell) im Studio.
   Start: direkte Heckansicht (rotes Lichtband, ovale Endrohre, Diffusor) → Kamera schwenkt über die Seite bis zur Front,
   ein goldener Lichtreflex wandert über den Lack → Übersicht.
   Wählt man einen Bereich, öffnet sich die passende Tür bzw. die Fronthaube und die Kamera fährt hin. */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/meshopt_decoder.module.js';
import { Reflector } from './vendor/three/Reflector.js';

const MODEL = 'images/ccv-coupe.glb';
/* x = nach vorn, y = hoch, z = rechts (wie im Modell) */
const ZONE = {
  cockpit:    { open: ['L', 'R'], roof: true,  cam: [2.6, 3.4, -2.6], look: [0.5, 0.75, 0] },
  fahrer:     { open: ['L'],      roof: false, cam: [0.4, 2.3, -4.6], look: [0.0, 0.7, -0.35] },
  beifahrer:  { open: ['R'],      roof: false, cam: [0.4, 2.3, 4.6],  look: [0.0, 0.7, 0.35] },
  hinten:     { open: ['L', 'R'], roof: true,  cam: [-2.2, 4.2, 2.4], look: [-0.45, 0.6, 0] },
  kofferraum: { open: ['hood'],   roof: false, cam: [-4.6, 2.9, 1.9], look: [-1.4, 0.8, 0] }   // Heckdeckel
};
const OVERVIEW = { cam: [4.0, 2.5, 4.0], look: [-0.1, 0.5, 0] };
const OPEN = { L: -1.1, R: 1.1, hood: -0.9 };   // Türwinkel aus der Modell-Animation „OpenDoors“ (≈ 63°)
const GLOW = {   // Flächen, die bei Auswahl golden leuchten [x, y, z, Länge, Breite]
  cockpit: [0.62, 0.95, 0, 0.3, 1.3], fahrer: [0.05, 0.6, -0.36, 0.7, 0.55], beifahrer: [0.05, 0.6, 0.36, 0.7, 0.55],
  hinten: [-0.55, 0.6, 0, 0.45, 1.3], kofferraum: [-1.62, 0.9, 0, 0.7, 1.4]
};
const ROOF_PARTS = ['Roof', 'Windows', 'RearGlass', 'Windscreen'];
const TURN_MS = 6800;   // Länge der Studio-Fahrt („StudioTurn“)

/* Handy/Tablet: weniger Pixel und Schatten nur bei Bewegung der Türen neu rechnen */
const LITE = matchMedia('(pointer: coarse)').matches || innerWidth < 800;
let modelData = null;
export function preload() {
  if (!modelData) {
    const get = () => fetch(MODEL).then(r => { if (!r.ok) throw new Error('Modell ' + r.status); return r.arrayBuffer(); });
    modelData = get().catch(() => new Promise(r => setTimeout(r, 800)).then(get));   // Funkloch: ein zweiter Versuch
    modelData.catch(() => { modelData = null; });
  }
  return modelData;
}

let S = null;   // bleibt über Neuzeichnungen der App hinweg erhalten

const srgb = t => { t.colorSpace = THREE.SRGBColorSpace; return t; };
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = t => Math.max(0, Math.min(1, t));

/* Umgebung für die Spiegelungen: schwarzer Raum mit Softboxen über und neben dem Auto */
function studioEnv() {
  const env = new THREE.Scene(); env.background = new THREE.Color(0x050505);
  const box = (w, h, x, y, z, rx, ry, col, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m);
  };
  box(10, 3, 0, 7, 0, Math.PI / 2, 0, 0xffffff, 4.0);           // große Deckenbox
  box(10, 0.8, 0, 6.6, 2.8, Math.PI / 2, 0, 0xfff4e6, 3.2);       // Streifen vorn
  box(10, 0.8, 0, 6.6, -2.8, Math.PI / 2, 0, 0xfff4e6, 3.2);      // Streifen hinten
  box(14, 4.5, 0, 2.0, 6.5, 0, Math.PI, 0xfff0e0, 2.6);           // große Seitenbox rechts
  box(14, 4.5, 0, 2.0, -6.5, 0, 0, 0xffe2c0, 2.2);                // große Seitenbox links
  box(5, 4, -8, 2.2, 0, 0, Math.PI / 2, 0xffb36b, 2.0);           // Abendlicht hinten
  box(5, 4, 8, 2.2, 0, 0, -Math.PI / 2, 0xfff3e2, 1.6);           // Front
  box(30, 30, 0, -0.5, 0, -Math.PI / 2, 0, 0x2a2622, 1.0);        // dunkler, warmer Boden-Rückwurf
  return env;
}

/* ---------- Studio: schwarzer, spiegelnder Boden (fest in Weltkoordinaten), warmes Licht ---------- */
function buildStudio(scene) {
  const mirror = new Reflector(new THREE.CircleGeometry(18, 72), {
    color: 0x6a6a6a, clipBias: 0.003, multisample: 0,
    textureWidth: Math.min(1280, Math.round(innerWidth * 0.75)), textureHeight: Math.min(800, Math.round(innerHeight * 0.75))
  });
  mirror.name = 'mirror'; mirror.rotation.x = -Math.PI / 2; scene.add(mirror);
  // Polierter schwarzer Marmor darüber: in der Mitte scheint die Spiegelung durch, nach außen wird er dunkel
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); const rg = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  rg.addColorStop(0, '#b8b8b8'); rg.addColorStop(.32, '#cdcdcd'); rg.addColorStop(.7, '#f2f2f2'); rg.addColorStop(1, '#ffffff');
  g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
  const marble = srgb(new THREE.TextureLoader().load('images/marmor.webp', () => { if (S) apply(); }));
  marble.wrapS = marble.wrapT = THREE.RepeatWrapping; marble.repeat.set(5, 5); marble.anisotropy = 8;
  const coat = new THREE.Mesh(new THREE.CircleGeometry(18, 72), new THREE.MeshBasicMaterial({
    map: marble, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: 0x837d75 }));
  coat.rotation.x = -Math.PI / 2; coat.position.y = 0.001; scene.add(coat);
  // Kontaktschatten unter dem Auto und unter jedem Reifen
  const blob = (w, d, a) => {
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sg = sc.getContext('2d'); const r = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, `rgba(0,0,0,${a})`); r.addColorStop(.55, `rgba(0,0,0,${a * .45})`); r.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = r; sg.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; return m;
  };
  const body = blob(5.4, 2.6, .8); body.position.y = 0.003; scene.add(body);
  for (const [x, z] of [[1.377, -0.83], [1.377, 0.83], [-1.284, -0.85], [-1.284, 0.85]]) {
    const t = blob(0.75, 0.5, .9); t.position.set(x, 0.004, z); scene.add(t);
  }
  scene.fog = new THREE.Fog(0x060607, 8, 18);
}

function init() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // Volle Schärfe, aber nicht mehr Pixel als nötig (große Monitore × hohe Pixeldichte überlasten manche Grafikkarten)
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LITE || innerWidth > 1300 ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  renderer.domElement.className = 'v3-canvas';
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (S && S.onFail) S.onFail(); });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x060607);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(studioEnv(), 0.02).texture;     // Spiegelungen im Lack: Softboxen wie im Fotostudio
  scene.environmentIntensity = 1.0;
  const key = new THREE.DirectionalLight(0xfff2de, 1.5); key.position.set(1.5, 8, 2.5); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 16 });
  key.shadow.bias = -0.0005; key.shadow.radius = 4;
  const sun = new THREE.DirectionalLight(0xffb36b, 2.2); sun.position.set(-6, 3, -4);       // Abendlicht von hinten links
  const rim = new THREE.DirectionalLight(0xffd9a6, 1.0); rim.position.set(5, 2.4, 5);
  const gold = new THREE.SpotLight(0xffc874, 0, 12, 0.2, 0.85, 1.1);                        // goldener Lichtreflex
  gold.position.set(-4, 3.2, 3.4); gold.target.position.set(0, 0.7, 0);
  scene.add(key, sun, rim, gold, gold.target, new THREE.HemisphereLight(0xfff1dd, 0x221a12, 0.3));
  buildStudio(scene);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 60);
  const st = { renderer, scene, camera, gold, sel: [], focus: null, raf: 0, host: null, car: null,
    cam: { pos: new THREE.Vector3(...OVERVIEW.cam), look: new THREE.Vector3(...OVERVIEW.look) },
    open: { L: 0, R: 0, hood: 0, roof: 0 }, glow: {}, parts: {}, fadeMats: [] };
  for (const [k, [x, y, z, l, w]] of Object.entries(GLOW)) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, w), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 6; scene.add(m); st.glow[k] = m;
  }
  st.ready = loadCar(st);
  return st;
}

function loadCar(st) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  return preload().then(data => new Promise((res, rej) => loader.parse(data, 'images/', gltf => {
    const car = gltf.scene;
    const PAINT = /silver/i, done = new Map();
    car.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // Karosserie-Lack als Metallic mit Klarlack – dadurch die tiefen, scharfen Spiegelungen
      const swap = m => {
        if (!m || !PAINT.test(m.name) || !m.isMeshStandardMaterial) return m;
        if (done.has(m)) return done.get(m);
        const p = new THREE.MeshPhysicalMaterial({ color: m.color, map: m.map, normalMap: m.normalMap, metalness: 0.82, roughness: 0.26,
          clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.35, name: m.name });
        done.set(m, p); return p;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    const get = n => car.getObjectByName(n);
    st.parts.L = get('Door_L'); st.parts.R = get('Door_R');
    st.rest = { L: st.parts.L.rotation.y, R: st.parts.R.rotation.y };
    // Heckdeckel (Deckel, Lüftungsgitter, Spoilerlippe) an einem Scharnier hinter der Heckscheibe aufhängen
    const hinge = new THREE.Group(); hinge.position.set(-1.25, 1.06, 0); car.add(hinge);
    ['RearDeck', 'EngineGrille', 'Ducktail'].forEach(n => { const o = get(n); if (o) hinge.attach(o); });
    st.parts.hood = hinge;
    // Dach und Scheiben bekommen eigene, ausblendbare Materialien
    for (const n of ROOF_PARTS) { const o = get(n); if (!o) continue; o.traverse(m => {
      if (!m.isMesh) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map(x => { const c = x.clone(); c.transparent = true; c.userData.base = c.opacity; st.fadeMats.push(c); return c; });
      m.material = mats.length === 1 ? mats[0] : mats; m.castShadow = false;
    }); }
    st.scene.add(car); st.car = car; res(car);
  }, rej)));
}

/* ---------- Kamera und Teile ---------- */
function targetFor(focus) {
  const z = focus && ZONE[focus];
  const p = new THREE.Vector3(...(z ? z.cam : OVERVIEW.cam)), l = new THREE.Vector3(...(z ? z.look : OVERVIEW.look));
  p.sub(l).multiplyScalar(S.camera.aspect < 1 ? (z ? 2.8 : 2.05) : (z ? 1.8 : 1.25)).add(l);   // Abstand je nach Ansicht und Format
  return { pos: p, look: l };
}
function openTargets() {
  const d = { L: 0, R: 0, hood: 0, roof: 0 };
  S.sel.forEach(k => { const z = ZONE[k]; if (z) z.open.forEach(n => { d[n] = 1; }); });
  const f = S.focus && ZONE[S.focus]; if (f && f.roof) d.roof = 1;
  return d;
}
function apply() {
  const { camera, cam, open, parts } = S;
  camera.position.copy(cam.pos);
  const drop = camera.aspect < 0.8 ? 1.15 : 0;   // Hochformat: Auto im oberen Teil, unten liegen Liste und Weiter
  camera.lookAt(cam.look.x, cam.look.y - drop, cam.look.z);
  if (S.car) {
    const pose = open.L + '|' + open.R + '|' + open.hood;
    if (pose !== S.pose) { S.pose = pose; S.renderer.shadowMap.needsUpdate = true; }
    parts.L.rotation.y = S.rest.L + OPEN.L * open.L;
    parts.R.rotation.y = S.rest.R + OPEN.R * open.R;
    parts.hood.rotation.z = OPEN.hood * open.hood;
    S.fadeMats.forEach(m => { m.opacity = m.userData.base * (1 - 0.9 * open.roof); m.depthWrite = open.roof < 0.05; });
  }
  for (const [k, m] of Object.entries(S.glow)) m.material.opacity = S.sel.indexOf(k) >= 0 ? 0.28 : 0;
  S.renderer.render(S.scene, camera);
}
function tween(to, openTo, dur, done) {
  cancelAnimationFrame(S.raf);
  const fromPos = S.cam.pos.clone(), fromLook = S.cam.look.clone(), fromOpen = { ...S.open }, t0 = performance.now();
  const step = now => {
    const k = ease(clamp((now - t0) / dur)), kd = ease(clamp((now - t0) / (dur * 0.8)));
    S.cam.pos.lerpVectors(fromPos, to.pos, k); S.cam.look.lerpVectors(fromLook, to.look, k);
    S.cam.pos.y += Math.sin(Math.PI * k) * 0.7;      // Bogen nach oben, nicht durchs Auto
    for (const n in S.open) S.open[n] = fromOpen[n] + (openTo[n] - fromOpen[n]) * kd;
    apply();
    if (k < 1 && S.host && S.host.isConnected) S.raf = requestAnimationFrame(step); else if (done) done();
  };
  S.raf = requestAnimationFrame(step);
}

/* Studio-Fahrt an Stelle t (0…1): Heck (180°) → Seite (90°) → Front (0°) → Übersicht; goldener Reflex wandert mit */
function turnPose(t) {
  const R = S.camera.aspect < 1 ? 8.4 : 6.4, end = targetFor(null);
  if (t < 0.78) {
    const e = ease(t / 0.78), ang = Math.PI * (1 - e);
    S.cam.pos.set(Math.cos(ang) * R, 0.95 + 0.45 * Math.sin(Math.PI * e), Math.sin(ang) * R);
    S.cam.look.set(Math.cos(ang) * -0.4, 0.55, 0);
  } else {
    const e = ease((t - 0.78) / 0.22);
    S.cam.pos.lerpVectors(new THREE.Vector3(R, 0.95, 0), end.pos, e);
    S.cam.look.lerpVectors(new THREE.Vector3(-0.4, 0.55, 0), end.look, e);
  }
  const k = ease(t);
  S.gold.intensity = 60 * Math.sin(Math.PI * clamp(t / 0.85));
  S.gold.position.set(-3 + 6 * k, 2.4, 3.1); S.gold.target.position.set(-1.7 + 3.4 * k, 0.85, 0.7);
  apply();
}
function studioTurn(done) {
  cancelAnimationFrame(S.raf);
  const t0 = performance.now(); let n = 0, checked = false;
  const step = now => {
    const t = clamp((now - t0) / TURN_MS);
    // Ruckelt es (unter ca. 22 Bilder/s), Bodenspiegelung aus und Auflösung runter
    if (!checked && ++n > 3 && now - t0 > 500) { checked = true; if ((now - t0) / n > 45) economy(); }
    turnPose(t);
    if (t < 1 && S.host && S.host.isConnected) S.raf = requestAnimationFrame(step);
    else { S.gold.intensity = 0; apply(); if (done) done(); }
  };
  S.raf = requestAnimationFrame(step);
}

function economy() {
  const m = S.scene.getObjectByName('mirror'); if (m) m.visible = false;
  S.renderer.setPixelRatio(1); resize();
}

function resize() {
  if (!S.host) return;
  const r = S.host.getBoundingClientRect(); if (!r.width) return;
  S.renderer.setSize(r.width, r.height, false);
  S.camera.aspect = r.width / r.height;
  S.camera.fov = S.camera.aspect < 1 ? 42 : 32;
  S.camera.filmOffset = S.camera.aspect > 1.2 ? 2.6 : 0;   // etwas Platz für die Liste rechts neben dem Auto
  S.camera.updateProjectionMatrix();
  apply();
}

/* Prüft nach dem ersten Bild, ob wirklich gezeichnet wurde: oben links muss der dunkle Studiohintergrund sein.
   Ist das Bild weiß oder leer (Grafiktreiber-Problem), zeigt die Seite stattdessen das Standbild. */
function selfTest() {
  try {
    const gl = S.renderer.getContext(); if (gl.isContextLost()) return false;
    const t = targetFor(null); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); apply();
    const px = new Uint8Array(4); gl.readPixels(2, gl.drawingBufferHeight - 3, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return !(px[0] > 120 && px[1] > 120 && px[2] > 120);
  } catch (e) { return true; }
}

/* ---------- Schnittstelle für shop-clean.js ---------- */
export function mount(host, opts) {
  const first = !S || !S.car;
  if (!S) S = init();
  const before = S.sel, now = opts.selected || [];
  const added = now.filter(k => before.indexOf(k) < 0);
  S.sel = now.slice(); S.host = host; host.appendChild(S.renderer.domElement);
  if (!S.ro) S.ro = new ResizeObserver(resize);
  S.ro.disconnect(); S.ro.observe(host);
  S.onFail = opts.onFail; clearTimeout(S.wait); S.gold.intensity = 0;
  const r = host.getBoundingClientRect(); S.camera.aspect = r.width / (r.height || 1);
  // Grafikprogramme im Hintergrund vorbereiten, damit das Handy beim ersten Bild nicht einfriert (höchstens 4 s warten)
  if (!S.warm) S.warm = S.ready.then(() => Promise.race([
    S.renderer.compileAsync(S.scene, S.camera).catch(() => {}), new Promise(r => setTimeout(r, 4000))]));
  return S.warm.then(() => {
    if (!host.isConnected) return;
    resize();
    if (!selfTest()) { if (opts.onFail) opts.onFail(); return; }
    host.classList.add('v3-ready'); if (opts.onReady) opts.onReady();
    if (opts.play()) {
      S.onDone = opts.onDone; S.focus = null; S.open = { L: 0, R: 0, hood: 0, roof: 0 };
      resize(); turnPose(0); clearTimeout(S.wait);
      S.wait = setTimeout(() => studioTurn(() => {
        S.open = openTargets(); apply();
        const f = S.onDone; S.onDone = null; f && f();
      }), 350);
      return;
    }
    resize();
    if (first) { const t = targetFor(S.focus); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.open = openTargets(); apply(); return; }
    S.focus = added.length ? added[added.length - 1] : (S.sel.indexOf(S.focus) >= 0 ? S.focus : (S.sel.length ? S.sel[S.sel.length - 1] : null));
    tween(targetFor(S.focus), openTargets(), 1300);
  });
}

export function skip() {
  if (!S) return;
  clearTimeout(S.wait); cancelAnimationFrame(S.raf); S.gold.intensity = 0;
  const t = targetFor(null); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.open = openTargets(); apply();
  if (S.onDone) { const f = S.onDone; S.onDone = null; f(); }
}

/* Für Tests: Zustand sofort setzen */
export function debugJump(zone) {
  clearTimeout(S.wait); cancelAnimationFrame(S.raf); S.gold.intensity = 0; S.focus = zone;
  const t = targetFor(zone); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.open = openTargets(); apply();
}
export function debugTurn(t) { clearTimeout(S.wait); cancelAnimationFrame(S.raf); turnPose(t); }
