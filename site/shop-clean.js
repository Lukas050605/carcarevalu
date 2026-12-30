/* CCV Shop & Clean – Kunden-App + Team-Kasse */
(function(){
'use strict';

/* =========================================================
   EINSTELLUNGEN – Firebase ist verbunden (Projekt ccv-shop-clean).
   Wäre apiKey leer, liefe die App im DEMO-MODUS (nur dieser Browser).
   ========================================================= */
var CFG = {
  firebase: {
    apiKey: "AIzaSyArSy0MtL8ey933nfoqCOIwIeVgpA4vBWg",
    authDomain: "ccv-shop-clean.firebaseapp.com",
    projectId: "ccv-shop-clean",
    storageBucket: "ccv-shop-clean.firebasestorage.app",
    messagingSenderId: "73876883164",
    appId: "1:73876883164:web:f74886d18b8546435ed619"
  },
  adminEmail: "info@carcarevalu.de",            // nur dieses Login darf die Team-Kasse öffnen
  impressumUrl: "https://www.carcarevalu.de/impressum",
  datenschutzUrl: "https://www.carcarevalu.de/datenschutz",
  standort: "Nidder Forum Nidderau",
  premiere: "2027-01-16T10:00:00+01:00",       // vor diesem Datum zeigt die App den Starttermin an
  premiereText: "Premiere: Sa, 16. Januar 2027 · 10–21 Uhr",
  imgBase: "images/",                          // Ordner mit deinen Website-Fotos
  firma: "CAR CARE VALU"
};
var BELEG_TAGE = 60;           // so lange kann der Kunde seinen Beleg abrufen (ab 24 h nur mit Code)
var PAY = { ready: false };   // Mollie-Zahlung eingerichtet? (wird beim Start abgefragt)
var DEFAULTS = { rateCents: 129, minCents: 2500, autoAn: true, autoAb: 12, autoPlus: 10, autoMax: 159, autoUnter: 8, autoMin: 129, autoTag: "", autoInfo: "", exAuf: {}, exAus: {}, treueAn: true, treueCents: 500, treueTage: 30, graceMin: 15, blockMin: 15, blockCents: 500, plaetze: 1, pufferMin: 5, oeffnet: "10:00", schliesst: "21:00", tage: "2027-01-16", resCents: 500, kulanzMin: 15, resBis: "15:00" };
/* Preisstand: gespeicherte Minutenpreise aus der Kasse gelten nur, wenn sie nach der letzten Umstellung (1,29 €) gespeichert wurden */
var PREIS_STAND = 3;
/* Extras mit Festpreis. Der Preis folgt dem Minutenpreis: (Aufwand in Min × Minutenpreis + Material), auf volle Euro gerundet,
   plus Anpassung nach Nachfrage (exAuf). ab = Mindest-Einkaufszeit, damit es zeitlich passt. */
var EXTRAS_AN = false;   // false = Extras werden nirgends angeboten (auf true stellen, um sie wieder zu zeigen)
var EXTRAS = [
  { id: "sitze", label: "Sitze intensiv reinigen", txt: "Flecken und Polster extra behandelt. Die Sitze können danach noch leicht feucht sein.", min: 8, mat: 200, ab: 30 },
  { id: "tierhaar", label: "Tierhaare entfernen", txt: "Haare aus Polstern, Teppich und Kofferraum.", min: 7, mat: 50, ab: 30 },
  { id: "leder", label: "Leder pflegen", txt: "Ledersitze reinigen und eincremen.", min: 6, mat: 200, ab: 30 }
];
function extraDef(id){ return EXTRAS.find(function(x){ return x.id === id; }); }
function extraPreis(id, s){
  var x = extraDef(id); if (!EXTRAS_AN || !x || (s.exAus || {})[id]) return 0;
  var basis = Math.ceil((x.min * s.rateCents + x.mat) / 100) * 100, plus = (s.exAuf || {})[id] || 0;
  return Math.round(Math.max(basis * .7, Math.min(basis * 1.3, basis + plus)) / 100) * 100;
}
/* Extras eines Auftrags: von der Kasse bestätigt (extras) oder aus der Auswahl des Kunden (prefs „x:sitze:1300“) */
function extrasVon(j){
  if (j.extras) return j.extras;
  return (j.prefs || []).map(function(p){ var m = /^x:([a-z]+):(\d{3,4})$/.exec(p); return m && extraDef(m[1]) ? { id: m[1], cents: +m[2] } : null; }).filter(Boolean);
}
function extraSumme(j){ return typeof j.extraCents === "number" ? j.extraCents : extrasVon(j).reduce(function(s, x){ return s + x.cents; }, 0); }
function zonenVon(j){ return (j.prefs || []).filter(function(p){ return p.indexOf("x:") !== 0; }); }

/* Gewinn eines Tages aus den bezahlten Aufträgen. kosten kommen vom Server (nur mit Kassen-Login). */
var MOLLIE_PCT = .018, MOLLIE_FIX = 25;
function eigenLohn(k){ return Math.round((k.eigenStd || 0) * (k.eigenLohn || 0)); }
function ausgabenTag(k){ return Math.round((k.mieteMonat + k.versMonat) / Math.max(1, k.samstage) + k.helferStd * k.lohn * (1 + k.nebenPct / 100)); }
function tagesKosten(k){ return ausgabenTag(k) + eigenLohn(k); }   // mit deinem eigenen Lohn
function tagStand(list, s, k){
  var r = { n: list.length, umsatz: 0, min: 0, rate: 0, kosten: 0, gewinn: 0 };
  list.forEach(function(j){ r.umsatz += (j.paidCents || 0) + (j.depositCents || 0); r.min += j.workMin || 0; if (j.rateCents) r.rate = j.rateCents; });
  if (k){ r.kosten = tagesKosten(k) + r.n * (k.material + MOLLIE_FIX) + Math.round(r.umsatz * MOLLIE_PCT); r.gewinn = r.umsatz - r.kosten; }
  return r;
}
/* Preis pro Minute, ab dem ein voller Tag (autos) die echten Ausgaben deckt – ohne eigenen Lohn, damit der Preis bei wenig Kunden noch sinken kann */
function deckPreis(k, autos, schnitt){ return Math.ceil(((ausgabenTag(k) / autos + k.material + MOLLIE_FIX) / (1 - MOLLIE_PCT)) / schnitt); }
/* So viele Autos braucht es beim aktuellen Preis bis zum Gewinn */
function autosBisGewinn(k, s, schnitt){ var je = Math.max(s.minCents, schnitt * s.rateCents) * (1 - MOLLIE_PCT) - MOLLIE_FIX - k.material; return je > 0 ? Math.floor(tagesKosten(k) / je) + 1 : 0; }

/* Preis-Automatik, einmal je Öffnungstag nach Ladenschluss:
   1. Viel los (ab autoAb Autos oder Zelt zu 80 % belegt): Preis rauf.
   2. Wenig los (unter autoUnter): Preis runter, aber nie unter autoMin und nie unter den Preis, der einen vollen Tag deckt.
   3. Dazwischen: Gewinn mit dem letzten Tag zu einem anderen Preis vergleichen. War es jetzt besser, weiter in diese Richtung, sonst zurück.
   Danach die Extras: oft gewählt → 1 € teurer, kaum gewählt → 1 € günstiger.
   cur = gespeicherte Einstellungen, jobs = Aufträge der letzten 60 Tage */
function autoPreisNeu(cur, jobs, now, k){
  var heute = dayKey(now), offen = jobs.some(function(j){ return ["angemeldet","laeuft","gestoppt"].indexOf(j.status) >= 0 && dayKey(j.createdAt) === heute; });
  var d = new Date(now), zu = String(cur.schliesst || "21:00").split(":"), auf = String(cur.oeffnet || "10:00").split(":"), nachSchluss = d.getHours() * 60 + d.getMinutes() >= (+zu[0]) * 60 + (+zu[1]);
  var offenMin = Math.max(60, (+zu[0]) * 60 + (+zu[1]) - (+auf[0]) * 60 - (+auf[1])) * Math.max(1, cur.plaetze || 1);
  var tage = {};
  jobs.forEach(function(j){ if (j.status === "bezahlt" && j.paidAt){ var t = dayKey(j.paidAt); (tage[t] = tage[t] || []).push(j); } });
  String(cur.tage || "").split(",").forEach(function(t){ t = t.trim(); if (/^\d{4}-\d\d-\d\d$/.test(t) && !tage[t] && new Date(t + "T12:00").getTime() > now - 14*86400000) tage[t] = []; });
  var alleTage = Object.keys(tage).sort(), neu = Object.assign({}, cur, { preisStand: PREIS_STAND }), geaendert = false;
  alleTage.forEach(function(t, i){
    if (t <= (neu.autoTag || "") || t > heute || (t === heute && (!nachSchluss || offen))) return;
    neu.autoTag = t; geaendert = true;
    if (neu.autoAn === false) return;
    var alt = neu.rateCents, h = tagStand(tage[t], neu, k), voll = h.n ? (h.min + h.n * ((neu.pufferMin || 0) + 5)) / offenMin : 0, richtung = 0, grund = "";
    var schnitt = h.n >= 3 ? h.min / h.n : 25;
    if (h.n >= neu.autoAb || voll >= .8){ richtung = 1; grund = "viel los"; }
    else if (h.n < neu.autoUnter){ richtung = -1; grund = "wenig los"; }
    else if (k){
      var vor = alleTage.slice(0, i).reverse().map(function(x){ return tagStand(tage[x], neu, k); }).find(function(x){ return x.n && x.rate && h.rate && x.rate !== h.rate; });
      if (vor){ richtung = (h.rate > vor.rate ? 1 : -1) * (h.gewinn > vor.gewinn ? 1 : -1); grund = "lohnt sich mehr"; }
      else if (h.gewinn < 0){ richtung = 1; grund = "Kosten noch nicht gedeckt"; }
    }
    var unten = neu.autoMin; if (k) unten = Math.max(unten, Math.min(neu.autoMax, deckPreis(k, neu.autoAb, schnitt)));
    if (richtung > 0 && alt < neu.autoMax) neu.rateCents = Math.min(neu.autoMax, alt + neu.autoPlus);
    else if (richtung < 0 && alt > unten) neu.rateCents = Math.max(unten, alt - neu.autoPlus);
    if (h.n >= 5){
      var aufs = Object.assign({}, neu.exAuf);
      EXTRAS.forEach(function(x){
        if ((neu.exAus || {})[x.id]) return;
        var q = tage[t].filter(function(j){ return (j.prefs || []).some(function(p){ return p.indexOf("x:" + x.id + ":") === 0; }); }).length / h.n;
        var step = q >= .4 ? 100 : q < .1 ? -100 : 0; if (!step) return;
        var probe = Object.assign({}, neu, { exAuf: Object.assign({}, aufs) }), vorher = extraPreis(x.id, probe);
        probe.exAuf[x.id] = (aufs[x.id] || 0) + step;
        if (extraPreis(x.id, probe) !== vorher) aufs[x.id] = probe.exAuf[x.id];
      });
      neu.exAuf = aufs;
    }
    if (neu.rateCents === alt) return;
    neu.autoInfo = t.split("-").reverse().join(".") + ": " + h.n + (h.n === 1 ? " Auto" : " Autos") + ", " + grund + ", Preis von " + euro(alt) + " auf " + euro(neu.rateCents) + (neu.rateCents > alt ? " erhöht" : " gesenkt");
  });
  return geaendert ? neu : null;
}
/* Treuebonus: Kommt ein Kunde (Kennzeichen + letzte 4 Ziffern der Handynummer) innerhalb von treueTage an einem anderen Tag wieder,
   gibt es treueCents Rabatt. War beim letzten Besuch schon ein Bonus dabei, zählt die Runde neu. Pro Kunde und Tag nur einmal. */
function tageDazwischen(a, b){ return Math.round((new Date(b + "T12:00").getTime() - new Date(a + "T12:00").getTime()) / 86400000); }
function treueBonus(j, alle, s){
  if (s.treueAn === false || !(s.treueCents > 0) || !j.plateKey || !j.pin) return 0;
  var tag = dayKey(j.createdAt), gleiche = alle.filter(function(x){ return x.id !== j.id && x.plateKey === j.plateKey && String(x.pin) === String(j.pin); });
  if (gleiche.some(function(x){ return dayKey(x.createdAt) === tag && x.bonusCents && x.status !== "storniert"; })) return 0;
  var vorher = gleiche.filter(function(x){ if (x.status !== "bezahlt" || !x.paidAt) return false; var n = tageDazwischen(dayKey(x.paidAt), tag); return n > 0 && n <= s.treueTage; }).map(function(x){ return dayKey(x.paidAt); }).sort();
  if (!vorher.length) return 0;
  var letzter = vorher[vorher.length - 1];
  return gleiche.some(function(x){ return x.bonusCents && x.paidAt && dayKey(x.paidAt) === letzter; }) ? 0 : s.treueCents;
}
/* Bonus nur bewerben, wenn ein zweiter Termin im Zeitraum wirklich feststeht */
function treueAktiv(s){
  if (s.treueAn === false || !(s.treueCents > 0)) return false;
  var t = (String(s.tage || "").match(/\d{4}-\d{2}-\d{2}/g) || []).sort(), heute = dayKey();
  return t.some(function(x, i){ return i > 0 && x > heute && x !== t[i-1] && tageDazwischen(t[i-1], x) <= s.treueTage; });
}
function mitPreisen(d){ var s = Object.assign({}, DEFAULTS, d || {}); if (!d || d.preisStand !== PREIS_STAND) s.rateCents = DEFAULTS.rateCents; return s; }
var ZONES = [
  { id: "cockpit",    label: "Cockpit & Armaturen", car: true },
  { id: "fahrer",     label: "Fahrerplatz",         car: true },
  { id: "beifahrer",  label: "Beifahrerplatz",      car: true },
  { id: "hinten",     label: "Rückbank",            car: true },
  { id: "kofferraum", label: "Kofferraum",          car: true }
];   // Scheiben innen und Fußräume/Matten gehören immer mit dazu und sind deshalb nicht mehr einzeln wählbar
/* Was die Zeit ungefähr bringt – Texte hier anpassen. Gilt für ein normal genutztes Auto. */
var TIERS = [
  { ab: 0,  name: "Schnell-Auffrischung", txt: "Grob aussaugen (Fußräume & Sitze), Cockpit abwischen, Müll raus." },
  { ab: 25, name: "Basis-Pflege",         txt: "Komplett aussaugen inkl. Fußmatten, Cockpit, Mittelkonsole & Ablagen sauber." },
  { ab: 45, name: "Gründliche Pflege",    txt: "Alles aus der Basis-Pflege plus Scheiben innen, Kofferraum, Türverkleidungen und Türeinstiege." },
  { ab: 75, name: "Rundum-Pflege",        txt: "Alles aus der gründlichen Pflege plus Detailarbeit: Fugen, Lüftungsdüsen und hartnäckige Stellen." }
];
function tierOf(min){ var t = TIERS[0]; TIERS.forEach(function(x){ if (min >= x.ab) t = x; }); return t; }
var IMG = { hero: "hero-car.webp",
  ba: { kofferraum: ["kofferraum-vorher.webp","kofferraum-nachher.webp"], fussraum: ["fussraum-vorher.webp","fussraum-nachher.webp"] },
  zones: { cockpit: "cockpit-sauber.webp", fahrer: "sitze-nachher.webp", beifahrer: "sitze-nachher.webp", hinten: "sitze-sauber.webp", kofferraum: "kofferraum-sauber.webp", fussraum: "fussraum-sauber.webp" } };
function img(f){ return CFG.imgBase + f; }
/* ========================================================= */

var root = document.getElementById("ccv-zelt");
if (!root || root.getAttribute("data-ready")) return;
root.setAttribute("data-ready", "1");
var MODE = root.getAttribute("data-mode") || "kunde";
var DEMO = !CFG.firebase.apiKey;

/* ---------- Helfer ---------- */
function euro(c){ return (Math.round(c)/100).toLocaleString("de-DE",{minimumFractionDigits:2,maximumFractionDigits:2}) + " €"; }
function euroS(c){ return c % 100 === 0 ? (c/100) + " €" : euro(c); }
function clock(ms){
  var s = Math.max(0, Math.floor(ms/1000)), h = Math.floor(s/3600), m = Math.floor((s%3600)/60), ss = s%60;
  return (h ? h + ":" + String(m).padStart(2,"0") : String(m).padStart(2,"0")) + ":" + String(ss).padStart(2,"0");
}
function hhmm(ts){ return new Date(ts).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}); }
function dayKey(ts){ var d = new Date(ts || Date.now()); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); }
function normPlate(p){ return String(p||"").toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g,""); }
function digits(p){ return String(p||"").replace(/\D/g,""); }
function pinOf(phone){ return digits(phone).slice(-4); }
function lookupKey(plate){ return normPlate(plate); }
var OLD_ZONES = { vorne: "Vordersitze", scheiben: "Scheiben innen", fussraum: "Fußräume & Matten" };   // ältere Aufträge
function zoneLabel(id){ var z = ZONES.find(function(z){return z.id===id;}); return z ? z.label : (OLD_ZONES[id] || id); }
function lsGet(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }
function lsSet(k,v){ try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
function $(sel){ return root.querySelector(sel); }
function on(sel, ev, fn){ Array.prototype.forEach.call(root.querySelectorAll(sel), function(el){ el.addEventListener(ev, function(e){ fn(e, el); }); }); }

/* Preisberechnung – gilt für Kunde und Team gleich */
function calc(j, s, now){
  now = now || Date.now();
  var r = { min: 0, work: 0, fee: 0, blocks: 0, total: 0, graceLeft: null };
  if (!j || !j.startedAt) return r;
  var end = j.stoppedAt || now;
  r.min = Math.max(1, Math.ceil((end - j.startedAt) / 60000));
  r.work = Math.max(s.minCents, r.min * s.rateCents);
  if (j.stoppedAt){
    var since = (j.paidAt || now) - j.stoppedAt;
    r.graceLeft = s.graceMin * 60000 - since;
    if (r.graceLeft < 0){ r.blocks = Math.ceil(-r.graceLeft / (s.blockMin * 60000)); r.fee = r.blocks * s.blockCents; }
  }
  r.deposit = j.depositCents || 0;
  r.bonus = Math.min(j.bonusCents || 0, r.work);
  r.extra = extraSumme(j);
  r.total = Math.max(0, r.work + r.extra + r.fee - r.deposit - r.bonus);
  if (j.status === "bezahlt" && typeof j.paidCents === "number"){ r.total = j.paidCents; r.work = j.workCents; r.fee = j.feeCents; r.min = j.workMin; }
  return r;
}

/* ---------- Belegungsplan: wann wird der nächste Platz frei? ---------- */
function todayAt(hm, now){ var p = String(hm || "0:00").split(":"), d = new Date(now || Date.now()); d.setHours(+p[0] || 0, +p[1] || 0, 0, 0); return d.getTime(); }
/* Reservierungen: aktiv = nicht storniert/verfallen/erschienen, bezahlt oder max. 30 Min. alt (Zahlung läuft), Kulanz noch nicht vorbei */
function activeRes(list, s, now){
  return (list || []).filter(function(r){
    if (r.aus) return false;
    if (r.status && r.status !== "offen") return false;
    if (!r.paid && r.createdAt < now - 30 * 60000) return false;
    return now < r.from + (s.kulanzMin || 15) * 60000;
  });
}
function overlapCount(list, a, b){ return list.filter(function(r){ return r.from < b && r.to > a; }).length; }
function earliestFree(t, dur, blocks){
  var moved = true;
  while (moved){ moved = false; blocks.forEach(function(r){ if (t < r.to && t + dur > r.from){ t = r.to; moved = true; } }); }
  return t;
}
function step5(end, now){ var S5 = 5 * 60000; return now < end ? end : end + Math.ceil((now - end + 1) / S5) * S5; }
function resDur(s, est){ return ((est || 30) + Math.min(s.graceMin || 0, 10) + (s.pufferMin || 0)) * 60000; }
function plan(jobs, s, now, res){
  now = now || Date.now();
  var cap = Math.max(1, Math.round(s.plaetze || 1)), buf = (s.pufferMin || 0) * 60000, abhol = Math.min(s.graceMin || 0, 10) * 60000;
  var open = todayAt(s.oeffnet, now), free = [], bars = [], i;
  for (i = 0; i < cap; i++) free.push(Math.max(now, open));
  var resv = []; for (i = 0; i < cap; i++) resv.push([]);
  activeRes(res, s, now).filter(function(r){ return r.day === dayKey(now); }).sort(function(a,b){ return a.from - b.from; }).forEach(function(r){
    var p = 0; for (var q = 0; q < cap; q++){ if (overlapCount(resv[q], r.from, r.to) === 0){ p = q; break; } }
    resv[p].push(r); bars.push({ p: p, from: r.from, to: r.to, k: "res", id: "res:" + r.id });
  });
  function minPlace(){ var m = 0; for (var k = 1; k < free.length; k++) if (free[k] < free[m]) m = k; return m; }
  var akt = jobs.filter(function(j){ return j.status === "laeuft" || j.status === "gestoppt"; }).sort(function(a,b){ return a.startedAt - b.startedAt; });
  akt.forEach(function(j){
    // Geplantes Ende; ist es erreicht, verlängert es sich in 5-Minuten-Schritten, bis der Kunde da ist
    var end = j.status === "laeuft" ? step5(j.startedAt + (j.estMin || 30) * 60000, now) + abhol + buf
                                    : step5(j.stoppedAt + abhol, now) + buf;
    var p = minPlace(); bars.push({ p: p, from: j.startedAt, to: end, k: j.status, id: j.id }); free[p] = Math.max(free[p], end);
  });
  function slot(dur){ var best = null; for (var q = 0; q < cap; q++){ var t = earliestFree(free[q], dur, resv[q]); if (!best || t < best.t) best = { p: q, t: t }; } return best; }
  jobs.filter(function(j){ return j.status === "angemeldet"; }).sort(function(a,b){ return (a.keyStaffAt ? 0 : 1) - (b.keyStaffAt ? 0 : 1) || a.createdAt - b.createdAt; }).forEach(function(j){
    var dur = (j.estMin || 30) * 60000 + abhol + buf, sl = slot(dur);
    bars.push({ p: sl.p, from: sl.t, to: sl.t + dur, k: "wartet", id: j.id }); free[sl.p] = sl.t + dur;
  });
  return { bars: bars, next: slot(30 * 60000 + abhol + buf).t, plaetze: cap, free: free, slot: slot };
}
function timeline(pl, s, now, opt){
  opt = opt || {};
  var open = todayAt(s.oeffnet, now), close = todayAt(s.schliesst, now);
  // Ausschnitt: ab kurz vor jetzt bis nach dem letzten Eintrag (mind. 3 Std.), damit die Balken gut lesbar sind
  var from = now - 30 * 60000, to = now + 3 * 3600000;
  pl.bars.forEach(function(b){ if (b.to + 20 * 60000 > to) to = b.to + 20 * 60000; if (b.from < from) from = Math.max(b.from, now - 90 * 60000); });
  if (opt.own && opt.own.to + 20 * 60000 > to) to = opt.own.to + 20 * 60000;
  from = Math.floor(from / 3600000) * 3600000; to = Math.ceil(to / 3600000) * 3600000;
  var span = to - from, x = function(t){ return Math.max(0, Math.min(100, (t - from) / span * 100)); };
  var h = '<div class="tl"><div class="tl-hours">';
  for (var t = from; t <= to; t += 3600000) h += '<span style="left:' + x(t) + '%">' + new Date(t).getHours() + '</span>';
  h += '</div>';
  for (var p = 0; p < pl.plaetze; p++){
    h += '<div class="tl-row"><span class="tl-lbl">' + (pl.plaetze > 1 ? "Platz " + (p + 1) : "Zelt") + '</span><div class="tl-track">';
    h += '<i class="tl-off" style="left:0;width:' + x(open) + '%"></i><i class="tl-off" style="left:' + x(close) + '%;right:0"></i>';
    pl.bars.filter(function(b){ return b.p === p; }).forEach(function(b){
      var lab = opt.labels && opt.labels[b.id] ? esc(opt.labels[b.id]) : "";
      h += '<i class="tl-bar ' + b.k + '" style="left:' + x(b.from) + '%;width:' + Math.max(1.2, x(b.to) - x(b.from)) + '%" title="' + hhmm(b.from) + '–' + hhmm(b.to) + '">' + lab + '</i>';
    });
    if (opt.own && opt.own.p === p) h += '<i class="tl-bar own" style="left:' + x(opt.own.from) + '%;width:' + Math.max(1.2, x(opt.own.to) - x(opt.own.from)) + '%">Du</i>';
    h += '<i class="tl-now" style="left:' + x(now) + '%"></i></div></div>';
  }
  return h + '<div class="tl-leg">' + (opt.legend || '<span><i class="lg laeuft"></i>belegt</span><span><i class="lg res"></i>reserviert</span>' + (opt.own ? '<span><i class="lg own"></i>dein Auto (geschätzt)</span>' : '')) + '</div></div>';
}

/* ---------- Speicher: Demo (localStorage) ---------- */
function DemoStore(){
  var K = "ccvShopCleanDemo.v1", mem = null, subs = [], last = "";
  function read(){ try { var v = localStorage.getItem(K); if (v) return JSON.parse(v); } catch(e){ if (mem) return JSON.parse(mem); } return { settings: {}, jobs: {}, lookup: {} }; }
  function write(d){ var s = JSON.stringify(d); mem = s; try { localStorage.setItem(K, s); } catch(e){} last = s; subs.forEach(function(f){ f(d); }); }
  setInterval(function(){ var s; try { s = localStorage.getItem(K) || ""; } catch(e){ s = mem || ""; } if (s !== last){ last = s; var d = read(); subs.forEach(function(f){ f(d); }); } }, 800);
  function sub(f){ subs.push(f); f(read()); return function(){ subs = subs.filter(function(x){ return x !== f; }); }; }
  function id(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
  return {
    settings: function(cb){ return sub(function(d){ cb(mitPreisen(d.settings)); }); },
    saveSettings: function(s){ var d = read(); d.settings = s; write(d); return Promise.resolve(); },
    kosten: function(neu){ var d = read(); if (neu){ d.kosten = neu; write(d); } return Promise.resolve(d.kosten || null); },
    autoPreis: function(kosten){ var d = read(), n = autoPreisNeu(mitPreisen(d.settings), Object.keys(d.jobs).map(function(k){ return d.jobs[k]; }), Date.now(), kosten); if (n){ d.settings = n; write(d); } return Promise.resolve(); },
    letzte: function(){ var d = read(); return Promise.resolve(Object.keys(d.jobs).map(function(k){ return Object.assign({ id: k }, d.jobs[k]); })); },
    belegung: function(cb){ return sub(function(d){ cb(d.belegung || null); }); },
    createRes: function(r){ var d = read(), i = id(); d.res = d.res || {}; d.belegt = d.belegt || {}; d.res[i] = r; d.belegt[i] = { day: r.day, from: r.from, to: r.to, paid: false, createdAt: r.createdAt }; write(d); return Promise.resolve(i); },
    getRes: function(i, cb){ return sub(function(d){ var r = d.res && d.res[i]; cb(r ? Object.assign({ id: i }, r) : null); }); },
    belegtDay: function(day, cb){ return sub(function(d){ var b = d.belegt || {}; cb(Object.keys(b).map(function(k){ return Object.assign({ id: k }, b[k]); }).filter(function(x){ return x.day === day; })); }); },
    resList: function(cb){ return sub(function(d){ var r = d.res || {}, t = dayKey(); cb(Object.keys(r).map(function(k){ return Object.assign({ id: k }, r[k]); }).filter(function(x){ return x.day >= t; })); }); },
    updateRes: function(i, p, slotPatch){ var d = read(); if (d.res && d.res[i]) Object.assign(d.res[i], p); if (slotPatch && d.belegt && d.belegt[i]) Object.assign(d.belegt[i], slotPatch); write(d); return Promise.resolve(); },
    erstatten: function(){ return Promise.resolve({ ok: true, cents: S.resCents }); },
    setBelegung: function(b){ var d = read(); d.belegung = b; write(d); return Promise.resolve(); },
    create: function(job, key){
      var d = read(), old = d.lookup[key];
      if (old && old.createdAt > Date.now() - 12*3600000 && d.jobs[old.id] && ["bezahlt","storniert"].indexOf(d.jobs[old.id].status) < 0)
        return Promise.reject(new Error("exists"));
      var i = id(); d.jobs[i] = job; d.lookup[key] = { id: i, createdAt: job.createdAt }; write(d); return Promise.resolve(i);
    },
    job: function(i, cb){ return sub(function(d){ cb(d.jobs[i] ? Object.assign({ id: i }, d.jobs[i]) : null); }); },
    find: function(key){ var l = read().lookup[key]; return Promise.resolve(l && l.createdAt > Date.now() - BELEG_TAGE * 86400000 ? l : null); },
    auftrag: function(i){ var j = read().jobs[i]; return Promise.resolve(j || null); },
    stop: function(i){ return this.update(i, { status: "gestoppt", stoppedAt: Date.now() }); },
    cancel: function(i){ return this.update(i, { status: "storniert" }); },
    update: function(i, p){ var d = read(); if (d.jobs[i]) Object.assign(d.jobs[i], p); write(d); return Promise.resolve(); },
    all: function(cb){ return sub(function(d){ var lim = Date.now() - 36*3600000; cb(Object.keys(d.jobs).map(function(k){ return Object.assign({ id: k }, d.jobs[k]); }).filter(function(j){ return j.createdAt > lim; })); }); },
    onAuth: function(cb){ cb({ email: "demo" }); },
    login: function(){ return Promise.resolve(); },
    logout: function(){ return Promise.resolve(); },
    cleanup: function(){},
    reset: function(){ write({ settings: read().settings, jobs: {}, lookup: {} }); }
  };
}

/* ---------- Speicher: Firebase ---------- */
function FireStore(){
  if (!firebase.apps.length) firebase.initializeApp(CFG.firebase);
  var db = firebase.firestore(), auth = firebase.auth();
  function withId(s){ return s.exists ? Object.assign({ id: s.id }, s.data()) : null; }
  /* Kunden-Schreibvorgänge laufen als normale Anfrage statt über die Dauerverbindung von Firestore:
     Die kann bei schlechtem Netz endlos hängen. Hier: Zeitlimit, bis zu 3 Versuche, dann klare Meldung. */
  var DOCS = "projects/" + CFG.firebase.projectId + "/databases/(default)/documents", API = "https://firestore.googleapis.com/v1/";
  function enc(v){ return v === null || v === undefined ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (v % 1 === 0 ? { integerValue: String(v) } : { doubleValue: v }) :
    Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === "object" ? { mapValue: { fields: encF(v) } } : { stringValue: String(v) }; }
  function encF(o){ var f = {}; Object.keys(o).forEach(function(k){ f[k] = enc(o[k]); }); return f; }
  function dec(v){ return "integerValue" in v ? +v.integerValue : "doubleValue" in v ? v.doubleValue : "stringValue" in v ? v.stringValue : "booleanValue" in v ? v.booleanValue :
    "arrayValue" in v ? (v.arrayValue.values || []).map(dec) : "mapValue" in v ? decF(v.mapValue.fields) : null; }
  function decF(f){ var o = {}; Object.keys(f || {}).forEach(function(k){ o[k] = dec(f[k]); }); return o; }
  function anfrage(url, body, n){
    n = n || 0;
    var c = window.AbortController ? new AbortController() : null, uhr = null;
    var limit = new Promise(function(_, nein){ uhr = setTimeout(function(){ if (c) c.abort(); nein(new Error("zeit")); }, 8000); });
    var los = fetch(API + url + (url.indexOf("?") < 0 ? "?" : "&") + "key=" + CFG.firebase.apiKey, { method: body ? "POST" : "GET", cache: "no-store", signal: c ? c.signal : undefined, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined })
      .then(function(r){ if (r.status >= 500 || r.status === 429) throw new Error("server"); return r.json().catch(function(){ return {}; }).then(function(d){ return { status: r.status, d: d }; }); });
    return Promise.race([los, limit]).then(function(x){ clearTimeout(uhr); return x; }, function(e){
      clearTimeout(uhr); if (n >= 2) throw new Error("netz");
      return new Promise(function(ja){ setTimeout(ja, 1200); }).then(function(){ return anfrage(url, body, n + 1); });
    });
  }
  function holen(pfad){ return anfrage(DOCS + "/" + pfad).then(function(x){ if (x.status === 404) return null; if (x.status !== 200) throw new Error("lesen " + x.status); return decF(x.d.fields); }); }
  function schreiben(liste){   // [{ pfad, daten, nur: true = nur diese Felder ändern }] → true, oder false wenn die Regeln es ablehnen
    return anfrage(DOCS + ":commit", { writes: liste.map(function(w){ var o = { update: { name: DOCS + "/" + w.pfad, fields: encF(w.daten) } };
      if (w.nur){ o.updateMask = { fieldPaths: Object.keys(w.daten) }; o.currentDocument = { exists: true }; } return o; }) })
      .then(function(x){ if (x.status === 200) return true; if (x.status === 403) return false; throw new Error("schreiben " + x.status); });
  }
  function aendern(i, daten){   // Status durch den Kunden; kam ein früherer Versuch schon an, ist das auch gut
    return schreiben([{ pfad: "auftraege/" + i, daten: daten, nur: true }]).then(function(ok){ if (ok) return;
      return holen("auftraege/" + i).then(function(j){ if (!j || j.status !== daten.status) throw new Error("abgelehnt"); }); });
  }
  var offen = {};   // schon vergebene Auftrags-ID, damit ein zweiter Versuch nichts doppelt anlegt
  return {
    settings: function(cb){ return db.doc("einstellungen/preise").onSnapshot(function(s){ cb(mitPreisen(s.exists ? s.data() : null)); }, function(){ cb(Object.assign({}, DEFAULTS)); }); },
    saveSettings: function(s){ return db.doc("einstellungen/preise").set(s); },
    kosten: function(neu){   // interne Kosten, liegen nur auf dem Server
      return auth.currentUser.getIdToken().then(function(tok){
        return fetch("/.netlify/functions/kosten", { method: neu ? "POST" : "GET", cache: "no-store", headers: { "content-type": "application/json", authorization: "Bearer " + tok }, body: neu ? JSON.stringify(neu) : undefined });
      }).then(function(r){ if (!r.ok) throw new Error("kosten " + r.status); return r.json(); }).then(function(d){ return d.kosten; });
    },
    autoPreis: function(kosten){ // nur mit Kassen-Login; Transaktion, damit zwei offene Geräte nicht doppelt erhöhen
      return db.collection("auftraege").where("createdAt", ">", Date.now() - 60*86400000).get().then(function(qs){
        var list = qs.docs.map(withId), ref = db.doc("einstellungen/preise");
        return db.runTransaction(function(t){ return t.get(ref).then(function(s){ var n = autoPreisNeu(mitPreisen(s.exists ? s.data() : null), list, Date.now(), kosten); if (n) t.set(ref, n); }); });
      });
    },
    letzte: function(tage){ return db.collection("auftraege").where("createdAt", ">", Date.now() - (tage + 2) * 86400000).get().then(function(qs){ return qs.docs.map(withId); }); },
    belegung: function(cb){ return db.doc("einstellungen/belegung").onSnapshot(function(s){ cb(s.exists ? s.data() : null); }, function(){ cb(null); }); },
    createRes: function(r){
      var id = db.collection("reservierungen").doc().id;
      return schreiben([{ pfad: "reservierungen/" + id, daten: r }, { pfad: "belegt/" + id, daten: { day: r.day, from: r.from, to: r.to, paid: false, createdAt: r.createdAt } }]).then(function(ok){
        if (ok) return id;
        return holen("reservierungen/" + id).then(function(x){ if (!x) throw new Error("abgelehnt"); return id; });
      });
    },
    getRes: function(i, cb){ return db.doc("reservierungen/" + i).onSnapshot(function(s){ cb(withId(s)); }, function(){ cb(null); }); },
    belegtDay: function(day, cb){ return db.collection("belegt").where("day", "==", day).onSnapshot(function(qs){ cb(qs.docs.map(withId)); }, function(){ cb([]); }); },
    resList: function(cb){ return db.collection("reservierungen").where("day", ">=", dayKey()).onSnapshot(function(qs){ cb(qs.docs.map(withId)); }, function(){ cb([]); }); },
    updateRes: function(i, p, slotPatch){
      var b = db.batch(); b.update(db.doc("reservierungen/" + i), p); if (slotPatch) b.update(db.doc("belegt/" + i), slotPatch); return b.commit();
    },
    erstatten: function(i){   // Mollie-Erstattung über den Server, nur mit Kassen-Login
      return auth.currentUser.getIdToken().then(function(tok){
        return fetch("/.netlify/functions/refund", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + tok }, body: JSON.stringify({ id: i }) });
      }).then(function(r){ return r.json(); }).then(function(d){ if (!d || !d.ok) throw new Error(d && d.error || "fehler"); return d; });
    },
    setBelegung: function(b){ return db.doc("einstellungen/belegung").set(b); },
    /* Pro Kennzeichen + Code gibt es eine Kette von Such-Einträgen (key, key~2, key~3 …).
       Ist der vorige Auftrag bezahlt oder abgebrochen, wird der nächste freie Eintrag genommen –
       so kann man direkt nach dem Bezahlen wieder einen neuen Auftrag starten. */
    create: function(job, key){
      var alt = offen[key], id = alt && alt.t > Date.now() - 10 * 60000 ? alt.id : db.collection("auftraege").doc().id;
      offen[key] = { id: id, t: Date.now() };
      function attempt(n){
        var k = n ? key + "~" + (n + 1) : key;
        return schreiben([{ pfad: "auftraege/" + id, daten: job }, { pfad: "lookup/" + k, daten: { id: id, createdAt: job.createdAt } }]).then(function(ok){
          if (ok){ delete offen[key]; return id; }
          return holen("auftraege/" + id).then(function(da){
            if (da){ delete offen[key]; return id; }   // war beim vorigen Versuch schon angekommen
            return holen("lookup/" + k).then(function(ls){ return ls && ls.id ? holen("auftraege/" + ls.id) : null; }).then(function(js){
              if ((!js || ["bezahlt","storniert"].indexOf(js.status) >= 0) && n < 8) return attempt(n + 1);
              throw new Error("exists");
            });
          });
        });
      }
      return attempt(0);
    },
    /* Live-Verbindung; steht sie nicht, wird alle 6 Sekunden normal nachgefragt */
    job: function(i, cb){
      var live = false, sig = null, aus = false;
      function gib(j){ var s = JSON.stringify(j); if (aus || s === sig) return; sig = s; cb(j); }
      function frag(){ if (!live && !aus) holen("auftraege/" + i).then(function(d){ if (!live) gib(d ? Object.assign({ id: i }, d) : null); }, function(){}); }
      var ab = db.doc("auftraege/" + i).onSnapshot({ includeMetadataChanges: true }, function(s){ live = !s.metadata.fromCache; if (live) gib(withId(s)); }, function(){ live = false; frag(); });
      var uhr = setInterval(frag, 6000); setTimeout(frag, 1500);
      return function(){ aus = true; clearInterval(uhr); ab(); };
    },
    find: function(key){   // neuesten Auftrag der letzten 60 Tage aus der Kette holen (nach 24 h fragt doFind zusätzlich den Code ab)
      var best = null;
      function step(n){
        var k = n ? key + "~" + (n + 1) : key;
        return holen("lookup/" + k).then(function(d){
          if (!d) return best;
          if (d.createdAt > Date.now() - BELEG_TAGE * 86400000 && (!best || d.createdAt > best.createdAt)) best = d;
          return n < 8 ? step(n + 1) : best;
        });
      }
      return step(0);
    },
    auftrag: function(i){ return holen("auftraege/" + i); },
    stop: function(i){ return aendern(i, { status: "gestoppt", stoppedAt: Date.now() }); },
    cancel: function(i){ return aendern(i, { status: "storniert" }); },
    update: function(i, p){ return db.doc("auftraege/" + i).update(p); },
    all: function(cb, err){ return db.collection("auftraege").where("createdAt", ">", Date.now() - 36*3600000).onSnapshot(function(qs){ cb(qs.docs.map(withId)); }, err); },
    onAuth: function(cb){ return auth.onAuthStateChanged(cb); },
    login: function(e, p){ return auth.signInWithEmailAndPassword(e, p); },
    logout: function(){ return auth.signOut(); },
    cleanup: function(){ // Telefonnummern nach 30 Tagen löschen (Datenschutz)
      db.collection("auftraege").where("createdAt", "<", Date.now() - 30*86400000).limit(100).get()
        .then(function(qs){ qs.forEach(function(d){ if (d.data().phone) d.ref.update({ phone: "" }); }); }).catch(function(){});
      var alt = dayKey(Date.now() - 30*86400000); // Reservierungen nach 30 Tagen löschen
      db.collection("reservierungen").where("day", "<", alt).limit(100).get()
        .then(function(qs){ qs.forEach(function(d){ d.ref.delete(); db.doc("belegt/" + d.id).delete().catch(function(){}); }); }).catch(function(){});
    }
  };
}

var store, S = Object.assign({}, DEFAULTS);

/* Digitaler Beleg (Kleinunternehmer, § 19 UStG) – als PDF zum Speichern */
function belegDaten(j, c){
  var d = new Date(j.paidAt || Date.now()), nr = "SC-" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + "-" + String(j.id || "").slice(0, 6).toUpperCase();
  var rows = [["Datum", d.toLocaleDateString("de-DE") + ", " + hhmm(d.getTime()) + " Uhr"], ["Fahrzeug", j.plate || ""], ["Innenpflege Shop & Clean (" + c.min + " Min)", euro(c.work)]];
  extrasVon(j).forEach(function(x){ rows.push(["Extra: " + extraDef(x.id).label, euro(x.cents)]); });
  if (c.fee) rows.push(["Standgebühr", euro(c.fee)]);
  if (c.bonus) rows.push(["Treuebonus", "-" + euro(c.bonus)]);
  if (j.depositCents) rows.push(["Reservierung (vorab bezahlt)", "-" + euro(j.depositCents)]);
  rows.push(["Bezahlt", euro(c.total), 1], ["Zahlungsart", { online: "Online (Mollie)", karte: "Karte am Zelt", bar: "Bar" }[j.paidVia] || "Karte"]);
  return { nr: nr, titel: "Beleg", schluss: "Vielen Dank und gute Fahrt!", rows: rows, ust: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." };
}
function belegHtml(j, c){
  var b = belegDaten(j, c);
  return '<div class="cz-card beleg" id="ccvBeleg"><div class="beleg-h"><b>Beleg</b><span>' + esc(b.nr) + '</span></div>' +
    '<p class="beleg-firma"><b>CAR CARE VALU</b> · Inhaber Lukas Scheuermann<br>Himbacher Str. 10, 63694 Limeshain</p>' +
    '<div class="rows">' + b.rows.map(function(r){ return '<div class="row' + (r[2] ? ' total' : '') + '"><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>'; }).join("") +
    '</div><p class="beleg-ust">' + b.ust + '</p>' +
    '<button class="cz-btn cz-btn-secondary" data-act="saveBeleg" type="button">Beleg speichern</button>' +
    '<p class="small" style="margin-top:8px;">Beleg später noch mal holen? Tipp hier auf der Seite auf „Status ansehen“ und gib dein Kennzeichen ein. Nach 24 Stunden brauchst du auch die letzten 4 Ziffern deiner Handynummer. Das geht ' + BELEG_TAGE + ' Tage lang.</p></div>';
}
/* Beleg zeichnen: t(text, x, y, größe, fett, rechtsbündig) und l(y) für Linien, Seite 420 × 595 (A5) */
function belegMalen(b, t, l){
  t("CAR CARE VALU", 40, 62, 22, 1); t("Inhaber Lukas Scheuermann", 40, 82, 10); t("Himbacher Str. 10, 63694 Limeshain", 40, 96, 10); t("info@carcarevalu.de", 40, 110, 10);
  t(b.titel, 40, 158, 18, 1); t(b.nr, 380, 158, 10, 0, 1); l(170);
  var y = 192; b.rows.forEach(function(r){ var g = r[2] ? 14 : 11; t(r[0], 40, y, g, r[2]); t(r[1], 380, y, g, r[2], 1); l(y + 8); y += b.schritt || 28; });
  t(b.ust, 40, y + 8, 9); if (b.schluss) t(b.schluss, 40, y + 30, 11, 1);
}
function belegHoehe(b){ return 192 + b.rows.length * (b.schritt || 28) + 60; }
function belegPdf(b){
  var H = Math.max(595, belegHoehe(b));
  var m = document.createElement("canvas").getContext("2d"), o = [];
  function enc(x){ return String(x).replace(/€/g, "\x80").replace(/[–−]/g, "-").replace(/\u202f/g, "\xa0").replace(/[^\x00-\xff]/g, "?").replace(/[\\()]/g, "\\$&"); }
  belegMalen(b, function(x, px, py, g, fett, rechts){
    m.font = (fett ? "bold " : "") + g + "px Helvetica, Arial, sans-serif"; if (rechts) px -= m.measureText(x).width;
    o.push("BT /F" + (fett ? 2 : 1) + " " + g + " Tf " + px.toFixed(2) + " " + (H - py) + " Td (" + enc(x) + ") Tj ET");
  }, function(y){ o.push("0.8 G 0.7 w 40 " + (H - y) + " m 380 " + (H - y) + " l S"); });
  var inhalt = o.join("\n"), f = function(n){ return "<</Type/Font/Subtype/Type1/BaseFont/" + n + "/Encoding/WinAnsiEncoding>>"; };
  var obj = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 " + H + "]/Resources<</Font<</F1 5 0 R/F2 6 0 R>>>>/Contents 4 0 R>>",
    "<</Length " + inhalt.length + ">>\nstream\n" + inhalt + "\nendstream", f("Helvetica"), f("Helvetica-Bold")];
  var pdf = "%PDF-1.4\n", pos = []; obj.forEach(function(x, i){ pos.push(pdf.length); pdf += (i + 1) + " 0 obj\n" + x + "\nendobj\n"; });
  var start = pdf.length; pdf += "xref\n0 " + (obj.length + 1) + "\n0000000000 65535 f \n" + pos.map(function(p){ return String(p).padStart(10, "0") + " 00000 n \n"; }).join("") + "trailer\n<</Size " + (obj.length + 1) + "/Root 1 0 R>>\nstartxref\n" + start + "\n%%EOF";
  var bytes = new Uint8Array(pdf.length); for (var i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  return new Blob([bytes], { type: "application/pdf" });
}
function belegBild(b){ // Bild für Browser, die nichts speichern können (z. B. in Instagram): gedrückt halten → sichern
  var k = document.createElement("canvas"), f = 2.5; k.width = 420 * f; k.height = Math.max(480, belegHoehe(b)) * f; var x = k.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, k.width, k.height); x.scale(f, f);
  belegMalen(b, function(t, px, py, g, fett, rechts){ x.fillStyle = "#1b1712"; x.font = (fett ? "bold " : "") + g + "px Helvetica, Arial, sans-serif"; x.textAlign = rechts ? "right" : "left"; x.fillText(t, px, py); },
    function(y){ x.strokeStyle = "#ccc"; x.lineWidth = .7; x.beginPath(); x.moveTo(40, y); x.lineTo(380, y); x.stroke(); });
  var alt = document.getElementById("ccvBelegBild"); if (alt) alt.remove();
  var ov = document.createElement("div"); ov.id = "ccvBelegBild"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Beleg als Bild");
  ov.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(13,12,10,.92);overflow:auto;padding:20px 16px 32px;text-align:center;color:#fff;font:600 16px/1.45 Manrope,Arial,sans-serif";
  ov.innerHTML = '<p style="margin:0 auto 14px;max-width:420px">Halte das Bild gedrückt und wähle „In Fotos sichern“ oder „Bild speichern“.</p><img alt="Beleg ' + esc(b.nr) + '" style="display:block;width:100%;max-width:420px;margin:0 auto;border-radius:12px;-webkit-touch-callout:default"><button type="button" style="margin-top:16px;width:100%;max-width:420px;min-height:52px;border:0;border-radius:14px;background:#cdb48a;color:#14110d;font:800 16px Manrope,Arial,sans-serif">Fertig</button>';
  ov.querySelector("img").src = k.toDataURL("image/png"); ov.querySelector("button").onclick = function(){ ov.remove(); };
  document.body.appendChild(ov);
}
function belegSpeichern(b){
  var name = b.titel + "-" + b.nr + ".pdf", blob = belegPdf(b);
  var inApp = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|; wv\)/i.test(navigator.userAgent);
  var datei = null; try { datei = new File([blob], name, { type: "application/pdf" }); } catch(e){}
  if (!inApp && datei && matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [datei] })){
    navigator.share({ files: [datei] }).catch(function(e){ if (!e || e.name !== "AbortError") belegBild(b); });
    return;
  }
  if (inApp) return belegBild(b);
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 20000);
}

/* Tagesbeleg für die Buchhaltung: alle bezahlten Aufträge eines Tages auf einem Beleg */
function tagesBeleg(tag, liste){
  var sum = 0, dep = 0, arten = {}, rows = [["Datum", tag.split("-").reverse().join(".")], ["Bezahlte Autos", String(liste.length)]];
  liste.forEach(function(j){ var b = belegDaten(j, calc(j, S)); rows.push([hhmm(j.paidAt) + "  " + (j.plate || "") + "  " + b.nr, euro(j.paidCents || 0)]);
    sum += j.paidCents || 0; dep += j.depositCents || 0; var a = { online: "Online (Mollie)", karte: "Karte am Zelt", bar: "Bar" }[j.paidVia] || "Karte"; arten[a] = (arten[a] || 0) + (j.paidCents || 0); });
  rows.push(["Einnahmen gesamt", euro(sum), 1]);
  Object.keys(arten).forEach(function(a){ rows.push(["davon " + a, euro(arten[a])]); });
  if (dep) rows.push(["Nicht enthalten: vorab bezahlte Reservierungen", euro(dep)]);
  return { nr: "TB-" + tag.replace(/-/g, ""), titel: "Tagesbeleg", schritt: 24, rows: rows, ust: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet." };
}

/* =========================================================
   KUNDEN-APP
   ========================================================= */
function Kunde(){
  var MY = "ccvShopClean.meinAuftrag", MYRES = "ccvShopClean.meineReservierung";
  var st = { step: "welcome", est: 30, plate: "", phone: "", prefs: [], ex: [], note: "", acc1: false, acc2: false, val: false, key: false, err: "", jobId: null, job: null, confirmStop: false, busy: false, ba: "kofferraum",
    rDay: "", rTime: 0, rName: "", rAcc1: false, rAcc2: false, res: null };
  var unsubJob = null;
  var STEPS = ["welcome","zeit","daten","auto","schluessel"];

  // Rückkehr von der Mollie-Bezahlseite: Auftrag wieder öffnen, damit „Bezahlt“ und der Beleg erscheinen
  var back = /[?&]bezahlt=([A-Za-z0-9_-]+)/.exec(location.search);
  if (back && !lsGet(MY)) lsSet(MY, { id: back[1], until: Date.now() + 2 * 3600000 });
  var mine = lsGet(MY);
  if (mine && mine.id && mine.until > Date.now()) { st.step = "status"; watch(mine.id); }
  var myRes = lsGet(MYRES), unsubRes = null, unsubDay = null, dayBlocks = [];
  if (myRes && myRes.id && myRes.until > Date.now()){
    watchRes(myRes.id);
    if (/[?&]reserviert=1/.test(location.search) && st.step !== "status") st.step = "resok";
  } else myRes = null;
  function watchRes(id){ if (unsubRes) unsubRes(); unsubRes = store.getRes(id, function(r){ st.res = r; if (["resok","welcome"].indexOf(st.step) >= 0){ st._keepScroll = true; render(); } }); }

  function openDays(){
    var now = Date.now(), t = dayKey(now);
    return String(S.tage || "").split(/[,;\s]+/).map(function(x){ return x.trim(); }).filter(function(x){ return /^\d{4}-\d{2}-\d{2}$/.test(x); })
      .filter(function(x){ return x > t || (x === t && now + 20 * 60000 <= todayAt(S.resBis || S.schliesst, now)); }).sort();
  }
  function dayLabel(day){ var p = day.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]); return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }); }
  function dayStart(day, hm){ var p = day.split("-"), q = String(hm).split(":"); return new Date(+p[0], +p[1] - 1, +p[2], +q[0] || 0, +q[1] || 0).getTime(); }
  function watchDay(day){ if (unsubDay) unsubDay(); dayBlocks = []; unsubDay = store.belegtDay(day, function(list){ dayBlocks = list; if (st.step === "res"){ st._keepScroll = true; render(); } }); }
  function freeStarts(day){
    var now = Date.now(), dur = resDur(S, st.est), cap = Math.max(1, S.plaetze || 1);
    var blocks = activeRes(dayBlocks, S, now).map(function(r){ return { from: r.from, to: r.to }; });
    if (day === dayKey(now) && B && B.updatedAt > now - 15 * 60000){ (B.frei || []).forEach(function(f){ if (f > now) blocks.push({ from: now, to: f }); }); }
    var out = [], open = dayStart(day, S.oeffnet), close = dayStart(day, S.schliesst);
    var t = Math.max(open, Math.ceil((now + 20 * 60000) / (15 * 60000)) * 15 * 60000);
    var last = Math.min(close - (st.est || 30) * 60000, dayStart(day, S.resBis || S.schliesst));
    for (; t <= last; t += 15 * 60000){ if (overlapCount(blocks, t, t + dur) < cap) out.push(t); }
    return out;
  }

  var B = null;
  /* Mollie-Zahlung: ist sie auf dem Server eingerichtet? (Netlify-Funktion „pay“) */
  try { fetch("/.netlify/functions/pay", { cache: "no-store" }).then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    if (d && d.ready){ PAY.ready = true; if (["status","welcome","zeit","belegt","res"].indexOf(st.step) >= 0){ st._keepScroll = true; render(); } }
  }).catch(function(){}); } catch(e){}
  function payOnline(body){
    st.busy = true; st.err = ""; render();
    return fetch("/.netlify/functions/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function(r){ return r.json(); })
      .then(function(d){ if (d && d.url){ location.href = d.url; return; } throw new Error(d && d.error || "fehler"); })
      .catch(function(e){ st.busy = false; st.err = e.message === "already_paid" ? "Das ist schon bezahlt." : "Die Bezahlseite konnte nicht geöffnet werden. Bitte nochmal versuchen" + (body.type === "job" ? " oder am Zelt mit Karte zahlen." : "."); render(); });
  }
  store.settings(function(s){ S = s; if (["welcome","zeit"].indexOf(st.step) >= 0 || st.step === "status") render(); });
  store.belegung(function(b){ B = b; if (["welcome","zeit","res","belegt"].indexOf(st.step) >= 0 || (st.step === "status" && st.job && st.job.status === "angemeldet")){ st._keepScroll = true; render(); } });

  /* Ist das Zelt gerade belegt? Liefert den voraussichtlichen eigenen Start (nur wenn die Kasse die Belegung frisch meldet) */
  function busyInfo(){
    var now = Date.now(), open = todayAt(S.oeffnet, now), close = todayAt(S.schliesst, now);
    if (!B || !(B.updatedAt > now - 15 * 60000) || now < open || now > close) return { busy: false };
    var dur = resDur(S, st.est), bf = Infinity;
    for (var i = 0; i < (B.plaetze || 1); i++){
      var blocks = (B.bars || []).filter(function(b){ return b.k === "res" && b.p === i; });
      var f = earliestFree(Math.max(now, (B.frei && B.frei[i]) || now), dur, blocks); if (f < bf) bf = f;
    }
    return { busy: bf > now + 2 * 60000, start: bf, end: bf + st.est * 60000, wait: Math.round((bf - now) / 60000), close: close };
  }
  function vBelegt(){
    var b = busyInfo(), canRes = openDays().length && PAY.ready;
    if (!b.busy) return '<h2 class="h2">Gute Nachricht – der Platz ist frei geworden!</h2><button class="cz-btn cz-btn-primary" data-act="queueOk" type="button">Weiter</button>';
    return '<h2 class="h2">Gerade ist ein Auto vor dir dran</h2>' +
      '<p class="cz-lead">Es passt immer nur ein Auto ins Zelt. Bevor du deine Daten eingibst: So sieht es gerade aus.</p>' +
      '<div class="cz-card wait-card"><div class="wait-big"><small>Dein Auto wäre dran ab ca.</small><b>' + hhmm(b.start) + ' Uhr</b><span>in ' + b.wait + ' Min · fertig ca. ' + hhmm(b.end) + ' Uhr</span></div>' +
      (b.end > b.close ? '<p class="small" style="color:var(--danger);margin-top:8px;">Achtung: Das wird knapp – wir schließen um ' + esc(S.schliesst) + ' Uhr.</p>' : '') +
      '<p class="small" style="margin-top:8px;">Die Zeit verschiebt sich, wenn der Kunde vor dir länger braucht. Den Schlüssel nehmen wir erst an, wenn der Platz frei ist.</p></div>' +
      '<div class="label">Was möchtest du tun?</div>' +
      (canRes ? '<button class="choice" data-act="toRes" type="button"><b>Festen Termin reservieren · ' + euroS(S.resCents) + '</b><span>Such dir eine Uhrzeit aus, die dir passt. Die ' + euroS(S.resCents) + ' werden mit dem Pflegepreis verrechnet.</span></button>' : '') +
      '<button class="choice ghost" data-act="home" type="button"><b>Später wiederkommen</b><span>Schau einfach wieder rein – „Heute im Zelt“ zeigt dir jederzeit, wann es frei ist.</span></button>';
  }

  function belegungCard(withOwn){
    var now = Date.now(), open = todayAt(S.oeffnet, now), close = todayAt(S.schliesst, now);
    var fresh = B && B.updatedAt > now - 15 * 60000 && dayKey(B.updatedAt) === dayKey(now);
    var head, own = null, warn = "";
    /* Heute kein Zelt-Tag (laut „Reservierbare Tage“): nächsten Termin zeigen statt „Heute geöffnet“ */
    var tage = String(S.tage || "").match(/\d{4}-\d{2}-\d{2}/g) || [], heute = dayKey(now);
    var naechster = tage.filter(function(x){ return x > heute; }).sort()[0];
    if (naechster && tage.indexOf(heute) < 0){
      var tag = new Date(dayStart(naechster, "12:00")).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      return '<div class="label">Nächster Termin</div><div class="cz-card belegung"><p class="bel-head"><b>' + tag + '</b><br>' + esc(S.oeffnet) + ' bis ' + esc(S.schliesst) + ' Uhr · ' + esc(CFG.standort) + '</p></div>';
    }
    if (now < open) head = 'Heute geöffnet von ' + esc(S.oeffnet) + ' bis ' + esc(S.schliesst) + ' Uhr.';
    else if (now > close) head = 'Für heute ist das Zelt geschlossen.';
    else if (!fresh) head = 'Die aktuelle Belegung ist gerade nicht verfügbar – frag einfach kurz am Zelt.';
    else {
      var next = Math.max(B.next, now);
      if (next <= now + 2 * 60000) head = '<b class="free">Jetzt frei</b> – du kannst dein Auto direkt abgeben.';
      else head = '<b class="busy">Gerade belegt.</b> Nächster freier Platz ca. <b>' + hhmm(next) + ' Uhr</b> (in ' + Math.round((next - now) / 60000) + ' Min.).';
      if (withOwn){
        var p = 0, bf = Infinity, dur = resDur(S, st.est);
        for (var i = 0; i < (B.plaetze || 1); i++){
          var blocks = (B.bars || []).filter(function(b){ return b.k === "res" && b.p === i; });
          var f = earliestFree(Math.max(now, (B.frei && B.frei[i]) || now), dur, blocks); if (f < bf){ bf = f; p = i; }
        }
        own = { p: p, from: bf, to: bf + st.est * 60000 };
        if (own.from > now + 2 * 60000) warn += '<p class="small" style="margin-top:6px;">Wenn du jetzt abgibst, starten wir voraussichtlich um ' + hhmm(own.from) + ' Uhr. Die Zeit läuft erst ab Start.</p>';
        if (own.to > close) warn += '<p class="small" style="margin-top:6px;color:var(--danger)">Achtung: Das wird knapp – wir schließen um ' + esc(S.schliesst) + ' Uhr.</p>';
      }
    }
    var tl = fresh && now >= open && now <= close ? timeline({ bars: B.bars || [], plaetze: B.plaetze || 1 }, S, now, { own: own }) : "";
    return '<div class="label">Heute im Zelt</div><div class="cz-card belegung"><p class="bel-head">' + head + '</p>' + tl + warn + '</div>';
  }


  function watch(id){
    if (unsubJob) unsubJob();
    st.jobId = id;
    unsubJob = store.job(id, function(j){
      if (!j){ st.job = null; return render(); }
      st.job = j;
      // Bezahlt oder abgebrochen: Auftrag ist abgeschlossen – beim nächsten Öffnen startet die App direkt neu
      if (j.status === "bezahlt" || j.status === "storniert") lsSet(MY, null);
      if (st.step === "schluessel" && (j.status !== "angemeldet" || j.keyStaffAt)) st.step = "status";
      render();
    });
  }

  function header(){
    var idx = STEPS.indexOf(st.step), p = "";
    if (idx >= 0){ p = '<div class="progress">'; for (var i = 0; i < STEPS.length; i++) p += '<i class="' + (i <= idx ? "on" : "") + '"></i>'; p += "</div>"; }
    var right = (st.step === "welcome") ? '<button class="chip-btn status-btn" data-act="find" type="button" aria-label="Auto schon abgegeben? Pflege-Status ansehen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 15.6V14l1.9-3.6A2.4 2.4 0 0 1 6.8 9.1h7.1c.8 0 1.5.4 2 1l2.3 2.8 2.4.6c.7.2 1.1.7 1.1 1.4v1.7h-1.6M7.6 16.6h7.6M2.8 16.6h1.6"/><circle cx="6" cy="16.6" r="1.7"/><circle cx="16.9" cy="16.6" r="1.7"/><path d="M9.6 9.1v3.8h8.1"/></svg><span><small>Auto schon abgegeben?</small>Status ansehen</span></button>' :
                (idx > 0 && !(st.step === "schluessel" && st.jobId)) ? '<button class="chip-btn" data-act="back" type="button">← Zurück</button>' : "";
    return '<div class="top"><div class="cz-logo"><img src="/favicon-192.png?v=2" alt="" width="40" height="40"></div><div class="top-t"><b>CCV Shop &amp; Clean</b><span>Pop-up-Zelt · ' + esc(CFG.standort) + '</span></div>' + right + '</div>' + p;
  }

  function vWelcome(){
    return '' +
    '<div class="cz-hero"><div class="eyebrow">Pop-up · ' + esc(CFG.standort) + '</div><h1 class="h1">Herzlich willkommen bei <em>Shop &amp; Clean</em></h1>' +
    '<p class="cz-lead">Du gehst einkaufen – wir pflegen in der Zeit den Innenraum deines Autos.</p>' +
    (CFG.premiere && Date.now() < new Date(CFG.premiere).getTime() ? '<div class="premiere">' + esc(CFG.premiereText) + '</div>' : '') +
    '<div class="price-row"><div class="price-box"><span>Bis ' + inklMin() + ' Min pauschal</span><b>' + euroS(S.minCents) + '</b></div>' +
    '<div class="price-box"><span>Danach je Minute</span><b>' + euro(S.rateCents) + '</b></div></div>' +
    '<p class="price-ex">z. B. 30 Min = ' + euro(Math.max(S.minCents, 30 * S.rateCents)) + ' · 60 Min = ' + euro(Math.max(S.minCents, 60 * S.rateCents)) + '</p>' + (CFG.premiere && Date.now() < new Date(CFG.premiere).getTime() + 11 * 3600000 ? '<p class="start-preis"><b>Eröffnungspreis am 16. Januar: ' + euro(S.rateCents) + ' pro Minute.</b> Früh dran sein lohnt sich.</p>' : '') +
    (treueAktiv(S) ? '<p class="start-preis"><b>Wiederkommen lohnt sich: ' + euroS(S.treueCents) + ' Treuebonus.</b> Komm innerhalb von ' + S.treueTage + ' Tagen an 2 Samstagen, dann sparst du ' + euroS(S.treueCents) + ' beim zweiten Besuch.</p>' : '') + '</div>' +

    '<div class="std" id="standards"><div class="std-t">Unsere Standards</div><p class="std-s">Bei jedem Auto dabei, ohne Aufpreis.</p><div class="std-g"><div class="std-c"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 40h32M14 32c-5-5 5-9 0-14s4-8 1-11M25 32c-5-5 5-9 0-14s4-8 1-11M36 32c-5-5 5-9 0-14s4-8 1-11"/></svg><div><b>Dampfreinigung</b><span>Heißer Dampf löst den Schmutz bis tief in die Fasern.</span></div></div><div class="std-c"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z"/><path d="M16 24l6 6 11-12"/></svg><div><b>Desinfektion</b><span>Das Desinfektionsmittel zieht in die Fasern ein, nicht nur über die Oberfläche.</span></div></div></div></div>' +

    '<div class="sc-grid"><div class="sc-col">' +
    '<div class="label">Was du bekommst</div>' +
    '<div class="cz-card cz-get">' +
      '<p class="get-lead"><b>Dampf und Desinfektion sind immer dabei.</b> Wie viel wir darüber hinaus schaffen, hängt von deiner Zeit ab: Je länger du einkaufst, desto mehr schaffen wir – und desto besser wird das Ergebnis.</p>' +
      '<div class="tiers">' + TIERS.map(function(t, i){ var bis = TIERS[i+1] ? TIERS[i+1].ab : null;
        return '<div class="tier"><span class="tier-min cz-mono">' + (bis ? (t.ab || 15) + '–' + (bis - 1) : 'ab ' + t.ab) + ' Min</span><div><b>' + t.name + '</b><span>' + t.txt + '</span></div></div>'; }).join("") + '</div>' +
      '<p class="get-note"><b>Jedes Auto ist anders.</b> Die Angaben gelten für ein normal genutztes Auto. Ist dein Auto stark verschmutzt (Tierhaare, Sand, Flecken, viele Krümel), schaffen wir in der gleichen Zeit weniger. Deshalb fangen wir mit dem an, was dir am wichtigsten ist.</p>' +
    '</div>' +

    belegungCard(false) +
    (st.res && st.res.status !== "storniert" ? '<button class="cz-btn cz-btn-secondary" data-act="showRes" type="button">Deine Reservierung: ' + dayLabel(st.res.day) + ', ' + hhmm(st.res.from) + ' Uhr ansehen</button>'
      : (openDays().length && PAY.ready ? '<button class="cz-btn cz-btn-secondary" data-act="toRes" type="button">📅 Platz vorab reservieren · ' + euroS(S.resCents) + '</button><p class="small center" style="margin-top:6px;">Wird mit dem Pflegepreis verrechnet.</p>' : '')) +
    '<div class="label">So funktioniert’s</div>' +
    '<div class="cz-card"><div class="cz-steps">' +
      '<div class="step"><div><b>Einkaufszeit schätzen</b><span>Du siehst sofort, was es ungefähr kostet.</span></div></div>' +
      '<div class="step"><div><b>Kennzeichen & Handynummer</b><span>Damit wir dein Auto zuordnen und dich erreichen können.</span></div></div>' +
      '<div class="step"><div><b>Wünsche wählen</b><span>Tipp an, was dir am wichtigsten ist – wir fangen dort an. Was die Zeit nicht hergibt, bleibt offen.</span></div></div>' +
      '<div class="step"><div><b>Schlüssel abgeben</b><span>Du und wir bestätigen die Übergabe. Ab dann läuft die Zeit.</span></div></div>' +
      '<div class="step"><div><b>Stopp drücken & abholen</b><span>Wenn du fertig bist, drückst du in der App auf Stopp.</span></div></div>' +
    '</div></div>' +

    '</div><div class="sc-col">' +
    '<div class="label">So sieht’s danach aus</div>' +
    '<div class="cz-chips ba-switch">' + ["kofferraum","fussraum"].map(function(k){ return '<button class="chip" data-ba="' + k + '" type="button" aria-pressed="' + (st.ba === k) + '">' + (k === "kofferraum" ? "Kofferraum" : "Fußraum") + '</button>'; }).join("") + '</div>' +
    '<div class="ba"><figure><img src="' + img(IMG.ba[st.ba][0]) + '" alt="Vorher" loading="lazy"><figcaption>Vorher</figcaption></figure>' +
    '<figure><img src="' + img(IMG.ba[st.ba][1]) + '" alt="Nachher" loading="lazy"><figcaption class="after">Nachher</figcaption></figure></div>' +
    '<p class="small" style="margin-top:6px;">Echte Fotos aus unseren Aufträgen.</p>' +

    '<div class="warn"><b>Wichtig nach dem Stopp:</b> Du hast ' + S.graceMin + ' Minuten Zeit, zum Auto zu kommen und zu bezahlen. ' +
    'Danach kostet jede angefangene ' + S.blockMin + ' Minuten ' + euroS(S.blockCents) + ' Standgebühr – am Auto wird dann nichts mehr gemacht.</div>' +

    '<div class="label">Bedingungen & Datenschutz</div>' + czLegal() +

    '<button class="check" data-act="acc1" type="button" aria-pressed="' + st.acc1 + '"><span class="box">' + (st.acc1 ? "✓" : "") + '</span><span class="t">Ich habe die Bedingungen gelesen und bin einverstanden.</span></button>' +
    '<button class="check" data-act="acc2" type="button" aria-pressed="' + st.acc2 + '"><span class="box">' + (st.acc2 ? "✓" : "") + '</span><span class="t">Ich habe die Datenschutzhinweise gelesen. Kennzeichen und Handynummer dürfen für diesen Auftrag gespeichert werden.</span></button>' +
    '<button class="cz-btn cz-btn-primary" data-act="next" type="button"' + (st.acc1 && st.acc2 ? "" : " disabled") + '>Los geht’s</button>' +
    '<button class="cz-btn-link" data-act="find" type="button">Auto schon abgegeben? Hier siehst du, wie weit wir sind</button>' +
    '</div></div>';
  }

  function czLegal(){
    return '' +
    '<details class="cz-legal"><summary>Leistung & Preis</summary><div>' +
      '<p>Wir pflegen den Innenraum deines Fahrzeugs nach Zeit. Wir arbeiten die von dir gewählten Bereiche in deiner Reihenfolge ab, soweit die Zeit reicht. Ein bestimmter Umfang oder ein bestimmtes Ergebnis ist nicht vereinbart. Die Übersicht „Was du bekommst“ zeigt nur, was bei einem normal genutzten Fahrzeug ungefähr möglich ist – wie viel wir tatsächlich schaffen, hängt vom Zustand deines Fahrzeugs ab.</p>' +
      '<p>Preis: ' + euro(S.rateCents) + ' pro Minute ab bestätigter Schlüsselübergabe bis zum Stopp. Jede angefangene Minute zählt voll. Mindestbetrag ' + euroS(S.minCents) + ' (deckt die ersten ' + inklMin() + ' Minuten ab). Der in der App angezeigte Schätzpreis ist unverbindlich.</p>' +
      (EXTRAS_AN ? '<p>Extras: Wählst du ein Extra dazu, kommt der dort angezeigte Festpreis einmalig hinzu. Führen wir ein Extra nicht aus, berechnen wir es nicht.</p>' : '') +
      (treueAktiv(S) ? '<p>Treuebonus: Kommst du innerhalb von ' + S.treueTage + ' Tagen nach einem bezahlten Besuch an einem anderen Öffnungstag wieder, ziehen wir beim zweiten Besuch ' + euroS(S.treueCents) + ' vom Pflegepreis ab. Danach beginnt die Zählung neu. Nutze dafür dasselbe Kennzeichen und dieselbe Handynummer. Keine Barauszahlung.</p>' : '') +
      '<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p></div></details>' +
    '<details class="cz-legal"><summary>Stopp, Abholung & Standgebühr</summary><div>' +
      '<p>Die Zeit läuft, bis du in der App auf Stopp drückst oder wir den Stopp setzen, wenn du am Fahrzeug bist. Nach dem Stopp werden keine Arbeiten mehr durchgeführt.</p>' +
      '<p>Ab dem Stopp hast du ' + S.graceMin + ' Minuten Zeit, dein Fahrzeug abzuholen und zu bezahlen. Danach berechnen wir je angefangene ' + S.blockMin + ' Minuten ' + euroS(S.blockCents) + ' Standgebühr.</p></div></details>' +
    '<details class="cz-legal"><summary>Schlüssel & Fahrzeug</summary><div>' +
      '<p>Wir nehmen deinen Schlüssel erst an, wenn dein Fahrzeug im Zelt steht und die Pflege beginnt – vorher bewahren wir keine Schlüssel auf. Die Schlüsselübergabe wird von dir und von uns in der App bestätigt. Wir verwahren den Schlüssel und geben ihn nur an dich zurück, wenn du Kennzeichen und deinen Code (letzte 4 Ziffern deiner Handynummer) nennst.</p>' +
      '<p>Das Fahrzeug wird höchstens auf dem Parkplatzgelände zum Zelt und zurück rangiert und nicht im öffentlichen Straßenverkehr bewegt.</p></div></details>' +
    '<details class="cz-legal"><summary>Wertsachen & Haftung</summary><div>' +
      '<p>Bitte nimm Wertsachen (Geld, Papiere, Elektronik) vor der Abgabe aus dem Fahrzeug. Weise uns bitte bei der Übergabe auf bekannte Vorschäden hin.</p>' +
      '<p>Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie für Schäden aus der Verletzung von Leben, Körper oder Gesundheit. Bei leichter Fahrlässigkeit haften wir nur bei Verletzung wesentlicher Vertragspflichten und begrenzt auf den vorhersehbaren, typischen Schaden.</p></div></details>' +
    '<details class="cz-legal"><summary>Bezahlung</summary><div>' +
      '<p>Bezahlt wird nur bargeldlos: online in der App (z. B. Apple Pay, Google Pay, Karte) oder mit Karte am Zelt – Bargeld nehmen wir nicht an. Den Schlüssel bekommst du nach der Bezahlung zurück. Nach der Zahlung erhältst du einen digitalen Beleg.</p></div></details>' +
    '<details class="cz-legal"><summary>Datenschutz</summary><div>' +
      '<p>Wir speichern Kennzeichen, Handynummer, deine Pflege-Wünsche sowie Start-, Stopp- und Zahlungszeit. Zweck: Abwicklung deines Auftrags, Rückfragen während des Einkaufs und Prüfung des Treuebonus (Art. 6 Abs. 1 lit. b DSGVO).</p>' +
      '<p>Die Handynummer löschen wir spätestens 30 Tage nach dem Auftrag. Abrechnungsdaten bewahren wir so lange auf, wie es steuerrechtlich vorgeschrieben ist. Die Daten liegen bei Google Firebase auf Servern in der EU. Weitere Infos und deine Rechte: <a href="' + esc(CFG.datenschutzUrl) + '" target="_blank" rel="noopener">Datenschutzerklärung</a>.</p></div></details>' +
    '<p class="small" style="margin-top:10px;">Anbieter: ' + esc(CFG.firma) + ' · <a href="' + esc(CFG.impressumUrl) + '" target="_blank" rel="noopener">Impressum</a></p>';
  }

  /* Gewählte Extras, die zur Einkaufszeit passen und gerade angeboten werden */
  function exGewaehlt(){ return st.ex.filter(function(id){ return extraPreis(id, S) && st.est >= extraDef(id).ab; }); }
  function estPreis(){ return Math.max(S.minCents, st.est * S.rateCents) + exGewaehlt().reduce(function(s, id){ return s + extraPreis(id, S); }, 0); }
  function extrasHtml(){
    var l = EXTRAS.filter(function(x){ return extraPreis(x.id, S); }); if (!l.length) return "";
    var g = exGewaehlt();
    return '<div class="label">Extras dazu?</div>' + l.map(function(x){
      var zu = st.est < x.ab, an = g.indexOf(x.id) >= 0;
      return '<button class="check extra" data-extra="' + x.id + '" type="button" aria-pressed="' + an + '"' + (zu ? ' disabled' : '') + '><span class="box">' + (an ? "✓" : "") + '</span><span class="t"><b>' + x.label + '</b><small>' + (zu ? 'Ab ' + x.ab + ' Minuten Einkaufszeit.' : x.txt) + '</small></span><b class="ex-p">+ ' + euroS(extraPreis(x.id, S)) + '</b></button>';
    }).join("") + '<p class="small" style="margin-top:6px;">Einmaliger Festpreis zusätzlich zum Minutenpreis. Schaffen wir ein Extra nicht, zahlst du es nicht.</p>';
  }
  function bindExtras(){
    on("[data-extra]", "click", function(e, el){ var id = el.getAttribute("data-extra"), i = st.ex.indexOf(id);
      if (i >= 0) st.ex.splice(i, 1); else st.ex.push(id); st._keepScroll = true; render(); });
  }

  function vZeit(){
    var back = new Date(Date.now() + st.est * 60000);
    var est = estPreis();
    var chipsHtml = [15,20,30,45,60,90].map(function(m){ return '<button class="chip" data-min="' + m + '" type="button" aria-pressed="' + (st.est === m) + '">' + m + ' Min</button>'; }).join("");
    return '<h2 class="h2">Wie lange gehst du ungefähr einkaufen?</h2><p class="cz-lead">Nur eine Schätzung – bezahlt wird die echte Zeit bis zum Stopp.</p>' +
      '<div class="time-big"><b class="cz-mono" id="ccvEstMin">' + st.est + '</b><span>Minuten</span></div>' +
      '<input type="range" id="ccvRange" min="10" max="120" step="5" value="' + st.est + '" aria-label="Einkaufszeit in Minuten">' +
      '<div class="cz-chips">' + chipsHtml + '</div>' +
      '<div class="est"><div><div class="small">ca. Preis</div><div class="small">zurück ca. <b id="ccvBack" style="font-size:14px;color:var(--ink)">' + hhmm(back) + ' Uhr</b></div></div><b id="ccvEstPrice">' + euro(est) + '</b></div>' +
      '<div class="cz-card tier-now" id="ccvTier">' + tierHtml(st.est) + '</div>' +
      '<div id="ccvEx">' + extrasHtml() + '</div>' +
      '<div id="ccvBel">' + belegungCard(true) + '</div>' +
      (openDays().length && PAY.ready ? '<button class="cz-btn-link" data-act="toRes" type="button">Lieber einen festen Platz reservieren (' + euroS(S.resCents) + ')</button>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="next" type="button">Weiter</button>';
  }

  function tierHtml(min){
    var t = tierOf(min);
    return '<div class="small">In ' + min + ' Min schaffen wir ungefähr:</div><b>' + t.name + '</b><p>' + t.txt + '</p>' +
      '<p class="small">Bei normal genutztem Auto. Stärker verschmutzt = weniger in der gleichen Zeit.</p>';
  }

  function vDaten(){
    return '<h2 class="h2">Dein Auto & wie wir dich erreichen</h2><p class="cz-lead">Falls etwas ist, rufen wir dich kurz an.</p>' +
      '<div class="field"><label for="ccvPlate">Kennzeichen</label><input id="ccvPlate" class="plate" type="text" autocomplete="off" autocapitalize="characters" placeholder="FB-CC 123" value="' + esc(st.plate) + '"></div>' +
      '<div class="field"><label for="ccvPhone">Handynummer</label><input id="ccvPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0170 1234567" value="' + esc(st.phone) + '">' +
      '<div class="hint">Die letzten 4 Ziffern sind dein persönlicher Code für die Schlüsselrückgabe.</div></div>' +
      (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="next" type="button">Weiter</button>';
  }

  function carSvg(){
    var sel = function(id){ return st.prefs.indexOf(id) >= 0 ? " sel" : ""; };
    var badge = function(id, x, y){ var i = st.prefs.indexOf(id); return i < 0 ? "" : '<g class="badge" pointer-events="none"><circle cx="' + x + '" cy="' + y + '" r="13"/><text x="' + x + '" y="' + (y + 5) + '" text-anchor="middle">' + (i + 1) + '</text></g>'; };
    return '<svg class="car-svg' + (st.carDone ? '' : ' drive') + '" viewBox="0 0 200 390" role="img" aria-label="Auto von oben – tippe die Bereiche an">' +
      '<defs><linearGradient id="ccvBody" x1="0" x2="1"><stop offset="0" stop-color="#1f1c17"/><stop offset=".5" stop-color="#4a4338"/><stop offset="1" stop-color="#1f1c17"/></linearGradient>' +
      '<clipPath id="ccvClip"><rect x="28" y="14" width="144" height="362" rx="54"/></clipPath></defs>' +
      '<g class="wheel"><rect x="14" y="70" width="18" height="52" rx="7" fill="#1a1814"/><rect x="168" y="70" width="18" height="52" rx="7" fill="#1a1814"/>' +
      '<rect x="14" y="268" width="18" height="52" rx="7" fill="#1a1814"/><rect x="168" y="268" width="18" height="52" rx="7" fill="#1a1814"/></g>' +
      '<rect x="28" y="14" width="144" height="362" rx="54" fill="url(#ccvBody)"/>' +
      '<rect x="19" y="118" width="12" height="8" rx="3" fill="#1f1c17"/><rect x="169" y="118" width="12" height="8" rx="3" fill="#1f1c17"/>' +
      '<path d="M44 108 Q100 92 156 108 L150 132 Q100 122 50 132 Z" fill="#cfd8db" opacity=".9"/>' +
      '<path d="M50 290 Q100 300 150 290 L154 312 Q100 324 46 312 Z" fill="#cfd8db" opacity=".9"/>' +
      '<rect x="48" y="136" width="104" height="150" rx="12" fill="#14120e"/>' +
      '<rect x="52" y="140" width="96" height="16" rx="5" fill="#3a342b"/>' +
      '<rect x="56" y="166" width="38" height="44" rx="10" fill="#6b5d48"/><rect x="106" y="166" width="38" height="44" rx="10" fill="#6b5d48"/>' +
      '<rect x="56" y="226" width="88" height="46" rx="12" fill="#6b5d48"/>' +
      '<rect x="52" y="320" width="96" height="40" rx="10" fill="#14120e"/>' +
      '<g clip-path="url(#ccvClip)"><rect class="shine" x="28" y="0" width="144" height="26" fill="url(#ccvBody)" opacity="0" style="fill:#fff"/></g>' +
      '<path class="zone' + sel("scheiben") + '" data-zone="scheiben" d="M44 108 Q100 92 156 108 L150 132 Q100 122 50 132 Z M50 290 Q100 300 150 290 L154 312 Q100 324 46 312 Z"/>' +
      '<rect class="zone' + sel("cockpit") + '" data-zone="cockpit" x="50" y="138" width="100" height="22" rx="6"/>' +
      '<rect class="zone' + sel("vorne") + '" data-zone="vorne" x="50" y="162" width="100" height="54" rx="10"/>' +
      '<rect class="zone' + sel("hinten") + '" data-zone="hinten" x="50" y="220" width="100" height="60" rx="10"/>' +
      '<rect class="zone' + sel("kofferraum") + '" data-zone="kofferraum" x="50" y="318" width="100" height="44" rx="10"/>' +
      badge("scheiben", 100, 300) + badge("cockpit", 100, 149) + badge("vorne", 100, 189) + badge("hinten", 100, 250) + badge("kofferraum", 100, 340) +
    '</svg>';
  }

  /* ---------- Auto von oben: Innenraum (antippen) ---------- */
  var V3 = { base: "images/auto3d/", frames: 120, spots: ["cockpit","fahrer","beifahrer","hinten","kofferraum"] };
  /* Vogelperspektive auf das CCV-Auto: Kamera fährt aus dem Kofferraum nach oben, dann Bereiche antippen */
  /* Neues CCV-Auto in echtem 3D (WebGL). Ohne WebGL: Draufsicht als Bild (car2d). */
  var AGAIN_BTN = '<button class="v3-again" data-v3again type="button" aria-label="Kamerafahrt wiederholen" title="Kamerafahrt wiederholen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8"/></svg></button>';
  /* Nur EINMAL prüfen: jeder Test belegt einen WebGL-Kontext, und Handys werfen bei zu vielen das 3D-Auto raus */
  var webgl = null;
  function has3d(){
    if (st.no3d) return false;
    if (webgl === null){
      try {
        var c = document.createElement("canvas"), g = window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"));
        webgl = !!g;
        var x = g && g.getExtension("WEBGL_lose_context"); if (x) x.loseContext();
      } catch(e){ webgl = false; }
    }
    return webgl;
  }
  /* 3D-Auto schon laden, während der Kunde Kennzeichen und Nummer eintippt */
  var warm = false;
  function preload3d(){ if (warm || !has3d()) return; warm = true; import("./shop-clean-3d.js").then(function(m){ return m.preload(); }).catch(function(){}); }
  var DOOR_HINT = { cockpit: "Türen öffnen sich, Blick aufs Cockpit", fahrer: "Fahrertür öffnet sich", beifahrer: "Beifahrertür öffnet sich", hinten: "Türen auf, Blick von oben", kofferraum: "Kofferraum öffnet sich" };
  function car3d(){
    var still = !has3d() || st.no3dRender;   // ohne (funktionierendes) WebGL: Heckansicht als Standbild, Auswahl über die Liste
    var rows = ZONES.map(function(z){ var i = st.prefs.indexOf(z.id);
      return '<button class="v3-row" data-zone="' + z.id + '" type="button" aria-pressed="' + (i >= 0) + '"><span class="n">' + (i >= 0 ? i + 1 : '+') + '</span><span class="t"><b>' + esc(z.label) + '</b><small>' + (DOOR_HINT[z.id] || '') + '</small></span></button>'; }).join("");
    return '<div class="v3d v3-3d">' +
      (still ? '<div class="v3-gl v3-still"><img src="images/ccv-coupe-heck.webp" alt="CarCareValu-Coupé von hinten"></div>' : '<div class="v3-gl" aria-label="Dein Auto in 3D" role="img">' + (st.carReady ? '' : '<img class="v3-poster" src="images/ccv-coupe-heck.webp" alt="">') + '</div>') +
      '<div class="v3-list" role="group" aria-label="Bereiche in deiner Reihenfolge wählen"><div class="v3-list-h">Deine Reihenfolge</div>' + rows + '</div>' +
      (still ? '' : (st.introDone ? (st.carReady ? AGAIN_BTN : '') : '<button class="v3-skip" data-v3skip type="button">Überspringen ›</button>')) +
    '</div>';
  }
  function bind3d(){
    var box = $(".v3d"); if (!box) return;
    if (!box.classList.contains("v3-3d")) return bind2d();
    var host = box.querySelector(".v3-gl");
    if (host.classList.contains("v3-still")) return;
    var toStill = function(){ st.no3dRender = true; host.classList.add("v3-still"); host.innerHTML = '<img src="images/ccv-coupe-heck.webp" alt="CarCareValu-Coupé von hinten">'; var k = box.querySelector(".v3-skip"); if (k) k.remove(); st.introDone = true; };
    var again = function(){ saveInputs(); st.introDone = false; st._keepScroll = true; render(); };
    on("[data-v3again]", "click", again);
    var done = function(){
      st.introDone = true;
      var k = box.querySelector(".v3-skip"); if (k) k.remove();
      if (!box.querySelector(".v3-again")){ box.insertAdjacentHTML("beforeend", AGAIN_BTN); on("[data-v3again]", "click", again); }
    };
    var reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var mod = null, ready = false;
    /* Lädt das Auto noch, bleibt das Standbild stehen und der Kunde kann direkt wählen; das 3D-Auto kommt nach, sobald es da ist */
    var settle = function(){
      if (ready) return;
      st.introDone = true; host.classList.add("v3-calm");
      var k = box.querySelector(".v3-skip"); if (k) k.remove();
    };
    on("[data-v3skip]", "click", function(){ if (ready && mod) mod.skip(); else settle(); });
    var slow = setTimeout(settle, 7000);
    if (st.introDone) host.classList.add("v3-calm");
    import("./shop-clean-3d.js").then(function(m){
      if (!host.isConnected) return;
      mod = m;
      return m.mount(host, { selected: st.prefs.slice(), play: function(){ return !st.introDone && !reduced; }, onDone: done, onFail: toStill,
        onReady: function(){ ready = true; st.carReady = true; clearTimeout(slow); var i = host.querySelector(".v3-poster"); if (i) i.remove(); if (st.introDone || reduced) done(); } });
    }).catch(function(){ clearTimeout(slow); toStill(); });
  }

  function car2d(){
    var spots = V3.spots.map(function(id, k){ var i = st.prefs.indexOf(id);
      return '<button class="spot" data-k="' + k + '" data-zone="' + id + '" type="button" aria-pressed="' + (i >= 0) + '" aria-label="' + esc(zoneLabel(id)) + (i >= 0 ? ', Priorität ' + (i + 1) : ', auswählen') + '"><span class="dot">' + (i >= 0 ? i + 1 : '') + '</span></button>'; }).join("");
    var fly = !st.introDone;
    return '<div class="v3d' + (fly ? ' v3-fly' : '') + '">' +
      '<div class="v3-cam"><div class="v3-stage"><img class="v3-floor" src="' + V3.base + 'top.webp" alt="Dein Auto von oben mit offenem Innenraum" draggable="false"><div class="v3-zones">' + spots + '</div></div></div>' +
      (fly ? '<div class="v3-intro" aria-hidden="true"><img class="v3-trunk" src="images/kofferraum-nah.webp" alt="" draggable="false"></div>' +
             '<button class="v3-skip" data-v3skip type="button">Überspringen ›</button>'
           : '<button class="v3-again" data-v3again type="button" aria-label="Kamerafahrt wiederholen" title="Kamerafahrt wiederholen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8"/></svg></button>') +
    '</div>';
  }
  function bind2d(){
    var box = $(".v3d"); if (!box) return;
    on("[data-v3again]", "click", function(){ saveInputs(); st.introDone = false; st._keepScroll = true; render(); });
    if (!box.classList.contains("v3-fly")) return;
    var done = false, anims = [];
    var finish = function(){
      if (done) return; done = true; st.introDone = true;
      anims.forEach(function(a){ try { a.finish(); } catch(x){} });
      box.classList.remove("v3-fly");
      var i = box.querySelector(".v3-intro"), k = box.querySelector(".v3-skip");
      if (i) i.remove(); if (k) k.remove();
      if (!box.querySelector(".v3-again")) box.insertAdjacentHTML("beforeend", '<button class="v3-again" data-v3again type="button" aria-label="Kamerafahrt wiederholen" title="Kamerafahrt wiederholen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8"/></svg></button>');
      on("[data-v3again]", "click", function(){ saveInputs(); st.introDone = false; st._keepScroll = true; render(); });
    };
    on("[data-v3skip]", "click", finish);
    var cam = box.querySelector(".v3-cam"), trunk = box.querySelector(".v3-trunk"), zones = box.querySelector(".v3-zones");
    if (!cam.animate || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return finish();
    var ease = "cubic-bezier(.55,0,.25,1)";
    /* 1. Blick in den Kofferraum – die Kamera hebt ab und kippt nach unten */
    anims.push(trunk.animate([
      { transform: "perspective(900px) translateZ(0) rotateX(0deg) scale(1.08)", filter: "brightness(1) blur(0)", opacity: 1 },
      { transform: "perspective(900px) translateZ(0) rotateX(0deg) scale(1.08)", filter: "brightness(1) blur(0)", opacity: 1, offset: .25 },
      { transform: "perspective(900px) translateZ(-260px) rotateX(48deg) scale(.9)", filter: "brightness(.8) blur(2px)", opacity: .7, offset: .72 },
      { transform: "perspective(900px) translateZ(-420px) rotateX(64deg) scale(.7)", filter: "brightness(.7) blur(4px)", opacity: 0 }
    ], { duration: 1500, easing: ease, fill: "both" }));
    /* 2. Draufsicht: erst ganz nah am Kofferraum, dann zieht die Kamera hoch, bis das ganze Auto zu sehen ist */
    anims.push(cam.animate([
      { transform: "scale(3.4)", filter: "blur(3px)", opacity: 0 },
      { transform: "scale(3.1)", filter: "blur(3px)", opacity: 0, offset: .22 },
      { transform: "scale(2.1)", filter: "blur(1px)", opacity: 1, offset: .5 },
      { transform: "scale(1)", filter: "blur(0)", opacity: 1 }
    ], { duration: 2300, easing: ease, fill: "both" }));
    /* 3. Auswahlpunkte erscheinen */
    var last = zones.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }],
      { duration: 450, delay: 2050, easing: "ease-out", fill: "both" });
    anims.push(last);
    last.onfinish = finish;
    setTimeout(finish, 4000);
  }

  function prioHint(){
    var n = st.prefs.length;
    var txt = n >= 2
      ? 'Mit ca. ' + st.est + ' Min schaffen wir eventuell <b>nicht alle ' + n + ' Bereiche</b>. Wir starten bei 1 und arbeiten uns vor, so weit die Zeit reicht.'
      : 'Wir arbeiten in deiner Reihenfolge, <b>so weit die Zeit reicht</b>. Bei kurzer Einkaufszeit schaffen wir eventuell nicht alle Bereiche.';
    return '<div class="warn" id="ccvPrioHint" style="margin:6px 0 12px;">' + txt + '</div>';
  }

  /* Vollbild: das Auto füllt den ganzen Bildschirm, Liste und Weiter liegen darüber */
  function vAutoFull(){
    var n = st.prefs.length;
    return '<div class="v3-full">' + car3d() +
      '<div class="v3-top"><button class="v3-back" data-act="back" type="button" aria-label="Zurück">←</button>' +
        '<div class="v3-title"><b>Was ist dir am wichtigsten?</b><span>Tippe die Bereiche in deiner Reihenfolge an – wir fangen bei 1 an.</span></div></div>' +
      '<div class="v3-bottom">' +
        '<p class="v3-hint">' + (n >= 2 ? 'Mit ca. ' + st.est + ' Min schaffen wir eventuell nicht alle ' + n + ' Bereiche – wir starten bei 1.' : 'Wir arbeiten in deiner Reihenfolge, so weit die Zeit reicht.') + '</p>' +
        '<div class="v3-actions"><input id="ccvNote" class="v3-note" type="text" maxlength="200" placeholder="Noch was? z. B. Kindersitz drin lassen" value="' + esc(st.note) + '">' +
        '<button class="cz-btn cz-btn-primary" data-act="next" type="button">Weiter zur Schlüsselübergabe</button></div>' +
        (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
      '</div></div>';
  }

  function vAuto(){
    var list = ZONES.map(function(z){
      var i = st.prefs.indexOf(z.id);
      return '<button class="prio" data-zone="' + z.id + '" type="button" aria-pressed="' + (i >= 0) + '"><span class="n">' + (i >= 0 ? i + 1 : "") + '</span>' + esc(z.label) + (IMG.zones[z.id] ? '<img class="thumb" src="' + img(IMG.zones[z.id]) + '" alt="" loading="lazy">' : '<span class="thumb ph">◫</span>') + '</button>';
    }).join("");
    if (has3d()) return vAutoFull();
    return '<h2 class="h2">Was ist dir am wichtigsten?</h2><p class="cz-lead">Tippe die Bereiche in deiner Wunsch-Reihenfolge an – wir fangen bei 1 an.</p>' +
      car3d() +
      prioHint() +
      '<div class="prio-list">' + list + '</div>' +
      '<div class="field"><label for="ccvNote">Noch was? (optional)</label><textarea id="ccvNote" placeholder="z. B. Kindersitz bitte drin lassen, Fleck auf dem Beifahrersitz">' + esc(st.note) + '</textarea></div>' +
      (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="next" type="button">Weiter zur Schlüsselübergabe</button>';
  }

  function vSchluessel(){
    var j = st.job;
    var keySvg = '<div class="key-ill"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56" fill="var(--accent-wash)"/><g class="k"><circle cx="44" cy="60" r="16" fill="none" stroke="var(--accent)" stroke-width="8"/><path d="M60 60 H96 M84 60 V72 M94 60 V68" stroke="var(--accent)" stroke-width="8" stroke-linecap="round" fill="none"/></g></svg></div>';
    if (!st.jobId){
      var busyTo = 0, nowK = Date.now();
      if (B && B.bars && B.updatedAt > nowK - 15 * 60000) B.bars.forEach(function(b){ if (b.k === "laeuft" || b.k === "gestoppt") busyTo = Math.max(busyTo, b.to); });
      return '<h2 class="h2">Schlüsselübergabe</h2><p class="cz-lead">Gib deinen Schlüssel einem CCV-Mitarbeiter am Zelt. Beide Seiten bestätigen die Übergabe.</p>' +
        (busyTo > nowK + 60000 ? '<div class="warn" style="margin-top:12px;"><b>Gerade steht noch ein Auto im Zelt.</b> Bitte gib deinen Schlüssel erst ab, wenn der Platz frei ist (ca. ' + hhmm(busyTo) + ' Uhr).</div>' : '') + keySvg +
        '<div class="cz-card center"><div class="plate-badge"><i>D</i><span>' + esc(st.plate.toUpperCase()) + '</span></div>' +
        '<div class="small" style="margin-top:8px;">ca. ' + st.est + ' Min · ' + (st.prefs.length ? st.prefs.map(function(z,i){ return (i+1) + ". " + zoneLabel(z); }).join(", ") : "keine Vorgabe") + '</div>' +
        (st.prefs.length ? '<div class="small" style="margin-top:4px;">Reihenfolge = Priorität. Was die Zeit nicht hergibt, bleibt offen.</div>' : '') +
        (exGewaehlt().length ? '<div class="small" style="margin-top:8px;"><b>Extras:</b> ' + exGewaehlt().map(function(id){ return extraDef(id).label + " " + euroS(extraPreis(id, S)); }).join(", ") + '</div>' : '') + '</div>' +
        '<button class="check" data-act="val" type="button" aria-pressed="' + st.val + '"><span class="box">' + (st.val ? "✓" : "") + '</span><span class="t">Ich habe meine Wertsachen aus dem Auto genommen.</span></button>' +
        '<button class="check" data-act="key" type="button" aria-pressed="' + st.key + '"><span class="box">' + (st.key ? "✓" : "") + '</span><span class="t">Ich übergebe meinen Fahrzeugschlüssel jetzt an CCV.</span></button>' +
        (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
        '<button class="cz-btn cz-btn-primary" data-act="handover" type="button"' + (st.val && st.key && !st.busy ? "" : " disabled") + '>' + (st.busy ? "Wird gesendet…" : "Übergabe bestätigen") + '</button>';
    }
    return '<h2 class="h2">Fast geschafft!</h2><p class="cz-lead">Zeig diesen Bildschirm dem CCV-Mitarbeiter. Sobald er die Übergabe bestätigt, startet die Zeit.</p>' + keySvg +
      '<div class="cz-card center"><div class="plate-badge"><i>D</i><span>' + esc(j ? j.plate : st.plate.toUpperCase()) + '</span></div>' +
      '<div class="small" style="margin-top:8px;">Dein Code: <b class="cz-mono" style="font-size:16px;color:var(--ink)">' + esc(pinOf(st.phone)) + '</b></div></div>' +
      '<div class="party"><div class="ok"><i>✓</i>Du hast übergeben</div><div class="wait"><i>⏳</i><span class="dots">CCV bestätigt</span></div></div>' +
      '<button class="cz-btn-link" data-act="cancelJob" type="button" style="color:var(--danger)">Doch nicht – abbrechen</button>';
  }

  function vRes(){
    var days = openDays();
    if (!days.length) return '<h2 class="h2">Reservierung</h2><div class="empty" style="margin-top:14px;">Gerade sind keine Termine zum Reservieren freigegeben.</div><button class="cz-btn-link" data-act="home" type="button">Zurück</button>';
    if (days.indexOf(st.rDay) < 0){ st.rDay = days[0]; watchDay(st.rDay); st.rTime = 0; }
    var starts = freeStarts(st.rDay);
    if (starts.indexOf(st.rTime) < 0) st.rTime = 0;
    var dayChips = days.map(function(d){ return '<button class="chip" data-rday="' + d + '" type="button" aria-pressed="' + (d === st.rDay) + '">' + dayLabel(d) + '</button>'; }).join("");
    var estChips = [15,20,30,45,60,90].map(function(m){ return '<button class="chip" data-rest="' + m + '" type="button" aria-pressed="' + (st.est === m) + '">' + m + ' Min</button>'; }).join("");
    var timeChips = starts.length ? starts.map(function(t){ return '<button class="chip" data-rtime="' + t + '" type="button" aria-pressed="' + (t === st.rTime) + '">' + hhmm(t) + '</button>'; }).join("")
      : '<div class="empty" style="width:100%">An diesem Tag ist leider nichts mehr frei.</div>';
    var ok = st.rTime && normPlate(st.plate).length >= 4 && digits(st.phone).length >= 7 && st.rName.length > 1 && st.rAcc1 && st.rAcc2;
    return '<h2 class="h2">Platz reservieren</h2><p class="cz-lead">Sicher dir eine feste Uhrzeit. Die ' + euroS(S.resCents) + ' werden später mit dem Pflegepreis verrechnet.</p>' +
      '<div class="label">Tag</div><div class="cz-chips">' + dayChips + '</div>' +
      '<div class="label">Wie lange kaufst du ungefähr ein?</div><div class="cz-chips">' + estChips + '</div>' +
      '<div class="label">Freie Uhrzeiten (Ankunft am Zelt)</div><p class="small" style="margin:-2px 0 8px 2px;">Reservierbar bis ' + esc(S.resBis || S.schliesst) + ' Uhr – danach einfach spontan vorbeikommen.</p><div class="cz-chips times">' + timeChips + '</div>' +
      '<div class="field"><label for="ccvRName">Dein Name</label><input id="ccvRName" type="text" autocomplete="name" value="' + esc(st.rName) + '"></div>' +
      '<div class="field"><label for="ccvPlate">Kennzeichen</label><input id="ccvPlate" class="plate" type="text" autocomplete="off" autocapitalize="characters" placeholder="FB-CC 123" value="' + esc(st.plate) + '"></div>' +
      '<div class="field"><label for="ccvPhone">Handynummer</label><input id="ccvPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0170 1234567" value="' + esc(st.phone) + '"></div>' +
      '<div class="warn" style="margin-top:14px;"><b>Verbindlich:</b> Die Reservierung kostet ' + euroS(S.resCents) + ' und wird sofort per Karte, Apple Pay o. ä. bezahlt. Den Betrag ziehen wir beim Bezahlen am Zelt vom Pflegepreis ab. ' +
        'Bist du ' + S.kulanzMin + ' Minuten nach der reservierten Zeit nicht da, verfällt die Reservierung und wir behalten die ' + euroS(S.resCents) + ' als Ausfallentschädigung; dir bleibt der Nachweis, dass uns kein oder ein geringerer Schaden entstanden ist. ' +
        'Absage bis 12 Stunden vorher (Anruf/WhatsApp): Betrag zurück.</div>' +
      '<button class="check" data-act="rAcc1" type="button" aria-pressed="' + st.rAcc1 + '"><span class="box">' + (st.rAcc1 ? "✓" : "") + '</span><span class="t">Ich akzeptiere die Reservierungs- und <a href="agb.html" target="_blank" rel="noopener">Geschäftsbedingungen</a> und habe die <a href="' + esc(CFG.datenschutzUrl) + '" target="_blank" rel="noopener">Datenschutzhinweise</a> gelesen.</span></button>' +
      '<button class="check" data-act="rAcc2" type="button" aria-pressed="' + st.rAcc2 + '"><span class="box">' + (st.rAcc2 ? "✓" : "") + '</span><span class="t">Ich verlange ausdrücklich, dass ihr den Platz für mich reserviert und die Leistung zum gewählten Termin erbringt – auch vor Ablauf der <a href="widerruf.html" target="_blank" rel="noopener">Widerrufsfrist</a>.</span></button>' +
      (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="payRes" type="button"' + (ok && !st.busy ? '' : ' disabled') + '>' + (st.busy ? 'Einen Moment …' : 'Weiter zur Bezahlung · ' + euroS(S.resCents)) + '</button>' +
      '<p class="small center" style="margin-top:8px;">Bezahlt wird sicher über Mollie, zum Beispiel mit Karte oder Apple Pay.</p>' +
      '<button class="cz-btn-link" data-act="home" type="button">Zurück zum Start</button>';
  }

  function vResOk(){
    var r = st.res;
    if (!r) return '<h2 class="h2">Reservierung</h2><div class="empty" style="margin-top:14px;">Wird geladen …</div><button class="cz-btn-link" data-act="home" type="button">Zum Start</button>';
    var bis = r.from + (S.kulanzMin || 15) * 60000;
    var stat = r.status === "verfallen" ? '<b style="color:var(--danger)">verfallen</b>' : r.status === "storniert" ? '<b style="color:var(--danger)">storniert</b>' + (r.refundCents ? ' · ' + euroS(r.refundCents) + ' gehen zurück auf dein Zahlungsmittel' : '') :
      r.status === "erschienen" ? '<b class="free">eingecheckt ✓</b>' : (r.paid ? '<b class="free">bezahlt ✓ – dein Platz ist fest</b>' : '<b class="busy">Zahlung wird geprüft …</b>');
    return '<h2 class="h2">Danke, dein Platz ist reserviert!</h2>' +
      '<div class="center" style="margin:14px 0;"><div class="plate-badge"><i>D</i><span>' + esc(r.plate) + '</span></div></div>' +
      '<div class="cz-card"><div class="rows">' +
        '<div class="row"><span>Tag</span><span>' + dayLabel(r.day) + '</span></div>' +
        '<div class="row"><span>Ankunft am Zelt</span><span>' + hhmm(r.from) + ' Uhr</span></div>' +
        '<div class="row"><span>Spätestens da bis</span><span>' + hhmm(bis) + ' Uhr</span></div>' +
        '<div class="row"><span>Einkaufszeit (geschätzt)</span><span>' + (r.estMin || 30) + ' Min</span></div>' +
        '<div class="row"><span>Reservierung</span><span>' + euro(r.resCents || S.resCents) + '</span></div>' +
        '<div class="row"><span>Status</span><span>' + stat + '</span></div></div></div>' +
      '<p class="small" style="margin-top:12px;">Am Tag einfach zum Zelt kommen und wie gewohnt einchecken (QR-Code oder diese Seite). Die ' + euroS(r.resCents || S.resCents) + ' werden beim Bezahlen abgezogen. Absagen bis 12 Std. vorher: ' + '<a href="tel:+4915126718415">0151 26718415</a> oder WhatsApp.</p>' +
      '<button class="cz-btn cz-btn-primary" data-act="home" type="button">Zur Startseite</button>';
  }

  function vFind(){
    return '<h2 class="h2">Wie weit ist dein Auto?</h2><p class="cz-lead">Du hast dein Auto schon bei uns im Zelt abgegeben? Gib dein Kennzeichen ein – dann siehst du live, ob wir gerade pflegen, wie lange schon und was es bisher kostet. Hier drückst du auch auf Stopp, wenn du mit dem Einkaufen fertig bist.</p><p class="small">Schon bezahlt? Dann findest du hier ' + BELEG_TAGE + ' Tage lang deinen letzten Beleg.</p>' +
      '<div class="field"><label for="ccvFPlate">Kennzeichen</label><input id="ccvFPlate" class="plate" type="text" autocomplete="off" autocapitalize="characters" placeholder="FB-CC 123" value="' + esc(st.plate) + '"></div>' +
      (st.altCode ? '<div class="field"><label for="ccvFCode">Letzte 4 Ziffern deiner Handynummer</label><input id="ccvFCode" type="text" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="4567"><div class="hint">Dein Besuch ist länger als 24 Stunden her. Mit dem Code zeigen wir den Beleg nur dir.</div></div>' : '') +
      (st.err ? '<div class="err">' + esc(st.err) + '</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="doFind" type="button">' + (st.altCode ? 'Beleg anzeigen' : 'Status anzeigen') + '</button>' +
      '<button class="cz-btn-link" data-act="home" type="button">Zurück zum Start</button>';
  }

  /* Wie viele Minuten der Mindestbetrag abdeckt (z. B. 25 € / 1,29 € → 19 Min) */
  function inklMin(){ return Math.floor(S.minCents / S.rateCents); }
  /* Hinweis unter dem Live-Preis */
  function minNote(j){
    var min = Math.floor((Date.now() - j.startedAt) / 60000);
    if (min >= inklMin()) return 'Jetzt zählt jede Minute ' + euro(S.rateCents);
    return euroS(S.minCents) + ' pauschal bis Minute ' + inklMin() + ' – danach ' + euro(S.rateCents) + ' je Minute';
  }

  function saveBeleg(){ if (st.job) belegSpeichern(belegDaten(st.job, calc(st.job, S))); }

  function vStatus(){
    var j = st.job;
    if (!j) return '<div class="empty" style="margin-top:20px;">Auftrag wird geladen…</div><button class="cz-btn-link" data-act="leave" type="button">Neuen Auftrag starten</button>';
    var c = calc(j, S), plate = '<div class="center" style="margin:4px 0 14px;"><div class="plate-badge"><i>D</i><span>' + esc(j.plate) + '</span></div></div>';
    var zonen = zonenVon(j), prefs = zonen.length ? '<div class="tags" style="justify-content:center;margin-top:12px;">' + zonen.map(function(p,i){ return '<span class="tag">' + (i+1) + '. ' + esc(zoneLabel(p)) + '</span>'; }).join("") + '</div>' : "";

    if (j.status === "angemeldet" && j.keyStaffAt){
      // Schlüssel ist abgegeben, aber das Auto davor steht noch im Zelt
      var busyTo = 0, nowT = Date.now();
      if (B && B.bars) B.bars.forEach(function(b){ if (b.k === "laeuft" || b.k === "gestoppt") busyTo = Math.max(busyTo, b.to); });
      return plate + '<div class="meter"><div class="ml"><span class="live-dot wait"></span>Schlüssel ist bei uns</div>' +
        '<div class="mt" style="font-size:30px;">Gleich geht’s los</div>' +
        '<div class="ms">Vor dir ist noch ein Auto im Zelt. Wir starten mit deinem' + (busyTo > nowT ? ' ca. um <b>' + hhmm(busyTo) + ' Uhr</b>' : ' in wenigen Minuten') + '.</div>' +
        '<div class="ms" style="margin-top:6px;font-size:12px;">Deine Zeit läuft erst ab dem Start – Wartezeit zahlst du nicht. Diese Seite aktualisiert sich von selbst.</div></div>' +
        '<p class="small center" style="margin-top:10px;">Du kannst die Seite schließen. Zum Wiederkommen einfach dein Kennzeichen eingeben.</p>';
    }
    if (j.status === "angemeldet"){ st.step = "schluessel"; return vSchluessel(); }
    if (j.status === "storniert") return plate + '<div class="meter"><div class="ml">Auftrag</div><div class="mt" style="font-size:30px;">Abgebrochen</div><div class="ms">Bei Fragen sprich uns am Zelt an.</div></div><button class="cz-btn cz-btn-secondary" data-act="leave" type="button">Neuen Auftrag starten</button>';
    if (j.status === "laeuft"){
      return plate + '<div class="meter"><div class="ml"><span class="live-dot"></span>Wir pflegen dein Auto</div>' +
        '<div class="mt" id="ccvT">' + clock(Date.now() - j.startedAt) + '</div><div class="mp" id="ccvP">' + euro(c.total) + '</div>' +
        '<div class="ms min-note" id="ccvPN">' + minNote(j) + '</div>' +
        extrasVon(j).map(function(x){ return '<div class="ms">inkl. ' + esc(extraDef(x.id).label) + ' ' + euroS(x.cents) + '</div>'; }).join("") +
        (c.bonus ? '<div class="ms"><b>' + euroS(c.bonus) + ' Treuebonus schon abgezogen – schön, dass du wieder da bist!</b></div>' : '') +
        '<div class="ms">Start ' + hhmm(j.startedAt) + ' · geplant zurück ca. ' + hhmm(j.startedAt + j.estMin*60000) + '</div>' + prefs + (zonen.length > 1 ? '<div class="ms" style="margin-top:6px;font-size:12px;">Wir arbeiten in dieser Reihenfolge, so weit die Zeit reicht.</div>' : '') + '</div>' +
        (st.confirmStop ?
          '<div class="cz-card" style="margin-top:14px;"><b>Wirklich stoppen?</b><p class="small" style="margin-top:4px;">Ab dann wird nichts mehr gemacht und du hast ' + S.graceMin + ' Min Zeit zum Abholen und Bezahlen.</p>' +
          '<div class="cz-btn-row"><button class="cz-btn cz-btn-secondary" data-act="noStop" type="button">Weiter pflegen</button><button class="cz-btn cz-btn-danger" data-act="yesStop" type="button"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Wird gestoppt …' : 'Ja, stoppen') + '</button></div>' + (st.err ? '<div class="err" style="margin-top:8px;">' + esc(st.err) + '</div>' : '') + '</div>'
          : '<button class="stop-btn" data-act="stop" type="button"><i></i>Stopp – ich bin fertig</button>') +
        '<p class="small center" style="margin-top:10px;">Du kannst die Seite schließen. Zum Wiederkommen einfach dein Kennzeichen eingeben.</p>';
    }
    if (j.status === "gestoppt"){
      var over = c.graceLeft < 0;
      return plate + '<div class="meter ' + (over ? "over" : "grace") + '"><div class="ml">' + (over ? "Abholzeit überschritten" : "Bitte zum Auto kommen") + '</div>' +
        '<div class="mt" id="ccvG">' + (over ? "+" + clock(-c.graceLeft) : clock(c.graceLeft)) + '</div>' +
        '<div class="ms" id="ccvGs">' + (over ? "Standgebühr: " + c.blocks + " × " + euroS(S.blockCents) : "Zeit zum Abholen & Bezahlen") + '</div></div>' +
        '<div class="cz-card" style="margin-top:12px;"><div class="rows">' +
          '<div class="row"><span>Pflege (' + c.min + ' Min)</span><span class="cz-mono">' + euro(c.work) + '</span></div>' +
          extrasVon(j).map(function(x){ return '<div class="row"><span>' + esc(extraDef(x.id).label) + '</span><span class="cz-mono">' + euro(x.cents) + '</span></div>'; }).join("") +
          '<div class="row"><span>Standgebühr</span><span class="cz-mono" id="ccvFee">' + euro(c.fee) + '</span></div>' +
          (c.bonus ? '<div class="row"><span>Treuebonus</span><span class="cz-mono">−' + euro(c.bonus) + '</span></div>' : '') +
          (c.deposit ? '<div class="row"><span>Reservierung (bereits bezahlt)</span><span class="cz-mono">−' + euro(c.deposit) + '</span></div>' : '') +
          '<div class="row total"><span>Zu zahlen</span><span class="cz-mono" id="ccvTot">' + euro(c.total) + '</span></div></div></div>' +
        (PAY.ready && c.total > 0
          ? '<button class="cz-btn cz-btn-primary" data-act="payNow" type="button" style="margin-top:14px;"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Bezahlseite wird geöffnet …' : 'Jetzt bezahlen · ' + euro(c.total)) + '</button>' +
            '<p class="small center" style="margin-top:8px;">Apple Pay, Google Pay oder Karte – sicher über Mollie. Danach bekommst du deinen Schlüssel am Zelt.</p>'
          : '') +
        (st.err ? '<div class="err" style="margin-top:8px;">' + esc(st.err) + '</div>' : '') +
        '<p class="small center" style="margin-top:10px;">Am Auto wird nichts mehr gemacht. Bezahlung nur bargeldlos' + (PAY.ready ? ' – hier oder am Zelt mit Karte.' : ' mit Karte am Zelt.') + '</p>';
    }
    return plate + '<div class="meter"><div class="ml">Danke!</div><div class="mt" style="font-size:34px;">Bezahlt</div><div class="mp">' + euro(c.total) + '</div><div class="ms">Gute Fahrt – bis zum nächsten Einkauf!</div></div>' +
      belegHtml(j, c) +
      (!c.bonus && treueAktiv(S) ? '<div class="start-preis" style="margin-top:12px;"><b>Bis bald? ' + euroS(S.treueCents) + ' Treuebonus!</b> Komm innerhalb von ' + S.treueTage + ' Tagen an einem anderen Samstag wieder, dann ziehen wir ' + euroS(S.treueCents) + ' ab. Gleiches Kennzeichen, gleiche Handynummer.</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="leave" type="button">Neue Pflege starten</button>' +
      '<p class="small center" style="margin-top:8px;">Du kannst direkt den nächsten Termin machen – auch für ein anderes Auto.</p>';
  }

  function render(){
    var v = { welcome: vWelcome, zeit: vZeit, belegt: vBelegt, daten: vDaten, auto: vAuto, schluessel: vSchluessel, find: vFind, status: vStatus, res: vRes, resok: vResOk }[st.step]();
    var y = st._keepScroll ? window.scrollY : null;
    document.documentElement.classList.toggle('sc-full', st.step === 'auto' && has3d());
    root.innerHTML = (DEMO ? '<div class="demo-bar">Demo-Modus – Daten nur in diesem Browser</div>' : '') + '<div class="cz-wrap">' + header() + v + '</div>';
    bind();
    if (st.step === "auto") st.carDone = true;
    if (y !== null) window.scrollTo(0, y);
    st._keepScroll = false;
  }
  function go(step){ st.err = ""; st.step = step; render(); try { root.scrollIntoView({ block: "start" }); } catch(e){} }

  function bind(){
    on('[data-act="acc1"]', "click", function(){ st.acc1 = !st.acc1; st._keepScroll = true; render(); });
    on('[data-act="acc2"]', "click", function(){ st.acc2 = !st.acc2; st._keepScroll = true; render(); });
    on('[data-act="val"]', "click", function(){ st.val = !st.val; st._keepScroll = true; render(); });
    on('[data-act="key"]', "click", function(){ st.key = !st.key; st._keepScroll = true; render(); });
    on('[data-act="find"]', "click", function(){ go("find"); });
    on('[data-act="toRes"]', "click", function(){ saveInputs(); go("res"); });
    on('[data-act="payNow"]', "click", function(){ if (st.job) payOnline({ type: "job", id: st.jobId || st.job.id, pin: st.job.pin }); });
    on('[data-act="saveBeleg"]', "click", saveBeleg);
    on('[data-act="queueOk"]', "click", function(){ st.queueOk = true; go("daten"); });
    on('[data-act="showRes"]', "click", function(){ go("resok"); });
    on("[data-rday]", "click", function(e, el){ saveInputs(); st.rDay = el.getAttribute("data-rday"); st.rTime = 0; watchDay(st.rDay); st._keepScroll = true; render(); });
    on("[data-rest]", "click", function(e, el){ saveInputs(); st.est = +el.getAttribute("data-rest"); st._keepScroll = true; render(); });
    on("[data-rtime]", "click", function(e, el){ saveInputs(); st.rTime = +el.getAttribute("data-rtime"); st._keepScroll = true; render(); });
    on('[data-act="rAcc1"]', "click", function(e){ if (e.target.tagName === "A") return; saveInputs(); st.rAcc1 = !st.rAcc1; st._keepScroll = true; render(); });
    on('[data-act="rAcc2"]', "click", function(e){ if (e.target.tagName === "A") return; saveInputs(); st.rAcc2 = !st.rAcc2; st._keepScroll = true; render(); });
    on('[data-act="payRes"]', "click", payRes);
    ["#ccvRName","#ccvPlate","#ccvPhone"].forEach(function(sel){ var el = $(sel); if (el && st.step === "res") el.addEventListener("input", function(){ saveInputs(); var b = $('[data-act="payRes"]');
      if (b) b.disabled = !(st.rTime && normPlate(st.plate).length >= 4 && digits(st.phone).length >= 7 && st.rName.length > 1 && st.rAcc1 && st.rAcc2); }); });
    on('[data-act="home"]', "click", function(){ st.queueOk = false; go("welcome"); });
    on('[data-act="back"]', "click", function(){ var i = STEPS.indexOf(st.step); saveInputs(); go(STEPS[Math.max(0, i - 1)]); });
    on('[data-act="next"]', "click", next);
    on("[data-ba]", "click", function(e, el){ st.ba = el.getAttribute("data-ba"); st._keepScroll = true; render(); });
    on("[data-min]", "click", function(e, el){ st.est = +el.getAttribute("data-min"); st._keepScroll = true; render(); });
    var r = $("#ccvRange");
    if (r) r.addEventListener("input", function(){
      st.est = +r.value; $("#ccvEstMin").textContent = st.est;
      $("#ccvEstPrice").textContent = euro(estPreis());
      $("#ccvBack").textContent = hhmm(Date.now() + st.est * 60000) + " Uhr";
      var tr = $("#ccvTier"); if (tr) tr.innerHTML = tierHtml(st.est);
      var exb = $("#ccvEx"); if (exb){ exb.innerHTML = extrasHtml(); bindExtras(); }
      var bel = $("#ccvBel"); if (bel) bel.innerHTML = belegungCard(true);
      Array.prototype.forEach.call(root.querySelectorAll("[data-min]"), function(c){ c.setAttribute("aria-pressed", +c.getAttribute("data-min") === st.est); });
    });
    bindExtras();
    if (st.step === "daten") preload3d();
    if (st.step === "auto") bind3d();
    on("[data-zone]", "click", function(e, el){
      saveInputs(); st.introDone = true; st.view3d = "inside";
      var z = el.getAttribute("data-zone"), i = st.prefs.indexOf(z);
      if (i >= 0) st.prefs.splice(i, 1); else st.prefs.push(z);
      st._keepScroll = true; render();
    });
    on('[data-act="handover"]', "click", handover);
    on('[data-act="cancelJob"]', "click", function(){ if (st.busy) return; if (!st.jobId){ lsSet(MY, null); return reset(); }
      st.busy = true; st.err = ""; render();
      store.cancel(st.jobId).then(function(){ st.busy = false; lsSet(MY, null); reset(); }, function(){ st.busy = false; st.err = "Das Abbrechen ist nicht angekommen. Bitte prüf dein Netz und versuch es nochmal."; render(); }); });
    on('[data-act="doFind"]', "click", doFind);
    on('[data-act="stop"]', "click", function(){ st.confirmStop = true; render(); });
    on('[data-act="noStop"]', "click", function(){ st.confirmStop = false; render(); });
    on('[data-act="yesStop"]', "click", function(){ if (st.busy) return; st.busy = true; st.err = ""; render();
      store.stop(st.jobId).then(function(){ st.busy = false; st.confirmStop = false; render(); }, function(){ st.busy = false; st.err = "Der Stopp ist nicht angekommen. Bitte prüf dein Netz und tippe nochmal, oder sag uns am Zelt Bescheid."; render(); }); });
    on('[data-act="leave"]', "click", function(){ lsSet(MY, null); reset(); });
  }
  function saveInputs(){
    var p = $("#ccvPlate"), t = $("#ccvPhone"), n = $("#ccvNote"), rn = $("#ccvRName");
    if (rn) st.rName = rn.value.trim();
    if (p) st.plate = p.value.trim(); if (t) st.phone = t.value.trim(); if (n) st.note = n.value.trim();
  }
  function next(){
    saveInputs();
    if (st.step === "welcome") return go("zeit");
    if (st.step === "zeit"){ if (!st.queueOk && busyInfo().busy) return go("belegt"); return go("daten"); }
    if (st.step === "daten"){
      if (normPlate(st.plate).length < 4){ st.err = "Bitte gib ein gültiges Kennzeichen ein."; return render(); }
      if (digits(st.phone).length < 7){ st.err = "Bitte gib eine gültige Handynummer ein."; return render(); }
      return go("auto");
    }
    if (st.step === "auto") return go("schluessel");
  }
  function handover(){
    if (st.busy) return;
    st.busy = true; st.err = ""; render();
    var pin = pinOf(st.phone), now = Date.now();
    var job = {
      plate: st.plate.toUpperCase().replace(/\s+/g, " "), plateKey: normPlate(st.plate), phone: st.phone, pin: pin,
      estMin: st.est, prefs: st.prefs.concat(exGewaehlt().map(function(id){ return "x:" + id + ":" + extraPreis(id, S); })), note: st.note.slice(0, 300),
      status: "angemeldet", createdAt: now, keyCustomerAt: now, consentAt: now,
      startedAt: null, stoppedAt: null, paidAt: null, dayKey: dayKey(now)
    };
    store.create(job, lookupKey(st.plate)).then(function(id){
      st.busy = false; lsSet(MY, { id: id, until: now + 12*3600000 }); watch(id);
    }).catch(function(e){
      st.busy = false;
      st.err = e.message === "exists" ? "Für dieses Kennzeichen läuft heute schon ein Auftrag. Bitte sprich uns am Zelt an." : "Das hat nicht geklappt, wahrscheinlich ist das Netz gerade schwach. Tippe bitte nochmal auf „Übergabe bestätigen“.";
      render();
    });
  }
  function payRes(){
    saveInputs();
    if (st.busy) return;
    var dur = resDur(S, st.est);
    if (!st.rTime || freeStarts(st.rDay).indexOf(st.rTime) < 0){ st.err = "Diese Uhrzeit ist gerade nicht mehr frei. Bitte wähle eine andere."; return render(); }
    st.busy = true; st.err = ""; render();
    var now = Date.now();
    var r = { day: st.rDay, from: st.rTime, to: st.rTime + dur, estMin: st.est, name: st.rName.slice(0, 80),
      plate: st.plate.toUpperCase().replace(/\s+/g, " "), plateKey: normPlate(st.plate), phone: st.phone.slice(0, 29),
      resCents: S.resCents, paid: false, status: "offen", createdAt: now, consentAt: now };
    store.createRes(r).then(function(id){
      lsSet(MYRES, { id: id, until: st.rTime + 24 * 3600000 });
      return payOnline({ type: "res", id: id });
    }).catch(function(){ st.busy = false; st.err = "Reservierung konnte nicht angelegt werden. Bitte nochmal versuchen."; render(); });
  }

  function doFind(){
    var p = $("#ccvFPlate").value, f = $("#ccvFCode"), code = f ? digits(f.value) : "";
    if (normPlate(p) !== normPlate(st.plate)) { st.altCode = false; code = ""; }   // anderes Kennzeichen: neu prüfen
    st.plate = p; st.err = "";
    if (normPlate(p).length < 4){ st.err = "Bitte gib dein Kennzeichen ein."; return render(); }
    if (Date.now() < (st.sperre || 0)){ st.err = "Zu viele Versuche. Bitte warte ein paar Minuten oder ruf uns an."; return render(); }
    store.find(lookupKey(p)).then(function(l){
      if (!l){ st.altCode = false; st.err = "Kein Auftrag gefunden. Stimmt das Kennzeichen?"; return render(); }
      if (l.createdAt > Date.now() - 86400000){ st.altCode = false; lsSet(MY, { id: l.id, until: Date.now() + 12*3600000 }); st.step = "status"; return watch(l.id); }
      if (!st.altCode || code.length !== 4){ if (st.altCode) st.err = "Bitte gib die letzten 4 Ziffern deiner Handynummer ein."; st.altCode = true; return render(); }
      return store.auftrag(l.id).then(function(j){
        if (!j || j.status !== "bezahlt" || String(j.pin) !== code){
          st.fehl = (st.fehl || 0) + 1; if (st.fehl >= 5){ st.fehl = 0; st.sperre = Date.now() + 5 * 60000; }
          st.err = "Dazu haben wir keinen Beleg gefunden. Prüf Kennzeichen und die 4 Ziffern."; return render();
        }
        st.altCode = false; st.fehl = 0; st.step = "status"; watch(l.id);
      });
    }).catch(function(){ st.err = "Verbindung fehlgeschlagen."; render(); });
  }
  function reset(){
    if (unsubJob) unsubJob(); unsubJob = null;
    st = Object.assign(st, { step: "welcome", queueOk: false, plate: "", phone: "", prefs: [], ex: [], note: "", acc1: false, acc2: false, val: false, key: false, err: "", jobId: null, job: null, confirmStop: false });
    render();
  }

  setInterval(function(){
    var j = st.job; if (st.step !== "status" || !j) return;
    var c = calc(j, S);
    if (j.status === "laeuft"){ var t = $("#ccvT"), p = $("#ccvP"), pn = $("#ccvPN"); if (t) t.textContent = clock(Date.now() - j.startedAt); if (p) p.textContent = euro(c.total); if (pn) pn.innerHTML = minNote(j); }
    if (j.status === "gestoppt"){
      var g = $("#ccvG"), m = root.querySelector(".meter");
      var wasOver = m && m.classList.contains("over");
      if ((c.graceLeft < 0) !== wasOver) return render();
      if (g) g.textContent = c.graceLeft < 0 ? "+" + clock(-c.graceLeft) : clock(c.graceLeft);
      var gs = $("#ccvGs"); if (gs && c.graceLeft < 0) gs.textContent = "Standgebühr: " + c.blocks + " × " + euroS(S.blockCents);
      var f = $("#ccvFee"), tt = $("#ccvTot"); if (f) f.textContent = euro(c.fee); if (tt) tt.textContent = euro(c.total);
    }
  }, 1000);

  render();
}

/* =========================================================
   TEAM-KASSE (für dich)
   ========================================================= */
function Team(){
  var resv = [], jobs = [], user = null, err = "", unsub = null, settingsOpen = false, undoFor = null, stornoFor = null, stornoBusy = false, stornoErr = "", stornoInfo = "", extraLaeuft = {}, kosten = null, kostenErr = false;

  store.settings(function(s){ S = s; if (user) render(); });
  store.onAuth(function(u){
    user = u && (DEMO || (u.email || "").toLowerCase() === CFG.adminEmail.toLowerCase()) ? u : null;
    if (u && !user){ err = "Dieses Konto hat keinen Zugriff."; store.logout(); }
    if (unsub){ unsub(); unsub = null; }
    if (user){
      unsub = store.all(function(list){ jobs = list; publish(false); autoStart(); treuePruefen(); extrasPruefen(); render(); }, function(e){ err = "Fehler: " + e.message; render(); });
      store.resList(function(list){ resv = list; publish(false); render(); });
      store.cleanup(); ladeKosten(); ladeLetzte();
    }
    render();
  });

  var letzte = null, treueLaeuft = {};
  function ladeLetzte(){ if (user) store.letzte(Math.max(S.treueTage || 30, 60)).then(function(l){ letzte = l; treuePruefen(); if (!settingsOpen) render(); }).catch(function(){}); }
  setInterval(ladeLetzte, 30 * 60000);
  function treuePruefen(){
    if (!user || !letzte) return;
    var da = {}; jobs.forEach(function(x){ da[x.id] = 1; });
    var alle = jobs.concat(letzte.filter(function(x){ return !da[x.id]; }));
    jobs.forEach(function(j){
      if (["angemeldet","laeuft","gestoppt"].indexOf(j.status) < 0 || j.bonusCents || treueLaeuft[j.id]) return;
      var b = treueBonus(j, alle, S); if (!b) return;
      treueLaeuft[j.id] = 1; j.bonusCents = b;
      store.update(j.id, { bonusCents: b }).catch(function(){ delete treueLaeuft[j.id]; j.bonusCents = 0; });
    });
  }
  /* Vom Kunden gewählte Extras übernehmen. Gilt der Preis, den er gesehen hat – liegt der weit unter dem aktuellen, gilt der aktuelle. */
  function extrasFest(j){ return extrasVon(j).map(function(x){ var p = extraPreis(x.id, S); return { id: x.id, cents: p && x.cents < p * .7 ? p : x.cents }; }); }
  function exSumme(l){ return l.reduce(function(s, x){ return s + x.cents; }, 0); }
  function extrasPruefen(){
    if (!user) return;
    jobs.forEach(function(j){
      if (["angemeldet","laeuft","gestoppt"].indexOf(j.status) < 0 || j.extras || extraLaeuft[j.id] || !extrasVon(j).length) return;
      var l = extrasFest(j); extraLaeuft[j.id] = 1;
      store.update(j.id, { extras: l, extraCents: exSumme(l) }).catch(function(){ delete extraLaeuft[j.id]; });
    });
  }
  function extraZeilen(j){   // mit Knopf zum Entfernen, solange nicht bezahlt
    var l = extrasVon(j); if (!l.length) return "";
    return '<div class="ex-list">' + l.map(function(x){ return '<div class="ex-row"><span><b>Extra: ' + esc(extraDef(x.id).label) + '</b> · ' + euroS(x.cents) + '</span><button class="chip-btn" data-exweg="' + j.id + '" data-exid="' + x.id + '" type="button">Entfernen</button></div>'; }).join("") + '</div>';
  }
  function ladeKosten(){
    store.kosten().then(function(k){ kosten = k; kostenErr = !k; }, function(){ kostenErr = true; }).then(function(){ autoPreis(); if (!settingsOpen) render(); });
  }
  function autoPreis(){ if (user && (kosten || kostenErr)) store.autoPreis(kosten).catch(function(){}); }
  function schnittMin(){ var n = 0, m = 0, da = {}; jobs.concat(letzte || []).forEach(function(j){ if (j.status === "bezahlt" && j.workMin && !da[j.id]){ da[j.id] = 1; n++; m += j.workMin; } }); return n >= 3 ? m / n : 25; }
  function vGewinn(paid){
    if (!kosten) return kostenErr ? '<div class="cz-card" style="margin-top:10px;"><b>Gewinn</b><p class="small" style="margin-top:4px;">Deine Kosten konnten nicht geladen werden. Trag sie unter ⚙︎ ein oder lade die Seite neu.</p></div>' : '';
    var m = schnittMin(), g = tagStand(paid, S, kosten), brauch = autosBisGewinn(kosten, S, m), tk = tagesKosten(kosten);
    var kopf = paid.length ? '<b style="color:' + (g.gewinn >= 0 ? '#2f7a45' : 'var(--danger)') + '">' + (g.gewinn >= 0 ? 'Gewinn heute: ' : 'Noch bis zum Gewinn: ') + euro(Math.abs(g.gewinn)) + '</b>' : '<b>Gewinn ab ' + brauch + ' Autos am Tag</b>';
    return '<div class="cz-card" style="margin-top:10px;">' + kopf + '<p class="small" style="margin-top:4px;">' +
      (paid.length ? 'Umsatz ' + euro(g.umsatz) + ', Kosten ' + euro(g.kosten) + '. Bei ' + euro(S.rateCents) + '/Min lohnt sich der Tag ab etwa ' + brauch + ' Autos.' :
        'Bei ' + euro(S.rateCents) + '/Min und rund ' + Math.round(m) + ' Min je Auto. Feste Kosten pro Tag: ' + euro(tk) + '.') + ' ' + (eigenLohn(kosten) ? 'Dein Lohn von ' + euro(eigenLohn(kosten)) + ' ist schon abgezogen. Ohne ihn sind die Ausgaben ab ' + autosBisGewinn(Object.assign({}, kosten, { eigenStd: 0 }), S, m) + ' Autos gedeckt. ' : 'Dein eigener Lohn ist nicht eingerechnet. ') + 'Vor Steuern.</p></div>';
  }
  setInterval(autoPreis, 5 * 60000);
  var belTag = "";
  function bezahltProTag(){
    var da = {}, t = {}; jobs.forEach(function(x){ da[x.id] = 1; });
    jobs.concat((letzte || []).filter(function(x){ return !da[x.id]; })).forEach(function(j){ if (j.status === "bezahlt" && j.paidAt){ var k = dayKey(j.paidAt); (t[k] = t[k] || []).push(j); } });
    Object.keys(t).forEach(function(k){ t[k].sort(function(a,b){ return a.paidAt - b.paidAt; }); });
    return t;
  }
  function vLexware(){
    var t = bezahltProTag(), tage = Object.keys(t).sort().reverse();
    if (!tage.length) return '<div class="label">Belege für Lexware</div><div class="empty">Noch keine bezahlten Aufträge.</div>';
    if (!t[belTag]) belTag = tage[0];
    var l = t[belTag], sum = l.reduce(function(s,j){ return s + (j.paidCents || 0); }, 0);
    return '<div class="label">Belege für Lexware</div><div class="cz-card">' +
      '<label class="small" for="ccvBelTag" style="font-weight:700;">Tag</label><select id="ccvBelTag" style="width:100%;height:50px;font-size:16px;border-radius:13px;padding:0 12px;margin:4px 0 0;border:1.5px solid var(--line);background:#fff;">' +
        tage.map(function(k){ return '<option value="' + k + '"' + (k === belTag ? ' selected' : '') + '>' + dayLabel(k) + ' · ' + t[k].length + (t[k].length === 1 ? ' Auto' : ' Autos') + '</option>'; }).join("") + '</select>' +
      '<button class="cz-btn cz-btn-primary" data-act="tagesbeleg" type="button">Tagesbeleg · ' + euro(sum) + '</button>' +
      '<p class="small" style="margin-top:8px;">Am Handy im Teilen-Menü „Lexware“ wählen. Buche entweder den Tagesbeleg oder die Einzelbelege, nicht beides.</p>' +
      '<details style="margin-top:8px;"><summary style="cursor:pointer;font-weight:700;padding:8px 0;">Einzelbelege</summary>' + l.map(function(j){
        return '<div class="hist" style="margin-top:6px;"><span class="pl">' + esc(j.plate) + '</span><span class="amt">' + euro(j.paidCents || 0) + '</span><button class="chip-btn" data-beleg="' + j.id + '" type="button" style="min-height:40px;">Beleg</button></div>'; }).join("") + '</details></div>';
  }
  function vAuto(){
    if (S.autoAn === false) return '<p class="small" style="margin:10px 2px 0;">Preis-Automatik ist aus. Aktuell ' + euro(S.rateCents) + '/Min.</p>';
    return '<div class="cz-card" style="margin-top:10px;"><b>Preis-Automatik: ' + euro(S.rateCents) + '/Min</b><p class="small" style="margin-top:4px;">' +
      'Ab ' + S.autoAb + ' bezahlten Autos am Tag ' + euro(S.autoPlus) + ' rauf, unter ' + S.autoUnter + ' Autos ' + euro(S.autoPlus) + ' runter. Dazwischen nimmt sie den Preis, der mehr Gewinn gebracht hat. Immer nach Ladenschluss, zwischen ' + euro(S.autoMin) + ' und ' + euro(S.autoMax) + '.' +
      (EXTRAS_AN ? '<br>Extras: ' + (EXTRAS.filter(function(x){ return extraPreis(x.id, S); }).map(function(x){ return x.label + ' ' + euroS(extraPreis(x.id, S)); }).join(', ') || 'alle aus') + '.' : '') +
      (S.autoInfo ? '<br>Zuletzt: ' + esc(S.autoInfo) : '') + '</p></div>';
  }

  var lastPub = 0, lastSig = "";
  function publish(force){ // anonyme Belegung für die Kunden-App veröffentlichen (ohne Kennzeichen)
    if (!user) return;
    var now = Date.now(), pl = plan(jobs, S, now, resv);
    var cap = pl.plaetze, frei = pl.free.slice();
    pl.bars.forEach(function(b){ if (b.k !== "res") frei[b.p] = Math.max(frei[b.p], b.to); });
    var bars = pl.bars.map(function(b){ return { p: b.p, from: b.from, to: b.to, k: b.k }; });
    var sig = JSON.stringify([bars.map(function(b){ return [b.p, Math.round(b.from/60000), Math.round(b.to/60000), b.k]; }), cap]);
    if (!force && sig === lastSig && now - lastPub < 2 * 60000) return;
    lastSig = sig; lastPub = now;
    store.setBelegung({ updatedAt: now, next: pl.next, plaetze: cap, frei: frei, bars: bars }).catch(function(){});
  }
  setInterval(function(){ publish(false); }, 60000);

  function vBelegung(){
    var now = Date.now(), pl = plan(jobs, S, now, resv), labels = {};
    jobs.forEach(function(j){ labels[j.id] = j.plate; }); resv.forEach(function(r){ labels["res:" + r.id] = r.plate; });
    var next = Math.max(pl.next, now);
    var head = next <= now + 2 * 60000 ? '<b class="free">Jetzt frei</b>' : 'Nächster freier Platz ca. <b>' + hhmm(next) + ' Uhr</b> (in ' + Math.round((next - now) / 60000) + ' Min.)';
    return '<div class="label">Heute im Zelt</div><div class="cz-card belegung"><p class="bel-head">' + head + ' · ' + pl.plaetze + (pl.plaetze > 1 ? ' Plätze' : ' Platz') + '</p>' +
      timeline(pl, S, now, { labels: labels, legend: '<span><i class="lg laeuft"></i>läuft</span><span><i class="lg gestoppt"></i>gestoppt</span><span><i class="lg wartet"></i>wartet</span><span><i class="lg res"></i>reserviert</span>' }) +
      '<p class="small" style="margin-top:6px;">Geschätzt aus der Einkaufszeit der Kunden + ' + Math.min(S.graceMin, 10) + ' Min. Abholung + ' + S.pufferMin + ' Min. Puffer. Kunden sehen das anonym.</p></div>';
  }

  function vLogin(){
    return '<div class="top"><div class="cz-logo"><img src="/favicon-192.png?v=2" alt="" width="40" height="40"></div><div class="top-t"><b>CCV Shop &amp; Clean</b><span>Team-Login</span></div></div>' +
      '<div class="cz-card"><div class="field" style="margin-top:0"><label for="ccvMail">E-Mail</label><input id="ccvMail" type="email" autocomplete="username" value="' + esc(CFG.adminEmail) + '"></div>' +
      '<div class="field"><label for="ccvPw">Passwort</label><input id="ccvPw" type="password" autocomplete="current-password"></div>' +
      (err ? '<div class="err">' + esc(err) + '</div>' : '') +
      '<button class="cz-btn cz-btn-primary" data-act="login" type="button">Einloggen</button></div>';
  }

  function prefsTags(j){
    var t = zonenVon(j).map(function(p,i){ return '<span class="tag">' + (i+1) + '. ' + esc(zoneLabel(p)) + '</span>'; }).join("");
    if (!t) t = '<span class="tag n">keine Vorgabe</span>';
    if (j.bonusCents) t = '<span class="tag" style="background:#dff0e3;color:#1f5a33">Stammkunde: −' + euroS(j.bonusCents) + '</span>' + t;
    if (j.note) t += '<span class="tag n">„' + esc(j.note) + '“</span>';
    return '<div class="tags">' + t + '</div>' + extraZeilen(j);
  }
  function tel(j){ return j.phone ? '<a href="tel:' + esc(digits(j.phone).replace(/^00/, "+")) + '">' + esc(j.phone) + '</a>' : "–"; }

  /* Nur so viele Autos gleichzeitig wie Plätze – gestoppte Autos stehen noch bis zur Abholung im Zelt */
  function occupied(){ return jobs.filter(function(j){ return j.status === "laeuft" || j.status === "gestoppt"; }).length; }
  function placeFree(){ return occupied() < Math.max(1, Math.round(S.plaetze || 1)); }
  function queueStart(id){ var b = plan(jobs, S, Date.now(), resv).bars.find(function(x){ return x.id === id; }); return b ? b.from : 0; }
  function startJob(j, n){
    var r = matchRes(j), p = { status: "laeuft", startedAt: n, keyStaffAt: j.keyStaffAt || n };
    if (r){ p.depositCents = r.resCents || S.resCents; p.resId = r.id; store.updateRes(r.id, { status: "erschienen", jobId: j.id }, { aus: true }); }
    if (!j.extras && extrasVon(j).length){ p.extras = extrasFest(j); p.extraCents = exSumme(p.extras); }
    return store.update(j.id, p);
  }
  /* Wartet ein Auto mit abgegebenem Schlüssel und der Platz wird frei, startet seine Zeit automatisch */
  var autoBusy = false;
  function autoStart(){
    if (!user || autoBusy || !placeFree()) return;
    var next = jobs.filter(function(j){ return j.status === "angemeldet" && j.keyStaffAt; }).sort(function(a,b){ return a.keyStaffAt - b.keyStaffAt; })[0];
    if (!next) return;
    autoBusy = true;
    startJob(next, Date.now()).then(function(){ autoBusy = false; }, function(){ autoBusy = false; });
  }
  setInterval(autoStart, 20000);

  function matchRes(j){ var t = dayKey(); return resv.find(function(r){ return r.status === "offen" && r.paid && r.day === t && r.plateKey === j.plateKey; }); }
  function cardWaiting(j){
    return '<div class="job"><div class="job-h"><div class="pl">' + esc(j.plate) + '</div><div class="fig"><span>Code</span><b style="color:var(--ink)">' + esc(j.pin) + '</b></div></div>' +
      '<div class="meta">angemeldet ' + hhmm(j.createdAt) + ' · ca. ' + j.estMin + ' Min einkaufen · ' + tel(j) + '</div>' + prefsTags(j) +
      (matchRes(j) ? '<p class="small" style="margin-top:6px;color:#2f7a45;font-weight:700;">✓ Hat für ' + hhmm(matchRes(j).from) + ' Uhr reserviert – ' + euro(matchRes(j).resCents || S.resCents) + ' werden verrechnet.</p>' : '') +
      (j.keyStaffAt
        ? '<p class="small" style="margin-top:6px;color:#2f7a45;font-weight:700;">🔑 Schlüssel ist da (' + hhmm(j.keyStaffAt) + ') – startet automatisch, sobald der Platz frei ist' + (queueStart(j.id) ? ', ca. ' + hhmm(queueStart(j.id)) + ' Uhr' : '') + '.</p>' +
          '<button class="cz-btn cz-btn-secondary" data-start="' + j.id + '" data-force="1" type="button">Trotzdem jetzt starten</button>'
        : (placeFree()
          ? '<button class="cz-btn cz-btn-primary" data-start="' + j.id + '" type="button">Schlüssel erhalten – Zeit starten</button>'
          : '<p class="small" style="margin-top:6px;">⏳ Platz ist belegt. Schlüssel erst annehmen, wenn dieses Auto im Zelt steht' + (queueStart(j.id) ? ' (frei ca. ' + hhmm(queueStart(j.id)) + ' Uhr)' : '') + '.</p>' +
            '<button class="cz-btn cz-btn-secondary" data-start="' + j.id + '" data-force="1" type="button">Auto steht im Zelt – Schlüssel erhalten, Zeit starten</button>')) +
      '<button class="cz-btn-link" data-reject="' + j.id + '" type="button" style="color:var(--danger);padding-top:8px;">Ablehnen</button></div>';
  }
  function cardRunning(j){
    var c = calc(j, S), back = j.startedAt + j.estMin * 60000, late = Date.now() > back;
    return '<div class="job' + (late ? " warn-b" : "") + '"><div class="job-h"><div class="pl">' + esc(j.plate) + '</div><div class="fig"><span data-t="' + j.id + '">' + clock(Date.now() - j.startedAt) + '</span><b data-p="' + j.id + '">' + euro(c.total) + '</b></div></div>' +
      '<div class="meta">Start ' + hhmm(j.startedAt) + ' · zurück ca. ' + hhmm(back) + (late ? ' (überfällig)' : '') + ' · Code ' + esc(j.pin) + ' · ' + tel(j) + '</div>' + prefsTags(j) +
      '<button class="cz-btn cz-btn-secondary" data-stop="' + j.id + '" type="button">Kunde ist da – Stopp setzen</button></div>';
  }
  function cardStopped(j){
    var c = calc(j, S), over = c.graceLeft < 0;
    return '<div class="job' + (over ? " over-b" : " warn-b") + '"><div class="job-h"><div class="pl">' + esc(j.plate) + '</div><div class="fig"><span data-g="' + j.id + '">' + (over ? "+" + clock(-c.graceLeft) + " drüber" : clock(c.graceLeft) + " frei") + '</span><b data-tot="' + j.id + '">' + euro(c.total) + '</b></div></div>' +
      '<div class="meta">Pflege ' + c.min + ' Min = ' + euro(c.work) + ' · Standgebühr <span data-fee="' + j.id + '">' + euro(c.fee) + '</span>' + (c.bonus ? ' · Treuebonus −' + euro(c.bonus) : '') + (c.deposit ? ' · Reservierung −' + euro(c.deposit) : '') + ' · Code ' + esc(j.pin) + ' · ' + tel(j) + '</div>' + extraZeilen(j) +
      '<p class="small" style="margin-top:6px;">Nicht mehr am Auto arbeiten. Schlüssel nur gegen Code ' + esc(j.pin) + '.</p>' +
      '<p class="small" style="margin-top:6px;">Der Kunde kann in seiner App online bezahlen – dann springt der Auftrag von selbst auf „bezahlt“.</p>' +
      '<button class="cz-btn cz-btn-primary" data-pay="' + j.id + '" data-via="karte" type="button">Vor Ort mit Karte bezahlt (Mollie Tap)</button></div>';
  }

  function cardRes(r){
    var now = Date.now(), bis = r.from + (S.kulanzMin || 15) * 60000, over = r.status === "offen" && now > bis, stale = !r.paid && r.createdAt < now - 30 * 60000;
    return '<div class="job' + (over ? " over-b" : (r.paid ? "" : " warn-b")) + '"><div class="job-h"><div class="pl">' + esc(r.plate) + '</div><div class="fig"><span>' + (r.day === dayKey(now) ? "heute" : dayLabel(r.day)) + '</span><b style="color:var(--ink)">' + hhmm(r.from) + '</b></div></div>' +
      '<div class="meta">' + esc(r.name || "") + ' · ' + tel(r) + ' · ca. ' + (r.estMin || 30) + ' Min · ' + (r.paid ? '<b style="color:#2f7a45">' + euro(r.resCents || S.resCents) + ' bezahlt</b>' : '<b style="color:var(--money)">Zahlung offen' + (stale ? ' (vermutlich abgebrochen)' : '') + '</b>') +
      (over ? ' · <b style="color:var(--danger)">nicht erschienen</b>' : '') + '</div>' +
      (stornoFor === r.id ? stornoFrage(r, now) : '<div class="cz-btn-row">' + (r.paid ? '' : '<button class="cz-btn cz-btn-primary" data-respaid="' + r.id + '" type="button">Als bezahlt markieren ✓</button>') +
      '<button class="cz-btn cz-btn-secondary" data-resend="' + r.id + '" data-to="' + (over ? "verfallen" : "storniert") + '" type="button">' + (over ? "Verfallen" : (r.paid ? "Stornieren" : "Löschen")) + '</button></div>') + '</div>';
  }
  /* Stornieren einer bezahlten Reservierung: erst fragen, ob das Geld zurückgeht */
  function stornoFrage(r, now){
    var geld = euroS(r.resCents || S.resCents), frueh = r.from - now >= 12 * 3600000, auto = r.paidVia === "mollie" && r.molliePayment;
    return '<div class="cz-card" style="margin-top:10px;"><b>' + (auto ? geld + ' zurückerstatten?' : 'Reservierung stornieren?') + '</b>' +
      '<p class="small" style="margin-top:4px;">' + (frueh ? 'Mehr als 12 Stunden vorher: Dem Kunden stehen die ' + geld + ' zu.' : 'Weniger als 12 Stunden vorher: Du musst die ' + geld + ' nicht erstatten.') +
        (auto ? '' : ' Diese Zahlung lief nicht automatisch über Mollie – eine Erstattung musst du selbst machen.') + '</p>' +
      (stornoErr ? '<div class="err" style="margin-top:8px;">' + esc(stornoErr) + '</div>' : '') +
      (auto ? '<button class="cz-btn cz-btn-primary" data-storno="geld" type="button" style="margin-top:10px;"' + (stornoBusy ? ' disabled' : '') + '>' + (stornoBusy ? 'Wird erstattet …' : 'Ja, stornieren und ' + geld + ' erstatten') + '</button>' : '') +
      '<div class="cz-btn-row"><button class="cz-btn cz-btn-secondary" data-storno="ohne" type="button"' + (stornoBusy ? ' disabled' : '') + '>' + (auto ? 'Ohne Erstattung' : 'Ja, stornieren') + '</button>' +
      '<button class="cz-btn cz-btn-secondary" data-storno="nein" type="button"' + (stornoBusy ? ' disabled' : '') + '>Zurück</button></div></div>';
  }
  function storno(art){
    var r = resv.find(function(x){ return x.id === stornoFor; });
    if (stornoBusy) return;
    if (art === "nein" || !r){ stornoFor = null; stornoErr = ""; return render(); }
    var zu = function(p){ return store.updateRes(r.id, Object.assign({ status: "storniert", closedAt: Date.now() }, p || {}), { aus: true }); };
    stornoBusy = true; stornoErr = ""; render();
    (art === "geld" ? store.erstatten(r.id).then(function(d){
      return zu({ refundCents: d.cents, refundAt: Date.now() }).then(function(){ return r.plate + ": storniert, " + euro(d.cents) + (d.schon ? " waren schon erstattet." : " gehen über Mollie zurück."); });
    }) : zu().then(function(){ return r.plate + ": storniert ohne Erstattung."; }))
      .then(function(txt){ stornoBusy = false; stornoFor = null; stornoInfo = txt; render(); setTimeout(function(){ if (stornoInfo === txt){ stornoInfo = ""; render(); } }, 12000); })
      .catch(function(e){ stornoBusy = false; stornoErr = art !== "geld" ? "Das hat nicht geklappt. Bitte nochmal versuchen." : e.message === "login" ? "Bitte in der Kasse neu anmelden und nochmal versuchen." :
        "Die Erstattung hat nicht geklappt, die Reservierung bleibt bestehen. Prüf in Mollie, ob genug Guthaben da ist, oder erstatte dort von Hand."; render(); });
  }
  function dayLabel(day){ var p = day.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2]); return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }); }

  function vMain(){
    var today = dayKey();
    var wait = jobs.filter(function(j){ return j.status === "angemeldet"; }).sort(function(a,b){ return a.createdAt - b.createdAt; });
    var run = jobs.filter(function(j){ return j.status === "laeuft"; }).sort(function(a,b){ return a.startedAt - b.startedAt; });
    var stop = jobs.filter(function(j){ return j.status === "gestoppt"; }).sort(function(a,b){ return a.stoppedAt - b.stoppedAt; });
    var paid = jobs.filter(function(j){ return j.status === "bezahlt" && dayKey(j.paidAt) === today; }).sort(function(a,b){ return b.paidAt - a.paidAt; });
    var sum = paid.reduce(function(s,j){ return s + (j.paidCents || 0) + (j.depositCents || 0); }, 0);
    var mins = paid.reduce(function(s,j){ return s + (j.workMin || 0); }, 0);
    var sec = function(title, arr, fn, emptyTxt){ return '<div class="label">' + title + (arr.length ? " (" + arr.length + ")" : "") + '</div>' + (arr.length ? arr.map(fn).join("") : '<div class="empty">' + emptyTxt + '</div>'); };

    return '<div class="top"><div class="cz-logo"><img src="/favicon-192.png?v=2" alt="" width="40" height="40"></div><div class="top-t"><b>Shop &amp; Clean · Kasse</b><span>' + esc(CFG.standort) + ' · ' + euro(S.rateCents) + '/Min</span></div>' +
      '<button class="chip-btn" data-act="settings" type="button">⚙︎</button>' + (DEMO ? "" : '<button class="chip-btn" data-act="logout" type="button">Logout</button>') + '</div>' +
      (err ? '<div class="err">' + esc(err) + '</div>' : '') +
      '<div class="stats"><div class="cz-stat"><small>Umsatz heute</small><b>' + euro(sum) + '</b></div><div class="cz-stat"><small>Autos</small><b>' + paid.length + '</b></div><div class="cz-stat"><small>Ø €/Std</small><b>' + (mins ? euroS(Math.round(sum / mins * 60 / 100) * 100) : "–") + '</b></div></div>' +
      vGewinn(paid) + vAuto() + vBelegung() +
      (stornoInfo ? '<div class="start-preis" role="status" style="margin-top:12px;">' + esc(stornoInfo) + '</div>' : '') +
      sec("Reservierungen", resv.filter(function(r){ return r.status === "offen"; }).sort(function(a,b){ return a.from - b.from; }), cardRes, "Keine offenen Reservierungen.") +
      sec("Wartet auf Schlüssel / Start", wait, cardWaiting, "Niemand wartet.") +
      sec("Läuft", run, cardRunning, "Gerade kein Auto in Pflege.") +
      sec("Gestoppt – wartet auf Zahlung", stop, cardStopped, "Nichts offen.") +
      '<div class="label">Heute bezahlt</div>' + (paid.length ? paid.map(function(j){
        return '<div class="hist"><span class="pl">' + esc(j.plate) + '</span><span class="pill ' + j.paidVia + '">' + (j.paidVia === "bar" ? "Bar" : "Karte") + '</span>' +
          (j.feeCents ? '<span class="pill">+Gebühr</span>' : '') + '<span class="amt">' + euro(j.paidCents) + '</span>' +
          (undoFor === j.id ? '<button class="undo" data-undo="' + j.id + '" type="button">rückgängig?</button>' : '<button class="undo" data-ask-undo="' + j.id + '" type="button" style="color:var(--ink-faint)">↺</button>') + '</div>';
      }).join("") : '<div class="empty">Noch nichts kassiert.</div>') +
      vLexware() +
      '<button class="cz-btn cz-btn-secondary" data-act="csv" type="button">Tagesliste als CSV</button>' +
      (DEMO ? '<button class="cz-btn-link" data-act="demoReset" type="button">Demo-Daten löschen</button>' : '') +
      (settingsOpen ? vSettings() : "");
  }

  var KF = [["mieteMonat", "Stellplatz pro Monat (€)", 1, "0.5"], ["versMonat", "Versicherung pro Monat (€)", 1, "0.5"], ["samstage", "Öffnungstage pro Monat", 0, "1"], ["helferStd", "Helfer-Stunden pro Tag", 0, "0.5"],
    ["lohn", "Stundenlohn Helfer (€)", 1, "0.5"], ["nebenPct", "Lohnnebenkosten (%)", 0, "1"], ["material", "Material pro Auto (€)", 1, "0.5"],
    ["eigenStd", "Deine Stunden pro Tag", 0, "0.5"], ["eigenLohn", "Dein Stundenlohn (€)", 1, "0.5"]];
  function vSettings(){
    var f = function(id, label, val, step, hint){ return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" class="cz-mono" type="number" min="0" step="' + step + '" inputmode="decimal" value="' + val + '">' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>'; };
    return '<div class="ov" data-act="closeSettings"><div class="sheet" data-stop-close>' +
      '<div class="h2">Preise</div><p class="small">Gilt sofort für alle Kunden-Anzeigen und Abrechnungen.</p>' +
      f("ccvSRate", "Preis pro Minute (€)", (S.rateCents/100).toFixed(2), "0.05") +
      f("ccvSMin", "Mindestbetrag (€)", (S.minCents/100).toFixed(2), "1") +
      f("ccvSGrace", "Abholzeit nach Stopp (Min)", S.graceMin, "1") +
      f("ccvSBlock", "Standgebühr pro angefangene … Min", S.blockMin, "1") +
      f("ccvSBlockC", "Standgebühr pro Block (€)", (S.blockCents/100).toFixed(2), "0.5") +
      '<div class="h2" style="margin-top:18px;font-size:18px;">Preis-Automatik</div>' +
      '<div class="field"><label for="ccvSAuto">Preis automatisch anpassen</label><select id="ccvSAuto" style="width:100%;height:54px;font-size:17px;border-radius:13px;padding:0 12px;"><option value="1"' + (S.autoAn !== false ? ' selected' : '') + '>An</option><option value="0"' + (S.autoAn === false ? ' selected' : '') + '>Aus</option></select></div>' +
      f("ccvSAAb", "Preis rauf ab so vielen bezahlten Autos am Tag", S.autoAb, "1") +
      f("ccvSAUn", "Preis runter bei weniger als … Autos am Tag", S.autoUnter, "1", "0 = Preis sinkt nie") +
      f("ccvSAPl", "Stufe rauf oder runter (€/Min)", (S.autoPlus/100).toFixed(2), "0.05") +
      f("ccvSAMn", "Mindestpreis (€/Min)", (S.autoMin/100).toFixed(2), "0.05") +
      f("ccvSAMx", "Höchstpreis (€/Min)", (S.autoMax/100).toFixed(2), "0.05") +
      (EXTRAS_AN ? '<div class="h2" style="margin-top:18px;font-size:18px;">Extras</div><p class="small">Den Preis bestimmt die Automatik. Ausgeschaltete Extras sehen Kunden nicht.</p>' +
      EXTRAS.map(function(x){ var aus = (S.exAus || {})[x.id], p = extraPreis(x.id, Object.assign({}, S, { exAus: {} }));
        return '<div class="field"><label for="ccvSX' + x.id + '">' + x.label + ' (' + euroS(p) + ')</label><select id="ccvSX' + x.id + '" style="width:100%;height:54px;font-size:17px;border-radius:13px;padding:0 12px;"><option value="1"' + (aus ? '' : ' selected') + '>An</option><option value="0"' + (aus ? ' selected' : '') + '>Aus</option></select></div>'; }).join("") : "") +
      '<div class="h2" style="margin-top:18px;font-size:18px;">Deine Kosten</div><p class="small">Nur für dich sichtbar. Daraus rechnet die Kasse deinen Gewinn.</p>' +
      KF.map(function(x){ return f("ccvK" + x[0], x[1], kosten ? (x[2] ? (kosten[x[0]] / 100).toFixed(2) : kosten[x[0]]) : "", x[3]); }).join("") +
      '<div class="h2" style="margin-top:18px;font-size:18px;">Treuebonus</div>' +
      '<div class="field"><label for="ccvSTreue">Bonus beim zweiten Besuch</label><select id="ccvSTreue" style="width:100%;height:54px;font-size:17px;border-radius:13px;padding:0 12px;"><option value="1"' + (S.treueAn !== false ? ' selected' : '') + '>An</option><option value="0"' + (S.treueAn === false ? ' selected' : '') + '>Aus</option></select><div class="hint">Wird erst beworben, wenn unten ein zweiter Termin im Zeitraum eingetragen ist.</div></div>' +
      f("ccvSTrC", "Rabatt (€)", (S.treueCents/100).toFixed(2), "0.5") +
      f("ccvSTrT", "Zeitraum (Tage)", S.treueTage, "1") +
      '<div class="h2" style="margin-top:18px;font-size:18px;">Belegung</div>' +
      f("ccvSPl", "Plätze gleichzeitig (Autos in Pflege)", S.plaetze, "1", "1 = du allein. Mit Helfer z. B. 2.") +
      f("ccvSPuf", "Puffer zwischen zwei Autos (Min)", S.pufferMin, "1") +
      '<div class="h2" style="margin-top:18px;font-size:18px;">Reservierung</div>' +
      '<div class="field"><label for="ccvSTage">Reservierbare Tage (JJJJ-MM-TT, mit Komma)</label><input id="ccvSTage" type="text" value="' + esc(S.tage) + '"><div class="hint">z. B. 2027-01-16, 2027-01-23</div></div>' +
      f("ccvSRes", "Reservierungsgebühr (€)", (S.resCents/100).toFixed(2), "0.5", "Diesen Betrag zahlt der Kunde online über Mollie.") +
      f("ccvSKul", "Kulanz bei Verspätung (Min)", S.kulanzMin, "1") +
      '<div class="field"><label for="ccvSResBis">Reservierbar bis (letzte Uhrzeit)</label><input id="ccvSResBis" type="time" value="' + esc(S.resBis || "15:00") + '"><div class="hint">Danach nur noch spontan ohne Reservierung.</div></div>' +
      '<div class="field"><label for="ccvSOpen">Öffnungszeit heute</label><div class="cz-btn-row"><input id="ccvSOpen" type="time" value="' + esc(S.oeffnet) + '"><input id="ccvSClose" type="time" value="' + esc(S.schliesst) + '"></div></div>' +
      '<div class="cz-btn-row"><button class="cz-btn cz-btn-secondary" data-act="closeSettings2" type="button">Abbrechen</button><button class="cz-btn cz-btn-primary" data-act="saveSettings" type="button">Speichern</button></div></div></div>';
  }

  function render(){
    root.innerHTML = (DEMO ? '<div class="demo-bar">Demo-Modus – Daten nur in diesem Browser</div>' : '') + '<div class="cz-wrap">' + (user ? vMain() : vLogin()) + '</div>';
    bind();
  }
  function bind(){
    on('[data-act="login"]', "click", function(){
      err = ""; store.login($("#ccvMail").value.trim(), $("#ccvPw").value).catch(function(){ err = "Login fehlgeschlagen."; render(); });
    });
    on('[data-act="logout"]', "click", function(){ store.logout(); });
    on("[data-start]", "click", function(e, el){
      var id = el.getAttribute("data-start"), j = jobs.find(function(x){ return x.id === id; }); if (!j) return;
      if (!placeFree() && !el.getAttribute("data-force")) return;
      if (el.getAttribute("data-force") && !confirm("Laut Plan steht noch ein anderes Auto im Zelt. Steht " + j.plate + " schon im Zelt und soll die Zeit jetzt starten?")) return;
      startJob(j, Date.now());
    });
    on("[data-key]", "click", function(e, el){ store.update(el.getAttribute("data-key"), { keyStaffAt: Date.now() }); });
    on("[data-respaid]", "click", function(e, el){ var id = el.getAttribute("data-respaid"); store.updateRes(id, { paid: true, paidMarkedAt: Date.now() }, { paid: true }); });
    on("[data-resend]", "click", function(e, el){ var id = el.getAttribute("data-resend"), rr = resv.find(function(x){ return x.id === id; });
      if (rr && rr.paid && el.getAttribute("data-to") === "storniert"){ stornoFor = id; stornoErr = ""; return render(); }
      store.updateRes(id, { status: el.getAttribute("data-to"), closedAt: Date.now() }, { aus: true }); });
    on("[data-exweg]", "click", function(e, el){
      var j = jobs.find(function(x){ return x.id === el.getAttribute("data-exweg"); }), id = el.getAttribute("data-exid"); if (!j || j.status === "bezahlt") return;
      if (!confirm(extraDef(id).label + " bei " + j.plate + " entfernen? Der Kunde zahlt es dann nicht.")) return;
      var l = extrasFest(j).filter(function(x){ return x.id !== id; });
      if (j.extras) l = j.extras.filter(function(x){ return x.id !== id; });
      store.update(j.id, { extras: l, extraCents: exSumme(l) });
    });
    on("[data-storno]", "click", function(e, el){ storno(el.getAttribute("data-storno")); });
    on("[data-reject]", "click", function(e, el){ store.update(el.getAttribute("data-reject"), { status: "storniert" }); });
    on("[data-stop]", "click", function(e, el){ store.update(el.getAttribute("data-stop"), { status: "gestoppt", stoppedAt: Date.now(), stoppedBy: "team" }); });
    on("[data-pay]", "click", function(e, el){
      var j = jobs.find(function(x){ return x.id === el.getAttribute("data-pay"); }); if (!j) return;
      var n = Date.now(), c = calc(j, S, n);
      store.update(j.id, { status: "bezahlt", paidAt: n, paidVia: el.getAttribute("data-via"), workMin: c.min, workCents: c.work, feeCents: c.fee, paidCents: c.total, depositCents: c.deposit || 0, rateCents: S.rateCents, keyReturnedAt: n });
    });
    on("[data-ask-undo]", "click", function(e, el){ undoFor = el.getAttribute("data-ask-undo"); render(); });
    on("[data-undo]", "click", function(e, el){ undoFor = null; store.update(el.getAttribute("data-undo"), { status: "gestoppt", paidAt: null, paidVia: null, paidCents: null }); });
    on('[data-act="csv"]', "click", csv);
    on('[data-act="tagesbeleg"]', "click", function(){ var l = bezahltProTag()[belTag]; if (l) belegSpeichern(tagesBeleg(belTag, l)); });
    on("[data-beleg]", "click", function(e, el){ var id = el.getAttribute("data-beleg"), j = (bezahltProTag()[belTag] || []).find(function(x){ return x.id === id; }); if (j) belegSpeichern(belegDaten(j, calc(j, S))); });
    on("#ccvBelTag", "change", function(e, el){ belTag = el.value; render(); });
    on('[data-act="demoReset"]', "click", function(){ store.reset(); });
    on('[data-act="settings"]', "click", function(){ settingsOpen = true; render(); });
    on('[data-act="closeSettings"]', "click", function(e){ if (e.target === e.currentTarget){ settingsOpen = false; render(); } });
    on('[data-act="closeSettings2"]', "click", function(){ settingsOpen = false; render(); });
    on('[data-act="saveSettings"]', "click", function(){
      var n = function(id, fb){ var v = parseFloat(String($("#" + id).value).replace(",", ".")); return isNaN(v) || v < 0 ? fb : v; };
      var s = { preisStand: PREIS_STAND, autoAn: $("#ccvSAuto").value === "1", autoAb: Math.max(1, Math.round(n("ccvSAAb", S.autoAb))), autoPlus: Math.round(n("ccvSAPl", S.autoPlus/100)*100),
        autoMax: Math.round(n("ccvSAMx", S.autoMax/100)*100), autoUnter: Math.round(n("ccvSAUn", S.autoUnter)), autoMin: Math.round(n("ccvSAMn", S.autoMin/100)*100), autoTag: S.autoTag || "", autoInfo: S.autoInfo || "",
        treueAn: $("#ccvSTreue").value === "1", treueCents: Math.round(n("ccvSTrC", S.treueCents/100)*100), treueTage: Math.max(1, Math.round(n("ccvSTrT", S.treueTage))),
        rateCents: Math.round(n("ccvSRate", S.rateCents/100)*100), minCents: Math.round(n("ccvSMin", S.minCents/100)*100),
        graceMin: Math.round(n("ccvSGrace", S.graceMin)), blockMin: Math.max(1, Math.round(n("ccvSBlock", S.blockMin))), blockCents: Math.round(n("ccvSBlockC", S.blockCents/100)*100),
        plaetze: Math.max(1, Math.round(n("ccvSPl", S.plaetze))), pufferMin: Math.round(n("ccvSPuf", S.pufferMin)),
        oeffnet: $("#ccvSOpen").value || S.oeffnet, schliesst: $("#ccvSClose").value || S.schliesst,
        tage: $("#ccvSTage").value.trim(), resCents: Math.round(n("ccvSRes", S.resCents/100)*100), kulanzMin: Math.round(n("ccvSKul", S.kulanzMin)), resBis: $("#ccvSResBis").value || S.resBis };
      s.exAuf = S.exAuf || {}; s.exAus = EXTRAS_AN ? {} : (S.exAus || {}); if (EXTRAS_AN) EXTRAS.forEach(function(x){ if ($("#ccvSX" + x.id).value === "0") s.exAus[x.id] = true; });
      var k = {}, voll = true; KF.forEach(function(x){ var v = parseFloat(String($("#ccvK" + x[0]).value).replace(",", ".")); if (isNaN(v) || v < 0) voll = false; k[x[0]] = x[2] ? Math.round(v * 100) : v; });
      if (voll && k.samstage >= 1 && JSON.stringify(k) !== JSON.stringify(kosten)) store.kosten(k).then(function(n){ kosten = n; kostenErr = false; render(); }, function(){ err = "Deine Kosten konnten nicht gespeichert werden. Bitte nochmal versuchen."; render(); });
      settingsOpen = false; store.saveSettings(s).then(function(){ S = Object.assign({}, S, s); publish(true); });
    });
  }
  function csv(){
    var today = dayKey();
    var paid = jobs.filter(function(j){ return j.status === "bezahlt" && dayKey(j.paidAt) === today; }).sort(function(a,b){ return a.paidAt - b.paidAt; });
    var num = function(c){ return ((c||0)/100).toFixed(2).replace(".", ","); };
    var rows = [["Datum","Kennzeichen","Start","Stopp","Bezahlt","Minuten","Pflege €","Extras €","Standgebühr €","Treuebonus €","davon Reservierung (vorab) €","kassiert €","Zahlart"]];
    paid.forEach(function(j){ rows.push([today, j.plate, hhmm(j.startedAt), hhmm(j.stoppedAt), hhmm(j.paidAt), j.workMin, num(j.workCents), num(extraSumme(j)), num(j.feeCents), num(j.bonusCents), num(j.depositCents), num(j.paidCents), ({ online: "Online (Mollie)", karte: "Karte am Zelt (Mollie Tap)", bar: "Bar" }[j.paidVia] || "Karte")]); });
    resv.filter(function(r){ return r.status === "verfallen" && r.paid && r.day === today; }).forEach(function(r){ rows.push([today, r.plate, hhmm(r.from), "", "", "", "", "", "", "", num(r.resCents), "0,00", "Reservierung verfallen (" + (r.paidVia === "mollie" ? "Mollie" : "Stripe") + ")"]); });
    var txt = "﻿" + rows.map(function(r){ return r.map(function(c){ return '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"'; }).join(";"); }).join("\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = "CCV-Shop-Clean-" + today + ".csv"; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  setInterval(function(){
    if (!user) return;
    var needRender = false;
    jobs.forEach(function(j){
      if (j.status === "laeuft"){ var t = root.querySelector('[data-t="' + j.id + '"]'), p = root.querySelector('[data-p="' + j.id + '"]'); if (t) t.textContent = clock(Date.now() - j.startedAt); if (p) p.textContent = euro(calc(j, S).total); }
      if (j.status === "gestoppt"){
        var c = calc(j, S), g = root.querySelector('[data-g="' + j.id + '"]');
        if (g){ var over = c.graceLeft < 0; if (over && g.textContent.indexOf("drüber") < 0) needRender = true; g.textContent = over ? "+" + clock(-c.graceLeft) + " drüber" : clock(c.graceLeft) + " frei"; }
        var tt = root.querySelector('[data-tot="' + j.id + '"]'), f = root.querySelector('[data-fee="' + j.id + '"]'); if (tt) tt.textContent = euro(c.total); if (f) f.textContent = euro(c.fee);
      }
    });
    if (needRender && !settingsOpen) render();
  }, 1000);
}

/* ---------- Start ---------- */
function boot(){
  try { store = DEMO ? DemoStore() : FireStore(); }
  catch(e){ root.innerHTML = '<div class="cz-wrap"><div class="empty" style="margin-top:20px;">App konnte nicht starten: ' + esc(e.message) + '</div></div>'; return; }
  if (MODE === "team") Team(); else Kunde();
}
if (DEMO) boot();
else {
  var tries = 0;
  (function wait(){ if (window.firebase && firebase.firestore && firebase.auth) return boot(); if (++tries > 100){ root.innerHTML = '<div class="cz-wrap"><div class="empty">Verbindung zur Datenbank fehlgeschlagen. Bitte Seite neu laden.</div></div>'; return; } setTimeout(wait, 100); })();
}
})();
