/* CAR CARE VALU — Der Fuchs erklärt die Website.
   THEMEN = Antworten (hier Texte ändern), TOUREN = geführte Touren mit Leuchtrahmen.
   Rechenwerte kommen aus app.js (CCV_RECHNER) und saison.js, damit Rechner und Fuchs immer dasselbe sagen.
   Alles läuft im Browser: Eingetippte Fragen werden nirgendwohin gesendet und nicht gespeichert. */
(function () {
  "use strict";
  var F = window.CCV_FUCHS, portal = !!document.getElementById("portal"), eltern = null; // portal = Auswahlseite nach dem Intro, liegt als Rahmen über der Startseite
  try { if (window.parent !== window && window.parent.document) eltern = window.parent; } catch (e) {}
  if (portal ? !eltern : window.self !== window.top) return;
  var R = window.CCV_RECHNER || (portal && eltern.CCV_RECHNER);
  if (!F || !R) return;

  var WA = "https://wa.me/4915126718415?text=", TEL = '<a href="tel:+4915126718415">0151 26718415</a>';
  var FROST = window.CCV_FROST || { betrag: 19 }, WETTER = window.CCV_WETTER || { rotAb: 65, gelbAb: 35 };
  var seite = portal ? "portal" : (location.pathname.split("/").pop() || "index").replace(/\.html$/, "");
  var $ = function (q) { return document.querySelector(q); };
  function eur(n) { return n.toFixed(2).replace(".", ",") + " €"; }
  function ganz(n) { return n % 1 ? eur(n) : n + " €"; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function zone(k) { return R.ZONEN.filter(function (z) { return k <= z.bis; })[0] || null; }
  var GROSS = 1.39, B = R.PREISE.basis, P = R.PREISE.premium;
  function gross(n) { return Math.round(n * GROSS); }

  /* ---------- Rechner: aktuelle Eingaben lesen und vorrechnen ---------- */
  function stand() {
    var n = $("#ccv-num"), t = $("#ccv-typ"); if (!n || !t) return null;
    var km = Number(n.value) || 0, f = parseFloat(t.value) || 1;
    return { km: km, f: f, typ: t.options[t.selectedIndex].text, z: zone(km) };
  }
  function zonenTabelle(km) {
    var da = km == null ? null : zone(km);
    return '<table class="fu-tab"><tr><th>Zone</th><th>Einfache Strecke</th><th>Pauschale</th></tr>' + R.ZONEN.map(function (z) {
      return '<tr' + (z === da ? ' class="da"' : '') + '><td>' + z.code + '</td><td>' + (z.von ? z.von + "–" + z.bis : "bis " + z.bis) + ' km</td><td>' + (z.auf ? ganz(z.auf) : "kostenlos") + '</td></tr>'; }).join("") +
      '<tr><td>–</td><td>über ' + R.ZONEN[R.ZONEN.length - 1].bis + ' km</td><td>auf Anfrage</td></tr></table>';
  }
  function rechnung(km, f) {
    var z = zone(km); if (!z) return '<p>Bei ' + km + ' km liegst du außerhalb der festen Zonen. Dann nennt dir Lukas den Preis persönlich.</p>';
    var z1 = '<tr><td>Grundpreis</td><td>' + ganz(B) + '</td><td>' + ganz(P) + '</td></tr>';
    if (f > 1) z1 += '<tr><td>Mit 39 % Aufschlag</td><td>' + ganz(Math.round(B * f)) + '</td><td>' + ganz(Math.round(P * f)) + '</td></tr>';
    return '<table class="fu-tab"><tr><th></th><th>BASIS</th><th>PREMIUM</th></tr>' + z1 + '<tr><td>Anfahrt Zone ' + z.code + '</td><td>+ ' + ganz(z.auf) + '</td><td>+ ' + ganz(z.auf) + '</td></tr>' +
      '<tr class="ges"><td>Gesamt</td><td>' + ganz(Math.round(B * f) + z.auf) + '</td><td>' + ganz(Math.round(P * f) + z.auf) + '</td></tr></table>';
  }
  function anfahrtText(km) {
    var z = zone(km);
    if (!z) return '<p>Bei <b>' + km + ' km</b> gibt es keine feste Pauschale mehr. Unter dem Ergebnis erscheinen dann Knöpfe für WhatsApp, Formular und Telefon.</p>';
    if (!z.auf) return '<p>Bei <b>' + km + ' km</b> zahlst du <b>keine Anfahrt</b>. Bis ' + R.FREI + ' km einfache Strecke ist sie kostenlos.</p>';
    return '<p>Bei <b>' + km + ' km</b> bist du in <b>Zone ' + z.code + '</b> (' + z.von + "–" + z.bis + ' km). Alle in dieser Zone zahlen gleich viel: <b>' + ganz(z.auf) + '</b>.</p>' +
      '<p>So entsteht der Betrag: Gerechnet wird mit der Zonenmitte von ' + z.mittel + ' km. Davon sind ' + R.FREI + ' km frei, bleiben ' + (z.mittel - R.FREI) + ' km. Hin und zurück sind das ' + (z.mittel - R.FREI) * 2 + ' km × ' + eur(R.SATZ) + ' = ' + eur((z.mittel - R.FREI) * 2 * R.SATZ) + ', gerundet ' + ganz(z.auf) + '.</p>';
  }

  /* ---------- Antworten. k = Suchwörter ---------- */
  var THEMEN = {
    rechner: { t: "So rechnet der Preisrechner", pose: "zeigt", k: "rechner preisrechner anfahrtsrechner berechnen rechnen preis kosten kostet teuer gesamtpreis beispiel formel was wieviel", tour: "rechner", mehr: ["zonen", "groesse", "frost", "wetter"],
      h: function () { return '<p>Der Rechner braucht drei Angaben: <b>Ort oder Kilometer</b>, <b>Fahrzeugtyp</b> und das <b>Paket</b>. Dann rechnet er so:</p>' +
        '<ol><li>Grundpreis: BASIS ' + ganz(B) + ' oder PREMIUM ' + ganz(P) + '</li><li>Ist das Auto größer als ein PKW, kommen 39 % dazu, auf ganze Euro gerundet</li><li>Dazu kommt die Anfahrt deiner Zone, bis ' + R.FREI + ' km kostenlos</li></ol>' +
        '<p><b>Beispiel:</b> Van, 65 km entfernt</p>' + rechnung(65, GROSS) +
        '<p>Die Anfahrt ist im Buchungspreis schon drin. Nur bei Frost am Termintag kommen ' + ganz(FROST.betrag) + ' dazu.</p>'; } },
    zonen: { t: "Anfahrt und Zonen", pose: "zeigt", k: "anfahrt zone zonen kilometer km entfernung strecke weit sprit fahrtkosten ort gebiet einsatzgebiet kommt ihr nach hanau frankfurt giessen", tour: "rechner", mehr: ["rechner", "ort"],
      h: function () { return '<p>Bis ' + R.FREI + ' km ab Limeshain ist die Anfahrt <b>kostenlos</b>. Darüber gilt eine feste Pauschale je Zone. Es zählt die einfache Strecke, die Rückfahrt ist schon eingerechnet.</p>' + zonenTabelle() +
        '<p>Beispiel Zone C: Zonenmitte 65 km minus ' + R.FREI + ' freie km = 15 km. Mal 2 für hin und zurück = 30 km × ' + eur(R.SATZ) + ' = 26,70 €, gerundet 27 €.</p><p>Die Kilometer im Rechner sind Näherungswerte. Findest du deinen Ort nicht, trag die Kilometer einfach selbst ein.</p>'; } },
    groesse: { t: "Welche Fahrzeuggröße gilt?", pose: "prueft", k: "groesse gross grosses fahrzeugtyp fahrzeugklasse suv van bus transporter kleinbus siebensitzer kombi kleinwagen aufschlag 39 prozent", mehr: ["rechner", "pakete"],
      h: function () { return '<p><b>Normalpreis:</b> Kleinwagen, Limousine, Kombi und kompakter SUV.</p><p><b>+39 %:</b> großer SUV, Van, Siebensitzer, Transporter und Kleinbus. Dafür brauchen wir mehr Zeit und Material.</p>' +
        '<table class="fu-tab"><tr><th>Paket</th><th>Normal</th><th>Größer</th></tr><tr><td>BASIS</td><td>' + ganz(B) + '</td><td>' + ganz(gross(B)) + '</td></tr><tr><td>PREMIUM</td><td>' + ganz(P) + '</td><td>' + ganz(gross(P)) + '</td></tr></table><p>Der Aufschlag gilt auch im Abo. Die Anfahrt wird dadurch nicht teurer.</p>'; } },
    frost: { t: "Was ist die Frost-Pauschale?", pose: "prueft", k: "frost kalt winter eis minus grad pauschale zuschlag 19 frostpauschale", mehr: ["wetter", "absagen"],
      h: function () { return '<p>Liegt die Tiefsttemperatur am Termintag bei 0 Grad oder darunter, kommen <b>' + ganz(FROST.betrag) + '</b> dazu. Das gibt es nur von November bis März.</p><p>Der Grund: Wasser gefriert, Reiniger wirken schlechter und das Trocknen dauert viel länger.</p><p>Im Rechner steht der Betrag als eigene Zeile und ist <b>nicht</b> im Gesamtpreis enthalten. Wir sagen dir vor dem Termin Bescheid. Möchtest du die Pauschale nicht zahlen, kannst du dann kostenlos verschieben oder absagen.</p>'; } },
    wetter: { t: "Was bedeutet die Wetteranzeige?", pose: "sucht", k: "wetter regen vorhersage gewitter prozent rot gelb gruen sperre gesperrt kein termin moeglich buchung geht nicht", tour: "rechner", mehr: ["frost", "absagen"],
      h: function () { return '<p>Der Rechner prüft für deinen Ort die kommenden Samstage. Du findest das Ergebnis unter „Alle Details“.</p><ul><li><b>Gut:</b> unter ' + WETTER.gelbAb + ' % Regenwahrscheinlichkeit</li><li><b>Unsicher:</b> ' + WETTER.gelbAb + ' bis unter ' + WETTER.rotAb + ' %, wir arbeiten in den trockenen Stunden</li><li><b>Zu nass:</b> ab ' + WETTER.rotAb + ' % oder bei Gewitter</li><li><b>Frost:</b> möglich, mit ' + ganz(FROST.betrag) + ' Pauschale</li></ul>' +
        '<p>Sind alle angezeigten Samstage zu nass, sperrt der Rechner die Buchung. Hast du eine Garage oder einen Carport, geht es oft trotzdem: Ruf kurz an unter ' + TEL + '.</p><p>Verschieben wir wegen Wetter, kostet dich das nichts.</p>'; } },
    pakete: { t: "BASIS oder PREMIUM?", pose: "prueft", k: "paket pakete basis premium unterschied leistung leistungen innenreinigung dabei enthalten dauer lange dauert minuten", tour: "pakete", mehr: ["rechner", "aufbereitung", "abo"],
      h: function () { return '<p><b>BASIS, 90 Minuten, ' + ganz(B) + ':</b> gründlich saugen, Cockpit und Kunststoff pflegen, Scheiben innen, kleine Ablagen.</p><p><b>PREMIUM, 120 Minuten, ' + ganz(P) + ':</b> alles aus BASIS, dazu streifenfreie Scheiben, Lüftungsschlitze und Sicherheitsgurte.</p><p>Dampfreinigung und Desinfektion sind bei beiden ohne Aufpreis dabei.</p><p><b>Mein Tipp:</b> BASIS für regelmäßig gepflegte Autos. PREMIUM, wenn die letzte Reinigung länger her ist.</p>'; } },
    ablauf: { t: "So läuft ein Termin ab", pose: "zeigt", k: "ablauf termin buchen buchung kalender schritte wie funktioniert vorgehen online vereinbaren samstag wann tage", tour: "rechner", mehr: ["vorbereiten", "bezahlen", "absagen"],
      h: function () { return '<ol><li><b>Preis prüfen:</b> Ort und Fahrzeugtyp in den Rechner eingeben.</li><li><b>Paket wählen:</b> auf „BASIS buchen“ oder „PREMIUM buchen“ tippen. Vorher zeigt dir die Seite noch, was es im Abo kosten würde. „Einzeln buchen“ bringt dich weiter.</li><li><b>Termin aussuchen:</b> Der Kalender öffnet sich schon mit deinem Fahrzeug und deiner Zone. Wir arbeiten samstags.</li><li><b>Wir kommen zu dir</b> und bringen alles mit.</li><li><b>Übergabe:</b> kurzer Rundgang, dann zahlst du vor Ort.</li></ol>'; } },
    vorbereiten: { t: "Was muss ich vorbereiten?", pose: "prueft", k: "vorbereiten vorbereitung bereitstellen stellplatz strom wasser ausraeumen sachen wertsachen mitbringen", mehr: ["ablauf", "ort"],
      h: function () { return '<ul><li>Persönliche Sachen und Wertsachen aus dem Auto nehmen</li><li>Das Auto an einen gut zugänglichen, ausreichend großen Stellplatz stellen</li></ul><p>Alles Weitere bringen wir mit.</p>'; } },
    ort: { t: "Wo findet die Reinigung statt?", pose: "zeigt", k: "wo ort arbeit arbeitsplatz zuhause hause parkplatz mobil vor ort garage", mehr: ["zonen", "vorbereiten"],
      h: function () { return '<p>Wir kommen zu dir: nach Hause, an den Arbeitsplatz oder auf einen Supermarktparkplatz, während du einkaufst.</p><p>Welche Orte ohne Anfahrtskosten dabei sind, siehst du auf der Seite <a href="/einsatzgebiet">Einsatzgebiet</a>.</p>'; } },
    bezahlen: { t: "Wie und wann bezahle ich?", pose: "zeigt", k: "bezahlen zahlen zahlung rechnung karte bar paypal vorkasse mehrwertsteuer", mehr: ["ablauf", "abo", "shopclean"],
      h: function () { return '<ul><li><b>Einzeltermin:</b> nach der Reinigung vor Ort</li><li><b>Abo:</b> monatlich im Voraus</li><li><b>Shop &amp; Clean:</b> nur bargeldlos, online oder mit Karte am Zelt</li></ul><p>Der Preis steht vorher fest. Nur bei Frost am Termintag kommt die Frost-Pauschale dazu.</p>'; } },
    absagen: { t: "Termin absagen oder verschieben", pose: "zeigt", k: "absagen absage stornieren storno verschieben umbuchen verspaetet nicht da krank", mehr: ["wetter", "kontakt"],
      h: function () { return '<p>Bis <b>24 Stunden vorher</b> verschiebst oder stornierst du kostenlos. Danach oder wenn das Auto nicht bereitsteht, berechnen wir 50 % des Terminpreises. Die genauen Regeln stehen in den <a href="/agb">AGB</a>.</p><p>Verschieben wir wegen Wetter, kostet es dich nichts, auch wenn wir erst am Morgen absagen.</p><p>Melde dich am besten direkt: ' + TEL + '.</p>'; } },
    aufbereitung: { t: "Wann brauche ich eine Aufbereitung?", pose: "sucht", k: "aufbereitung flecken tierhaare rauch geruch leasing leasingrueckgabe verkauf stark verschmutzt angebot fotos intensiv", tour: "aufbereitung", mehr: ["pakete", "zusatz"],
      h: function () { return '<p>Wenn normales Reinigen nicht mehr reicht: starke Verschmutzung, Tierhaare, Rauchgeruch, Leasingrückgabe oder Verkauf.</p><ol><li>Formular ausfüllen, am besten Fotos per WhatsApp dazu schicken</li><li>Du bekommst ein Angebot zum Festpreis, in der Regel am selben Tag</li><li>Erst wenn du das Angebot annimmst, ist es verbindlich</li></ol><p>Einen festen Preis gibt es vorab nicht, weil er vom Zustand abhängt.</p>'; } },
    zusatz: { t: "Welche Zusatzleistungen gibt es?", pose: "prueft", k: "zusatz zusatzleistung extra leder lederpflege kindersitz motorraum geruch geruchsentfernung aussen aussenwaesche waschen", mehr: ["aufbereitung", "abo"],
      h: function () { return '<p>Zubuchbar sind Lederpflege, Geruchsentfernung, Kindersitz-Reinigung und Motorraumreinigung. Sag beim Termin einfach, was dazu soll, und frag vorher nach dem Preis.</p><p>Außenwäsche bieten wir im Moment nicht an.</p>'; } },
    dampf: { t: "Dampf und Desinfektion", pose: "marke", k: "dampf dampfreiniger desinfektion bakterien hygiene standard", mehr: ["pakete"],
      h: function () { return '<p>Beides ist bei jedem Auto ohne Aufpreis dabei. Heißer Dampf löst Schmutz bis tief in die Fasern. Das Desinfektionsmittel zieht in die Fasern ein, statt nur auf der Oberfläche zu bleiben.</p>'; } },
    abo: { t: "Wie funktioniert das Pflege-Abo?", pose: "zeigt", k: "abo abos pflegeabo komfort exklusiv komplett monat monatlich guenstiger sparen dauerhaft", tour: "abo", mehr: ["abotermin", "kuendigen", "groesse"],
      h: function () { return '<ul><li><b>Komfort-Abo:</b> 40 € statt ' + ganz(B) + ' pro Termin, 1 Termin im Monat</li><li><b>Exklusiv-Paket:</b> 2 Reinigungen im Monat, inklusive Polster-Auffrischung. Preis und Leistungen stehen auf der Abo-Seite</li></ul><p>So geht es: Modell wählen, online buchen, danach jeden Monat selbst einen Termin aussuchen. Für größere Autos kommen auch hier 39 % dazu.</p>'; } },
    abotermin: { t: "Ich habe schon ein Abo", pose: "hallo", k: "abo termin buchen bestehend abokunde habe schon monatstermin", mehr: ["abo", "kuendigen"], 
      h: function () { return '<p>Als Abo-Kunde buchst du deinen Monatstermin direkt über die Seite „Abo-Termin“. Dort wählst du dein Modell und landest gleich im Kalender.</p><p>Wichtig: Nicht gebuchte Termine lassen sich nicht nachholen.</p>'; } },
    kuendigen: { t: "Abo kündigen", pose: "zeigt", k: "kuendigen kuendigung vertrag beenden abo laufzeit frist", mehr: ["abo", "kontakt"], link: ["Zur Kündigungsseite", "/kuendigen"],
      h: function () { return '<p>Das Abo läuft monatlich. Du kündigst bis spätestens 7 Tage vor Monatsende, sonst verlängert es sich um einen Monat.</p><p>Das geht online ohne Login oder per E-Mail. Eine Bestätigung bekommst du direkt.</p>'; } },
    shopclean: { t: "So funktioniert Shop & Clean", pose: "zeigt", k: "shop clean shopclean zelt popup pop up einkaufen nidder forum nidderau rewe minute minutenpreis stopp schluessel standgebuehr qr", tour: "shopclean", mehr: ["reservieren", "beleg"],
      h: function () { return '<p>Du gehst einkaufen, wir pflegen in der Zeit dein Auto im Zelt.</p><ol><li>QR-Code am Zelt scannen oder die Seite öffnen</li><li>Einkaufszeit schätzen, du siehst gleich den ungefähren Preis</li><li>Kennzeichen, Handynummer und Wünsche eintragen</li><li>Schlüssel abgeben, sobald dein Auto im Zelt steht. Erst ab dann läuft die Zeit</li><li>Am Ende auf <b>Stopp</b> drücken, bezahlen, Schlüssel abholen</li></ol>' +
        '<p>Abgerechnet wird pro Minute mit einem Mindestbetrag. Den aktuellen Preis siehst du immer oben auf der <a href="/shop-clean">Shop-&amp;-Clean-Seite</a>. Hol dein Auto nach dem Stopp zügig ab, sonst fällt nach einer kurzen Frist Standgebühr an.</p>'; } },
    reservieren: { t: "Platz bei Shop & Clean reservieren", pose: "zeigt", k: "reservieren reservierung platz 5 euro feste uhrzeit", tour: "shopclean", mehr: ["shopclean"],
      h: function () { return '<p>Mit einer Reservierung für <b>5 €</b> sicherst du dir eine feste Uhrzeit. Der Betrag wird am Zelt vom Pflegepreis abgezogen.</p><ul><li>Wir halten den Platz 15 Minuten frei, danach verfallen die 5 €</li><li>Bis 12 Stunden vorher sagst du kostenlos ab und bekommst die 5 € zurück</li></ul><p>Ohne Reservierung kannst du auch spontan vorbeikommen, wenn ein Platz frei ist.</p>'; } },
    beleg: { t: "Wo finde ich meinen Beleg?", pose: "sucht", k: "beleg quittung pdf rechnung wiederfinden status auto", mehr: ["shopclean", "kontakt"], link: ["Zu Shop & Clean", "/shop-clean"],
      h: function () { return '<p>Bei Shop &amp; Clean erscheint der Beleg direkt nach dem Bezahlen. Tipp auf „Beleg speichern“.</p><p>Deinen letzten Beleg holst du dir <b>60 Tage lang</b> wieder:</p><ol><li>Oben auf „Status ansehen“ tippen</li><li>Kennzeichen eingeben</li><li>Ist dein Besuch länger als 24 Stunden her, gib auch die letzten 4 Ziffern deiner Handynummer ein</li></ol>'; } },
    gutschein: { t: "Gutschein verschenken", pose: "jubelt", k: "gutschein geschenk verschenken geschenkgutschein einloesen", mehr: ["kontakt"], link: ["Zu den Gutscheinen", "/gutschein"],
      h: function () { return '<p>Den Wert bestimmst du selbst, ab 25 €. Ruf kurz an oder schreib uns, dann kommt der Gutschein per E-Mail oder als Karte.</p><p>Er gilt 3 Jahre, für alle Leistungen, und ist übertragbar.</p>'; } },
    minispiel: { t: "Rabatt im Minispiel", pose: "jubelt", k: "minispiel spiel rabatt prozent valu run gutscheincode sparen", mehr: ["pakete"], link: ["Minispiel starten", "/minispiel"],
      h: function () { return '<p>Je 30 Kilometer im Spiel gibt es 1 % Rabatt, höchstens 8 %. Fotografiere dein Ergebnis und zeig es beim Termin.</p><p>Der Rabatt gilt nur für BASIS und PREMIUM und nur, wenn du am selben Tag buchst.</p>'; } },
    firma: { t: "Angebote für Firmen", pose: "marke", k: "firma firmen gewerbe b2b flotte fuhrpark autohaus fitnessstudio vermietung mietwagen geschaeftskunden", mehr: ["kontakt"], link: ["Angebote für Firmen", "/b2b"],
      h: function () { return '<p>Wir arbeiten auch für Autohäuser, Fuhrparks, Vermietungen, Fitnessstudios und Supermärkte. Erst kommt eine kostenlose Besichtigung, dann ein Festpreis-Angebot.</p>'; } },
    kontakt: { t: "Lukas direkt fragen", pose: "hallo", k: "kontakt telefon anrufen whatsapp email mail nummer erreichen mensch lukas hilfe", mehr: [], link: ["WhatsApp schreiben", WA + encodeURIComponent("Hallo, ich habe eine Frage.")],
      h: function () { return '<p>Am schnellsten geht es per Telefon oder WhatsApp: ' + TEL + '.</p><p>Per E-Mail: <a href="mailto:info@carcarevalu.de">info@carcarevalu.de</a></p>'; } }
  };
  var START = { portal: ["pakete", "aufbereitung", "abo", "shopclean", "rechner", "ablauf"], index: ["rechner", "ablauf", "pakete", "abo", "shopclean", "wetter"], innenreinigung: ["pakete", "rechner", "groesse", "zusatz", "ablauf"], abo: ["abo", "abotermin", "kuendigen", "groesse"], "abo-termin": ["abotermin", "abo", "kuendigen", "absagen"], kuendigen: ["kuendigen", "abo", "kontakt"],
    aufbereitung: ["aufbereitung", "pakete", "zusatz", "ablauf"], einsatzgebiet: ["zonen", "rechner", "ort"], wetter: ["wetter", "frost", "absagen"], "shop-clean": ["shopclean", "reservieren", "beleg", "bezahlen"], gutschein: ["gutschein", "pakete", "kontakt"], minispiel: ["minispiel", "pakete", "rechner"], anfrage: ["zonen", "rechner", "kontakt"], b2b: ["firma", "kontakt"], autohaus: ["firma", "kontakt"], fitnessstudio: ["firma", "kontakt"], vermietung: ["firma", "kontakt"] };

  /* ---------- Touren. z = markierte Stelle, auf = Aufklappbereich öffnen ---------- */
  var TOUREN = {
    rechner: { name: "Preisrechner", seite: "index", url: "/#ccv-anfahrt", s: [
      { t: "1. Wo steht dein Auto?", z: ".calc .search", h: function () { return '<p>Tipp deinen Ort oder deine Postleitzahl ein und wähle ihn aus der Liste. Der Rechner übernimmt die Kilometer ab Limeshain und prüft gleich das Wetter für deinen Ort.</p><p>Probier es ruhig aus, ich warte hier.</p>'; } },
      { t: "2. Kilometer selbst einstellen", z: ".calc .krow", h: function () { return '<p>Dein Ort ist nicht dabei? Dann trag die Kilometer ein oder schieb den Regler. Gemeint ist nur die <b>einfache Strecke</b>, die Rückfahrt rechne ich selbst dazu.</p>'; } },
      { t: "3. Fahrzeugtyp wählen", z: "#ccv-typ", h: function () { var s = stand(); return '<p>Kleinwagen, Limousine, Kombi und kompakter SUV zahlen den Normalpreis. Bei großem SUV, Van, Siebensitzer, Transporter und Kleinbus kommen <b>39 %</b> dazu.</p><p>Gerade gewählt: <b>' + esc(s.typ) + '</b>, ' + (s.f > 1 ? 'also mit 39 % Aufschlag.' : 'also Normalpreis.') + '</p>'; } },
      { t: "4. Das kostet die Anfahrt", z: "#ccv-out", h: function () { return anfahrtText(stand().km); } },
      { t: "5. Dein Gesamtpreis", z: ".calc .ksum", h: function () { var s = stand(); return '<p>So setzt er sich gerade zusammen (' + esc(s.typ) + ', ' + s.km + ' km):</p>' + rechnung(s.km, s.f) + '<p>Anfahrt inklusive. Nur bei Frost am Termintag kommen ' + ganz(FROST.betrag) + ' dazu.</p>'; } },
      { t: "6. Wetter und Frost", z: "#wx-slot", auf: ".calc-more", h: function () { var w = window.CCV_WX || {}; return '<p>Hier siehst du die nächsten Samstage: grün ist gut, gelb unsicher, rot zu nass (ab ' + WETTER.rotAb + ' % Regen oder Gewitter). Bei Frost gilt die Pauschale von ' + ganz(FROST.betrag) + '.</p>' + (w.alleRot ? '<p><b>Gerade sind die Samstage für ' + esc(w.ort) + ' zu nass,</b> deshalb ist die Buchung gesperrt. Mit Garage oder Carport ruf kurz an: ' + TEL + '.</p>' : (w.geladen ? '' : '<p>Die Vorhersage erscheint, sobald du einen Ort oder Kilometer eingibst.</p>')); } },
      { t: "7. Alle Werte im Detail", z: ".calc .ktable", auf: ".calc-more", h: function () { return '<p>In dieser Tabelle steht alles, womit gerechnet wird. Und das sind alle Zonen, deine ist markiert:</p>' + zonenTabelle(stand().km); } },
      { t: "8. Jetzt buchen", z: ".calc .kgo", h: function () { var s = stand(); return s.z ? '<p>Tipp auf dein Paket. Die Seite zeigt dir vorher noch, was es im Abo kosten würde. Mit „Einzeln buchen“ öffnet sich der Kalender, schon passend zu deinem Fahrzeug und deiner Zone.</p><p>BASIS dauert 90 Minuten, PREMIUM 120.</p>' : '<p>Bei deiner Entfernung gibt es keinen festen Preis. Die Knöpfe führen dich deshalb zum Anfrageformular.</p>'; } }
    ] },
    pakete: { name: "Pakete", seite: "innenreinigung", url: "/innenreinigung", s: [
      { t: "1. Immer dabei", z: "#standards .std-g", h: function () { return '<p>Dampf und Desinfektion gibt es bei jedem Auto ohne Aufpreis.</p>'; } },
      { t: "2. BASIS, 90 Minuten", z: "#pakete .g2 > .card:nth-child(1)", h: function () { return '<p>Die gründliche Reinigung für den Alltag. Gut, wenn dein Auto regelmäßig gepflegt wird.</p>'; } },
      { t: "3. PREMIUM, 120 Minuten", z: "#pakete .g2 > .card.hi", h: function () { return '<p>Alles aus BASIS, dazu streifenfreie Scheiben, Lüftungsschlitze und Gurte. Für ' + ganz(P - B) + ' mehr bekommst du 30 Minuten extra.</p>'; } },
      { t: "4. Größeres Auto?", z: "#pakete .g2 + .g2 > .card:nth-child(1)", h: function () { return '<p>Für alles, was größer ist als ein normaler PKW, kommen 39 % dazu: BASIS ' + ganz(gross(B)) + ', PREMIUM ' + ganz(gross(P)) + '.</p>'; } },
      { t: "5. Zusatzleistungen", z: "#pakete .g2 + .g2 > .card:nth-child(2)", h: function () { return '<p>Leder, Geruch, Kindersitz oder Motorraum kannst du dazunehmen. Sag beim Termin einfach Bescheid.</p>'; } },
      { t: "6. Weiter zum Preis", z: "#pakete .card.hi .btn", h: function () { return '<p>Über „Preis berechnen“ kommst du zum Rechner. Dort siehst du den Endpreis mit Anfahrt und buchst direkt.</p>'; } }
    ] },
    abo: { name: "Pflege-Abo", seite: "abo", url: "/abo", s: [
      { t: "1. Komfort-Abo", z: "#abo-modelle > .card:nth-child(1)", h: function () { return '<p>Die Innenreinigung mit 90 Minuten als fester Monatstermin, für 40 € statt ' + ganz(B) + '.</p>'; } },
      { t: "2. Exklusiv-Paket", z: "#abo-modelle > .card:nth-child(2)", h: function () { return '<p>120 Minuten, zwei Reinigungen im Monat und die Polster-Auffrischung ist dabei. Gut für Vielfahrer und Familien.</p>'; } },
      { t: "3. So startest du", z: "section .steps", h: function () { return '<p>Modell wählen, online buchen, dann jeden Monat selbst einen Termin aussuchen. Bezahlt wird monatlich im Voraus.</p>'; } },
      { t: "4. Kündigen und absagen", z: "#abo-faq .wrap", h: function () { return '<p>Kündigen geht bis 7 Tage vor Monatsende, einen Termin verschieben bis 24 Stunden vorher kostenlos. Nicht genutzte Termine lassen sich nicht nachholen.</p>'; } }
    ] },
    aufbereitung: { name: "Aufbereitung", seite: "aufbereitung", url: "/aufbereitung", s: [
      { t: "1. Normal oder Aufbereitung?", z: "main .ktable", h: function () { return '<p>Hier siehst du den Unterschied. Bei der Aufbereitung nehmen wir uns mehr Zeit, dafür hängt der Preis vom Zustand ab.</p>'; } },
      { t: "2. Anfrage ausfüllen", z: "#anfrage form", h: function () { return '<p>Trag Kontakt, Fahrzeug, Anlass und Zustand ein. Je genauer, desto besser passt das Angebot.</p>'; } },
      { t: "3. Absenden", z: "#anfrage form button[type=submit]", h: function () { return '<p>Die Anfrage kostet nichts. In der Regel bekommst du am selben Tag ein Festpreis-Angebot. Fotos schickst du am besten per WhatsApp an ' + TEL + '.</p>'; } }
    ] },
    shopclean: { name: "Shop & Clean", seite: "shop-clean", url: "/shop-clean", s: [
      { t: "1. Der Preis", z: "#ccv-zelt .price-row", h: function () { return '<p>Links steht der Mindestbetrag und wie viele Minuten er abdeckt. Danach zählt jede angefangene Minute zum Preis rechts.</p>'; } },
      { t: "2. Was du bekommst", z: "#ccv-zelt .cz-get", h: function () { return '<p>Je länger du einkaufst, desto mehr schaffen wir. Dampf und Desinfektion sind immer dabei.</p>'; } },
      { t: "3. Platz reservieren", z: '#ccv-zelt [data-act="toRes"]', h: function () { return '<p>Für 5 € sicherst du dir eine feste Uhrzeit. Der Betrag wird später vom Pflegepreis abgezogen. Bis 12 Stunden vorher sagst du kostenlos ab.</p>'; } },
      { t: "4. Der Ablauf", z: "#ccv-zelt .cz-steps", h: function () { return '<p>Die Zeit startet erst, wenn du den Schlüssel abgegeben hast. Sie endet, sobald du auf Stopp drückst. Auf dem Handy siehst du die ganze Zeit mit, was es kostet.</p>'; } },
      { t: "5. Nach dem Stopp", z: "#ccv-zelt .sc-col .warn", h: function () { return '<p>Komm zügig zum Auto und bezahl online oder mit Karte. Danach bekommst du deinen Schlüssel zurück. Wer zu lange wartet, zahlt Standgebühr.</p>'; } },
      { t: "6. Loslegen", z: '#ccv-zelt [data-act="acc1"]', h: function () { return '<p>Am Zelt liest du die Bedingungen, setzt beide Haken und tippst auf „Los geht’s“.</p>'; } },
      { t: "7. Status und Beleg", z: '#ccv-zelt .status-btn, #ccv-zelt [data-act="find"]', h: function () { return '<p>Seite geschlossen? Tipp hier und gib dein Kennzeichen ein. Dann siehst du, wie weit wir sind, und nach dem Bezahlen 60 Tage lang deinen Beleg.</p>'; } }
    ] }
  };

  /* Alle Bereiche der Website, läuft auf jeder Seite. z leuchtet, wenn die Stelle gerade zu sehen ist */
  function bereich(t, pfad, text, knopf) {
    var p = pfad.replace("/", "");
    return { t: t, z: 'header nav.desk a[href*="' + p + '"]:not(.btn), main a.card.link[href*="' + p + '"]:not([href*="abo-termin"]), a.tile[href*="' + p + '"]', h: function () { return '<p>' + text + '</p>' + (seite === p ? '<p><b>Hier bist du gerade.</b></p>' : '<p><a class="fu-b" href="' + pfad + '">' + knopf + '</a></p>'); } };
  }
  TOUREN.kategorien = { name: "Alle Bereiche", seite: "*", s: [
    bereich("Innenreinigung", "/innenreinigung", "Für den Alltag: Wir kommen zu dir und machen dein Auto innen sauber. BASIS " + ganz(B) + ", PREMIUM " + ganz(P) + ".", "Pakete ansehen"),
    bereich("Aufbereitung", "/aufbereitung", "Wenn normal reinigen nicht reicht: Flecken, Tierhaare, Geruch, Leasingrückgabe oder Verkauf. Du bekommst ein Festpreis-Angebot.", "Zur Aufbereitung"),
    bereich("Pflege-Abo", "/abo", "Jeden Monat gepflegt und günstiger als einzeln, ab 40 €. Komfort-Abo oder Exklusiv-Paket, monatlich kündbar.", "Abos ansehen"),
    bereich("Shop & Clean", "/shop-clean", "Du kaufst ein, wir pflegen dein Auto im Zelt am Nidder Forum. Bezahlt wird nach Minuten.", "Zu Shop & Clean"),
    bereich("Ergebnisse", "/ergebnisse", "Echte Vorher-Nachher-Bilder aus unseren Aufträgen.", "Bilder ansehen"),
    { t: "Preisrechner", z: "#ccv-anfahrt", h: function () { return '<p>Ort und Fahrzeugtyp eingeben, und du siehst sofort deinen Endpreis mit Anfahrt.</p><p><button type="button" class="fu-b" data-tour="rechner">Rechner erklären lassen</button></p>'; } },
    { t: "Und außerdem", z: ".fu-nie", h: function () { return '<div class="fu-reihe"><a class="fu-b" href="/gutschein">Gutschein verschenken</a><a class="fu-b" href="/minispiel">Minispiel mit Rabatt</a><a class="fu-b" href="/b2b">Angebote für Firmen</a><a class="fu-b" href="/einsatzgebiet">Einsatzgebiet</a></div>'; } }
  ] };

  /* ---------- Suche ---------- */
  function norm(s) { return String(s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9 ]+/g, " "); }
  var FUELL = " ich du ihr wir mein meine meinen dein der die das den dem ein eine einen ist sind und oder wie wo was wann bei fuer mit auf im in am zu zum zur von kann muss es mir mich bitte hat habe haben gibt man nach an auch noch wird ";
  function suchen(frage) {
    var w = norm(frage).split(/\s+/).filter(function (x) { return x.length > 1 && FUELL.indexOf(" " + x + " ") < 0; });
    return Object.keys(THEMEN).map(function (id) {
      var k = norm(THEMEN[id].k + " " + THEMEN[id].t).split(/\s+/), n = 0;
      w.forEach(function (x) { var b = 0; k.forEach(function (y) { if (x === y) b = Math.max(b, 3); else if (x.length > 3 && y.length > 3 && (x.indexOf(y) === 0 || y.indexOf(x) === 0)) b = Math.max(b, 2); else if (x.length > 4 && y.length > 4 && (x.indexOf(y) > 0 || y.indexOf(x) > 0)) b = Math.max(b, 1); }); n += b; });
      return { id: id, n: n };
    }).filter(function (x) { return x.n > 1; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 4);
  }

  /* ---------- Fenster ---------- */
  var html = document.documentElement, knopf, gr = null, hilfe, tour, ring, T = null, uhr = 0, letzte = "";
  function neu(tag, cls, inhalt) { var e = document.createElement(tag); if (cls) e.className = cls; if (inhalt != null) e.innerHTML = inhalt; return e; }
  function figur(box, pose) { if (box.dataset.pose === pose) return; box.dataset.pose = pose; box.replaceChildren(F.fuchsBueste(pose)); }
  function knoepfe(ids) { return '<div class="fu-reihe">' + ids.map(function (id) { return '<button type="button" class="fu-b" data-thema="' + id + '">' + THEMEN[id].t.replace(/&/g, "&amp;") + '</button>'; }).join("") + '</div>'; }

  function hilfeBauen() {
    if (hilfe) return;
    hilfe = neu("aside", "fu fu-hilfe", '<div class="fu-figur"></div><div class="fu-karte"><div class="fu-kopf"><button type="button" data-fu="start" hidden>← Übersicht</button><b>Dein Helfer bei CAR CARE VALU</b><button type="button" data-fu="zu" aria-label="Fuchs schließen">✕</button></div>' +
      '<div class="fu-text" tabindex="-1" aria-live="polite"></div><form class="fu-frage"><input type="search" aria-label="Deine Frage an den Fuchs" placeholder="Frag mich, z. B. Frost" autocomplete="off" maxlength="120"><button class="fu-b haupt">Fragen</button></form></div>');
    hilfe.setAttribute("role", "dialog"); hilfe.setAttribute("aria-label", "Der Fuchs erklärt die Website"); hilfe.hidden = true;
    document.body.appendChild(hilfe);
    hilfe.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); var i = hilfe.querySelector("input"); if (i.value.trim()) { antwort(i.value.trim()); i.value = ""; i.blur(); } });
  }
  function zeige(pose, inhalt, start) {
    hilfeBauen(); tourEnde(); grussWeg(); hilfe.hidden = false; html.classList.add("fu-an");
    figur(hilfe.querySelector(".fu-figur"), pose);
    hilfe.querySelector('[data-fu="start"]').hidden = !!start;
    var t = hilfe.querySelector(".fu-text"); t.innerHTML = inhalt; t.scrollTop = 0; t.focus({ preventScroll: true });
  }
  var KAL = "https://app.acuityscheduling.com/schedule.php?owner=37613678&appointmentType=";
  function extern(href, text, cls) { return '<a class="fu-b ' + (cls || "") + '" target="_blank" rel="noopener" href="' + href + '">' + text + '</a>'; }
  function aboTermin() { // Bestandskunden: normaler Termin + Abo-Code. Nicht die Kauf-Links der Abos verwenden!
    zeige("zeigt", '<h2>Welches Abo hast du?</h2><p>Ich bringe dich direkt zum Kalender.</p><div class="fu-reihe">' +
      extern(KAL + "87583879", "Komfort-Abo, 90 Minuten", "haupt") + extern(KAL + "87583912", "Exklusiv-Paket, 120 Minuten", "haupt") + '</div>' +
      '<p><b>Wichtig:</b> Gib beim Buchen deinen <b>Abo-Code</b> ein, dann musst du den Termin nicht extra bezahlen. Er steht in der E-Mail zu deinem Abo.</p><p>Code nicht zur Hand? Ruf kurz an: ' + TEL + '.</p>' +
      '<span class="fu-lab">Passt dazu</span>' + knoepfe(["absagen", "kuendigen", "abo"]));
  }
  /* Besucher wählt selbst, wie oft der Fuchs grüßt: immer (jedes Mal auf der Startseite), woche (Standard), nie */
  function wann() { try { var w = localStorage.getItem("ccv_fuchs_wann"); return w === "immer" || w === "nie" ? w : "woche"; } catch (e) { return "woche"; } }
  function wannWahl() {
    return '<div class="fu-wann" role="group" aria-label="Wie oft soll der Fuchs dich begrüßen?"><span class="fu-lab">Wie oft soll ich dich begrüßen?</span><div>' +
      [["immer", "Jedes Mal"], ["woche", "1× pro Woche"], ["nie", "Nie"]].map(function (x) { return '<button type="button" data-fu="wann" data-wann="' + x[0] + '" aria-pressed="' + (wann() === x[0]) + '">' + x[1] + '</button>'; }).join("") + '</div></div>';
  }
  function wannSetzen(b) {
    try { localStorage.setItem("ccv_fuchs_wann", b.dataset.wann); } catch (e) {}
    if (b.dataset.wann === "woche") ruhe();
    b.parentNode.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  }
  function gruss() {
    if (html.classList.contains("fu-an") || gr) return;
    var sc = seite === "shop-clean";
    gr = neu("aside", "fu fu-gruss", '<div class="fu-figur"></div><div class="fu-karte"><div class="fu-kopf"><b>Dein Helfer bei CAR CARE VALU</b><button type="button" data-fu="nein" aria-label="Begrüßung schließen">✕</button></div>' +
      '<div class="fu-text"><h2>Hi, ich bin der Fuchs! Brauchst du Hilfe?</h2><div class="fu-reihe">' +
      (sc ? '<button type="button" class="fu-b haupt" data-tour="shopclean">Ja, erklär mir Shop &amp; Clean</button>' : '<button type="button" class="fu-b haupt" data-tour="kategorien">Ja, zeig mir alles</button><button type="button" class="fu-b" data-tour="rechner">Preis berechnen</button>') +
      '<button type="button" class="fu-b" data-fu="start">Ich habe eine Frage</button></div>' +
      (sc ? '' : '<p>Schon Abo-Kunde und du brauchst einen neuen Termin?</p><div class="fu-reihe"><button type="button" class="fu-b haupt" data-fu="abo">Ja, Abo-Termin buchen</button></div>') +
      '<button type="button" class="fu-nein" data-fu="nein">Nein danke, ich schaue mich um</button>' + wannWahl() + '</div></div>');
    gr.setAttribute("role", "region"); gr.setAttribute("aria-label", "Begrüßung vom Fuchs");
    figur(gr.querySelector(".fu-figur"), "hallo"); document.body.appendChild(gr); html.classList.add("fu-an");
  }
  function grussWeg() { if (!gr) return; gr.remove(); gr = null; html.classList.remove("fu-an"); }
  function startseite() {
    var a = START[seite] || START.index, rest = Object.keys(THEMEN).filter(function (x) { return a.indexOf(x) < 0; });
    var hier = Object.keys(TOUREN).filter(function (x) { return TOUREN[x].seite === seite; }), mehr = Object.keys(TOUREN).filter(function (x) { return TOUREN[x].seite !== seite && TOUREN[x].seite !== "*"; });
    zeige("hallo", '<h2>Hi, ich bin der Fuchs!</h2><p>Ich erkläre dir, wie hier alles funktioniert. Such dir etwas aus oder stell mir unten eine Frage. Wo auf der Seite mein <b>Fuchsschwanz</b> hervorschaut, kannst du mich auch direkt antippen.</p>' +
      '<div class="fu-reihe">' + hier.map(function (x) { return '<button type="button" class="fu-b haupt" data-tour="' + x + '">Zeig mir: ' + esc(TOUREN[x].name) + '</button>'; }).join("") + '<button type="button" class="fu-b" data-tour="kategorien">Alle Bereiche zeigen</button><button type="button" class="fu-b" data-fu="abo">Abo-Termin buchen</button></div>' +
      '<span class="fu-lab">Passend zu dieser Seite</span>' + knoepfe(a) +
      '<span class="fu-lab">Geführte Touren auf anderen Seiten</span><div class="fu-reihe">' + mehr.map(function (x) { return '<button type="button" class="fu-b" data-tour="' + x + '">' + esc(TOUREN[x].name) + '</button>'; }).join("") + '</div>' +
      '<span class="fu-lab">Alle Themen</span>' + knoepfe(rest) + wannWahl(), true);
  }
  function thema(id) {
    var x = THEMEN[id]; if (!x) return startseite(); if (id === "abotermin") return aboTermin();
    zeige(x.pose, '<h2>' + x.t.replace(/&/g, "&amp;") + '</h2>' + x.h() +
      (x.tour || x.link ? '<div class="fu-reihe">' + (x.tour ? '<button type="button" class="fu-b haupt" data-tour="' + x.tour + '">Zeig es mir auf der Seite</button>' : '') +
        (x.link ? '<a class="fu-b haupt" href="' + x.link[1] + '"' + (/^http/.test(x.link[1]) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(x.link[0]) + '</a>' : '') + '</div>' : '') +
      (x.mehr.length ? '<span class="fu-lab">Passt dazu</span>' + knoepfe(x.mehr) : ''));
  }
  function antwort(frage) {
    var l = suchen(frage);
    if (l.length && (l.length === 1 || l[0].n > l[1].n)) return thema(l[0].id);
    if (l.length) return zeige("sucht", '<h2>Meinst du das hier?</h2>' + knoepfe(l.map(function (x) { return x.id; })) + '<p>Nichts dabei? <a href="' + WA + encodeURIComponent("Hallo, ich habe eine Frage: " + frage) + '" target="_blank" rel="noopener">Schick deine Frage per WhatsApp</a>.</p>');
    zeige("sucht", '<h2>Da bin ich überfragt.</h2><p>Dazu habe ich keine sichere Antwort, und raten will ich nicht. Lukas weiß es:</p><div class="fu-reihe"><a class="fu-b haupt" target="_blank" rel="noopener" href="' + WA + encodeURIComponent("Hallo, ich habe eine Frage: " + frage) + '">Frage per WhatsApp schicken</a></div><p>Oder ruf an: ' + TEL + '</p><span class="fu-lab">Das kann ich dir erklären</span>' + knoepfe(START[seite] || START.index));
  }
  function zu() { tourEnde(); if (hilfe) hilfe.hidden = true; html.classList.remove("fu-an"); if (knopf) knopf.focus({ preventScroll: true }); }

  /* ---------- Tour ---------- */
  function sichtbar(e) { return !!e && e.getClientRects().length > 0; }
  function ziel() { var l = document.querySelectorAll(T.s[T.i].z); for (var i = 0; i < l.length; i++) if (sichtbar(l[i])) return l[i]; return null; }
  function tourStart(id) {
    var t = TOUREN[id];
    if (t.seite !== "*" && t.seite !== seite) { if (portal && t.seite === "index") return insHaupt(id);
      try { sessionStorage.setItem("ccv_fuchs_tour", id); } catch (e) {} (portal ? eltern : window).location.href = t.url; return; }
    tourEnde(); grussWeg(); if (hilfe) hilfe.hidden = true;
    t.s.forEach(function (x) { var d = x.auf && $(x.auf); if (d) d.open = true; });
    T = { id: id, i: 0, s: t.s.slice(), name: t.name };
    if (t.seite !== "*") T.s = T.s.filter(function (x, i) { T.i = i; T.s = t.s; return ziel(); }); T.i = 0;
    if (!T.s.length) { T = null; return zeige("sucht", '<h2>Gerade geht das nicht.</h2><p>Du bist mitten in einem Vorgang, deshalb sehe ich die Stellen nicht. Geh zurück zum Start der Seite und versuch es noch mal. Oder lies es hier nach:</p>' + knoepfe(START[seite] || START.index)); }
    html.classList.add("fu-an", "fu-tourt");
    ring = neu("div", "fu-ring"); ring.hidden = true;
    tour = neu("aside", "fu fu-tour", '<div class="fu-figur"></div><div class="fu-karte"><div class="fu-kopf"><b></b><button type="button" data-fu="zu" aria-label="Tour beenden">✕</button></div><div class="fu-bar" aria-hidden="true"></div><div class="fu-text" tabindex="-1" aria-live="polite"></div><div class="fu-knoepfe"><button type="button" class="fu-b" data-fu="vor">Zurück</button><button type="button" class="fu-b haupt" data-fu="weiter"></button></div></div>');
    tour.setAttribute("role", "dialog"); tour.setAttribute("aria-label", "Tour: " + t.name);
    document.body.append(ring, tour);
    uhr = setInterval(takt, 200); window.addEventListener("scroll", ringSetzen, { passive: true }); window.addEventListener("resize", ringSetzen);
    schritt();
  }
  function insHaupt(id) { // Auswahlseite schließen und die Tour auf der Startseite dahinter starten
    var w = eltern, d = w.document.getElementById("ccv-willkommen");
    w.setTimeout(function () { if (d) d.close(); w.CCV_FUCHS.tour(id); }, 0);
  }
  F.tour = tourStart;
  function tourEnde() {
    if (!T) return; T = null; clearInterval(uhr); window.removeEventListener("scroll", ringSetzen); window.removeEventListener("resize", ringSetzen);
    tour.remove(); ring.remove(); tour = ring = null; html.classList.remove("fu-tourt");
  }
  function schritt() {
    var s = T.s[T.i]; letzte = "";
    figur(tour.querySelector(".fu-figur"), ["zeigt", "prueft", "sucht"][T.i % 3]);
    tour.querySelector(".fu-kopf b").textContent = T.name + " · " + (T.i + 1) + " von " + T.s.length;
    tour.querySelector(".fu-bar").innerHTML = T.s.map(function (_, i) { return '<span' + (i <= T.i ? ' class="on"' : '') + '></span>'; }).join("");
    tour.querySelector('[data-fu="vor"]').style.visibility = T.i ? "" : "hidden";
    tour.querySelector('[data-fu="weiter"]').textContent = T.i === T.s.length - 1 ? "Fertig" : "Weiter";
    takt(); var t = tour.querySelector(".fu-text"); t.scrollTop = 0; t.focus({ preventScroll: true });
    hinrollen(); if (s.auf) setTimeout(function () { if (T && T.s[T.i] === s) hinrollen(); }, 450);
  }
  function takt() { // Text rechnet live mit, wenn im Rechner etwas geändert wird
    if (!T) return; var s = T.s[T.i], h = '<h2>' + s.t + '</h2>' + s.h();
    if (h !== letzte) { letzte = h; tour.querySelector(".fu-text").innerHTML = h; }
    ringSetzen();
  }
  function grenze() { // unterer Rand des freien Bereichs: am PC liegt der Fuchs links, stört also nur, wenn die Stelle darüber liegt
    var k = tour.querySelector(".fu-karte").getBoundingClientRect(), z = ziel(), r = z && z.getBoundingClientRect();
    var f = window.innerWidth <= 620 ? tour.querySelector(".fu-figur").getBoundingClientRect().top + 20 : k.top;
    return r && r.left > k.right ? window.innerHeight - 10 : f - 8;
  }
  function kopfUnten(z) { if (z && z.closest("header")) return 3; var h = $("header"); return (h ? Math.max(0, h.getBoundingClientRect().bottom) : 0) + 8; }
  function ringSetzen() {
    if (!T || !ring) return; var z = ziel(); if (!z) { ring.hidden = true; return; }
    var r = z.getBoundingClientRect(), p = 7, o = Math.max(r.top - p, kopfUnten(z)), u = Math.min(r.bottom + p, grenze());
    if (u - o < 14) { ring.hidden = true; return; }
    ring.hidden = false; ring.style.left = Math.max(2, r.left - p) + "px"; ring.style.top = o + "px";
    ring.style.width = Math.min(r.width + 2 * p, html.clientWidth - 4) + "px"; ring.style.height = u - o + "px";
  }
  function hinrollen() {
    var z = ziel(); if (!z || z.closest("header")) return; var r = z.getBoundingClientRect(), o = kopfUnten() + 8, platz = grenze() - o;
    var y = r.height > platz - 14 ? o + 6 : o + (platz - r.height) / 2;
    window.scrollTo({ top: Math.max(0, window.pageYOffset + r.top - y), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function fertig() {
    var n = T.name; var id = T.id; tourEnde();
    zeige("jubelt", '<h2>Geschafft!</h2><p>Jetzt kennst du ' + (id === "rechner" ? "den Preisrechner" : id === "pakete" ? "die Pakete" : id === "abo" ? "das Pflege-Abo" : id === "aufbereitung" ? "den Weg zur Aufbereitung" : id === "kategorien" ? "alle Bereiche" : esc(n)) + '. Hast du noch eine Frage?</p>' + knoepfe(START[seite] || START.index) + '<div class="fu-reihe"><button type="button" class="fu-b haupt" data-fu="zu">Alles klar, danke</button></div>');
  }

  /* ---------- Fuchsschwänze: schauen hinter Kästen hervor, Antippen öffnet die passende Erklärung ----------
     [Stelle, Thema, Art]. Ohne Art sitzt der Schwanz im Kasten, "vor" setzt ihn vor das Element (bei Listen, Tabellen, Feldern), "platz" macht darüber zusätzlich Platz */
  var STELLEN = {
    index: [[".calc", "rechner"], [".calc .krow", "zonen", "vor"], ["#ccv-typ", "groesse", "vor"], [".calc-more", "wetter", "platz"], [".abostrip-in", "abo"], ["ol.steps", "ablauf", "vor"]],
    innenreinigung: [["#pakete .g2 > .card:nth-child(1)", "pakete"], ["#pakete .card.hi", "pakete"], ["#pakete .g2 + .g2 > .card:nth-child(1)", "groesse"], ["#pakete .g2 + .g2 > .card:nth-child(2)", "zusatz"]],
    abo: [["#abo-modelle > .card:nth-child(1)", "abo"], ["#abo-modelle > .card:nth-child(2)", "abo"], ["ol.steps", "abotermin", "vor"], ["#abo-faq details", "kuendigen", "vor"]],
    "abo-termin": [["#abo-code", "abotermin"]],
    aufbereitung: [["main .ktable", "aufbereitung", "vor"], ["main .alt .chips", "zusatz", "vor"], ["#anfrage form", "aufbereitung"]],
    einsatzgebiet: [["#karte", "zonen", "vor"], ["main .g3 > .card:last-child", "zonen"]],
    wetter: [["main .block:nth-of-type(2)", "wetter"], ["main .block:nth-of-type(4)", "frost"], ["main .block.hi", "absagen"]],
    gutschein: [["main .g3 > .card:nth-child(1)", "gutschein"], ["main .g2 > .card:nth-child(1)", "gutschein"]],
    minispiel: [["#ccv-game", "minispiel", "vor"]], anfrage: [["#anfrage-form", "zonen"]],
    b2b: [["#leistungen .g2 > .card:nth-child(1)", "firma"], ["#supermarkt ol.steps", "shopclean", "vor"], ["main form", "firma"]],
    autohaus: [["ol.steps", "firma", "vor"]], fitnessstudio: [["ol.steps", "firma", "vor"]], vermietung: [["#anfrage .card", "firma"]],
    "shop-clean": [["#ccv-zelt .price-row", "shopclean"], ["#ccv-zelt .cz-get", "shopclean"], ["#ccv-zelt .cz-card.belegung", "reservieren"], ["#ccv-zelt .cz-card:has(.cz-steps)", "shopclean"], ["#ccv-zelt .sc-col > .warn", "bezahlen"], ["#ccvFPlate", "beleg", "vor"]]
  };
  function schwaenze() {
    (STELLEN[seite] || []).concat([["main .std-g", "dampf"]]).forEach(function (x) {
      var e; try { e = $(x[0]); } catch (f) { return; }
      if (!e) return;
      var da = x[2] ? e.previousElementSibling : e.querySelector(":scope > .fu-schwanz");
      if (da && /fu-(schwanz|anker)/.test(da.className)) return;
      var b = neu("button", "fu-schwanz", '<img src="/images/fuchs/schwanz.webp" alt="" width="46" height="43"><i aria-hidden="true">?</i>');
      b.type = "button"; b.title = "Was ist das? Frag den Fuchs"; b.setAttribute("aria-label", "Fuchs fragen: " + THEMEN[x[1]].t);
      b.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); thema(x[1]); });
      if (x[2]) {
        var a = neu("div", "fu-anker"), luecke = parseFloat(getComputedStyle(e.parentNode).rowGap) || 0, eltern = getComputedStyle(e.parentNode).display;
        b.style.bottom = -(parseFloat(getComputedStyle(e).marginTop) || 0) + "px";
        if (/flex|grid/.test(eltern)) a.style.marginBottom = -luecke + "px";
        if (x[2] === "platz") a.style.height = "38px";
        a.style.maxWidth = getComputedStyle(e).maxWidth;
        a.appendChild(b); e.parentNode.insertBefore(a, e);
      } else { if (getComputedStyle(e).position === "static") e.style.position = "relative"; e.appendChild(b); }
    });
  }
  if (portal) html.classList.add("fu-portal"); else schwaenze();
  if (seite === "shop-clean" && $("#ccv-zelt")) new MutationObserver(schwaenze).observe($("#ccv-zelt"), { childList: true }); // die App dort zeichnet ihre Seite immer wieder neu; so sitzen die Schwänze noch vor dem nächsten Bild

  /* ---------- Start ---------- */
  document.addEventListener("click", function (e) {
    var a0 = portal && e.target.closest && e.target.closest(".fu a[href]"); if (a0 && !a0.target) a0.target = "_top";
    var b = e.target.closest && e.target.closest("[data-fu],[data-thema],[data-tour]"); if (!b || !b.closest(".fu")) return;
    if (b.dataset.thema) return thema(b.dataset.thema);
    if (b.dataset.tour) return tourStart(b.dataset.tour);
    var a = b.dataset.fu;
    if (a === "zu") zu(); else if (a === "nein") { ruhe(); grussWeg(); } else if (a === "wann") wannSetzen(b); else if (a === "abo") aboTermin(); else if (a === "start") startseite();
    else if (a === "vor" && T && T.i) { T.i--; schritt(); }
    else if (a === "weiter" && T) { if (T.i < T.s.length - 1) { T.i++; schritt(); } else fertig(); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && html.classList.contains("fu-an") && !document.querySelector(".pm-ov.open")) { if (gr) { ruhe(); grussWeg(); } else zu(); } });

  if (!$(".wa")) document.body.classList.add("fu-solo");
  knopf = neu("button", "", ""); knopf.id = "fu-knopf"; knopf.type = "button"; knopf.setAttribute("aria-label", "Fuchs fragen: So funktioniert die Website");
  knopf.append(F.fuchsKopf(), neu("i", "", "?")); knopf.addEventListener("click", startseite);
  document.body.appendChild(knopf);

  var offen = null; try { offen = sessionStorage.getItem("ccv_fuchs_tour"); sessionStorage.removeItem("ccv_fuchs_tour"); } catch (e) {}
  if (offen && TOUREN[offen] && TOUREN[offen].seite === seite) setTimeout(function () { tourStart(offen); }, seite === "shop-clean" ? 1600 : 700);
  else begruessen();

  /* Begrüßung: einmal pro Besuch, nach „Nein danke“ 7 Tage Ruhe, außer der Besucher hat etwas anderes gewählt (siehe wann). Nicht auf Rechtsseiten, im Spiel oder mitten in einem Auftrag */
  function ruhe() { try { localStorage.setItem("ccv_fuchs_ruhe", String(Date.now())); } catch (e) {} }
  function begruessen() {
    if (["impressum", "datenschutz", "agb", "widerruf", "kuendigen", "minispiel", "abo-termin"].indexOf(seite) >= 0) return;
    var w = wann(), vorher = null; if (w === "nie") return;
    try {
      vorher = sessionStorage.getItem("ccv_fuchs_gruss");
      if (w === "immer") { if (vorher && !portal && seite !== "index") return; }
      else if (vorher || Date.now() - Number(localStorage.getItem("ccv_fuchs_ruhe") || 0) < 7 * 864e5) return;
      if (seite === "shop-clean" && (location.search || localStorage.getItem("ccvShopClean.meinAuftrag"))) return;
    } catch (e) { return; }
    var warten = setInterval(function () { // erst wenn das Intro zu ist und kein anderes Fenster offen steht
      if (document.querySelector("#ccv-willkommen,.pm-ov") || document.hidden || html.dataset.scene) return;
      clearInterval(warten);
      try { if (sessionStorage.getItem("ccv_fuchs_gruss") !== vorher || wann() === "nie") return; } catch (e) {} // schon auf der Auswahlseite begrüßt
      setTimeout(function () { if (document.querySelector(".pm-ov")) return; try { sessionStorage.setItem("ccv_fuchs_gruss", String(Date.now())); } catch (e) {} gruss(); }, 900);
    }, 300);
  }
})();
