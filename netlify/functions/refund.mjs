// Erstattet die Reservierungsgebühr über Mollie. Nur mit dem Kassen-Login (info@carcarevalu.de) und nur für Reservierungen.
import { db, json, mollie, istKasse } from '../lib/shared.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!await istKasse(req)) return json({ error: 'login' }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const id = String(b.id || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return json({ error: 'bad_request' }, 400);

  const snap = await db().doc('reservierungen/' + id).get();
  if (!snap.exists) return json({ error: 'not_found' }, 404);
  const r = snap.data();
  if (!r.paid || r.paidVia !== 'mollie' || !/^tr_[A-Za-z0-9]+$/.test(r.molliePayment || '')) return json({ error: 'not_mollie' }, 409);
  if (r.status !== 'offen' && r.status !== 'storniert') return json({ error: 'status' }, 409);   // eingecheckt = schon verrechnet

  try {
    const p = await mollie('/payments/' + r.molliePayment);
    if (!p.metadata || p.metadata.resId !== id || p.status !== 'paid') return json({ error: 'payment' }, 409);
    const cents = Math.round(parseFloat(p.amount.value) * 100);
    const schon = Math.round(parseFloat((p.amountRefunded && p.amountRefunded.value) || '0') * 100);
    if (schon > 0) return json({ ok: true, cents: schon, schon: true });          // nie doppelt erstatten
    await mollie('/payments/' + p.id + '/refunds', { method: 'POST', headers: { 'idempotency-key': 'erstattung-' + id + '-' + Math.floor(Date.now() / 600000) },
      body: JSON.stringify({ amount: p.amount, description: 'Reservierung storniert ' + (r.plate || '') }) });
    return json({ ok: true, cents });
  } catch (e) { console.error('refund', e.message); return json({ error: 'mollie' }, 502); }
};
