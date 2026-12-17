/* CCV Shop & Clean – das CCV-Auto in einem 3D-Raum.
   Start: Blick in den offenen Kofferraum (wie im Intro) → Kamera fährt zurück in die Übersicht.
   Wählt man in der Liste einen Bereich, öffnet sich die passende Tür und die Kamera fährt hin. */
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { RoundedBoxGeometry } from './vendor/three/RoundedBoxGeometry.js';

/* Welche Tür gehört zu welchem Bereich, und von wo schaut die Kamera hin (x = vorn, y = hoch, z = rechts) */
const ZONE = {
  cockpit:    { doors: ['fl', 'fr'], cam: [2.9, 3.3, -3.4], look: [0.55, 0.85, 0] },
  fahrer:     { doors: ['fl'],       cam: [0.9, 2.7, -4.9], look: [0.05, 0.75, -0.3] },
  beifahrer:  { doors: ['fr'],       cam: [0.9, 2.7, 4.9],  look: [0.05, 0.75, 0.3] },
  hinten:     { doors: ['rl', 'rr'], cam: [-0.6, 3.0, 5.0], look: [-0.75, 0.75, 0] },
  kofferraum: { doors: ['gate'],     cam: [-5.4, 2.3, 1.9], look: [-1.7, 0.75, 0] },
  scheiben:   { doors: [],           cam: [4.8, 1.9, 1.6],  look: [0.6, 1.15, 0] },
  fussraum:   { doors: ['fl', 'fr', 'rl', 'rr'], cam: [1.6, 4.6, 4.4], look: [-0.4, 0.5, 0] }
};
const OVERVIEW = { cam: [4.4, 3.6, 4.9], look: [-0.15, 0.55, 0] };
const TRUNK = { cam: [-4.7, 1.4, -0.95], look: [-1.75, 0.78, 0.1] };
const OPEN = { fl: -1.05, fr: 1.05, rl: -1.0, rr: 1.0, gate: -1.42 };
const GLOW = {   // Flächen, die bei Auswahl golden leuchten [x, y, z, Länge, Breite]
  cockpit: [0.62, 1.04, 0, 0.42, 1.62], fahrer: [0.0, 0.71, -0.42, 0.78, 0.6], beifahrer: [0.0, 0.71, 0.42, 0.78, 0.6],
  hinten: [-0.88, 0.71, 0, 0.82, 1.6], kofferraum: [-1.82, 0.64, 0, 0.95, 1.6], fussraum: [-0.45, 0.46, 0, 2.3, 1.66]
};

let S = null;   // bleibt über Neuzeichnungen der App hinweg erhalten

/* ---------- Bausteine ---------- */
function halfWidth(x) {
  let w = 0.98;
  if (x > 1.25) w -= 0.2 * Math.pow((x - 1.25) / 1.25, 2);
  if (x < -1.55) w -= 0.13 * Math.pow((-x - 1.55) / 0.95, 2);
  return w;
}
function shapeBody(mesh, tumble = 0) {   // vorn/hinten schmaler, Dach schmaler als Gürtellinie
  const g = mesh.geometry; g.translate(mesh.position.x, mesh.position.y, mesh.position.z); mesh.position.set(0, 0, 0);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i);
    let k = halfWidth(x) / 0.98;
    if (tumble && y > 1.02) k *= 1 - tumble * Math.min(1, (y - 1.02) / 0.5);
    a.setZ(i, a.getZ(i) * k);
  }
  g.computeVertexNormals();
  return mesh;
}
function extrude(points, depth, mat, bevel = 0.05) {
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    if (p.arc) shape.absarc(p.arc[0], p.arc[1], p.arc[2], p.arc[3], p.arc[4], !!p.arc[5]);
    else if (p.q) shape.quadraticCurveTo(p.q[0], p.q[1], p.q[2], p.q[3]);
    else if (i === 0) shape.moveTo(p[0], p[1]); else shape.lineTo(p[0], p[1]);
  });
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 28 });
  g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, mat);
}
function rbox(w, h, d, mat, r = 0.04) {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2, h / 2, d / 2)), mat);
}

/* ---------- Das Auto ---------- */
function buildCar() {
  const car = new THREE.Group();
  const P = new THREE.MeshPhysicalMaterial({ color: 0x3b3e44, metalness: 0.65, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0f0f10, roughness: 0.55 });
  const leather = new THREE.MeshStandardMaterial({ color: 0xa5652f, roughness: 0.55 });
  const leatherDark = new THREE.MeshStandardMaterial({ color: 0x7c4a22, roughness: 0.6 });
  const stitch = new THREE.MeshStandardMaterial({ color: 0xe6c79a, roughness: 0.5 });
  const carpet = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x2c2b2a, roughness: 0.45, metalness: 0.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d3cc, metalness: 1, roughness: 0.16 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.58, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: 0x5a0905, emissive: 0xff2414, emissiveIntensity: 2.6, roughness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8f6ff, emissiveIntensity: 2.2 });

  const add = (m, parent = car) => { m.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = !o.material.transparent; } }); parent.add(m); return m; };

  // Feste Seitenteile: vorderer Kotflügel und hinteres Seitenteil mit Radläufen
  for (const z of [-0.89, 0.89]) {
    const f = extrude([[0.85, 1.03], [0.85, 0.36], [0.97, 0.38], { arc: [1.45, 0.38, 0.48, Math.PI, 0, true] }, [2.36, 0.3], [2.47, 0.45], [2.49, 0.7], { q: [2.32, 0.86, 1.9, 0.98] }, [1.02, 1.01]], 0.16, P, 0.07);
    f.position.z = z; add(shapeBody(f));
    const r = extrude([[-0.97, 1.03], [-0.97, 0.38], { arc: [-1.45, 0.38, 0.48, 0, Math.PI] }, [-2.36, 0.3], [-2.48, 0.5], [-2.5, 0.8], [-2.44, 1.0], [-1.95, 1.03]], 0.16, P, 0.07);
    r.position.z = z; add(shapeBody(r));
    const sill = rbox(1.95, 0.1, 0.14, black, 0.04); sill.position.set(-0.06, 0.33, z * 1.0); add(sill);
  }
  add(shapeBody(extrude([[0.88, 0.45], [0.88, 1.02], [1.02, 1.01], { q: [1.9, 0.98, 2.32, 0.86] }, [2.49, 0.7], [2.47, 0.45]], 1.72, P, 0.06)));
  add(shapeBody(extrude([[-2.36, 0.3], [-2.48, 0.5], [-2.5, 0.62], [-2.02, 0.62], [-2.02, 0.3]], 1.72, P, 0.05)));
  const rbar = rbox(0.05, 0.04, 1.5, red, 0.015); rbar.position.set(-2.47, 0.6, 0); add(rbar);
  const lip = rbox(0.12, 0.03, 1.5, chrome, 0.012); lip.position.set(-2.42, 0.64, 0); add(lip);
  const grille = rbox(0.06, 0.16, 1.1, black, 0.03); grille.position.set(2.46, 0.55, 0); add(grille);
  for (const z of [-1, 1]) {
    const hl = rbox(0.06, 0.035, 0.36, white, 0.015); hl.position.set(2.43, 0.76, z * 0.62); add(hl);
    const tl = rbox(0.06, 0.06, 0.22, red, 0.02); tl.position.set(-2.38, 0.98, z * 0.8); add(tl);
    const mir = rbox(0.12, 0.1, 0.2, P, 0.04); mir.position.set(0.8, 1.08, z * 1.03); add(mir);
  }

  // Boden
  const floor = rbox(3.3, 0.06, 1.74, carpet, 0.02); floor.position.set(-0.75, 0.42, 0); add(floor);
  const tfloor = rbox(1.05, 0.05, 1.62, carpet, 0.02); tfloor.position.set(-1.85, 0.6, 0); add(tfloor);

  // Glasdach und Scheiben (leicht durchsichtig, damit man hineinsieht)
  const roof = new THREE.Group();
  roof.add(shapeBody(extrude([[0.86, 1.03], { q: [0.35, 1.32, -0.05, 1.45] }, [-1.3, 1.5], { q: [-1.9, 1.38, -2.2, 1.1] }, [-2.26, 1.03]], 1.6, glass, 0.04), 0.2));
  add(roof);

  // Türen (Scharnier jeweils vorn) – Außenhaut, Innenverkleidung, Fenster, Griff
  const doors = {};
  const door = (key, x0, x1, side) => {
    const g = new THREE.Group(); g.position.set(x0, 0, side * 0.97);
    const len = x0 - x1;
    g.add(extrude([[0, 0.37], [0, 1.03], [-len, 1.03], [-len, 0.37]], 0.1, P, 0.04));
    const inner = rbox(len - 0.08, 0.55, 0.04, trim, 0.03); inner.position.set(-len / 2, 0.7, -side * 0.07); g.add(inner);
    const arm = rbox(len * 0.6, 0.05, 0.1, leather, 0.02); arm.position.set(-len / 2, 0.84, -side * 0.11); g.add(arm);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.06, 0.4), glass); win.position.set(-len / 2, 1.24, 0); g.add(win);
    const frame = rbox(len, 0.035, 0.05, black, 0.015); frame.position.set(-len / 2, 1.45, 0); g.add(frame);
    const handle = rbox(0.16, 0.025, 0.03, chrome, 0.01); handle.position.set(-len + 0.22, 0.9, side * 0.07); g.add(handle);
    add(g); doors[key] = g;
  };
  door('fl', 0.85, -0.08, -1); door('fr', 0.85, -0.08, 1);
  door('rl', -0.1, -0.95, -1); door('rr', -0.1, -0.95, 1);

  // Heckklappe mit Lichtband
  const gate = new THREE.Group(); gate.position.set(-1.3, 1.5, 0);
  gate.add(extrude([[0, 0], [-0.9, -0.38], [-0.95, -0.46], [-0.06, -0.06]], 1.56, glass, 0.03));
  gate.add(extrude([[-0.92, -0.42], [-1.16, -0.86], [-1.2, -0.88], [-1.12, -0.48]], 1.7, P, 0.05));
  const bar = rbox(0.05, 0.05, 1.72, red, 0.02); bar.position.set(-1.13, -0.52, 0); gate.add(bar);
  add(gate); doors.gate = gate;

  // Innenraum
  const dash = rbox(0.34, 0.24, 1.66, trim, 0.06); dash.position.set(0.72, 0.9, 0); add(dash);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.5), new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x6fa8d8, emissiveIntensity: 0.3 }));
  scr.rotation.x = -Math.PI / 2; scr.rotation.z = Math.PI / 2; scr.position.set(0.7, 1.025, 0.05); add(scr);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 12, 40), black);
  wheel.position.set(0.46, 0.98, -0.42); wheel.rotation.y = Math.PI / 2; wheel.rotation.x = 0.35; add(wheel);
  const cons = rbox(0.95, 0.26, 0.24, trim, 0.05); cons.position.set(0.12, 0.56, 0); add(cons);
  const seat = (x, z, w, single = true) => {
    const g = new THREE.Group();
    const cush = rbox(0.5, 0.12, w, leather, 0.05); cush.position.set(0, 0.62, 0); g.add(cush);
    const back = rbox(0.12, 0.6, w, leather, 0.05); back.position.set(-0.27, 0.93, 0); back.rotation.z = 0.16; g.add(back);
    for (const dz of (single ? [0] : [-w / 3, 0, w / 3])) {
      const pw = single ? w : w / 3;
      for (const s of [-1, 1]) {
        const b1 = rbox(0.48, 0.07, 0.07, leatherDark, 0.03); b1.position.set(0, 0.7, dz + s * (pw / 2 - 0.05)); g.add(b1);
        const b2 = rbox(0.07, 0.56, 0.07, leatherDark, 0.03); b2.position.set(-0.22, 0.95, dz + s * (pw / 2 - 0.05)); b2.rotation.z = 0.16; g.add(b2);
      }
      for (const k of [-1, 1]) { const st = rbox(0.4, 0.008, 0.008, stitch, 0.003); st.position.set(0.01, 0.685, dz + k * pw * 0.22); g.add(st); }
      const head = rbox(0.1, 0.17, Math.min(0.28, pw * 0.6), leather, 0.05); head.position.set(-0.37, 1.29, dz); head.rotation.z = 0.16; g.add(head);
    }
    g.position.set(x, 0, z); add(g);
  };
  seat(0.02, -0.42, 0.54); seat(0.02, 0.42, 0.54); seat(-0.86, 0, 1.5, false);

  // Einkaufstüte
  const bag = rbox(0.24, 0.38, 0.36, new THREE.MeshStandardMaterial({ color: 0xc49563, roughness: 0.85 }), 0.02); bag.position.set(-1.88, 0.82, 0.3); add(bag);
  const bread = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.3, 6, 12), new THREE.MeshStandardMaterial({ color: 0xc98a45, roughness: 0.7 }));
  bread.position.set(-1.9, 1.06, 0.22); bread.rotation.z = 0.25; add(bread);
  const salad = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshStandardMaterial({ color: 0x7fbf3f, roughness: 0.8, flatShading: true }));
  salad.position.set(-1.88, 1.02, 0.36); add(salad);

  // Räder
  const tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 });
  const rimM = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: 0.9, roughness: 0.3 });
  for (const x of [1.45, -1.45]) for (const z of [-0.86, 0.86]) {
    const w = new THREE.Group(); w.position.set(x, 0.38, z);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.27, 40), tire); t.rotation.x = Math.PI / 2; w.add(t);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.28, 40), rimM); rim.rotation.x = Math.PI / 2; w.add(rim);
    for (let i = 0; i < 5; i++) { const sp = rbox(0.42, 0.05, 0.02, chrome, 0.01); sp.position.z = Math.sign(z) * 0.145; sp.rotation.z = i * Math.PI / 5; w.add(sp); }
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 24), new THREE.MeshStandardMaterial({ color: 0xb8231a, roughness: 0.4 }));
    disc.rotation.x = Math.PI / 2; disc.position.set(0.14, 0.05, Math.sign(z) * 0.12); w.add(disc);
    add(w);
  }

  // Leuchtflächen für ausgewählte Bereiche
  const glow = {};
  for (const [k, [x, y, z, l, w]] of Object.entries(GLOW)) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, w), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 5; car.add(m); glow[k] = m;
  }
  return { car, doors, glow };
}

const srgb = t => { t.colorSpace = THREE.SRGBColorSpace; return t; };

/* ---------- Der Raum: dunkler Showroom mit warmem Abendlicht wie im Intro ---------- */
function buildRoom(scene) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  rg.addColorStop(0, '#2a2219'); rg.addColorStop(.4, '#15110d'); rg.addColorStop(1, '#0b0a08');
  g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64),
    new THREE.MeshStandardMaterial({ map: srgb(new THREE.CanvasTexture(c)), roughness: 0.5, metalness: 0.05, envMapIntensity: 0.12 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const sc = document.createElement('canvas'); sc.width = sc.height = 256;
  const sg = sc.getContext('2d'); const r = sg.createRadialGradient(128, 128, 10, 128, 128, 128);
  r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(.6, 'rgba(0,0,0,.3)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = r; sg.fillRect(0, 0, 256, 256);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.003; scene.add(sh);
  scene.fog = new THREE.Fog(0x0d0c0a, 9, 20);
}

function init() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'v3-canvas';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0c0a);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xffb36b, 3.2); sun.position.set(-6, 3.2, -4);
  const rim = new THREE.DirectionalLight(0xffd7a0, 1.4); rim.position.set(5, 2.5, 5); scene.add(rim);   // Abendsonne von hinten links
  const top = new THREE.DirectionalLight(0xfff3e0, 1.1); top.position.set(1, 8, 2); top.castShadow = true;
  top.shadow.mapSize.set(1024, 1024); Object.assign(top.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 16 });
  top.shadow.bias = -0.0006; top.shadow.radius = 5;
  scene.add(sun, top, new THREE.HemisphereLight(0xfff1dd, 0x221a12, 0.35));
  buildRoom(scene);
  const parts = buildCar(); scene.add(parts.car);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
  return { renderer, scene, camera, ...parts, sel: [], focus: null, raf: 0, host: null,
    cam: { pos: new THREE.Vector3(...OVERVIEW.cam), look: new THREE.Vector3(...OVERVIEW.look) },
    door: { fl: 0, fr: 0, rl: 0, rr: 0, gate: 0 } };
}

/* ---------- Bewegung ---------- */
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = t => Math.max(0, Math.min(1, t));

function targetFor(focus) {
  const z = focus && ZONE[focus];
  const p = new THREE.Vector3(...(z ? z.cam : OVERVIEW.cam)), l = new THREE.Vector3(...(z ? z.look : OVERVIEW.look));
  if (S.camera.aspect < 1) p.sub(l).multiplyScalar(1.5).add(l);      // Hochformat: weiter weg, damit alles ins Bild passt
  return { pos: p, look: l };
}
function doorTargets() {
  const d = { fl: 0, fr: 0, rl: 0, rr: 0, gate: 0 };
  S.sel.forEach(k => (ZONE[k] ? ZONE[k].doors : []).forEach(n => { d[n] = OPEN[n]; }));
  return d;
}

function apply() {
  const { camera, cam, doors, door } = S;
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  for (const k in doors) { if (k === 'gate') doors[k].rotation.z = door[k]; else doors[k].rotation.y = door[k]; }
  for (const [k, m] of Object.entries(S.glow)) m.material.opacity = S.sel.indexOf(k) >= 0 ? 0.3 : 0;
  S.renderer.render(S.scene, camera);
}

/* Weich von der aktuellen Lage zur Ziel-Lage (Kamera + Türen) */
function tween(to, doorsTo, dur, done) {
  cancelAnimationFrame(S.raf);
  const fromPos = S.cam.pos.clone(), fromLook = S.cam.look.clone(), fromDoor = { ...S.door };
  const t0 = performance.now();
  const step = now => {
    const k = ease(clamp((now - t0) / dur));
    S.cam.pos.lerpVectors(fromPos, to.pos, k); S.cam.look.lerpVectors(fromLook, to.look, k);
    S.cam.pos.y += Math.sin(Math.PI * k) * 0.9;     // Bogen nach oben, damit die Kamera nicht durchs Auto fährt
    const kd = ease(clamp((now - t0) / (dur * 0.8)));
    for (const n in S.door) S.door[n] = fromDoor[n] + (doorsTo[n] - fromDoor[n]) * kd;
    apply();
    if (k < 1 && S.host && S.host.isConnected) S.raf = requestAnimationFrame(step);
    else if (done) done();
  };
  S.raf = requestAnimationFrame(step);
}

function resize() {
  if (!S.host) return;
  const r = S.host.getBoundingClientRect(); if (!r.width) return;
  S.renderer.setSize(r.width, r.height, false);
  S.camera.aspect = r.width / r.height;
  S.camera.fov = S.camera.aspect < 1 ? 44 : 34;
  S.camera.filmOffset = S.camera.aspect > 1.2 ? 4.2 : 0;   // Platz für die Liste rechts
  S.camera.updateProjectionMatrix();
  apply();
}

/* ---------- Schnittstelle für shop-clean.js ---------- */
export function mount(host, opts) {
  const first = !S;
  if (!S) S = init();
  const before = S.sel, now = opts.selected || [];
  const added = now.filter(k => before.indexOf(k) < 0);
  S.sel = now.slice();
  S.host = host; host.appendChild(S.renderer.domElement);
  if (!S.ro) S.ro = new ResizeObserver(resize);
  S.ro.disconnect(); S.ro.observe(host);
  const r = host.getBoundingClientRect(); S.camera.aspect = r.width / (r.height || 1);

  if (opts.play) {
    // Start im offenen Kofferraum, dann zurück in die Übersicht
    S.onDone = opts.onDone; S.focus = null;
    S.cam.pos.set(...TRUNK.cam); S.cam.look.set(...TRUNK.look);
    S.door = { fl: 0, fr: 0, rl: 0, rr: 0, gate: OPEN.gate };
    resize();
    clearTimeout(S.wait);
    S.wait = setTimeout(() => tween(targetFor(null), doorTargets(), 2600, () => { const f = S.onDone; S.onDone = null; f && f(); }), 450);
    return;
  }
  if (first) { resize(); const t = targetFor(S.focus); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.door = doorTargets(); apply(); return; }
  resize();
  // Neu gewählt → dorthin fahren; abgewählt → zum zuletzt gewählten Bereich oder zur Übersicht
  S.focus = added.length ? added[added.length - 1] : (S.sel.indexOf(S.focus) >= 0 ? S.focus : (S.sel.length ? S.sel[S.sel.length - 1] : null));
  tween(targetFor(S.focus), doorTargets(), 1300);
}

export function focus(zone) {    // Kamera zu einem Bereich (oder null = Übersicht)
  if (!S) return; S.focus = zone; tween(targetFor(zone), doorTargets(), 1200);
}

export function skip() {
  if (!S) return;
  clearTimeout(S.wait); cancelAnimationFrame(S.raf);
  const t = targetFor(null); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.door = doorTargets(); apply();
  if (S.onDone) { const f = S.onDone; S.onDone = null; f(); }
}

/* Für Tests: Zustand sofort setzen */
export function debugJump(zone) {
  clearTimeout(S.wait); cancelAnimationFrame(S.raf); S.focus = zone;
  const t = targetFor(zone); S.cam.pos.copy(t.pos); S.cam.look.copy(t.look); S.door = doorTargets(); apply();
}
export function debugTrunk() {
  clearTimeout(S.wait); cancelAnimationFrame(S.raf);
  S.cam.pos.set(...TRUNK.cam); S.cam.look.set(...TRUNK.look); S.door = { fl: 0, fr: 0, rl: 0, rr: 0, gate: OPEN.gate }; apply();
}
