// Gemeinsame Helfer: Datenbank-Zugang und Preisberechnung – identisch zur App (shop-clean.js → calc)
// Der Server meldet sich mit einem eigenen Login an (kein Dienstkonto-Schlüssel nötig). Was dieses Login darf,
// steht in firebase/firestore.rules → isServer(): nur Zahlungen eintragen, sonst nichts.

const PREIS_STAND = 3;   // muss zu site/shop-clean.js passen
export const DEFAULTS = { rateCents: 129, minCents: 2500, graceMin: 15, blockMin: 15, blockCents: 500 };

const FB = { key: 'AIzaSyArSy0MtL8ey933nfoqCOIwIeVgpA4vBWg', project: 'ccv-shop-clean', email: 'zahlung@carcarevalu.de' };   // öffentliche Web-Kennung, kein Geheimnis
const DOCS = 'https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/';

let tok = null, tokBis = 0;
async function token() {
  if (tok && Date.now() < tokBis) return tok;
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + FB.key, { method: 'POST',
    headers: { 'content-type': 'application/json', referer: 'https://carcarevalu.de/' },
    body: JSON.stringify({ email: FB.email, password: String(process.env.FIREBASE_SERVER_PASSWORD).trim(), returnSecureToken: true }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.idToken) throw new Error('login ' + r.status + ' ' + ((d.error && d.error.message) || ''));
  tok = d.idToken; tokBis = Date.now() + 50 * 60000;
  return tok;
}

const dec = v => 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue
  : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? v.timestampValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? decAll(v.mapValue.fields) : null;
const decAll = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const enc = v => v == null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { stringValue: String(v) };

async function rest(path, init = {}) {
  return fetch(DOCS + path, { ...init, headers: { authorization: 'Bearer ' + await token(), 'content-type': 'application/json' } });
}
export function db() {
  return { doc: path => ({
    async get() {
      const r = await rest(path);
      if (r.status === 404) return { exists: false, data: () => undefined };
      if (!r.ok) throw new Error('firestore get ' + r.status);
      const d = decAll((await r.json()).fields);
      return { exists: true, data: () => d };
    },
    async update(patch) {   // ändert nur die genannten Felder eines vorhandenen Eintrags
      const mask = Object.keys(patch).map(k => 'updateMask.fieldPaths=' + k).join('&');
      const r = await rest(path + '?' + mask + '&currentDocument.exists=true', { method: 'PATCH',
        body: JSON.stringify({ fields: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, enc(v)])) }) });
      if (!r.ok) throw new Error('firestore update ' + r.status);
    }
  }) };
}

// Ist die Anfrage mit dem Kassen-Login angemeldet? Firebase prüft das Anmelde-Token selbst.
export async function istKasse(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '');
  if (!m) return false;
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB.key, { method: 'POST',
    headers: { 'content-type': 'application/json', referer: 'https://carcarevalu.de/' }, body: JSON.stringify({ idToken: m[1] }) });
  const d = await r.json().catch(() => ({}));
  return !!(r.ok && d.users && d.users[0] && String(d.users[0].email).toLowerCase() === 'info@carcarevalu.de');
}

// Erst „bereit“, wenn wirklich alles geht: Schlüssel da, Login klappt, Regeln veröffentlicht, Mollie nimmt Zahlungen an.
let okBis = 0;
export async function pruefen() {
  if (!process.env.MOLLIE_API_KEY) return 'mollie_schluessel_fehlt';
  if (!process.env.FIREBASE_SERVER_PASSWORD) return 'server_passwort_fehlt';
  if (Date.now() < okBis) return '';
  try { await token(); } catch (e) { return 'server_login:' + (String(e.message).match(/[A-Z_]{6,}/) || ['unbekannt'])[0]; }   // nur Fehlercode, nie Zugangsdaten
  try { const r = await rest('system/zahlung'); if (r.status !== 404 && !r.ok) return 'regeln'; } catch { return 'datenbank'; }
  if (!/^live_/.test(process.env.MOLLIE_API_KEY)) return 'mollie_kein_live_schluessel';
  try { const m = await mollie('/methods'); if (!m.count) return 'mollie_keine_zahlungsart'; } catch { return 'mollie_schluessel'; }
  okBis = Date.now() + 10 * 60000;
  return '';
}

export async function settings() {
  const s = await db().doc('einstellungen/preise').get();
  const d = s.exists ? s.data() : {};
  const r = Object.assign({}, DEFAULTS, d);
  if (d.preisStand !== PREIS_STAND) r.rateCents = DEFAULTS.rateCents;   // alter gespeicherter Minutenpreis gilt nicht mehr
  return r;
}

// Extras (z. B. Sitze): Die Kasse trägt extraCents ein. Vorher gilt der Preis, den der Kunde bei der Auswahl gesehen hat.
export function extraSumme(j) {
  if (typeof j.extraCents === 'number') return j.extraCents;
  return (j.prefs || []).reduce((s, p) => { const m = /^x:[a-z]+:(\d{3,4})$/.exec(p); return s + (m ? +m[1] : 0); }, 0);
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
  r.bonus = Math.min(j.bonusCents || 0, r.work);   // Treuebonus, setzt nur die Kasse
  r.extra = extraSumme(j);
  r.total = Math.max(0, r.work + r.extra + r.fee - r.deposit - r.bonus);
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
