// Gemeinsame Helfer: Firebase-Zugang (Admin) und Preisberechnung – identisch zur App (shop-clean.js → calc)
import admin from 'firebase-admin';

const PREIS_STAND = 2;   // muss zu site/shop-clean.js passen
export const DEFAULTS = { rateCents: 159, minCents: 2500, graceMin: 15, blockMin: 15, blockCents: 500 };

export function ready() {
  return !!(process.env.MOLLIE_API_KEY && process.env.FIREBASE_SERVICE_ACCOUNT);
}

let app;
export function db() {
  if (!app) {
    const cred = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    app = admin.apps.length ? admin.app() : admin.initializeApp({ credential: admin.credential.cert(cred) });
  }
  return admin.firestore();
}

export async function settings() {
  const s = await db().doc('einstellungen/preise').get();
  const d = s.exists ? s.data() : {};
  const r = Object.assign({}, DEFAULTS, d);
  if (d.preisStand !== PREIS_STAND) r.rateCents = DEFAULTS.rateCents;   // alter gespeicherter Minutenpreis gilt nicht mehr
  return r;
}

// Gleiche Rechnung wie in der App
export function calc(j, s, now = Date.now()) {
  const r = { min: 0, work: 0, fee: 0, deposit: 0, total: 0 };
  if (!j || !j.startedAt) return r;
  const end = j.stoppedAt || now;
  r.min = Math.max(1, Math.ceil((end - j.startedAt) / 60000));
  r.work = Math.max(s.minCents, r.min * s.rateCents);
  if (j.stoppedAt) {
    const graceLeft = s.graceMin * 60000 - (now - j.stoppedAt);
    if (graceLeft < 0) r.fee = Math.ceil(-graceLeft / (s.blockMin * 60000)) * s.blockCents;
  }
  r.deposit = j.depositCents || 0;
  r.total = Math.max(0, r.work + r.fee - r.deposit);
  return r;
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

// Mollie-API (ohne Zusatzpaket, über fetch)
export async function mollie(path, init = {}) {
  const r = await fetch('https://api.mollie.com/v2' + path, { ...init, headers: { authorization: 'Bearer ' + process.env.MOLLIE_API_KEY, 'content-type': 'application/json', ...(init.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('mollie ' + r.status + ' ' + (data.detail || ''));
  return data;
}
export const euroValue = cents => (cents / 100).toFixed(2);   // Mollie erwartet "27.00"
