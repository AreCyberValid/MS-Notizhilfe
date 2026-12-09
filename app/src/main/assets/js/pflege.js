/* =============================================================
 * SchubWaechter - pflege.js
 * Fenster: window.Pflege
 * Medikamente, Einnahmen-Kalender, Termine, Notizen, Arzt-Fragen,
 * Diktat und Sprachmemos.
 * Anzeige und Eingabe: alles Speichern laeuft ueber die Rueckrufe
 * aus init(). Eigene Feldnamen gibt es nicht: benutzt werden die
 * Schluessel aus kern.js (normalisiereMedikament, normalisiereEinnahme,
 * normalisiereTermin, normalisiereNotiz, normalisiereAudio).
 * Kein Netzwerk, kein fetch, kein XMLHttpRequest. Diktat laeuft nur
 * ueber die Android-Bruecke; ohne Bruecke gibt es eine Ruh-Meldung.
 * Syntax: altes Android-WebView (nur var und Funktionsdeklarationen).
 * ============================================================= */
(function () {
  'use strict';

  var PFLEGE_VERSION = '1.0.0';

  var TAGE_MS = 86400000;

  var WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  var MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

  var MEDI_ARTEN = [
    { wert: 'dmt', text: 'DMT (Basistherapie)' },
    { wert: 'bedarf', text: 'Bedarfsmedikament' },
    { wert: 'sonstig', text: 'Sonstiges Mittel' }
  ];

  var MEDI_RHYTHMEN = [
    { wert: 'taeglich', text: 'Täglich' },
    { wert: 'woechentlich', text: 'Wöchentlich' },
    { wert: 'monatlich', text: 'Monatlich' },
    { wert: 'nachBedarf', text: 'Nach Bedarf' }
  ];

  var TERMIN_ARTEN = [
    { wert: 'mrt', text: 'MRT' },
    { wert: 'infusion', text: 'Infusion' },
    { wert: 'blutkontrolle', text: 'Blutkontrolle' },
    { wert: 'kortisonstoss', text: 'Kortisonstoß' },
    { wert: 'arzttermin', text: 'Arzttermin' },
    { wert: 'reha', text: 'Reha' }
  ];

  var LESIONEN = [
    { wert: 'ja', text: 'Ja' },
    { wert: 'nein', text: 'Nein' },
    { wert: 'unbekannt', text: 'Unbekannt' }
  ];

  var KONTRAST = [
    { wert: 'ja', text: 'Mit Kontrastmittel' },
    { wert: 'nein', text: 'Ohne Kontrastmittel' },
    { wert: 'offen', text: 'Noch offen' }
  ];

  var HINWEIS_BRUECKE = 'Diktat ist nur in der App verfügbar.';
  var HINWEIS_MEMO = 'Sprachmemo ist nur in der App oder im Browser möglich.';
  var HINWEIS_VERMUTUNG = 'Das ist eine Vermutung, kein Befund.';

  /* interner Zustand dieser Datei */
  var konfigur = {};
  var letzterZustand = null;
  var kalMonatTs = null;
  var diktatLaeuft = false;
  var memoLaeuft = false;
  var memoQuelle = '';
  var memoStartTs = 0;
  var memoRekorder = null;
  var memoStrom = null;
  var memoStuecke = null;
  var notizFeld = null;
  var notizEntwurf = '';
  var notizFrageAn = false;
  var empfangVorherSprache = null;
  var empfangVorherAudio = null;
  var feldFortschritt = 0;

  /* ---------------- Kleine Helfer ---------------- */

  function textVon(wert) {
    if (wert === null || wert === void 0) return '';
    if (typeof wert === 'string') return wert;
    if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert);
    return '';
  }

  function zahlVon(wert) {
    if (typeof wert === 'number') {
      if (isNaN(wert) || !isFinite(wert)) return null;
      return wert;
    }
    if (typeof wert === 'string') {
      var sauber = wert.replace(/[^0-9.,\-]/g, '').replace(',', '.');
      var n = parseFloat(sauber);
      if (isNaN(n) || !isFinite(n)) return null;
      return n;
    }
    return null;
  }

  function istObjekt(wert) {
    return !!wert && typeof wert === 'object' && !(wert instanceof Array);
  }

  function istListe(wert) {
    return (wert instanceof Array) || (Object.prototype.toString.call(wert) === '[object Array]');
  }

  function enthaelt(liste, wert) {
    if (!istListe(liste)) return false;
    var i;
    for (i = 0; i < liste.length; i++) {
      if (liste[i] === wert) return true;
    }
    return false;
  }

  function wahrOderFalse(wert) {
    return wert === true || wert === 'true' || wert === 1;
  }

  function klemmZahl(wert, unten, oben, standard) {
    var z = zahlVon(wert);
    if (z === null) return standard;
    if (z < unten) return unten;
    if (z > oben) return oben;
    return z;
  }

  function kurzText(text, laenge) {
    var t = textVon(text);
    if (t.length <= laenge) return t;
    return t.substring(0, laenge - 1) + '…';
  }

  function optionText(optionen, wert, fallback) {
    if (!istListe(optionen)) return textVon(wert);
    var i;
    for (i = 0; i < optionen.length; i++) {
      if (optionen[i] && optionen[i].wert === wert) return optionen[i].text;
    }
    return textVon(fallback) === '' ? textVon(wert) : textVon(fallback);
  }

  /* ---------------- DOM-Grundlagen ---------------- */

  function dokument() {
    if (typeof document !== 'undefined' && document) return document;
    return null;
  }

  function finde(id) {
    var d = dokument();
    if (!d || !d.getElementById) return null;
    try {
      return d.getElementById(id);
    } catch (e) {
      return null;
    }
  }

  function baue(tag, klassen, text) {
    var d = dokument();
    if (!d || !d.createElement) return null;
    var el = d.createElement(tag);
    el.className = textVon(klassen);
    if (text !== null && text !== void 0) {
      if (el.textContent !== void 0) el.textContent = textVon(text);
      else el.appendChild(d.createTextNode(textVon(text)));
    }
    return el;
  }

  function horche(el, wirkung) {
    if (!el || !el.addEventListener) return;
    try {
      el.addEventListener('click', function (ereignis) {
        if (ereignis && typeof ereignis.preventDefault === 'function') {
          try { ereignis.preventDefault(); } catch (e) { /* egal */ }
        }
        if (typeof wirkung === 'function') {
          try {
            wirkung();
          } catch (e2) {
            statusMelden('Eingabe konnte nicht verarbeitet werden.');
          }
        }
      }, false);
    } catch (e) {
      /* altes WebView ohneEventListener */
    }
  }

  function knopfBauen(text, klassen, wirkung) {
    var b = baue('button', klassen, text);
    if (!b) return null;
    b.setAttribute('type', 'button');
    horche(b, wirkung);
    return b;
  }

  function leere(el) {
    if (!el) return;
    while (el.firstChild) {
      try {
        el.removeChild(el.firstChild);
      } catch (e) {
        break;
      }
    }
  }

  function setzeKlasse(el, klasse, an) {
    if (!el) return;
    var aktuell = textVon(el.className).split(' ');
    var neu = [];
    var i;
    var gefunden = false;
    for (i = 0; i < aktuell.length; i++) {
      if (aktuell[i] === '') continue;
      if (aktuell[i] === klasse) {
        gefunden = true;
        if (an) neu.push(aktuell[i]);
        continue;
      }
      neu.push(aktuell[i]);
    }
    if (an && !gefunden) neu.push(klasse);
    el.className = neu.join(' ');
  }

  function bildschirmFuellen(name, kinder) {
    var feld = finde('inhalt-' + textVon(name));
    if (!feld) return;
    leere(feld);
    var i;
    for (i = 0; i < kinder.length; i++) {
      if (kinder[i]) feld.appendChild(kinder[i]);
    }
  }

  function fueller(name) {
    return finde('inhalt-' + textVon(name));
  }

  /* ---------------- Meldungen ---------------- */

  function ansicht() {
    if (typeof window !== 'undefined' && window && window.Ansicht) return window.Ansicht;
    return null;
  }

  function meldungAnzeigen(bildschirm, text, art) {
    var a = ansicht();
    if (a && typeof a.meldungAnzeigen === 'function') {
      try {
        a.meldungAnzeigen(bildschirm, text, art);
        return;
      } catch (e) {
        /* eigene Zeile unten */
      }
    }
    var feld = finde('meldung-' + textVon(bildschirm));
    if (!feld) return;
    leere(feld);
    var inhalt = textVon(text);
    if (inhalt === '') {
      feld.className = 'meldungszeile leer';
      return;
    }
    feld.className = (textVon(art) === 'fehler') ? 'meldungszeile fehler' : 'meldungszeile hinweis';
    var kind = baue('span', null, inhalt);
    if (kind) feld.appendChild(kind);
  }

  function statusMelden(text, art) {
    var a = ansicht();
    if (a && typeof a.statusMelden === 'function') {
      try {
        a.statusMelden(text, art);
        return;
      } catch (e) {
        /* eigene Zeile unten */
      }
    }
    var zeile = finde('statuszeile');
    if (!zeile) return;
    leere(zeile);
    var inhalt = textVon(text);
    if (inhalt === '') return;
    var s = baue('span', null, inhalt);
    if (s) {
      zeile.appendChild(s);
      zeile.className = (textVon(art) === 'ok') ? 'statuszeile ok' : 'statuszeile';
    }
  }

  function stilleMeldung(text) {
    statusMelden(text);
    try {
      if (typeof Notification !== 'undefined' && Notification) {
        if (textVon(Notification.permission) === 'granted') {
          new Notification('MS-Notizhilfe', { body: textVon(text) });
        }
      }
    } catch (e) {
      /* Meldung ist ein Zusatz, kein Fehler */
    }
  }

  /* ---------------- Dialog ---------------- */

  function dialogZeigen(optionen) {
    var opt = istObjekt(optionen) ? optionen : {};
    var a = ansicht();
    if (a && typeof a.dialogOeffnen === 'function') {
      try {
        var erg = a.dialogOeffnen(opt);
        if (erg) return erg;
      } catch (e) {
        /* eigene Huelle unten */
      }
    }
    return dialogFallback(opt);
  }

  function dialogSchliessen() {
    var a = ansicht();
    if (a && typeof a.dialogSchliessen === 'function') {
      try {
        a.dialogSchliessen();
        return;
      } catch (e) {
        /* eigene Huelle unten */
      }
    }
    var hilfe = finde('dialog');
    var rahmen = finde('dialog-rahmen');
    if (rahmen) leere(rahmen);
    if (hilfe) {
      setzeKlasse(hilfe, 'verborgen', true);
      hilfe.setAttribute('aria-hidden', 'true');
    }
  }

  function dialogFallback(opt) {
    var hilfe = finde('dialog');
    var rahmen = finde('dialog-rahmen');
    if (!hilfe || !rahmen) {
      var feld = fueller('medikamente');
      if (feld && opt.inhalt) feld.appendChild(opt.inhalt);
      return null;
    }
    leere(rahmen);
    var titel = baue('h2', null, textVon(opt.titel) === '' ? 'Frage' : textVon(opt.titel));
    if (titel) rahmen.appendChild(titel);
    if (opt.inhalt) {
      if (typeof opt.inhalt === 'string') {
        var absatz = baue('p', null, opt.inhalt);
        if (absatz) rahmen.appendChild(absatz);
      } else if (opt.inhalt.nodeType === 1) {
        rahmen.appendChild(opt.inhalt);
      }
    }
    var knoepfe = istListe(opt.knoepfe) ? opt.knoepfe : [];
    if (knoepfe.length > 0) {
      var zeile = baue('div', 'knopf-zeile', null);
      var i;
      for (i = 0; i < knoepfe.length; i++) {
        (function (eintrag) {
          var klassen = 'zweit';
          if (eintrag && textVon(eintrag.art) === 'primaer') klassen = 'primaer';
          else if (eintrag && textVon(eintrag.art) === 'gefahr') klassen = 'zweit gfahr';
          var b = knopfBauen(eintrag && textVon(eintrag.text) !== '' ? textVon(eintrag.text) : 'OK',
            klassen, function () {
              var erlaubt = true;
              if (eintrag && typeof eintrag.wirkung === 'function') {
                if (eintrag.wirkung() === false) erlaubt = false;
              }
              if (erlaubt) dialogSchliessen();
            });
          if (b && zeile) zeile.appendChild(b);
        }(knoepfe[i]));
      }
      if (zeile) rahmen.appendChild(zeile);
    }
    setzeKlasse(hilfe, 'verborgen', false);
    hilfe.removeAttribute('aria-hidden');
    return { rahmen: rahmen };
  }

  function bestaetigen(text, jaText, wirkung) {
    dialogZeigen({
      titel: 'Frage',
      inhalt: textVon(text),
      knoepfe: [
        { text: textVon(jaText) === '' ? 'Ja' : textVon(jaText), art: 'gefahr', wirkung: wirkung },
        { text: 'Abbrechen', art: 'zweit', wirkung: null }
      ]
    });
  }

  /* ---------------- Zeit und Datum ---------------- */

  function jetztZeitpunkt() {
    var d = new Date();
    return d.getTime();
  }

  function zeitpunktVon(wert) {
    var z = zahlVon(wert);
    if (z === null) return jetztZeitpunkt();
    return Math.floor(z);
  }

  function zweierText(zahl) {
    var n = Math.round(zahl);
    if (n < 10) return '0' + n;
    return String(n);
  }

  function datumVonZeitpunkt(ts) {
    var K = (typeof window !== 'undefined' && window.Kern) ? window.Kern : null;
    if (K && typeof K.datumAusZeitpunkt === 'function') {
      try {
        var extern = textVon(K.datumAusZeitpunkt(ts));
        if (extern !== '') return extern;
      } catch (e) {
        /* eigene Rechnung unten */
      }
    }
    var d = new Date(zeitpunktVon(ts));
    return d.getFullYear() + '-' + zweierText(d.getMonth() + 1) + '-' + zweierText(d.getDate());
  }

  function uhrzeitVonZeitpunkt(ts) {
    var d = new Date(zeitpunktVon(ts));
    return zweierText(d.getHours()) + ':' + zweierText(d.getMinutes());
  }

  function zeitpunktAusDatum(datumText, uhrzeitText) {
    var d = textVon(datumText);
    if (d.length !== 10) return null;
    var K = (typeof window !== 'undefined' && window.Kern) ? window.Kern : null;
    if (K && typeof K.zeitpunktAusDatumUhrzeit === 'function') {
      try {
        var extern = zahlVon(K.zeitpunktAusDatumUhrzeit(d, textVon(uhrzeitText)));
        if (extern !== null) return extern;
      } catch (e) {
        /* eigene Rechnung unten */
      }
    }
    var monat = Math.floor(klemmZahl(d.substring(5, 7), 1, 12, 1));
    var tag = Math.floor(klemmZahl(d.substring(8, 10), 1, 31, 1));
    var jahr = Math.floor(klemmZahl(d.substring(0, 4), 1, 9999, 1970));
    var stunde = 0;
    var minute = 0;
    var u = textVon(uhrzeitText);
    if (u.length >= 5 && u.charAt(2) === ':') {
      stunde = Math.floor(klemmZahl(u.substring(0, 2), 0, 23, 0));
      minute = Math.floor(klemmZahl(u.substring(3, 5), 0, 59, 0));
    }
    var hilfs = new Date(jahr, monat - 1, tag, stunde, minute, 0, 0);
    if (isNaN(hilfs.getTime())) return null;
    return hilfs.getTime();
  }

  function gueltigeUhrzeit(text) {
    var u = textVon(text);
    var muster = /^[0-9]{1,2}:[0-9]{2}$/;
    if (!muster.test(u)) return '';
    var stunde = 0;
    var minute = 0;
    stunde = Math.floor(klemmZahl(u.substring(0, u.indexOf(':')), 0, 23, -1));
    minute = Math.floor(klemmZahl(u.substring(u.indexOf(':') + 1), 0, 59, -1));
    if (stunde < 0 || minute < 0) return '';
    return zweierText(stunde) + ':' + zweierText(minute);
  }

  function gueltigesDatum(text) {
    var d = textVon(text);
    var muster = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
    if (!muster.test(d)) return '';
    var probe = zeitpunktAusDatum(d, '12:00');
    if (probe === null) return '';
    return d;
  }

  function datumLesbar(datumText) {
    var d = textVon(datumText);
    if (d.length !== 10) return d;
    return d.substring(8, 10) + '. ' + monatName(Math.floor(klemmZahl(d.substring(5, 7), 1, 12, 1)) - 1) +
      ' ' + d.substring(0, 4);
  }

  function monatName(index) {
    var i = Math.floor(index);
    if (i < 0) i = 0;
    if (i > 11) i = 11;
    return MONATE[i];
  }

  function tagDesMonat(datumText) {
    var d = textVon(datumText);
    if (d.length !== 10) return 1;
    return Math.floor(klemmZahl(d.substring(8, 10), 1, 31, 1));
  }

  function wochentagMo(dezemberJs) {
    var d = new Date(dezemberJs);
    var schief = d.getDay();
    /* Montag ist 1: Sonntag (0) rueckt um 6 Tage zurueck */
    var abstand = (schief + 6) % 7;
    return dezemberJs - abstand * TAGE_MS;
  }

  function monatAnfang(ts) {
    var d = new Date(zeitpunktVon(ts));
    return new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0, 0).getTime();
  }

  function monatVerschieben(ts, um) {
    var d = new Date(zeitpunktVon(ts));
    var ziel = new Date(d.getFullYear(), d.getMonth() + um, 1, 12, 0, 0, 0);
    return ziel.getTime();
  }

  function monatsZeile(ts) {
    var d = new Date(zeitpunktVon(ts));
    return monatName(d.getMonth()) + ' ' + d.getFullYear();
  }

  function neueId(basis) {
    var K = (typeof window !== 'undefined' && window.Kern) ? window.Kern : null;
    if (K && typeof K.neueId === 'function') {
      try {
        var id = textVon(K.neueId(basis));
        if (id !== '') return id;
      } catch (e) {
        /* eigene ID unten */
      }
    }
    var z = jetztZeitpunkt();
    var buchstaben = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var ende = '';
    var i;
    for (i = 0; i < 4; i++) {
      ende += buchstaben.charAt(Math.floor(Math.random() * buchstaben.length));
    }
    return textVon(basis) + z + '_' + ende;
  }

  /* ---------------- Zustand-Zugriff ---------------- */

  function sammlungsListe(zustand, name) {
    if (!istObjekt(zustand)) return [];
    var liste = zustand[name];
    if (!istListe(liste)) return [];
    var sauber = [];
    var i;
    for (i = 0; i < liste.length; i++) {
      if (istObjekt(liste[i])) sauber.push(liste[i]);
    }
    return sauber;
  }

  function aktiveMedikamente(zustand) {
    var alle = sammlungsListe(zustand, 'medikamente');
    var liste = [];
    var i;
    for (i = 0; i < alle.length; i++) {
      if (wahrOderFalse(alle[i].aktiv)) liste.push(alle[i]);
    }
    return liste;
  }

  function medikamentFinden(zustand, id) {
    var alle = sammlungsListe(zustand, 'medikamente');
    var i;
    for (i = 0; i < alle.length; i++) {
      if (textVon(alle[i].id) === textVon(id)) return alle[i];
    }
    return null;
  }

  function terminFinden(zustand, id) {
    var alle = sammlungsListe(zustand, 'termine');
    var i;
    for (i = 0; i < alle.length; i++) {
      if (textVon(alle[i].id) === textVon(id)) return alle[i];
    }
    return null;
  }

  function einnahmenFuer(zustand, medikamentId, datum) {
    var alle = sammlungsListe(zustand, 'einnahmen');
    var liste = [];
    var i;
    for (i = 0; i < alle.length; i++) {
      if (textVon(alle[i].medikamentId) !== textVon(medikamentId)) continue;
      if (datum !== null && textVon(alle[i].datum) !== textVon(datum)) continue;
      liste.push(alle[i]);
    }
    liste.sort(function (a, b) {
      var links = textVon(a.datum) + ' ' + textVon(a.uhrzeit);
      var rechts = textVon(b.datum) + ' ' + textVon(b.uhrzeit);
      if (links === rechts) return 0;
      return links < rechts ? -1 : 1;
    });
    return liste;
  }

  function letzteEinnahme(zustand, medikamentId, datum) {
    var liste = einnahmenFuer(zustand, medikamentId, datum);
    if (liste.length === 0) return null;
    return liste[liste.length - 1];
  }

  /* Rueckgabe: status (genommen|verzoegert|ausgelassen|offen), text, farbe */
  function heuteStatus(zustand, medikament, datum, jetztTs) {
    var eintrag = letzteEinnahme(zustand, medikament.id, datum);
    if (eintrag) {
      var status = textVon(eintrag.status);
      if (status === 'genommen') {
        return { status: 'genommen', farbe: 'ok', text: 'Genommen um ' + textVon(eintrag.uhrzeit) + ' Uhr' };
      }
      if (status === 'verzoegert') {
        return { status: 'verzoegert', farbe: 'gelb', text: 'Verspätet' +
          (textVon(eintrag.uhrzeit) !== '' ? ' um ' + textVon(eintrag.uhrzeit) + ' Uhr' : '') +
          (textVon(eintrag.grund) !== '' ? ' \u2013 ' + textVon(eintrag.grund) : '') };
      }
      return { status: 'ausgelassen', farbe: 'rot', text: 'Ausgelassen' +
        (textVon(eintrag.grund) !== '' ? ' \u2013 ' + textVon(eintrag.grund) : '') };
    }
    var plan = textVon(medikament.planZeit);
    var weitNachPlan = false;
    var stunden = new Date(zeitpunktVon(jetztTs)).getHours();
    if (plan.length >= 5) {
      var planStunde = klemmZahl(plan.substring(0, 2), 0, 23, 8);
      weitNachPlan = stunden >= (planStunde + 2);
    } else {
      weitNachPlan = stunden >= 22;
    }
    var heute = datumVonZeitpunkt(jetztTs);
    if (textVon(datum) < heute) {
      return { status: 'offen', farbe: 'rot', text: 'Für diesen Tag fehlt der Eintrag' };
    }
    if (textVon(datum) > heute) {
      return { status: 'offen', farbe: 'beobachten', text: 'Zukunft \u2013 noch nichts erfasst' };
    }
    if (weitNachPlan) {
      return { status: 'offen', farbe: 'rot', text: 'Bisher nichts erfasst \u2013 vielleicht ausgelassen?' };
    }
    return { status: 'offen', farbe: 'beobachten', text: 'Heute noch offen' };
  }

  function nebenwirkungsTexte(zustand, medikamentId) {
    var liste = einnahmenFuer(zustand, medikamentId, null);
    var texte = [];
    var i;
    for (i = liste.length - 1; i >= 0 && texte.length < 3; i--) {
      var text = textVon(liste[i].nebenwirkung);
      if (text === '') continue;
      if (enthaelt(texte, text)) continue;
      texte.push(text);
    }
    return texte;
  }

  function terminFarbe(termin, heute, jetztTs) {
    if (wahrOderFalse(termin.erledigt)) return 'ok';
    var datum = textVon(termin.datum);
    if (datum === '') return 'beobachten';
    if (datum < heute) return 'rot';
    var terminTs = zeitpunktAusDatum(datum, textVon(termin.uhrzeit));
    var tage = 999;
    if (terminTs !== null) {
      tage = Math.floor((terminTs - zeitpunktVon(jetztTs)) / TAGE_MS);
    }
    if (tage <= 7) return 'gelb';
    return 'beobachten';
  }

  function terminText(termin, heute) {
    var datum = textVon(termin.datum);
    if (wahrOderFalse(termin.erledigt)) return 'Erledigt am ' + datumLesbar(datum);
    if (datum === '') return 'Ohne Datum';
    if (datum < heute) return 'Überfällig seit dem ' + datumLesbar(datum);
    if (datum === heute) return 'Heute' + (textVon(termin.uhrzeit) !== '' ? ' um ' + textVon(termin.uhrzeit) + ' Uhr' : '');
    return 'Am ' + datumLesbar(datum) + (textVon(termin.uhrzeit) !== '' ? ' um ' + textVon(termin.uhrzeit) + ' Uhr' : '');
  }

  function ergebnisText(termin) {
    var er = istObjekt(termin.ergebnis) ? termin.ergebnis : {};
    var teile = [];
    if (textVon(er.neueLaesionen) !== '' && textVon(er.neueLaesionen) !== 'unbekannt') {
      teile.push('Neue Läsionen: ' + textVon(er.neueLaesionen));
    }
    if (er.kontrastmittel === true) teile.push('Mit Kontrastmittel');
    else if (er.kontrastmittel === false) teile.push('Ohne Kontrastmittel');
    if (zahlVon(er.kortisonMilligramm) !== null) {
      teile.push('Kortison: ' + Math.round(zahlVon(er.kortisonMilligramm)) + ' mg');
    }
    if (textVon(er.werteText) !== '') teile.push('Werte: ' + kurzText(textVon(er.werteText), 60));
    if (textVon(er.befundText) !== '') teile.push('Befund: ' + kurzText(textVon(er.befundText), 80));
    return teile.join(' \u2013 ');
  }

  /* ---------------- Formular-Bausteine ---------------- */

  function feldId() {
    feldFortschritt = feldFortschritt + 1;
    return 'pflege-feld-' + feldFortschritt;
  }

  function feldErstellen(beschriftung, typ, wert, hilfe) {
    var umschlag = baue('div', null, null);
    if (!umschlag) return null;
    var id = feldId();
    var feld = null;
    if (typ === 'textarea') {
      feld = baue('textarea', null, null);
      if (feld) {
        feld.setAttribute('rows', '4');
        feld.value = textVon(wert);
      }
    } else {
      feld = baue('input', null, null);
      if (feld) {
        feld.setAttribute('type', typ);
        feld.value = textVon(wert);
      }
    }
    if (!feld) return null;
    feld.setAttribute('id', id);
    feld.setAttribute('autocomplete', 'off');
    var l = baue('label', null, textVon(beschriftung));
    if (l) {
      l.setAttribute('for', id);
      umschlag.appendChild(l);
    }
    umschlag.appendChild(feld);
    if (textVon(hilfe) !== '') {
      var tipp = baue('p', 'kleiner-text', textVon(hilfe));
      if (tipp) umschlag.appendChild(tipp);
    }
    var fehler = baue('span', 'meldungszeile leer', '');
    if (fehler) umschlag.appendChild(fehler);
    return { umschlag: umschlag, feld: feld, fehler: fehler };
  }

  function feldFehler(setup, text) {
    if (!setup || !setup.fehler) return;
    var inhalt = textVon(text);
    leere(setup.fehler);
    if (inhalt === '') {
      setup.fehler.className = 'meldungszeile leer';
      return;
    }
    setup.fehler.className = 'meldungszeile fehler';
    var kind = baue('span', null, inhalt);
    if (kind) setup.fehler.appendChild(kind);
  }

  function feldWert(setup) {
    if (!setup || !setup.feld) return '';
    return textVon(setup.feld.value);
  }

  function auswahlBauen(ueberschrift, optionen, aktuell, rueckgabe) {
    var umschlag = baue('div', null, null);
    if (!umschlag) return null;
    var titel = baue('label', null, textVon(ueberschrift));
    if (titel) umschlag.appendChild(titel);
    var flaeche = baue('div', 'chip-flaeche', null);
    if (!flaeche) return null;
    var gewaehlt = textVon(aktuell);
    var knoepfe = [];
    var i;
    for (i = 0; i < optionen.length; i++) {
      (function (option) {
        var b = knopfBauen(option.text, 'chip', function () {
          gewaehlt = option.wert;
          var j;
          for (j = 0; j < knoepfe.length; j++) {
            setzeKlasse(knoepfe[j], 'an', knoepfe[j] === b);
          }
          if (typeof rueckgabe === 'function') {
            try {
              rueckgabe(option.wert);
            } catch (e) {
              /* Anzeige laeuft weiter */
            }
          }
        });
        if (!b) return;
        if (option.wert === gewaehlt) setzeKlasse(b, 'an', true);
        else setzeKlasse(b, 'aus', true);
        flaeche.appendChild(b);
        knoepfe.push(b);
      }(optionen[i]));
    }
    umschlag.appendChild(flaeche);
    var fehler = baue('span', 'meldungszeile leer', '');
    if (fehler) umschlag.appendChild(fehler);
    return {
      umschlag: umschlag,
      wert: function () { return gewaehlt; },
      fehler: function (text) {
        if (!fehler) return;
        leere(fehler);
        var inhalt = textVon(text);
        if (inhalt === '') {
          fehler.className = 'meldungszeile leer';
          return;
        }
        fehler.className = 'meldungszeile fehler';
        var kind = baue('span', null, inhalt);
        if (kind) fehler.appendChild(kind);
      }
    };
  }

  function schalterBauen(text, an, rueckgabe) {
    var zustand = wahrOderFalse(an);
    var b = knopfBauen(text, 'chip', function () {
      zustand = !zustand;
      setzeKlasse(b, 'an', zustand);
      setzeKlasse(b, 'aus', !zustand);
      if (typeof rueckgabe === 'function') {
        try {
          rueckgabe(zustand);
        } catch (e) {
          /* Anzeige laeuft weiter */
        }
      }
    });
    if (!b) return null;
    if (zustand) setzeKlasse(b, 'an', true);
    else setzeKlasse(b, 'aus', true);
    b.wert = function () { return zustand; };
    return b;
  }

  function karte(ueberschrift, texte) {
    var kasten = baue('div', 'karte', null);
    if (!kasten) return null;
    if (textVon(ueberschrift) !== '') {
      var h = baue('h3', null, ueberschrift);
      if (h) kasten.appendChild(h);
    }
    var i;
    if (istListe(texte)) {
      for (i = 0; i < texte.length; i++) {
        if (texte[i]) kasten.appendChild(texte[i]);
      }
    }
    return kasten;
  }

  function zeile(text, klassen) {
    return baue('p', textVon(klassen), text);
  }

  function ampelZeile(farbe, text) {
    var geeignet = 'beobachten';
    if (farbe === 'ok' || farbe === 'gelb' || farbe === 'rot' || farbe === 'orange') geeignet = farbe;
    return baue('div', 'ampel ' + geeignet, text);
  }

  function punktZeile(farbe, text) {
    var geeignet = 'beobachten';
    if (farbe === 'ok' || farbe === 'gelb' || farbe === 'rot' || farbe === 'orange') geeignet = farbe;
    var zeileText = baue('p', null, null);
    if (!zeileText) return null;
    var punkt = baue('span', 'punkt ' + geeignet, null);
    if (punkt) zeileText.appendChild(punkt);
    var rest = baue('span', null, text);
    if (rest) zeileText.appendChild(rest);
    return zeileText;
  }

  /* ---------------- Rueckrufe an app.js ---------------- */

  function rueckruf(name, arg1, arg2, arg3, arg4) {
    var fn = konfigur[name];
    if (typeof fn !== 'function') return false;
    try {
      fn(arg1, arg2, arg3, arg4);
      return true;
    } catch (e) {
      statusMelden('Die Änderung konnte nicht gespeichert werden.');
      return false;
    }
  }

  function speichern(art, datensatz) {
    var ok = rueckruf('aufSpeichern', art, datensatz);
    if (!ok) {
      statusMelden('Speichern ist gerade nicht möglich.');
      return false;
    }
    return true;
  }

  function loeschen(art, id) {
    var ok = rueckruf('aufLoeschen', art, id);
    if (!ok) statusMelden('Löschen ist gerade nicht möglich.');
    return ok;
  }

  function einnahmeMelden(medikamentId, datum, status, grund) {
    var uhrzeit = uhrzeitVonZeitpunkt(jetztZeitpunkt());
    var erfolgreich = rueckruf('aufEinnahme', medikamentId, datum, status,
      { uhrzeit: uhrzeit, grund: textVon(grund) });
    if (!erfolgreich) {
      statusMelden('Die Einnahme konnte nicht weitergegeben werden.');
      return false;
    }
    statusMelden('Einnahme gemerkt: ' + status + '.', 'ok');
    return true;
  }

  /* ---------------- Bildschirm: Medikamente ---------------- */

  function medikamentKarte(medikament, zustand, heute, jetztTs) {
    var kasten = baue('div', 'karte', null);
    if (!kasten) return null;

    var kopf = baue('h3', null, textVon(medikament.name) === '' ? 'Ohne Namen' : textVon(medikament.name));
    if (kopf) kasten.appendChild(kopf);

    var statusFarbe = wahrOderFalse(medikament.aktiv) ? 'ok' : 'beobachten';
    var statusText = wahrOderFalse(medikament.aktiv) ? 'Aktiv' : 'Nicht aktiv';
    if (textVon(medikament.art) === 'dmt') statusText = 'DMT \u2013 ' + statusText;
    kasten.appendChild(punktZeile(statusFarbe, statusText));

    var zeilen = [];
    if (textVon(medikament.wirkstoff) !== '') {
      zeilen.push(zeile('Wirkstoff: ' + textVon(medikament.wirkstoff), 'kleiner-text'));
    }
    zeilen.push(zeile('Art: ' + optionText(MEDI_ARTEN, textVon(medikament.art), 'Sonstiges Mittel'), 'kleiner-text'));
    zeilen.push(zeile('Rhythmus: ' + optionText(MEDI_RHYTHMEN, textVon(medikament.einnahmeRhythmus), 'Täglich'),
      'kleiner-text'));
    if (textVon(medikament.planZeit) !== '') {
      zeilen.push(zeile('Geplante Zeit: ' + textVon(medikament.planZeit) + ' Uhr', 'kleiner-text'));
    }
    var i;
    for (i = 0; i < zeilen.length; i++) {
      if (zeilen[i]) kasten.appendChild(zeilen[i]);
    }

    var hinweis = textVon(medikament.hinweis);
    if (hinweis !== '') {
      var hinweisKasten = baue('div', 'karte karte-hinweis', hinweis);
      if (hinweisKasten) kasten.appendChild(hinweisKasten);
    }

    var heutiger = heuteStatus(zustand, medizinStatusSchluessel(medikament), heute, jetztTs);
    kasten.appendChild(ampelZeile(heutiger.farbe, 'Heute: ' + heutiger.text));

    var texte = nebenwirkungsTexte(zustand, textVon(medikament.id));
    if (texte.length > 0) {
      kasten.appendChild(zeile('Genannte Nebenwirkungen: ' + texte.join(', '), 'kleiner-text'));
    }

    var taeglich = textVon(medikament.einnahmeRhythmus) === 'taeglich';
    if (wahrOderFalse(medikament.aktiv) && taeglich) {
      var knopfZeile = baue('div', 'knopf-zeile', null);
      if (knopfZeile) {
        knopfZeile.appendChild(knopfBauen('Heute genommen', 'primaer', function () {
          einnahmeMelden(textVon(medikament.id), heute, 'genommen', '');
          medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
        }));
        knopfZeile.appendChild(knopfBauen('Heute ausgelassen', 'zweit', function () {
          auslassenDialog(medikament, heute);
        }));
        kasten.appendChild(knopfZeile);
      }
    } else if (wahrOderFalse(medikament.aktiv)) {
      var planZeile = baue('div', 'knopf-zeile', null);
      if (planZeile) {
        planZeile.appendChild(knopfBauen('Heute genommen', 'zweit', function () {
          einnahmeMelden(textVon(medikament.id), heute, 'genommen', '');
          medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
        }));
        kasten.appendChild(planZeile);
      }
    }

    var pflegeZeile = baue('div', 'knopf-zeile', null);
    if (pflegeZeile) {
      pflegeZeile.appendChild(knopfBauen('Bearbeiten', 'zweit', function () {
        medikamentDialog(medikament);
      }));
      pflegeZeile.appendChild(knopfBauen(wahrOderFalse(medikament.aktiv) ? 'Deaktivieren' : 'Wieder aktivieren',
        'zweit', function () {
          var neue = medikamentKopie(medikament);
          neue.aktiv = !wahrOderFalse(medikament.aktiv);
          if (speichern('medikament', neue)) {
            statusMelden(neue.aktiv ? 'Medikament wieder aktiv.' : 'Medikament deaktiviert. Die Liste bleibt erhalten.',
              'ok');
            medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
          }
        }));
      kasten.appendChild(pflegeZeile);
    }

    var loeschZeile = baue('div', 'knopf-zeile', null);
    if (loeschZeile) {
      loeschZeile.appendChild(knopfBauen('Löschen', 'zweit gfahr', function () {
        bestaetigen('Medikament ' + textVon(medikament.name) + ' löschen? Auch die Einnahmen bleiben im Verlauf.',
          'Löschen', function () {
            if (loeschen('medikament', textVon(medikament.id))) {
              statusMelden('Medikament gelöscht.', 'ok');
              medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
            }
          });
      }));
      kasten.appendChild(loeschZeile);
    }

    return kasten;
  }

  /* Sicherer Unterbau fuer die Statusberechnung: benoetigt nur zwei Felder. */
  function medizinStatusSchluessel(medikament) {
    return {
      id: textVon(medikament.id),
      planZeit: textVon(medikament.planZeit),
      einnahmeRhythmus: textVon(medikament.einnahmeRhythmus)
    };
  }

  /* Vollstaendiges Objekt nach kern.js, ohne eigene Schluessel. */
  function medikamentKopie(medikament) {
    var quelle = istObjekt(medikament) ? medikament : {};
    return {
      id: textVon(quelle.id) === '' ? neueId('m') : textVon(quelle.id),
      name: textVon(quelle.name),
      wirkstoff: textVon(quelle.wirkstoff),
      art: enthaelt(['dmt', 'bedarf', 'sonstig'], textVon(quelle.art)) ? textVon(quelle.art) : 'sonstig',
      einnahmeRhythmus: enthaelt(['taeglich', 'woechentlich', 'monatlich', 'nachBedarf'],
        textVon(quelle.einnahmeRhythmus)) ? textVon(quelle.einnahmeRhythmus) : 'taeglich',
      planZeit: gueltigeUhrzeit(quelle.planZeit),
      aktiv: wahrOderFalse(quelle.aktiv),
      hinweis: textVon(quelle.hinweis)
    };
  }

  function auslassenDialog(medikament, datum) {
    var grund = '';
    var inhalt = baue('div', null, null);
    if (!inhalt) return;
    inhalt.appendChild(zeile('Warum wurde ' + textVon(medikament.name) + ' ausgelassen? Der Grund ist optional.',
      null));
    var gruende = ['Übersehen', 'Übelkeit', 'Termin', 'Keine Lust', 'Anderer Grund'];
    var chips = baue('div', 'chip-flaeche', null);
    if (chips) {
      var knoepfe = [];
      var i;
      for (i = 0; i < gruende.length; i++) {
        (function (grundText) {
          var b = knopfBauen(grundText, 'chip', function () {
            grund = grundText;
            var j;
            for (j = 0; j < knoepfe.length; j++) {
              setzeKlasse(knoepfe[j], 'an', knoepfe[j] === b);
            }
          });
          if (!b) return;
          chips.appendChild(b);
          knoepfe.push(b);
        }(gruende[i]));
      }
      inhalt.appendChild(chips);
    }
    dialogZeigen({
      titel: 'Ausgelassen',
      inhalt: inhalt,
      knoepfe: [
        {
          text: 'Sichern', art: 'primaer', wirkung: function () {
            einnahmeMelden(textVon(medikament.id), datum, 'ausgelassen', grund);
            medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
          }
        },
        { text: 'Abbrechen', art: 'zweit', wirkung: null }
      ]
    });
  }

  function medikamentDialog(medikament) {
    var vorhanden = istObjekt(medikament);
    var basis = vorhanden ? medikamentKopie(medikament) : {
      id: '', name: '', wirkstoff: '', art: 'sonstig',
      einnahmeRhythmus: 'taeglich', planZeit: '', aktiv: true, hinweis: ''
    };

    var inhalt = baue('div', null, null);
    if (!inhalt) return;
    var feldName = feldErstellen('Name des Medikaments', 'text', basis.name, 'Pflichtfeld.');
    var feldWirkstoff = feldErstellen('Wirkstoff', 'text', basis.wirkstoff, 'Kann leer bleiben.');
    var auswahlArt = auswahlBauen('Art', MEDI_ARTEN, basis.art, null);
    var auswahlRhythmus = auswahlBauen('Einnahme-Rhythmus', MEDI_RHYTHMEN, basis.einnahmeRhythmus, function (wert) {
      if (wert !== 'taeglich') feldFehler(feldPlan, '');
    });
    var feldPlan = feldErstellen('Geplante Zeit (HH:MM)', 'time', basis.planZeit,
      'Nur für tägliche Mittel nötig. Zum Beispiel 08:00');
    var feldHinweis = feldErstellen('Notiz, zum Beispiel Dosis oder Nebenwirkung', 'textarea', basis.hinweis,
      'Ein Satz genügt. Dosierungsempfehlungen kommen von Ihrer Praxis.');

    if (feldName) inhalt.appendChild(feldName.umschlag);
    if (feldWirkstoff) inhalt.appendChild(feldWirkstoff.umschlag);
    if (auswahlArt) inhalt.appendChild(auswahlArt.umschlag);
    if (auswahlRhythmus) inhalt.appendChild(auswahlRhythmus.umschlag);
    if (feldPlan) inhalt.appendChild(feldPlan.umschlag);
    if (feldHinweis) inhalt.appendChild(feldHinweis.umschlag);
    inhalt.appendChild(zeile(HINWEIS_VERMUTUNG, 'kleiner-text'));

    dialogZeigen({
      titel: vorhanden ? 'Medikament bearbeiten' : 'Neues Medikament',
      inhalt: inhalt,
      knoepfe: [
        {
          text: vorhanden ? 'Änderungen sichern' : 'Hinzufügen',
          art: 'primaer',
          wirkung: function () {
            var name = feldWert(feldName).replace(/^\s+|\s+$/g, '');
            if (name === '') {
              feldFehler(feldName, 'Bitte einen Namen angeben.');
              return false;
            }
            feldFehler(feldName, '');
            var zeit = feldWert(feldPlan).replace(/^\s+|\s+$/g, '');
            if (zeit !== '' && gueltigeUhrzeit(zeit) === '') {
              feldFehler(feldPlan, 'Bitte eine Uhrzeit wie 08:00 angeben.');
              return false;
            }
            feldFehler(feldPlan, '');
            var neu = {
              id: vorhanden ? textVon(basis.id) : neueId('m'),
              name: name,
              wirkstoff: feldWert(feldWirkstoff).replace(/^\s+|\s+$/g, ''),
              art: auswahlArt ? auswahlArt.wert() : 'sonstig',
              einnahmeRhythmus: auswahlRhythmus ? auswahlRhythmus.wert() : 'taeglich',
              planZeit: zeit === '' ? '' : gueltigeUhrzeit(zeit),
              aktiv: vorhanden ? wahrOderFalse(basis.aktiv) : true,
              hinweis: feldWert(feldHinweis).replace(/^\s+|\s+$/g, '')
            };
            if (speichern('medikament', neu)) {
              statusMelderMedikament(vorhanden);
              medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
            }
            return true;
          }
        },
        { text: 'Abbrechen', art: 'zweit', wirkung: null }
      ]
    });
  }

  function statusMelderMedikament(vorhanden) {
    if (vorhanden) {
      statusMelden('Medikament geändert.', 'ok');
      return;
    }
    statusMelden('Medikament hinzugefügt.', 'ok');
  }

  function medikamenteSortieren(liste) {
    var kopie = [];
    var i;
    for (i = 0; i < liste.length; i++) kopie.push(liste[i]);
    kopie.sort(function (links, rechts) {
      var linksAktiv = wahrOderFalse(links.aktiv) ? 0 : 1;
      var rechtsAktiv = wahrOderFalse(rechts.aktiv) ? 0 : 1;
      if (linksAktiv !== rechtsAktiv) return linksAktiv - rechtsAktiv;
      var linksDmt = textVon(links.art) === 'dmt' ? 0 : 1;
      var rechtsDmt = textVon(rechts.art) === 'dmt' ? 0 : 1;
      if (linksDmt !== rechtsDmt) return linksDmt - rechtsDmt;
      var l = textVon(links.name).toLowerCase();
      var r = textVon(rechts.name).toLowerCase();
      if (l === r) return 0;
      return l < r ? -1 : 1;
    });
    return kopie;
  }

  function medikamenteAktualisieren(zustand, jetztTs) {
    if (istObjekt(zustand)) letzterZustand = zustand;
    var zeit = zeitpunktVon(jetztTs);
    var heute = datumVonZeitpunkt(zeit);
    var kinder = [];

    var steuerung = baue('div', 'knopf-zeile', null);
    if (steuerung) {
      steuerung.appendChild(knopfBauen('+ Neues Medikament', 'primaer', function () {
        medikamentDialog(null);
      }));
      steuerung.appendChild(knopfBauen('Einnahmen-Kalender', 'zweit', function () {
        einnahmenKalenderZeigen(letzterZustand, zeit);
      }));
      kinder.push(steuerung);
    }

    var liste = medikamenteSortieren(sammlungsListe(letzterZustand, 'medikamente'));
    if (liste.length === 0) {
      var leerKarte = karte('Noch keine Medikamente', [
        zeile('Mit dem Knopf oben legen Sie Ihr erstes Mittel an. Nur tägliche Mittel erscheinen im Kalender.', null)
      ]);
      if (leerKarte) kinder.push(leerKarte);
    }

    var aktive = [];
    var ruhende = [];
    var i;
    for (i = 0; i < liste.length; i++) {
      var karteText = medikamentKarte(liste[i], letzterZustand, heute, zeit);
      if (!karteText) continue;
      if (wahrOderFalse(liste[i].aktiv)) aktive.push(karteText);
      else ruhende.push(karteText);
    }
    for (i = 0; i < aktive.length; i++) kinder.push(aktive[i]);
    if (ruhende.length > 0) {
      var trenner = karte('Nicht aktive Mittel', [
        zeile('Sie bleiben gespeichert und zählen nicht mehr mit.', 'kleiner-text')
      ]);
      if (trenner) kinder.push(trenner);
      for (i = 0; i < ruhende.length; i++) kinder.push(ruhende[i]);
    }

    var legendenKarte = karte('Kurz erklärt', [
      punktZeile('ok', 'Genommen: der Eintrag ist für heute gespeichert.'),
      punktZeile('gelb', 'Verspätet: die Einnahme liegt weiter zurück als geplant.'),
      punktZeile('rot', 'Ausgelassen oder nicht erfasst: bitte nachtragen.'),
      punktZeile('beobachten', 'Offen: für diesen Tag ist noch nichts nötig oder erfasst.'),
      zeile(HINWEIS_VERMUTUNG, 'kleiner-text')
    ]);
    if (legendenKarte) kinder.push(legendenKarte);

    bildschirmFuellen('medikamente', kinder);
    meldungAnzeigen('medikamente', '', '');
  }

  /* ---------------- Bildschirm: Einnahmen-Kalender ---------------- */

  function kalenderZelle(medikament, zustand, datum, heute, jetztTs) {
    var status = heuteStatus(zustand, medizinStatusSchluessel(medikament), datum, jetztTs);
    var kurz = kurzText(textVon(medikament.name) === '' ? 'Mittel' : textVon(medikament.name), 12);
    var zeichen = '?';
    if (status.status === 'genommen') zeichen = 'J';
    else if (status.status === 'verzoegert') zeichen = 'V';
    else if (status.status === 'ausgelassen') zeichen = '-';
    else if (status.farbe === 'rot') zeichen = '-';
    var b = knopfBauen(zeichen + ' \u2013 ' + kurz, 'ampel ' + status.farbe, function () {
      tagesDialog(zustand, datum, jetztTs);
    });
    if (!b) return null;
    b.setAttribute('title', status.text);
    return b;
  }

  function einnahmenKalenderZeigen(zustand, monatTs) {
    if (istObjekt(zustand)) letzterZustand = zustand;
    var zeit = jetztZeitpunkt();
    if (zahlVon(monatTs) !== null) kalMonatTs = monatAnfang(monatTs);
    if (kalMonatTs === null) kalMonatTs = monatAnfang(zeit);
    var start = kalMonatTs;
    var heute = datumVonZeitpunkt(zeit);

    var kinder = [];
    var titel = baue('h2', null, monatsZeile(start));
    if (titel) kinder.push(titel);

    var blatt = baue('div', 'knopf-zeile', null);
    if (blatt) {
      blatt.appendChild(knopfBauen('Zurück zum vorigen Monat', 'zweit', kalenderMonatZurueck));
      blatt.appendChild(knopfBauen('Heute', 'zweit', function () {
        kalMonatTs = monatAnfang(jetztZeitpunkt());
        einnahmenKalenderZeigen(letzterZustand, kalMonatTs);
      }));
      blatt.appendChild(knopfBauen('Weiter zum nächsten Monat', 'zweit', kalenderMonatVor));
      blatt.appendChild(knopfBauen('Zur Medikamenten-Liste', 'zweit', function () {
        medikamenteAktualisieren(letzterZustand, jetztZeitpunkt());
      }));
      kinder.push(blatt);
    }

    var taeglich = [];
    var aktive = aktiveMedikamente(letzterZustand);
    var i;
    for (i = 0; i < aktive.length; i++) {
      if (textVon(aktive[i].einnahmeRhythmus) === 'taeglich') taeglich.push(aktive[i]);
    }

    var legende = karte('Legende', [
      punktZeile('ok', 'J = genommen'),
      punktZeile('gelb', 'V = verspaetet'),
      punktZeile('rot', '- = ausgelassen oder nicht erfasst'),
      punktZeile('beobachten', '? = noch offen oder Zukunft'),
      zeile('Ein Tipp auf ein Feld öffnet den Tag zum Nachtragen.', 'kleiner-text')
    ]);
    if (legende) kinder.push(legende);

    if (taeglich.length === 0) {
      var hinweis = karte('Kein tägliches Mittel', [
        zeile('Der Kalender zeigt die Tage für aktive Mittel mit dem Rhythmus täglich. Bitte in der Liste eintragen.',
          null)
      ]);
      if (hinweis) kinder.push(hinweis);
      bildschirmFuellen('medikamente', kinder);
      return;
    }

    var datumStart = new Date(start);
    var ersterTag = new Date(datumStart.getFullYear(), datumStart.getMonth(), 1, 12, 0, 0, 0).getTime();
    var letzterTagDatum = new Date(datumStart.getFullYear(), datumStart.getMonth() + 1, 0, 12, 0, 0, 0);
    var letzterTag = letzterTagDatum.getTime();

    var kopfZeile = baue('div', 'knopf-zeile', null);
    if (kopfZeile) {
      for (i = 0; i < WOCHENTAGE.length; i++) {
        var kopfZelle = baue('div', 'skala-knopf', WOCHENTAGE[i]);
        if (kopfZelle) kopfZeile.appendChild(kopfZelle);
      }
      kinder.push(kopfZeile);
    }

    var zeilenAnzahl = 0;
    var tagTs = wochentagMo(ersterTag);
    while (tagTs <= letzterTag && zeilenAnzahl < 6) {
      var wochenZeile = baue('div', 'knopf-zeile', null);
      if (!wochenZeile) break;
      var tag;
      for (tag = 0; tag < 7; tag++) {
        var punkt = tagTs + tag * TAGE_MS;
        var datumText = datumVonZeitpunkt(punkt);
        var zelle = baue('div', null, null);
        if (!zelle) continue;
        var imMonat = datumText.substring(0, 7) === datumVonZeitpunkt(start).substring(0, 7);
        var tagKnopf = knopfBauen(String(tagDesMonat(datumText)),
          datumText === heute ? 'skala-knopf gewählt' : 'skala-knopf', function (wert) {
            return function () { tagesDialog(letzterZustand, wert, zeit); };
          }(datumText));
        if (datumText === heute && tagKnopf) {
          setzeKlasse(tagKnopf, 'an', true);
        }
        if (!imMonat) setzeKlasse(tagKnopf, 'aus', true);
        if (tagKnopf) zelle.appendChild(tagKnopf);
        var m;
        for (m = 0; m < taeglich.length; m++) {
          var feld = kalenderZelle(taeglich[m], letzterZustand, datumText, heute, zeit);
          if (feld) zelle.appendChild(feld);
        }
        wochenZeile.appendChild(zelle);
      }
      kinder.push(wochenZeile);
      zeilenAnzahl = zeilenAnzahl + 1;
      tagTs = tagTs + 7 * TAGE_MS;
    }

    bildschirmFuellen('medikamente', kinder);
    meldungAnzeigen('medikamente', '', '');
  }

  function kalenderMonatVor() {
    if (kalMonatTs === null) kalMonatTs = monatAnfang(jetztZeitpunkt());
    kalMonatTs = monatVerschieben(kalMonatTs, 1);
    einnahmenKalenderZeigen(letzterZustand, kalMonatTs);
  }

  function kalenderMonatZurueck() {
    if (kalMonatTs === null) kalMonatTs = monatAnfang(jetztZeitpunkt());
    kalMonatTs = monatVerschieben(kalMonatTs, -1);
    einnahmenKalenderZeigen(letzterZustand, kalMonatTs);
  }

  function tagesDialog(zustand, datum, jetztTs) {
    var zeit = zeitpunktVon(jetztTs);
    var inhalt = baue('div', null, null);
    if (!inhalt) return;
    inhalt.appendChild(zeile(datumLesbar(datum), null));

    var aktive = aktiveMedikamente(zustand);
    var taeglich = [];
    var i;
    for (i = 0; i < aktive.length; i++) {
      if (textVon(aktive[i].einnahmeRhythmus) === 'taeglich') taeglich.push(aktive[i]);
    }
    var alle = sammlungsListe(zustand, 'einnahmen');
    var andere = [];
    var q;
    for (q = 0; q < alle.length; q++) {
      if (textVon(alle[q].datum) === textVon(datum)) andere.push(alle[q]);
    }
    andere.sort(function (a, b) {
      var lu = textVon(a.uhrzeit);
      var ru = textVon(b.uhrzeit);
      if (lu === ru) return 0;
      return lu < ru ? -1 : 1;
    });
    if (andere.length > 0) {
      inhalt.appendChild(zeile('Getroffene Eintragungen:', null));
      for (i = 0; i < andere.length; i++) {
        var mittel = medikamentFinden(zustand, textVon(andere[i].medikamentId));
        var name = mittel ? textVon(mittel.name) : textVon(andere[i].medikamentId);
        inhalt.appendChild(zeile(name + ': ' + textVon(andere[i].status) +
          (textVon(andere[i].uhrzeit) !== '' ? ' um ' + textVon(andere[i].uhrzeit) + ' Uhr' : '') +
          (textVon(andere[i].grund) !== '' ? ' \u2013 ' + textVon(andere[i].grund) : ''), 'kleiner-text'));
      }
    }

    if (taeglich.length === 0) {
      inhalt.appendChild(zeile('Für diesen Tag gibt es kein tägliches Mittel.', null));
    }

    for (i = 0; i < taeglich.length; i++) {
      (function (medikament) {
        var block = baue('div', 'karte', null);
        if (!block) return;
        block.appendChild(zeile(textVon(medikament.name) === '' ? 'Mittel' : textVon(medikament.name), null));
        var status = heuteStatus(zustand, medizinStatusSchluessel(medikament), datum, zeit);
        block.appendChild(ampelZeile(status.farbe, status.text));
        var knoepfe = baue('div', 'knopf-zeile', null);
        if (knoepfe) {
          knoepfe.appendChild(knopfBauen('genommen', 'zweit', function () {
            if (einnahmeMelden(textVon(medikament.id), datum, 'genommen', '')) {
              dialogSchliessen();
              einnahmenKalenderZeigen(letzterZustand, kalMonatTs);
            }
          }));
          knoepfe.appendChild(knopfBauen('ausgelassen', 'zweit', function () {
            if (einnahmeMelden(textVon(medikament.id), datum, 'ausgelassen', 'Nachgetragen')) {
              dialogSchliessen();
              einnahmenKalenderZeigen(letzterZustand, kalMonatTs);
            }
          }));
          block.appendChild(knoepfe);
        }
        inhalt.appendChild(block);
      }(taeglich[i]));
    }

    inhalt.appendChild(zeile(HINWEIS_VERMUTUNG, 'kleiner-text'));
    dialogZeigen({
      titel: 'Tag nachtragen',
      inhalt: inhalt,
      knoepfe: [{ text: 'Schließen', art: 'zweit', wirkung: null }]
    });
  }

  /* ---------------- Bildschirm: Termine ---------------- */

  function terminKarte(termin, zustand, heute, jetztTs) {
    var kasten = baue('div', 'karte', null);
    if (!kasten) return null;
    var farbe = terminFarbe(termin, heute, jetztTs);
    var titel = textVon(termin.art) === '' ? 'Termin' : optionText(TERMIN_ARTEN, textVon(termin.art), 'Termin');
    var kopf = baue('h3', null, titel);
    if (kopf) kasten.appendChild(kopf);
    kasten.appendChild(ampelZeile(farbe, terminText(termin, heute)));

    var i;
    var zeilen = [];
    if (zahlVon(termin.erinnerungTageVor) !== null && !wahrOderFalse(termin.erledigt)) {
      zeilen.push(zeile('Hinweis ' + Math.round(zahlVon(termin.erinnerungTageVor)) + ' Tage vorher. Wecker gibt es nur in der App.',
        'kleiner-text'));
    }
    var ergebnis = ergebnisText(termin);
    if (ergebnis !== '') zeilen.push(zeile('Ergebnis: ' + ergebnis, 'kleiner-text'));
    for (i = 0; i < zeilen.length; i++) {
      if (zeilen[i]) kasten.appendChild(zeilen[i]);
    }

    var knoepfe = baue('div', 'knopf-zeile', null);
    if (knoepfe) {
      if (!wahrOderFalse(termin.erledigt)) {
        knoepfe.appendChild(knopfBauen('Erledigt', 'primaer', function () {
          terminErgebnisDialog(termin, true);
        }));
      }
      knoepfe.appendChild(knopfBauen('Bearbeiten', 'zweit', function () {
        terminDialog(termin);
      }));
      kasten.appendChild(knoepfe);
    }
    var loeschZeile = baue('div', 'knopf-zeile', null);
    if (loeschZeile) {
      loeschZeile.appendChild(knopfBauen('Löschen', 'zweit gfahr', function () {
        bestaetigen('Diesen Termin löschen?', 'Löschen', function () {
          if (loeschen('termin', textVon(termin.id))) {
            statusMelden('Termin gelöscht.', 'ok');
            termineAktualisieren(letzterZustand, jetztZeitpunkt());
          }
        });
      }));
      kasten.appendChild(loeschZeile);
    }
    return kasten;
  }

  function terminKopie(termin) {
    var quelle = istObjekt(termin) ? termin : {};
    var er = istObjekt(quelle.ergebnis) ? quelle.ergebnis : {};
    return {
      id: textVon(quelle.id) === '' ? neueId('t') : textVon(quelle.id),
      art: enthaelt(['mrt', 'infusion', 'blutkontrolle', 'kortisonstoss', 'arzttermin', 'reha'],
        textVon(quelle.art)) ? textVon(quelle.art) : 'arzttermin',
      datum: gueltigesDatum(quelle.datum),
      uhrzeit: gueltigeUhrzeit(quelle.uhrzeit),
      erinnerungTageVor: Math.floor(klemmZahl(quelle.erinnerungTageVor, 0, 365, 1)),
      erledigt: wahrOderFalse(quelle.erledigt),
      ergebnis: {
        kontrastmittel: (er.kontrastmittel === true || er.kontrastmittel === false) ? er.kontrastmittel : null,
        neueLaesionen: enthaelt(['ja', 'nein', 'unbekannt'], textVon(er.neueLaesionen))
          ? textVon(er.neueLaesionen) : 'unbekannt',
        befundText: textVon(er.befundText),
        werteText: textVon(er.werteText),
        kortisonMilligramm: zahlVon(er.kortisonMilligramm) === null
          ? null : klemmZahl(er.kortisonMilligramm, 0, 100000, null)
      }
    };
  }

  function termineSortieren(liste, heute) {
    var kopie = [];
    var i;
    for (i = 0; i < liste.length; i++) kopie.push(liste[i]);
    kopie.sort(function (links, rechts) {
      var linksErledigt = wahrOderFalse(links.erledigt) ? 1 : 0;
      var rechtsErledigt = wahrOderFalse(rechts.erledigt) ? 1 : 0;
      if (linksErledigt !== rechtsErledigt) return linksErledigt - rechtsErledigt;
      var l = textVon(links.datum);
      var r = textVon(rechts.datum);
      if (l === '') return 1;
      if (r === '') return -1;
      if (l === r) {
        var lu = textVon(links.uhrzeit);
        var ru = textVon(rechts.uhrzeit);
        if (lu === ru) return 0;
        return lu < ru ? -1 : 1;
      }
      var linksFaelig = l < heute ? 0 : 1;
      var rechtsFaelig = r < heute ? 0 : 1;
      if (linksFaelig !== rechtsFaelig) return linksFaelig - rechtsFaelig;
      return l < r ? -1 : 1;
    });
    return kopie;
  }

  function termineAktualisieren(zustand, jetztTs) {
    if (istObjekt(zustand)) letzterZustand = zustand;
    var zeit = zeitpunktVon(jetztTs);
    var heute = datumVonZeitpunkt(zeit);
    var kinder = [];

    var steuerung = baue('div', 'knopf-zeile', null);
    if (steuerung) {
      steuerung.appendChild(knopfBauen('+ Neuer Termin', 'primaer', function () {
        terminDialog(null);
      }));
      kinder.push(steuerung);
    }

    var liste = termineSortieren(sammlungsListe(letzterZustand, 'termine'), heute);
    if (liste.length === 0) {
      var leerKarte = karte('Noch keine Termine', [
        zeile('MRT, Infusion, Blutkontrolle, Kortisonstoß, Arzttermin oder Reha lassen sich oben anlegen.', null)
      ]);
      if (leerKarte) kinder.push(leerKarte);
    }

    var faellig = 0;
    var i;
    for (i = 0; i < liste.length; i++) {
      if (!wahrOderFalse(liste[i].erledigt) && textVon(liste[i].datum) !== '' && textVon(liste[i].datum) < heute) {
        faellig = faellig + 1;
      }
    }
    if (faellig > 0) {
      var ueberfaellig = ampelZeile('rot', faellig + ' Termin(e) sind überfällig. Der Grund kann vieles sein.');
      if (ueberfaellig) kinder.push(ueberfaellig);
    }

    var letzteZeile = -1;
    for (i = 0; i < liste.length; i++) {
      var karteText = terminKarte(liste[i], letzterZustand, heute, zeit);
      if (!karteText) continue;
      var erledigt = wahrOderFalse(liste[i].erledigt);
      if (!erledigt && letzteZeile !== 0) {
        var offenTitel = karte('Anstehend und überfällig', [
          zeile('Farbe und Text zusammen zeigen die Dringlichkeit.', 'kleiner-text')
        ]);
        if (offenTitel) kinder.push(offenTitel);
        letzteZeile = 0;
      }
      if (erledigt && letzteZeile !== 1) {
        var fertigTitel = karte('Erledigte Termine', [
          zeile('Ergebnisse bleiben erhalten und kommen in den Bericht.', 'kleiner-text')
        ]);
        if (fertigTitel) kinder.push(fertigTitel);
        letzteZeile = 1;
      }
      kinder.push(karteText);
    }

    var legende = karte('Kurz erklärt', [
      punktZeile('rot', 'Überfällig: das Datum liegt vorbei und der Haken fehlt.'),
      punktZeile('gelb', 'Nähe: in weniger als einer Woche.'),
      punktZeile('beobachten', 'Geplant: später als sieben Tage.'),
      punktZeile('ok', 'Erledigt: der Termin ist abgehakt.'),
      zeile('Erinnerungen stellt nur die App. Im Browser gibt es keinen Wecker.', 'kleiner-text')
    ]);
    if (legende) kinder.push(legende);

    bildschirmFuellen('terminen', kinder);
    meldungAnzeigen('terminen', '', '');
  }

  function terminDialog(termin) {
    var vorhanden = istObjekt(termin);
    var heute = datumVonZeitpunkt(jetztZeitpunkt());
    var basis = vorhanden ? terminKopie(termin) : {
      id: '', art: 'arzttermin', datum: heute, uhrzeit: '',
      erinnerungTageVor: 1, erledigt: false, ergebnis: terminKopie({}).ergebnis
    };

    var inhalt = baue('div', null, null);
    if (!inhalt) return;
    var auswahlArt = auswahlBauen('Art des Termins', TERMIN_ARTEN, basis.art, null);
    var feldDatum = feldErstellen('Datum', 'date', basis.datum, 'Pflichtfeld.');
    var feldUhrzeit = feldErstellen('Uhrzeit (HH:MM)', 'time', basis.uhrzeit, 'Kann leer bleiben.');
    var feldTage = feldErstellen('Wie viele Tage vorher erinnern?', 'number', String(basis.erinnerungTageVor),
      'Erlaubt sind 0 bis 365.');
    if (feldTage) {
      feldTage.feld.setAttribute('min', '0');
      feldTage.feld.setAttribute('max', '365');
    }
    var feldOrt = feldErstellen('Befund oder Werte als Kurzfassung', 'textarea', textVon(basis.ergebnis.befundText),
      'Praxis, Raum oder Notiz des Befunds. Ein Satz genügt.');

    if (auswahlArt) inhalt.appendChild(auswahlArt.umschlag);
    if (feldDatum) inhalt.appendChild(feldDatum.umschlag);
    if (feldUhrzeit) inhalt.appendChild(feldUhrzeit.umschlag);
    if (feldTage) inhalt.appendChild(feldTage.umschlag);
    if (feldOrt) inhalt.appendChild(feldOrt.umschlag);
    inhalt.appendChild(zeile(HINWEIS_VERMUTUNG, 'kleiner-text'));

    dialogZeigen({
      titel: vorhanden ? 'Termin bearbeiten' : 'Neuer Termin',
      inhalt: inhalt,
      knoepfe: [
        {
          text: vorhanden ? 'Änderungen sichern' : 'Hinzufügen',
          art: 'primaer',
          wirkung: function () {
            var datum = gueltigesDatum(feldWert(feldDatum));
            if (datum === '') {
              feldFehler(feldDatum, 'Bitte ein Datum wählen.');
              return false;
            }
            feldFehler(feldDatum, '');
            var zeit = feldWert(feldUhrzeit).replace(/^\s+|\s+$/g, '');
            if (zeit !== '' && gueltigeUhrzeit(zeit) === '') {
              feldFehler(feldUhrzeit, 'Bitte eine Uhrzeit wie 09:30 angeben.');
              return false;
            }
            feldFehler(feldUhrzeit, '');
            var tage = klemmZahl(feldWert(feldTage), 0, 365, -1);
            if (tage === -1) {
              feldFehler(feldTage, 'Bitte eine Zahl zwischen 0 und 365 angeben.');
              return false;
            }
            feldFehler(feldTage, '');
            var ergebnisAlt = istObjekt(basis.ergebnis) ? basis.ergebnis : {};
            var neu = {
              id: vorhanden ? textVon(basis.id) : neueId('t'),
              art: auswahlArt ? auswahlArt.wert() : 'arzttermin',
              datum: datum,
              uhrzeit: zeit === '' ? '' : gueltigeUhrzeit(zeit),
              erinnerungTageVor: Math.floor(tage),
              erledigt: vorhanden ? wahrOderFalse(basis.erledigt) : false,
              ergebnis: {
                kontrastmittel: (ergebnisAlt.kontrastmittel === true || ergebnisAlt.kontrastmittel === false)
                  ? ergebnisAlt.kontrastmittel : null,
                neueLaesionen: enthaelt(['ja', 'nein', 'unbekannt'], textVon(ergebnisAlt.neueLaesionen))
                  ? textVon(ergebnisAlt.neueLaesionen) : 'unbekannt',
                befundText: feldWert(feldOrt).replace(/^\s+|\s+$/g, ''),
                werteText: textVon(ergebnisAlt.werteText),
                kortisonMilligramm: zahlVon(ergebnisAlt.kortisonMilligramm) === null
                  ? null : klemmZahl(ergebnisAlt.kortisonMilligramm, 0, 100000, null)
              }
            };
            if (speichern('termin', neu)) {
              statusMelden('Termin gespeichert.', 'ok');
              termineAktualisieren(letzterZustand, jetztZeitpunkt());
            }
            return true;
          }
        },
        { text: 'Abbrechen', art: 'zweit', wirkung: null }
      ]
    });
  }

  function terminErgebnisDialog(termin, abschliessen) {
    var basis = terminKopie(termin);
    var inhalt = baue('div', null, null);
    if (!inhalt) return;
    inhalt.appendChild(zeile('Was ist über den Termin bekannt? Alles ist freiwillig.', null));

    var auswahlLaesionen = null;
    var auswahlKontrast = null;
    if (textVon(basis.art) === 'mrt' || textVon(basis.art) === 'infusion') {
      auswahlLaesionen = auswahlBauen('Neue Läsionen im MRT?', LESIONEN, basis.ergebnis.neueLaesionen, null);
      auswahlKontrast = auswahlBauen('Kontrastmittel', KONTRAST,
        basis.ergebnis.kontrastmittel === null ? 'offen' : (basis.ergebnis.kontrastmittel ? 'ja' : 'nein'), null);
    }
    var feldBefund = feldErstellen('Befundtext', 'textarea', basis.ergebnis.befundText, 'Kurz notieren.');
    var feldWerte = feldErstellen('Werte aus dem Blutbefund', 'text', basis.ergebnis.werteText,
      'Zum Beispiel Vitamin D, Blutbild.');
    var feldKortison = feldErstellen('Kortison in Milligramm', 'number',
      zahlVon(basis.ergebnis.kortisonMilligramm) === null ? '' : String(Math.round(zahlVon(basis.ergebnis.kortisonMilligramm))),
      'Nur bei einem Kortisonstoß. Beispiel 1000');
    if (feldKortison) {
      feldKortison.feld.setAttribute('min', '0');
      feldKortison.feld.setAttribute('max', '100000');
    }

    if (auswahlLaesionen) inhalt.appendChild(auswahlLaesionen.umschlag);
    if (auswahlKontrast) inhalt.appendChild(auswahlKontrast.umschlag);
    if (feldBefund) inhalt.appendChild(feldBefund.umschlag);
    if (feldWerte) inhalt.appendChild(feldWerte.umschlag);
    if (feldKortison) inhalt.appendChild(feldKortison.umschlag);
    inhalt.appendChild(zeile(HINWEIS_VERMUTUNG, 'kleiner-text'));

    dialogZeigen({
      titel: abschliessen ? 'Termin abschließen' : 'Ergebnis ergänzen',
      inhalt: inhalt,
      knoepfe: [
        {
          text: abschliessen ? 'Als erledigt sichern' : 'Ergebnis sichern',
          art: 'primaer',
          wirkung: function () {
            var mg = feldWert(feldKortison).replace(/^\s+|\s+$/g, '');
            if (mg !== '') {
              var probe = klemmZahl(mg, 0, 100000, -1);
              if (probe === -1) {
                feldFehler(feldKortison, 'Bitte eine Zahl zwischen 0 und 100000 angeben.');
                return false;
              }
              feldFehler(feldKortison, '');
            }
            var kontrast = null;
            if (auswahlKontrast) {
              var kontrastWert = auswahlKontrast.wert();
              if (kontrastWert === 'ja') kontrast = true;
              else if (kontrastWert === 'nein') kontrast = false;
            } else {
              kontrast = basis.ergebnis.kontrastmittel;
            }
            var neu = {
              id: textVon(basis.id),
              art: textVon(basis.art),
              datum: textVon(basis.datum),
              uhrzeit: textVon(basis.uhrzeit),
              erinnerungTageVor: basis.erinnerungTageVor,
              erledigt: abschliessen ? true : wahrOderFalse(basis.erledigt),
              ergebnis: {
                kontrastmittel: kontrast,
                neueLaesionen: auswahlLaesionen ? auswahlLaesionen.wert() : basis.ergebnis.neueLaesionen,
                befundText: feldWert(feldBefund).replace(/^\s+|\s+$/g, ''),
                werteText: feldWert(feldWerte).replace(/^\s+|\s+$/g, ''),
                kortisonMilligramm: mg === '' ? null : klemmZahl(mg, 0, 100000, null)
              }
            };
            if (!speichern('termin', neu)) return false;
            if (abschliessen) {
              rueckruf('aufTerminErledigt', textVon(basis.id));
              statusMelden('Termin abgehakt.', 'ok');
            } else {
              statusMelden('Ergebnis gespeichert.', 'ok');
            }
            termineAktualisieren(letzterZustand, jetztZeitpunkt());
            return true;
          }
        },
        {
          text: 'Abbrechen', art: 'zweit', wirkung: function () {
            if (abschliessen) return true;
            return true;
          }
        }
      ]
    });
  }

  /* ---------------- Bildschirm: Notizen ---------------- */

  function notizenSortieren(liste) {
    var kopie = [];
    var i;
    for (i = 0; i < liste.length; i++) kopie.push(liste[i]);
    kopie.sort(function (links, rechts) {
      var l = klemmZahl(links.timestamp, 0, 9007199254740991, 0);
      var r = klemmZahl(rechts.timestamp, 0, 9007199254740991, 0);
      if (l === r) return 0;
      return l < r ? 1 : -1;
    });
    return kopie;
  }

  function notizenAktualisieren(zustand) {
    if (istObjekt(zustand)) letzterZustand = zustand;
    var kinder = [];

    var eingabe = karte('Neue Notiz', []);
    if (eingabe) {
      var d = dokument();
      if (notizFeld) notizEntwurf = textVon(notizFeld.value);
      notizFeld = null;
      if (d && d.createElement) {
        notizFeld = d.createElement('textarea');
        notizFeld.setAttribute('rows', '8');
        notizFeld.setAttribute('id', feldId());
        notizFeld.setAttribute('autocomplete', 'off');
        notizFeld.setAttribute('placeholder', 'Was möchten Sie festhalten?');
        notizFeld.value = notizEntwurf;
        var beschriftung = baue('label', null, 'Text');
        if (beschriftung) {
          beschriftung.setAttribute('for', notizFeld.getAttribute('id'));
          eingabe.appendChild(beschriftung);
        }
        eingabe.appendChild(notizFeld);
      }
      var frage = schalterBauen('Frage an den Arzt', notizFrageAn, function (wert) {
        notizFrageAn = wert;
      });
      if (frage) {
        var frageZeile = baue('div', 'knopf-zeile', null);
        if (frageZeile) {
          frageZeile.appendChild(frage);
          eingabe.appendChild(frageZeile);
        }
      }
      var aktion = baue('div', 'knopf-zeile', null);
      if (aktion) {
        aktion.appendChild(knopfBauen('Notiz speichern', 'primaer', function () {
          var text = notizFeld ? textVon(notizFeld.value) : '';
          if (notizSpeichern(text, notizFrageAn)) {
            notizFeld.value = '';
            notizEntwurf = '';
            notizFrageAn = false;
            setzeKlasse(frage, 'an', false);
            setzeKlasse(frage, 'aus', true);
            notizenAktualisieren(letzterZustand);
          }
        }));
        aktion.appendChild(knopfBauen(diktatLaeuft ? 'Diktat beenden' : 'Diktat', 'zweit', function () {
          if (diktatLaeuft) diktatBeenden();
          else diktatStarten();
        }));
        aktion.appendChild(knopfBauen(memoLaeuft ? 'Memo stoppen' : 'Sprachmemo aufnehmen', 'zweit', function () {
          if (memoLaeuft) memoBeenden();
          else memoStarten();
        }));
        eingabe.appendChild(aktion);
        eingabe.appendChild(zeile('Diktat braucht die App. Ein Sprachmemo bleibt als Datei auf dem Gerät.',
          'kleiner-text'));
      }
      kinder.push(eingabe);
    }

    var liste = notizenSortieren(sammlungsListe(letzterZustand, 'notizen'));
    var offeneFragen = [];
    var beantwortete = [];
    var i;
    for (i = 0; i < liste.length; i++) {
      if (wahrOderFalse(liste[i].fragenAnArzt) && !wahrOderFalse(liste[i].beantwortet)) offeneFragen.push(liste[i]);
      else beantwortete.push(liste[i]);
    }

    var fragenKarte = karte('Offene Fragen an die Praxis', []);
    if (fragenKarte) {
      if (offeneFragen.length === 0) {
        var leer1 = zeile('Keine offene Frage. Alles beantwortet oder noch nichts gefragt.', 'kleiner-text');
        if (leer1) fragenKarte.appendChild(leer1);
      }
      for (i = 0; i < offeneFragen.length; i++) {
        var frageBlock = notizBlock(offeneFragen[i], true);
        if (frageBlock) fragenKarte.appendChild(frageBlock);
      }
      kinder.push(fragenKarte);
    }

    var notizKarte = karte('Alle Notizen', []);
    if (notizKarte) {
      if (beantwortete.length === 0 && offeneFragen.length > 0) {
        var leer2 = zeile('Sonst ist nichts notiert.', 'kleiner-text');
        if (leer2) notizKarte.appendChild(leer2);
      }
      if (beantwortete.length === 0 && offeneFragen.length === 0) {
        var leer3 = zeile('Noch keine Notiz. Der Text oben bleibt auch ohne Sprachmemo erhalten.', 'kleiner-text');
        if (leer3) notizKarte.appendChild(leer3);
      }
      for (i = 0; i < beantwortete.length; i++) {
        var block = notizBlock(beantwortete[i], false);
        if (block) notizKarte.appendChild(block);
      }
      kinder.push(notizKarte);
    }

    var memos = sammlungsListe(letzterZustand, 'audio');
    var memoKarte = karte('Sprachmemos', []);
    if (memoKarte) {
      if (memos.length === 0) {
        var leer4 = zeile('Kein Memo aufgenommen.', 'kleiner-text');
        if (leer4) memoKarte.appendChild(leer4);
      }
      var zeigt = 0;
      for (i = memos.length - 1; i >= 0 && zeigt < 12; i--) {
        var memo = memos[i];
        var dauer = Math.round(klemmZahl(memo.dauerSekunden, 0, 86400, 0));
        var memoZeile = zeile(datumLesbar(datumVonZeitpunkt(memo.timestamp)) + ' ' +
          uhrzeitVonZeitpunkt(memo.timestamp) + ' Uhr \u2013 ' + dauer + ' Sekunden', 'kleiner-text');
        if (memoZeile) memoKarte.appendChild(memoZeile);
        zeigt = zeigt + 1;
      }
      if (memos.length > 0) {
        var memoHinweis = zeile('Die Memos bleiben im Datensatz. Bei wenig Speicher können Sie sie löschen.',
          'kleiner-text');
        if (memoHinweis) memoKarte.appendChild(memoHinweis);
      }
      kinder.push(memoKarte);
    }

    bildschirmFuellen('notizen', kinder);
    meldungAnzeigen('notizen', '', '');
  }

  function notizBlock(notiz, istFrage) {
    var kasten = baue('div', 'karte', null);
    if (!kasten) return null;
    var zeit = klemmZahl(notiz.timestamp, 0, 9007199254740991, 0);
    var datumZeile = zeile(datumLesbar(datumVonZeitpunkt(zeit)) + ' ' + uhrzeitVonZeitpunkt(zeit) + ' Uhr',
      'kleiner-text');
    if (datumZeile) kasten.appendChild(datumZeile);

    var inhalt = textVon(notiz.text);
    var textZeile = baue('p', null, inhalt === '' ? '(Nur Sprachmemo)' : kurzText(inhalt, 240));
    if (textZeile) kasten.appendChild(textZeile);

    var farbe = 'beobachten';
    var statusText = 'Notiz ohne Frage';
    if (istFrage) {
      farbe = 'gelb';
      statusText = 'Frage offen';
    } else if (wahrOderFalse(notiz.fragenAnArzt)) {
      farbe = 'ok';
      statusText = 'Antwort eingetragen';
    }
    kasten.appendChild(punktZeile(farbe, statusText));
    if (textVon(notiz.audioId) !== '') {
      var memoZeile = zeile('Ein Sprachmemo gehört zu dieser Notiz.', 'kleiner-text');
      if (memoZeile) kasten.appendChild(memoZeile);
    }

    var knoepfe = baue('div', 'knopf-zeile', null);
    if (knoepfe) {
      if (wahrOderFalse(notiz.fragenAnArzt) && !wahrOderFalse(notiz.beantwortet)) {
        knoepfe.appendChild(knopfBauen('Antwort eingetragen', 'primaer', function () {
          var neu = {
            id: textVon(notiz.id) === '' ? neueId('z') : textVon(notiz.id),
            timestamp: zeit === 0 ? jetztZeitpunkt() : Math.floor(zeit),
            text: textVon(notiz.text),
            fragenAnArzt: true,
            beantwortet: true,
            audioId: textVon(notiz.audioId)
          };
          if (speichern('notiz', neu)) {
            statusMelden('Antwort vermerkt.', 'ok');
            notizenAktualisieren(letzterZustand);
          }
        }));
      }
      knoepfe.appendChild(knopfBauen('Löschen', 'zweit gfahr', function () {
        bestaetigen('Diese Notiz löschen?', 'Löschen', function () {
          if (loeschen('notiz', textVon(notiz.id))) {
            statusMelden('Notiz gelöscht.', 'ok');
            notizenAktualisieren(letzterZustand);
          }
        });
      }));
      kasten.appendChild(knoepfe);
    }
    return kasten;
  }

  function notizSpeichern(text, fragenAnArzt) {
    var inhalt = textVon(text).replace(/^\s+|\s+$/g, '');
    if (inhalt === '') {
      meldungAnzeigen('notizen', 'Bitte zuerst einen Text schreiben.', 'fehler');
      return false;
    }
    var neu = {
      id: neueId('z'),
      timestamp: jetztZeitpunkt(),
      text: inhalt,
      fragenAnArzt: wahrOderFalse(fragenAnArzt),
      beantwortet: false,
      audioId: ''
    };
    if (!speichern('notiz', neu)) return false;
    meldungAnzeigen('notizen', 'Notiz gespeichert.', 'ok');
    return true;
  }

  /* ---------------- Bruecke: Diktat und Sprachmemo ---------------- */

  function brueckeHolen() {
    if (istObjekt(konfigur.bruecke)) return konfigur.bruecke;
    if (typeof window === 'undefined' || !window) return null;
    if (window.Bruecke && typeof window.Bruecke.spracheStarten === 'function') return window.Bruecke;
    if (window.bruecke && typeof window.bruecke.spracheStarten === 'function') return window.bruecke;
    if (window.Bruecke) return window.Bruecke;
    if (window.bruecke) return window.bruecke;
    return null;
  }

  function empfangSichern() {
    if (typeof window === 'undefined' || !window) return {};
    if (!window.brueckeEmpfang || typeof window.brueckeEmpfang !== 'object') {
      try {
        window.brueckeEmpfang = {};
      } catch (e) {
        return {};
      }
    }
    return window.brueckeEmpfang;
  }

  function empfangAnhaengen() {
    var empfang = empfangSichern();
    if (!empfang.sprachErgebnis || empfang.sprachErgebnis !== aufSprachErgebnis) {
      if (!empfang.sprachErgebnis || empfangVorherSprache === null) {
        empfangVorherSprache = empfang.sprachErgebnis || null;
      }
      empfang.sprachErgebnis = aufSprachErgebnis;
    }
    if (!empfang.audioErgebnis || empfang.audioErgebnis !== aufAudioErgebnis) {
      if (!empfang.audioErgebnis || empfangVorherAudio === null) {
        empfangVorherAudio = empfang.audioErgebnis || null;
      }
      empfang.audioErgebnis = aufAudioErgebnis;
    }
  }

  function aufSprachErgebnis(text) {
    diktatLaeuft = false;
    var inhalt = textVon(text).replace(/^\s+|\s+$/g, '');
    rueckruf('aufDiktatErgebnis', inhalt);
    if (inhalt === '') {
      statusMelden('Kein Diktat-Text bekommen. Bitte erneut versuchen.');
      return;
    }
    if (notizFeld) {
      var bisher = textVon(notizFeld.value);
      notizFeld.value = bisher === '' ? inhalt : bisher + ' ' + inhalt;
      notizEntwurf = textVon(notizFeld.value);
    }
    statusMelden('Diktat-Text eingefügt.', 'ok');
  }

  function aufAudioErgebnis(dateiText, dauer) {
    var base64 = textVon(dateiText);
    if (base64 === '') {
      statusMelden('Memo ist leer geblieben. Bitte erneut aufnehmen.');
      rueckruf('aufAudioAufnahme', 'fehler');
      memoLaeuft = false;
      return;
    }
    var sekunden = Math.round(klemmZahl(dauer, 0, 86400, 0));
    var audio = {
      id: neueId('a'),
      timestamp: jetztZeitpunkt(),
      dauerSekunden: sekunden,
      mimeTyp: 'audio/webm',
      datenBase64: base64,
      quelle: 'android'
    };
    if (speichern('audio', audio)) {
      memoLaeuft = false;
      rueckruf('aufAudioAufnahme', 'fertig');
      statusMelden('Memo gespeichert: ' + sekunden + ' Sekunden.', 'ok');
      notizenAktualisieren(letzterZustand);
    }
  }

  function diktatStarten() {
    if (diktatLaeuft) {
      statusMelden('Diktat läuft schon. Mit Diktat beenden stoppen.');
      return;
    }
    var b = brueckeHolen();
    if (!b || typeof b.spracheStarten !== 'function') {
      diktatLaeuft = false;
      stilleMeldung(HINWEIS_BRUECKE);
      meldungAnzeigen('notizen', HINWEIS_BRUECKE + ' Bitte tippen Sie den Text.', 'hinweis');
      return;
    }
    empfangAnhaengen();
    try {
      b.spracheStarten();
      diktatLaeuft = true;
      statusMelden('Diktat läuft. Sagen Sie Ihren Text.', 'ok');
    } catch (e) {
      diktatLaeuft = false;
      statusMelden('Die Spracherkennung konnte nicht starten.');
    }
  }

  function diktatBeenden() {
    if (!diktatLaeuft) {
      statusMelden('Es läuft kein Diktat.');
      return;
    }
    var b = brueckeHolen();
    if (b && typeof b.spracheBeenden === 'function') {
      try {
        b.spracheBeenden();
      } catch (e) {
        /* die App wartet auf den Rueckruf */
      }
    }
    diktatLaeuft = false;
    statusMelden('Diktat beendet.', 'ok');
    if (typeof window !== 'undefined' && window && window.brueckeEmpfang &&
      empfangVorherSprache && typeof empfangVorherSprache === 'function' &&
      window.brueckeEmpfang.sprachErgebnis === aufSprachErgebnis) {
      window.brueckeEmpfang.sprachErgebnis = empfangVorherSprache;
    }
  }

  function memoStarten() {
    if (memoLaeuft) {
      memoBeenden();
      return;
    }
    var b = brueckeHolen();
    if (b && typeof b.audioStarten === 'function') {
      empfangAnhaengen();
      try {
        b.audioStarten();
        memoLaeuft = true;
        memoQuelle = 'bruecke';
        memoStartTs = jetztZeitpunkt();
        rueckruf('aufAudioAufnahme', 'gestartet');
        statusMelden('Memo läuft. Mit Memo stoppen beenden.', 'ok');
        return;
      } catch (e) {
        statusMelden('Die Aufnahme in der App konnte nicht starten.');
        return;
      }
    }

    var Rekorder = null;
    if (typeof window !== 'undefined' && window) {
      Rekorder = window.MediaRecorder || window.webkitMediaRecorder || null;
    }
    var navigator2 = (typeof navigator !== 'undefined' && navigator) ? navigator : null;
    var geraete = navigator2 && navigator2.mediaDevices ? navigator2.mediaDevices : null;
    var altAufnahme = navigator2
      ? (navigator2.getUserMedia || navigator2.webkitGetUserMedia || navigator2.mozGetUserMedia || null)
      : null;
    if (!Rekorder || (!geraete && !altAufnahme)) {
      memoLaeuft = false;
      memoQuelle = '';
      stilleMeldung(HINWEIS_MEMO);
      meldungAnzeigen('notizen', HINWEIS_MEMO + ' Bitte schreiben Sie den Text.', 'hinweis');
      rueckruf('aufAudioAufnahme', 'nicht-moeglich');
      return;
    }

    function startLos(strom) {
      try {
        memoStrom = strom;
        memoStuecke = [];
        memoRekorder = new Rekorder(strom);
        memoRekorder.ondataavailable = function (ereignis) {
          if (ereignis && ereignis.data) memoStuecke.push(ereignis.data);
        };
        memoRekorder.onstop = memoFertig;
        memoRekorder.onerror = function () {
          memoLaeuft = false;
          statusMelden('Die Aufnahme ist abgebrochen.');
          rueckruf('aufAudioAufnahme', 'fehler');
        };
        memoRekorder.start();
        memoLaeuft = true;
        memoQuelle = 'browser';
        memoStartTs = jetztZeitpunkt();
        rueckruf('aufAudioAufnahme', 'gestartet');
        statusMelden('Memo läuft. Mit Memo stoppen beenden.', 'ok');
        notizenAktualisieren(letzterZustand);
      } catch (e) {
        memoLaeuft = false;
        statusMelden('Die Aufnahme ist hier nicht möglich.');
        rueckruf('aufAudioAufnahme', 'fehler');
      }
    }

    function startFehler() {
      memoLaeuft = false;
      memoQuelle = '';
      statusMelden('Das Mikrofon ist nicht freigegeben.');
      rueckruf('aufAudioAufnahme', 'fehler');
    }

    try {
      if (geraete && typeof geraete.getUserMedia === 'function') {
        var versprechen = geraete.getUserMedia({ audio: true });
        if (versprechen && typeof versprechen.then === 'function') {
          versprechen.then(startLos, startFehler);
        }
      } else if (altAufnahme) {
        altAufnahme.call(navigator2, { audio: true }, startLos, startFehler);
      }
    } catch (e) {
      startFehler();
    }
  }

  function memoBeenden() {
    if (!memoLaeuft) {
      statusMelden('Es läuft keine Aufnahme.');
      return;
    }
    if (memoQuelle === 'bruecke') {
      var b = brueckeHolen();
      if (b && typeof b.audioStoppen === 'function') {
        try {
          b.audioStoppen();
        } catch (e) {
          statusMelden('Die App konnte die Aufnahme nicht stoppen.');
        }
      }
      rueckruf('aufAudioAufnahme', 'gestoppt');
      return;
    }
    if (memoRekorder && typeof memoRekorder.stop === 'function') {
      try {
        memoRekorder.stop();
      } catch (e) {
        statusMelden('Die Aufnahme konnte nicht beendet werden.');
      }
    } else {
      memoLaeuft = false;
    }
    rueckruf('aufAudioAufnahme', 'gestoppt');
  }

  function memoFertig() {
    var dauer = Math.round((jetztZeitpunkt() - memoStartTs) / 1000);
    if (dauer < 0) dauer = 0;
    memoLaeuft = false;
    var stuecke = istListe(memoStuecke) ? memoStuecke : [];
    var strom = memoStrom;
    memoRekorder = null;
    memoStrom = null;
    memoStuecke = null;
    if (strom && typeof strom.getTracks === 'function') {
      try {
        var spuren = strom.getTracks();
        var s;
        for (s = 0; s < spuren.length; s++) {
          if (spuren[s] && typeof spuren[s].stop === 'function') spuren[s].stop();
        }
      } catch (e) {
        /* Mikrofon bleibt an, kein Fehler fuer den Nutzer */
      }
    }
    if (stuecke.length === 0) {
      statusMelden('Memo ist leer geblieben. Bitte erneut aufnehmen.');
      rueckruf('aufAudioAufnahme', 'fehler');
      return;
    }
    var BlobKlasse = (typeof window !== 'undefined' && window.Blob) ? window.Blob : null;
    var LeserKlasse = (typeof window !== 'undefined' && window.FileReader) ? window.FileReader : null;
    if (!BlobKlasse || !LeserKlasse) {
      statusMelden('Der Browser kann die Aufnahme nicht speichern. Bitte Text schreiben.');
      rueckruf('aufAudioAufnahme', 'fehler');
      return;
    }
    var brot = null;
    try {
      brot = new BlobKlasse(stuecke, { type: 'audio/webm' });
    } catch (e) {
      brot = null;
    }
    if (!brot) {
      statusMelden('Die Aufnahme konnte nicht gelesen werden.');
      rueckruf('aufAudioAufnahme', 'fehler');
      return;
    }
    var leser = new LeserKlasse();
    leser.onloadend = function () {
      var datensatz = leser.result;
      if (typeof datensatz !== 'string' || datensatz === '') {
        statusMelden('Die Aufnahme konnte nicht gelesen werden.');
        rueckruf('aufAudioAufnahme', 'fehler');
        return;
      }
      var typ = 'audio/webm';
      var komma = datensatz.indexOf(',');
      if (datensatz.indexOf('data:') === 0 && komma > 0) {
        var kopf = datensatz.substring(5, komma);
        var semikolon = kopf.indexOf(';');
        if (semikolon > 0) typ = kopf.substring(0, semikolon);
      }
      var audio = {
        id: neueId('a'),
        timestamp: jetztZeitpunkt(),
        dauerSekunden: dauer,
        mimeTyp: typ,
        datenBase64: datensatz,
        quelle: 'browser'
      };
      if (speichern('audio', audio)) {
        rueckruf('aufAudioAufnahme', 'fertig');
        statusMelden('Memo gespeichert: ' + dauer + ' Sekunden.', 'ok');
        notizenAktualisieren(letzterZustand);
      }
    };
    try {
      leser.readAsDataURL(brot);
    } catch (e) {
      statusMelden('Die Aufnahme konnte nicht gelesen werden.');
      rueckruf('aufAudioAufnahme', 'fehler');
    }
  }

  /* ---------------- Start ---------------- */

  function init(konfiguration) {
    konfigur = istObjekt(konfiguration) ? konfiguration : {};
    letzterZustand = istObjekt(konfigur.zustand) ? konfigur.zustand : letzterZustand;
    if (kalMonatTs === null) kalMonatTs = monatAnfang(jetztZeitpunkt());
    empfangAnhaengen();
    return {
      version: PFLEGE_VERSION,
      bruecke: brueckeHolen() ? 'verbunden' : 'keine',
      bildschirme: 3
    };
  }

  var Pflege = {
    version: PFLEGE_VERSION,
    init: init,
    medikamenteAktualisieren: medikamenteAktualisieren,
    einnahmenKalenderZeigen: einnahmenKalenderZeigen,
    termineAktualisieren: termineAktualisieren,
    notizenAktualisieren: notizenAktualisieren,
    notizSpeichern: notizSpeichern,
    diktatStarten: diktatStarten,
    diktatBeenden: diktatBeenden,
    memoStarten: memoStarten,
    memoBeenden: memoBeenden,
    kalenderMonatVor: kalenderMonatVor,
    kalenderMonatZurueck: kalenderMonatZurueck
  };

  if (typeof window !== 'undefined' && window) {
    window.Pflege = Pflege;
  }

/*---ENDE---*/
}());
