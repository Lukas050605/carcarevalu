// Mollie ruft diese Adresse bei jeder Statusänderung einer Zahlung auf (nur mit der Zahlungs-ID).
// Wir fragen den echten Status direkt bei Mollie nach – so kann niemand eine Zahlung vortäuschen.
import { db, json, mollie } from '../lib/shared.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!process.env.MOLLIE_API_KEY) return json({ error: 'not_configured' }, 503);
  const form = new URLSearchParams(await req.text()), id = form.get('id') || '';
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) return json({ ok: true });

  const p = await mollie('/payments/' + id);
  if (p.status !== 'paid') return json({ ok: true, status: p.status });
  const m = p.metadata || {}, now = Date.now(), cents = Math.round(parseFloat(p.amount.value) * 100);

  if (m.jobId) {
    const ref = db().doc('auftraege/' + m.jobId), snap = await ref.get();
    if (snap.exists && snap.data().status !== 'bezahlt')
      await ref.update({ status: 'bezahlt', paidAt: now, paidVia: 'online', paidCents: cents,
        workMin: +m.workMin || null, workCents: +m.workCents || null, feeCents: +m.feeCents || 0,
        depositCents: +m.depositCents || 0, rateCents: +m.rateCents || null, molliePayment: id });
  } else if (m.resId) {
    const ref = db().doc('reservierungen/' + m.resId), snap = await ref.get();
    if (snap.exists) {
      await db().doc('belegt/' + m.resId).update({ paid: true });   // Zeitfenster fest belegen, sonst wird es nach 30 Min wieder frei
      if (!snap.data().paid) await ref.update({ paid: true, paidMarkedAt: now, paidVia: 'mollie', molliePayment: id, resCents: cents });
    }
  }
  return json({ ok: true });
};
