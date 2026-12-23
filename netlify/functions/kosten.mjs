// Interne Kosten für die Gewinn-Rechnung der Kasse. Nur mit Kassen-Login lesbar und änderbar, nie öffentlich.
import { getStore } from '@netlify/blobs';
import { json, istKasse } from '../lib/shared.mjs';

const FELDER = ['mieteMonat', 'versMonat', 'samstage', 'helferStd', 'lohn', 'nebenPct', 'material', 'eigenStd', 'eigenLohn'];
const NEU = { eigenStd: 11, eigenLohn: 1500 };   // Startwerte, falls noch nicht gespeichert
const pruefe = d => { const o = {}; for (const f of FELDER) { const n = Number(d && (d[f] ?? NEU[f])); if (!Number.isFinite(n) || n < 0 || n > 1e6) return null; o[f] = n; } return o.samstage >= 1 ? o : null; };

export default async (req) => {
  if (!await istKasse(req)) return json({ error: 'login' }, 401);
  const store = getStore({ name: 'kasse', consistency: 'strong' });
  if (req.method === 'GET') {
    let d = pruefe(await store.get('kosten', { type: 'json' }));
    if (!d) { try { d = pruefe(JSON.parse(process.env.KASSE_KOSTEN_START || 'null')); } catch { d = null; } }
    return json({ kosten: d });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let b; try { b = pruefe(await req.json()); } catch { b = null; }
  if (!b) return json({ error: 'bad_request' }, 400);
  await store.setJSON('kosten', b);
  return json({ kosten: b });
};
