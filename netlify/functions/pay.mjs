// Erstellt eine Mollie-Bezahlseite (Apple Pay, Google Pay, Karte, PayPal … je nach Freischaltung bei Mollie)
//  • type "job": Zahlung am Ende für einen gestoppten Auftrag – Betrag wird hier auf dem Server berechnet
//  • type "res": 5-€-Reservierung
import { pruefen, db, settings, calc, json, mollie, euroValue } from '../lib/shared.mjs';

export default async (req) => {
  if (req.method === 'GET') { const grund = await pruefen(); return json(grund ? { ready: false, grund } : { ready: true }); }   // App fragt: geht die Online-Zahlung?
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (await pruefen()) return json({ error: 'not_configured' }, 503);

  let b; try { b = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const id = String(b.id || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return json({ error: 'bad_request' }, 400);
  const origin = new URL(req.url).origin, webhookUrl = origin + '/.netlify/functions/mollie-webhook';
  const s = await settings();

  if (b.type === 'res') {
    const ref = db().doc('reservierungen/' + id), snap = await ref.get();
    if (!snap.exists) return json({ error: 'not_found' }, 404);
    const r = snap.data();
    if (r.paid) return json({ error: 'already_paid' }, 409);
    const cents = s.resCents || 500;
    const p = await mollie('/payments', { method: 'POST', body: JSON.stringify({
      amount: { currency: 'EUR', value: euroValue(cents) },
      description: 'CCV Shop & Clean Reservierung ' + r.plate,
      redirectUrl: origin + '/shop-clean?reserviert=1', webhookUrl,
      metadata: { resId: id } }) });
    await ref.update({ molliePayment: p.id });
    return json({ url: p._links.checkout.href });
  }

  // Zahlung am Ende
  const ref = db().doc('auftraege/' + id), snap = await ref.get();
  if (!snap.exists) return json({ error: 'not_found' }, 404);
  const j = snap.data();
  if (String(j.pin) !== String(b.pin || '')) return json({ error: 'forbidden' }, 403);
  if (j.status === 'bezahlt') return json({ error: 'already_paid' }, 409);
  if (j.status !== 'gestoppt') return json({ error: 'not_stopped' }, 409);
  const c = calc(j, s);
  if (c.total < 1) return json({ error: 'amount' }, 409);
  const p = await mollie('/payments', { method: 'POST', body: JSON.stringify({
    amount: { currency: 'EUR', value: euroValue(c.total) },
    description: 'CCV Shop & Clean ' + j.plate + ' · ' + c.min + ' Min',
    redirectUrl: origin + '/shop-clean?bezahlt=' + encodeURIComponent(id), webhookUrl,
    metadata: { jobId: id, workMin: c.min, workCents: c.work, feeCents: c.fee, depositCents: c.deposit, rateCents: s.rateCents } }) });
  await ref.update({ molliePayment: p.id, checkoutCents: c.total });
  return json({ url: p._links.checkout.href });
};
