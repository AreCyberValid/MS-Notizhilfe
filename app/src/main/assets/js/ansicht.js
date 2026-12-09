/* =============================================================
 * SchubWaechter - ansicht.js
 * Fenster: window.Ansicht
 * Anzeige und Eingabesteuerung: Bildschirmwechsel, Start/Home,
 * Check-in, Symptom-Detail mit Koerper-Silhouette, Schub-Bildschirm,
 * Bad-Day-Ebene, Dialog-Werkzeug, Meldungen, Schriftstufen.
 * Keine Geschaeftslogik, kein Speichern, kein Netzwerk, kein DOM-Aufbau
 * aus Nutzereingaben per innerHTML.
 * Syntax: altes Android-WebView (nur var und Funktionsdeklarationen).
 * ============================================================= */
(function () {
  'use strict';

  var ANSICHT_VERSION = '1.0.0';
  var STUNDENDE = 3600000;

  /* Bildschirme, genau wie in index.html angelegt (data-bildschirm). */
  var BILDSCHIRME = ['start', 'checkin', 'schub', 'medikamente', 'terminen',
    'notizen', 'bericht', 'einstellungen'];

  var BILDSCHIRM_NAMEN = {
    start: 'Start',
    checkin: 'Check-in',
    schub: 'Schub-Wächter',
    medikamente: 'Medikamente',
    terminen: 'Termine',
    notizen: 'Notizen',
    bericht: 'Bericht',
    einstellungen: 'Einstellungen'
  };

  /* Trigger-Chips des Check-ins. Die gespeicherten Codes bleiben auf den
     vier Werten aus PLAN.md 2.2; die weiteren Chips schalten auf den
     naechsten passenden Wert um (kern.js verwirft unbekannte Codes). */
  var TRIGGER_CHIPS = [
    { code: 'hitze', text: 'Hitze', umschaltet: 'hitze', primar: true },
    { code: 'warmesBad', text: 'Warmes Bad oder heisse Dusche', umschaltet: 'hitze', primar: false },
    { code: 'humiditaet', text: 'Schwüle Luft', umschaltet: 'hitze', primar: false },
    { code: 'infekt', text: 'Infekt', umschaltet: 'infekt', primar: true },
    { code: 'impfung', text: 'Impfung', umschaltet: 'infekt', primar: false },
    { code: 'wenigSchlaf', text: 'Wenig Schlaf', umschaltet: 'schlechterSchlaf', primar: true },
    { code: 'stress', text: 'Stress', umschaltet: 'stress', primar: true },
    { code: 'ueberlastung', text: 'Überlastung', umschaltet: 'stress', primar: false }
  ];

  var EINSCHRAENKUNGEN = [
    { code: 'gehrstreckeVerkuerzt', text: 'Kürzere Gehstrecke' },
    { code: 'hilfsmittelNoetig', text: 'Hilfsmittel nötig' },
    { code: 'pauseErzwungen', text: 'Zwangspause' },
    { code: 'arbeitAbgebrochen', text: 'Arbeit abgebrochen' },
    { code: 'treppenNichtMoeglich', text: 'Treppen nicht möglich' },
    { code: 'autoFahrenNichtMoeglich', text: 'Auto fahren nicht möglich' },
    { code: 'sozialReduziert', text: 'Weniger Kontakte' },
    { code: 'schlafUnterbrochen', text: 'Schlaf unterbrochen' },
    { code: 'pflegeErschwert', text: 'Pflege erschwert' },
    { code: 'keine', text: 'Keine Einschränkung' }
  ];

  /* Feste Namen des Standard-Katalogs aus PLAN.md 2.6, als Rueckfall,
     wenn app.js keine Katalognamen mitliefert. */
  var STANDARD_NAMEN = {
    paraesthoesen: 'Kribbeln und Taubheit',
    sehstoerungen: 'Sehstörungen',
    gehenGleichgewicht: 'Gehen und Gleichgewicht',
    muskelschwaercheSpastik: 'Muskelschwäche und Spastik',
    nervenschmerzMsHug: 'Nervenschmerz und MS-Umklammerung',
    blaseDarm: 'Blase und Darm',
    konzentrationGedaechtnis: 'Konzentration und Gedächtnis',
    stimmungReizbarkeit: 'Stimmung und Reizbarkeit'
  };

  var REGION_NAMEN = {
    kopf: 'Kopf',
    nacken: 'Nacken',
    brust: 'Brust',
    bauch: 'Bauch',
    ruecken: 'Rücken',
    becken: 'Becken',
    armLinks: 'Arm links',
    armRechts: 'Arm rechts',
    handLinks: 'Hand links',
    handRechts: 'Hand rechts',
    beinLinks: 'Bein links',
    beinRechts: 'Bein rechts',
    fussLinks: 'Fuß links',
    fussRechts: 'Fuß rechts',
    unklar: 'Unklar'
  };

  /* Reihenfolge der Regionen fuer die Chip-Liste neben der Silhouette. */
  var REGION_REIHENFOLGE = ['kopf', 'nacken', 'brust', 'bauch', 'ruecken', 'becken',
    'armLinks', 'armRechts', 'handLinks', 'handRechts',
    'beinLinks', 'beinRechts', 'fussLinks', 'fussRechts', 'unklar'];

  /* Einfache Koerper-Kontur: Region, Form, Zahlen fuer die Zeichnung. */
  var SILHOUETTE_FORMEN = [
    { region: 'kopf', form: 'kreis', daten: [110, 34, 22] },
    { region: 'nacken', form: 'rechteck', daten: [100, 56, 20, 14] },
    { region: 'brust', form: 'rechteck', daten: [78, 72, 64, 48] },
    { region: 'bauch', form: 'rechteck', daten: [80, 122, 60, 44] },
    { region: 'becken', form: 'rechteck', daten: [82, 168, 56, 34] },
    { region: 'armRechts', form: 'rechteck', daten: [58, 76, 18, 68] },
    { region: 'handRechts', form: 'rechteck', daten: [55, 146, 24, 26] },
    { region: 'armLinks', form: 'rechteck', daten: [144, 76, 18, 68] },
    { region: 'handLinks', form: 'rechteck', daten: [141, 146, 24, 26] },
    { region: 'beinRechts', form: 'rechteck', daten: [82, 204, 22, 78] },
    { region: 'fussRechts', form: 'rechteck', daten: [76, 284, 30, 18] },
    { region: 'beinLinks', form: 'rechteck', daten: [116, 204, 22, 78] },
    { region: 'fussLinks', form: 'rechteck', daten: [114, 284, 30, 18] }
  ];

  var SCHRIFT_STUFEN = ['kompakt', 'normal', 'gross', 'riesig'];

  var HINWEIS_GRUND = 'Das ist eine Vermutung, kein Befund.';

  /* interner Zustand dieser Datei */
  var konfigur = {};
  var aktiverBildschirm = 'start';
  var dialogStapel = [];
  var dialogLauscher = null;
  var dialogFortlauf = 0;
  var dialogVorherFokus = null;

  var badDay = {
    aktiv: false,
    schriftVorher: 'normal',
    korperlich: null,
    geistig: null,
    rueckgabe: null,
    einfueglinge: []
  };

  var checkin = {
    eintrag: null,
    eintragGrund: null,
    protokollGrund: [],
    protokolle: [],
    katalognamen: {},
    katalogReihenfolge: [],
    katalogAktiv: {},
    trigger: {},
    fieber: false,
    schlafText: '',
    stressWert: null,
    zeitZeiger: null
  };

  /* ---------------- Grundraendwerke ---------------- */

  function istListe(w) {
    return Object.prototype.toString.call(w) === '[object Array]';
  }

  function istObjekt(w) {
    return w !== null && typeof w === 'object' && !istListe(w);
  }

  function textVon(w) {
    if (typeof w === 'string') return w;
    if (w === null || w === void 0) return '';
    if (typeof w === 'number' && !isFinite(w)) return '';
    return String(w);
  }

  function zahlVon(w) {
    if (typeof w === 'number') {
      if (!isFinite(w)) return null;
      return w;
    }
    if (typeof w === 'string' && w !== '') {
      var g = parseFloat(w);
      if (!isFinite(g)) return null;
      return g;
    }
    return null;
  }

  function klemmZahl(w, min, max, standard) {
    var z = zahlVon(w);
    if (z === null) return standard;
    if (z < min) return min;
    if (z > max) return max;
    return z;
  }

  function enthaelt(liste, wert) {
    if (!istListe(liste)) return false;
    var i;
    for (i = 0; i < liste.length; i++) {
      if (liste[i] === wert) return true;
    }
    return false;
  }

  function fuegeHinzu(liste, wert) {
    if (!istListe(liste)) return liste;
    if (wert === '' || wert === null || wert === void 0) return liste;
    if (!enthaelt(liste, wert)) liste.push(wert);
    return liste;
  }

  function entferneAus(liste, wert) {
    var out = [];
    if (!istListe(liste)) return out;
    var i;
    for (i = 0; i < liste.length; i++) {
      if (liste[i] !== wert) out.push(liste[i]);
    }
    return out;
  }

  function kopiereListe(liste) {
    var out = [];
    if (!istListe(liste)) return out;
    var i;
    for (i = 0; i < liste.length; i++) out.push(liste[i]);
    return out;
  }

  /* ---------------- Fenster der anderen Dateien (optional) ---------------- */

  function hatKern() {
    return (typeof window !== 'undefined') && (typeof window.Kern !== 'undefined') &&
      !!window.Kern;
  }

  function hatPrueflogik() {
    return (typeof window !== 'undefined') && (typeof window.Prueflogik !== 'undefined') &&
      !!window.Prueflogik;
  }

  /* ---------------- DOM-Werkzeug (nur createElement und textContent) ---------------- */

  function finde(id) {
    try {
      if (typeof document === 'undefined' || !document.getElementById) return null;
      return document.getElementById(id);
    } catch (e) {
      return null;
    }
  }

  function baue(tag, klassen, text) {
    var el = document.createElement(tag);
    if (klassen) el.className = klassen;
    if (text !== null && text !== void 0) el.textContent = textVon(text);
    return el;
  }

  function knopfBauen(text, klassen, wirkung) {
    var b = baue('button', klassen, text);
    b.setAttribute('type', 'button');
    if (typeof wirkung === 'function') horche(b, wirkung);
    return b;
  }

  function horche(el, wirkung) {
    if (!el || !el.addEventListener) return;
    el.addEventListener('click', function (ereignis) {
      if (ereignis && typeof ereignis.preventDefault === 'function') ereignis.preventDefault();
      try {
        wirkung(ereignis);
      } catch (e) {
        statusMelden('Die Eingabe konnte nicht verarbeitet werden.');
      }
    }, false);
  }

  function leere(el) {
    if (!el) return el;
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }

  function setzeKlasse(el, klasse, an) {
    if (!el || !klasse) return;
    /* SVG-Elemente haben ein schreibgeschuetzes className: dort das Attribut benutzen. */
    var svg = (typeof el.className !== 'string');
    var aktuell = svg ? (el.getAttribute('class') || '') : textVon(el.className);
    var texte = aktuell.split(' ');
    var out = [];
    var i;
    for (i = 0; i < texte.length; i++) {
      if (texte[i] === '' || texte[i] === klasse) continue;
      out.push(texte[i]);
    }
    if (an) out.push(klasse);
    if (svg) {
      if (out.length === 0) el.removeAttribute('class');
      else el.setAttribute('class', out.join(' '));
      return;
    }
    el.className = out.join(' ');
  }

  function fuegeAllen(parent, kinder) {
    if (!parent || !istListe(kinder)) return parent;
    var i;
    for (i = 0; i < kinder.length; i++) {
      if (kinder[i]) parent.appendChild(kinder[i]);
    }
    return parent;
  }

  function fuelleBildschirm(name, kinder) {
    var rahmen = finde('inhalt-' + name);
    if (!rahmen) return null;
    leere(rahmen);
    fuegeAllen(rahmen, kinder);
    return rahmen;
  }

  function fokusiere(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus();
    } catch (e) {
      /* aeltere WebViews verweigern den Fokus gelegentlich */
    }
  }

  /* ---------------- Zeit und Datum ---------------- */

  function jetztZeitpunkt() {
    if (hatKern() && typeof window.Kern.jetzt === 'function') {
      try {
        var z = zahlVon(window.Kern.jetzt());
        if (z !== null) return z;
      } catch (e) {
        /* Rueckfall folgt unten */
      }
    }
    return Date.now();
  }

  function zweierText(w) {
    var t = (w < 10 ? '0' : '') + w;
    return t;
  }

  function zeitpunktZuDatum(ts) {
    var z = zahlVon(ts);
    if (z === null) return '';
    if (hatKern() && typeof window.Kern.datumAusZeitpunkt === 'function') {
      try {
        var iso = textVon(window.Kern.datumAusZeitpunkt(z));
        if (iso !== '') return iso;
      } catch (e) {
        /* Rueckfall folgt unten */
      }
    }
    var d = new Date(z);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + zweierText(d.getMonth() + 1) + '-' + zweierText(d.getDate());
  }

  function zeitpunktZuUhrzeit(ts) {
    var z = zahlVon(ts);
    if (z === null) return '';
    var d = new Date(z);
    if (isNaN(d.getTime())) return '';
    return zweierText(d.getHours()) + ':' + zweierText(d.getMinutes());
  }

  function heuteText() {
    if (hatKern() && typeof window.Kern.heute === 'function') {
      try {
        var t = textVon(window.Kern.heute());
        if (t !== '') return t;
      } catch (e) {
        /* Rueckfall folgt unten */
      }
    }
    return zeitpunktZuDatum(Date.now());
  }

  function datumLesbar(isoText) {
    var t = textVon(isoText);
    if (t.length !== 10 || t.charAt(4) !== '-' || t.charAt(7) !== '-') return t;
    return t.substring(8, 10) + '.' + t.substring(5, 7) + '.' + t.substring(0, 4);
  }

  function zeitpunktLesbar(ts) {
    var z = zahlVon(ts);
    if (z === null) return '';
    return datumLesbar(zeitpunktZuDatum(z)) + ' ' + zeitpunktZuUhrzeit(z) + ' Uhr';
  }

  function dauerSelberRechnen(ms) {
    var z = zahlVon(ms);
    if (z === null || z < 0) z = 0;
    var std = Math.floor((z / STUNDENDE) * 10) / 10;
    if (std < 1) return 'unter einer Stunde';
    if (std < 48) return 'seit ' + std + ' Std.';
    var tage = Math.floor(std / 24);
    var rest = Math.floor(std - tage * 24);
    if (rest <= 0) return 'seit ' + tage + ' Tagen';
    return 'seit ' + tage + ' Tagen und ' + rest + ' Std.';
  }

  function dauerBis(jetztTs, startTs, endeTs) {
    var ende = zahlVon(endeTs);
    if (ende === null) ende = jetztZeitpunkt();
    var start = zahlVon(startTs);
    if (start === null) return '';
    if (ende < start) ende = start;
    return dauerSelberRechnen(ende - start);
  }

  /* ---------------- Meldungen und Status ---------------- */

  function meldungAnzeigen(bildschirm, text, art) {
    var name = textVon(bildschirm);
    if (name === '') name = aktiverBildschirm;
    var feld = finde('meldung-' + name);
    if (!feld) return;
    var inhalt = textVon(text);
    var kind = textVon(art);
    leere(feld);
    if (inhalt === '') {
      feld.className = 'meldungszeile leer';
      return;
    }
    var klassen = 'meldungszeile';
    if (kind === 'fehler') klassen += ' fehler';
    else if (kind === 'ok') klassen += ' ok';
    else klassen += ' hinweis';
    feld.className = klassen;
    feld.appendChild(baue('span', null, inhalt));
  }

  function statusMelden(text, art) {
    var zeile = finde('statuszeile');
    if (!zeile) return;
    var inhalt = textVon(text);
    leere(zeile);
    if (inhaaltPruefung(inhalt)) return;
    /* Hinweis-Banner: runder Icon-Kreis, Text, Schliessen-Knopf. */
    var kreis = baue('span', 'status-symbol', null);
    kreis.setAttribute('aria-hidden', 'true');
    kreis.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>' +
      '<path d="M17.5 4.5l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"/></svg>';
    zeile.appendChild(kreis);
    var span = baue('span', 'status-text', inhalt);
    zeile.appendChild(span);
    var knopf = baue('button', 'status-schliessen', '×');
    knopf.setAttribute('type', 'button');
    knopf.setAttribute('aria-label', 'Hinweis schließen');
    horche(knopf, function () {
      leere(zeile);
      zeile.className = 'statuszeile leeer';
    });
    zeile.appendChild(knopf);
    zeile.className = (textVon(art) === 'ok') ? 'statuszeile ok' : 'statuszeile';
  }

  function inhaaltPruefung(inhalt) {
    return inhalt === '';
  }

  function schriftStufeSetzen(stufe) {
    var stufeText = textVon(stufe);
    if (!enthaelt(SCHRIFT_STUFEN, stufeText)) stufeText = 'normal';
    try {
      var wurzel = document.documentElement;
      if (wurzel) {
        setzeKlasse(wurzel, 'schrift-kompakt', stufeText === 'kompakt');
        setzeKlasse(wurzel, 'schrift-normal', stufeText === 'normal');
        setzeKlasse(wurzel, 'schrift-gross', stufeText === 'gross');
        setzeKlasse(wurzel, 'schrift-riesig', stufeText === 'riesig');
      }
      var koerper = finde('body') || document.body;
      if (koerper) koerper.setAttribute('data-schrift', stufeText);
    } catch (e) {
      /* ohne Dokument passiert nichts */
    }
  }

  function schriftStufeLesen() {
    try {
      var koerper = finde('body') || document.body;
      if (koerper) {
        var wert = textVon(koerper.getAttribute('data-schrift'));
        if (enthaelt(SCHRIFT_STUFEN, wert)) return wert;
      }
    } catch (e) {
      /* Rueckfall unten */
    }
    return 'normal';
  }

  /* ---------------- Ampel ---------------- */

  function ampelKlasse(farbe) {
    var t = textVon(farbe);
    if (t === 'rot' || t === 'gelb' || t === 'orange' || t === 'ok' || t === 'beobachten') return t;
    if (t === 'beendet' || t === 'keine') return 'beobachten';
    return 'beobachten';
  }

  function ampelSetzen(farbe, text) {
    var feld = finde('ampel-start');
    if (!feld) return;
    feld.className = 'ampel ' + ampelKlasse(farbe);
    var inhalt = textVon(text);
    if (inhalt === '') inhalt = 'Beobachten';
    leere(feld);
    feld.appendChild(baue('span', null, inhalt));
    feld.setAttribute('aria-label', inhalt);
  }

  /* ---------------- Dialog-Werkzeug ---------------- */

  function dialogTastatur(ereignis) {
    var code = '';
    if (ereignis) {
      code = textVon(ereignis.key);
      if (code === '') code = textVon(ereignis.keyIdentifier);
      if (code === '' && typeof ereignis.keyCode === 'number') code = String(ereignis.keyCode);
    }
    if (code !== 'Escape' && code !== 'Esc' && code !== '27') return;
    dialogSchliessen();
  }

  function dialogLauscherAktivieren(an) {
    try {
      if (an) {
        if (dialogLauscher || typeof document === 'undefined' || !document.addEventListener) return;
        dialogLauscher = dialogTastatur;
        document.addEventListener('keydown', dialogLauscher, false);
      } else {
        if (!dialogLauscher) return;
        if (document.removeEventListener) document.removeEventListener('keydown', dialogLauscher, false);
        dialogLauscher = null;
      }
    } catch (e) {
      dialogLauscher = null;
    }
  }

  function dialogOeffnen(optionen) {
    var opt = istObjekt(optionen) ? optionen : {};
    var hilfe = finde('dialog');
    var rahmen = finde('dialog-rahmen');
    if (!hilfe || !rahmen) {
      /* ohne Dialoghuelle wird der Inhalt nur auf dem Bildschirm gezeigt */
      var feld = finde('inhalt-' + aktiverBildschirm);
      if (feld && opt.inhalt) feld.appendChild(opt.inhalt);
      return null;
    }
    dialogFortlauf = dialogFortlauf + 1;
    dialogVorherFokus = document.activeElement || null;

    leere(rahmen);
    dialogStapel.push({ hilfe: hilfe, rahmen: rahmen, vorher: dialogVorherFokus });

    var titelId = 'dialog-titel-' + dialogFortlauf;
    var titel = baue('h2', null, textVon(opt.titel) === '' ? 'Frage' : textVon(opt.titel));
    titel.setAttribute('id', titelId);
    rahmen.setAttribute('aria-labelledby', titelId);
    rahmen.appendChild(titel);

    if (opt.inhalt) {
      if (typeof opt.inhalt === 'string') rahmen.appendChild(baue('p', null, opt.inhalt));
      else if (opt.inhalt.nodeType === 1) rahmen.appendChild(opt.inhalt);
    }

    var letzter = null;
    var erste = null;
    var knoepfe = istListe(opt.knoepfe) ? opt.knoepfe : [];
    if (knoepfe.length > 0) {
      var zeile = baue('div', 'knopf-zeile', null);
      var i;
      for (i = 0; i < knoepfe.length; i++) {
        if (!istObjekt(knoepfe[i])) continue;
        (function (eintrag) {
          var klassen = 'zweit';
          if (textVon(eintrag.art) === 'primaer') klassen = 'primaer';
          else if (textVon(eintrag.art) === 'gefahr') klassen = 'zweit gfahr';
          var b = knopfBauen(textVon(eintrag.text) === '' ? 'OK' : textVon(eintrag.text),
            klassen, function () {
              var erlaubt = true;
              if (typeof eintrag.wirkung === 'function') {
                try {
                  if (eintrag.wirkung() === false) erlaubt = false;
                } catch (e) {
                  statusMelden('Die Eingabe konnte nicht verarbeitet werden.');
                }
              }
              if (erlaubt) dialogSchliessen();
            });
          zeile.appendChild(b);
          if (erste === null) erste = b;
          letzter = b;
        }(knoepfe[i]));
      }
      rahmen.appendChild(zeile);
      rahmen.appendChild(baue('p', 'kleiner-text', HINWEIS_GRUND));
    }

    setzeKlasse(hilfe, 'verborgen', false);
    hilfe.removeAttribute('aria-hidden');
    dialogLauscherAktivieren(true);
    if (erste) fokusiere(erste);
    else fokusiere(rahmen);

    return { rahmen: rahmen, erster: erste, letzter: letzter };
  }

  function dialogSchliessen() {
    var stapel = dialogStapel.length > 0 ? dialogStapel[dialogStapel.length - 1] : null;
    if (stapel) {
      dialogStapel.pop();
      if (stapel.rahmen) leere(stapel.rahmen);
      if (stapel.hilfe) {
        setzeKlasse(stapel.hilfe, 'verborgen', true);
        stapel.hilfe.setAttribute('aria-hidden', 'true');
      }
      if (dialogStapel.length === 0) dialogLauscherAktivieren(false);
      var zurueck = null;
      if (stapel.vorher && stapel.vorher.focus) zurueck = stapel.vorher;
      fokusiere(zurueck);
      if (typeof konfigur.aufDialogSchliessen === 'function') {
        try {
          konfigur.aufDialogSchliessen();
        } catch (e) {
          /* Meldung der App ist hier nicht noetig */
        }
      }
    } else {
      var hilfe = finde('dialog');
      var rahmen = finde('dialog-rahmen');
      if (rahmen) leere(rahmen);
      if (hilfe) {
        setzeKlasse(hilfe, 'verborgen', true);
        hilfe.setAttribute('aria-hidden', 'true');
      }
      dialogLauscherAktivieren(false);
    }
  }

  function dialogOffen() {
    return dialogStapel.length > 0;
  }

  /* ---------------- Bildschirmwechsel ---------------- */

  function bildschirmErlaubt(name) {
    return enthaelt(BILDSCHIRME, textVon(name));
  }

  function bereichFuer(name) {
    try {
      var alle = document.querySelectorAll('section[data-bildschirm]');
      var i;
      for (i = 0; i < alle.length; i++) {
        if (textVon(alle[i].getAttribute('data-bildschirm')) === textVon(name)) return alle[i];
      }
    } catch (e) {
      /* Rueckfall ueber die ID unten */
    }
    return finde('bildschirm-' + textVon(name));
  }

  /* Bereichsnamen, die unter dem Navigationspunkt "Mehr" liegen. */
  var MEHR_BEREICHE = ['medikamente', 'notizen', 'bericht'];

  function navTreffen(kopfZiel, ziel) {
    var knopf = textVon(kopfZiel);
    var name = textVon(ziel);
    if (knopf === name) return true;
    if (knopf === 'mehr') {
      var i;
      for (i = 0; i < MEHR_BEREICHE.length; i++) {
        if (MEHR_BEREICHE[i] === name) return true;
      }
    }
    return false;
  }

  /* "Mehr"-Menue: Blendet die Uebersicht fuer Mittel, Notizen und Bericht ein. */
  function mehrMenueZeigen() {
    var menue = finde('mehr-menue');
    var flaeche = finde('mehr-rueckseite');
    if (!menue) return;
    setzeKlasse(menue, 'verborgen', false);
    if (flaeche) setzeKlasse(flaeche, 'verborgen', false);
    var knopf = finde('knopf-mehr');
    if (knopf) setzeKlasse(knopf, 'geoeffnet', true);
  }

  function mehrMenueSchliessen() {
    var menue = finde('mehr-menue');
    var flaeche = finde('mehr-rueckseite');
    if (menue) setzeKlasse(menue, 'verborgen', true);
    if (flaeche) setzeKlasse(flaeche, 'verborgen', true);
    var knopf = finde('knopf-mehr');
    if (knopf) setzeKlasse(knopf, 'geoeffnet', false);
  }

  function mehrMenueUmschalten() {
    var menue = finde('mehr-menue');
    if (!menue) return;
    var zu = true;
    try {
      if (menue.classList && typeof menue.classList.contains === 'function') {
        zu = menue.classList.contains('verborgen');
      } else {
        zu = textVon(menue.className).indexOf('verborgen') < 0;
      }
    } catch (e) {
      zu = true;
    }
    if (zu) mehrMenueZeigen();
    else mehrMenueSchliessen();
  }

  function bildschirmZeigen(name) {
    var ziel = textVon(name);
    if (!bildschirmErlaubt(ziel)) ziel = 'start';
    var i;
    for (i = 0; i < BILDSCHIRME.length; i++) {
      var bereich = bereichFuer(BILDSCHIRME[i]);
      if (bereich) setzeKlasse(bereich, 'verborgen', BILDSCHIRME[i] !== ziel);
    }
    var knoepfe = document.querySelectorAll ? document.querySelectorAll('.nav-knopf') : [];
    for (i = 0; i < knoepfe.length; i++) {
      setzeKlasse(knoepfe[i], 'aktiv', navTreffen(textVon(knoepfe[i].getAttribute('data-ziel')), ziel));
    }
    mehrMenueSchliessen();
    var zahn = finde('knopf-einstellungen');
    if (zahn) setzeKlasse(zahn, 'aktiv', ziel === 'einstellungen');
    /* Zugriffs-Kacheln: dieselbe Kachel wie der aktive Bildschirm hervorheben. */
    var kacheln = {
      'knopf-hauptansicht': (ziel === 'start'),
      'knopf-suche': (ziel === 'notizen'),
      'knopf-glocke': (ziel === 'terminen'),
      'knopf-einstellungen': (ziel === 'einstellungen'),
      'knopf-sperre': false
    };
    var kachelNamen;
    for (kachelNamen in kacheln) {
      if (Object.prototype.hasOwnProperty.call(kacheln, kachelNamen)) {
        setzeKlasse(finde(kachelNamen), 'aktiv', !!kacheln[kachelNamen]);
      }
    }
    aktiverBildschirm = ziel;
    titelSetzen();
    try {
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    } catch (e) {
      /* aeltere WebViews: kein Scrollen, sonst nichts */
    }
    if (typeof konfigur.aufBildschirm === 'function') {
      try {
        konfigur.aufBildschirm(ziel);
      } catch (e2) {
        statusMelden('Die Ansicht konnte nicht vorbereitet werden.');
      }
    }
    return ziel;
  }

  function bildschirmAktiv() {
    return aktiverBildschirm;
  }

  function titelSetzen() {
    var feld = finde('app-titel');
    if (!feld) return;
    var name = BILDSCHIRM_NAMEN[aktiverBildschirm];
    if (!name || aktiverBildschirm === 'start') {
      feld.textContent = 'MS-Notizhilfe';
      return;
    }
    feld.textContent = 'MS-Notizhilfe - ' + name;
  }

  /* Hoechste aktive Bewertung aller laufenden Uhren, ohne Prueflogik neutral. */
  function hoechsteAmpel(zustand, jetztTs) {
    var out = { farbe: 'beobachten', stufe: 0, anzahl: 0, text: 'Zur Zeit läuft keine Laufzeit-Uhr.' };
    var episoden = (istObjekt(zustand) && istListe(zustand.episoden)) ? zustand.episoden : [];
    var kontext = { eintraege: [], einstellungen: {} };
    if (istObjekt(zustand)) {
      if (istListe(zustand.eintraege)) kontext.eintraege = zustand.eintraege;
      if (istObjekt(zustand.einstellungen)) kontext.einstellungen = zustand.einstellungen;
    }
    var i;
    var offen = [];
    if (hatPrueflogik() && typeof window.Prueflogik.offeneEpisoden === 'function') {
      try {
        offen = window.Prueflogik.offeneEpisoden(zustand, jetztTs);
      } catch (e) {
        offen = [];
      }
    } else {
      for (i = 0; i < episoden.length; i++) {
        if (istObjekt(episoden[i]) && (episoden[i].endeTs === null || episoden[i].endeTs === void 0)) {
          offen.push(episoden[i]);
        }
      }
    }
    out.anzahl = istListe(offen) ? offen.length : 0;
    if (out.anzahl === 0) {
      out.farbe = 'beobachten';
      out.text = 'Zur Zeit läuft keine Laufzeit-Uhr.';
      return out;
    }
    if (!hatPrueflogik() || typeof window.Prueflogik.ampelFuerEpisode !== 'function') {
      out.farbe = 'beobachten';
      out.stufe = 1;
      out.text = 'Es läuft ' + out.anzahl + ' Laufzeit-Uhr. Bitte weiter beobachten.';
      return out;
    }
    for (i = 0; i < offen.length; i++) {
      var ergebnis = null;
      try {
        ergebnis = window.Prueflogik.ampelFuerEpisode(offen[i], jetztTs, kontext);
      } catch (e3) {
        ergebnis = null;
      }
      if (!istObjekt(ergebnis)) continue;
      var stufe = zahlVon(ergebnis.stufe);
      if (stufe === null) stufe = 1;
      if (stufe >= out.stufe) {
        out.stufe = stufe;
        out.farbe = ampelKlasse(ergebnis.farbe);
        if (typeof window.Prueflogik.tekstFuerAmpel === 'function') {
          try {
            out.text = textVon(window.Prueflogik.tekstFuerAmpel(ergebnis));
          } catch (e4) {
            out.text = HINWEIS_GRUND;
          }
        }
      }
    }
    if (out.text === '') out.text = HINWEIS_GRUND;
    return out;
  }

  function kopfAktualisieren(zustand, jetztTs) {
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = jetztZeitpunkt();
    titelSetzen();
    var ampel = hoechsteAmpel(zustand, zeit);
    ampelSetzen(ampel.farbe, ampel.text);
    return ampel;
  }

  /* ---------------- Skalen ---------------- */

  function stufenWerte(stufenAnzahl) {
    var anzahl = klemmZahl(stufenAnzahl, 2, 11, 11);
    anzahl = Math.round(anzahl);
    var out = [];
    var i;
    if (anzahl >= 11) {
      for (i = 0; i <= 10; i++) out.push(i);
      return out;
    }
    if (anzahl === 10) {
      for (i = 1; i <= 10; i++) out.push(i);
      return out;
    }
    if (anzahl === 6) {
      return [0, 2, 4, 6, 8, 10];
    }
    for (i = 0; i < anzahl; i++) {
      out.push(Math.round((i * 10) / (anzahl - 1)));
    }
    return out;
  }

  function stufeMarkieren(knoepfe, wert) {
    var i;
    for (i = 0; i < knoepfe.length; i++) {
      var an = knoepfe[i].swWert === wert;
      setzeKlasse(knoepfe[i], 'gewaehlt', an);
      knoepfe[i].setAttribute('aria-pressed', an ? 'true' : 'false');
    }
  }

  /* Skala bauen: elf Stufen im Raster der Vorlage, sonst als Knopfzeile.
     Rueckgabe bekommt den gewaehlten Zahlenwert. */
  function skalaBauen(parent, wert, stufenAnzahl, beschriftung, rueckgabe) {
    if (!parent) return null;
    var werte = stufenWerte(stufenAnzahl);
    var gross = werte.length >= 11;
    var knoepfe = [];
    var aktuellerWert = zahlVon(wert);

    var ueberschrift = baue('div', 'skala-ueberschrift', null);
    ueberschrift.appendChild(baue('span', null, textVon(beschriftung)));
    var wertAnzeige = baue('span', 'skala-wert',
      aktuellerWert === null ? 'noch keine Angabe' : ('Wert ' + aktuellerWert));
    ueberschrift.appendChild(wertAnzeige);
    parent.appendChild(ueberschrift);

    var feld = baue('div', gross ? 'skala' : 'knopf-zeile', null);

    function zeigeWert(neuerWert) {
      var gez = zahlVon(neuerWert);
      aktuellerWert = gez;
      wertAnzeige.textContent = (gez === null) ? 'noch keine Angabe' : ('Wert ' + gez);
      stufeMarkieren(knoepfe, gez);
    }

    var i;
    for (i = 0; i < werte.length; i++) {
      var stufe = werte[i];
      var b = knopfBauen(String(stufe), gross ? 'stufen' : 'skala-knopf', (function (wertStufe) {
        return function () {
          zeigeWert(wertStufe);
          if (typeof rueckgabe === 'function') {
            try {
              rueckgabe(wertStufe);
            } catch (e) {
              statusMelden('Die Eingabe konnte nicht verarbeitet werden.');
            }
          }
        };
      }(stufe)));
      b.swWert = stufe;
      b.setAttribute('aria-label', textVon(beschriftung) + ' ' + stufe);
      feld.appendChild(b);
      knoepfe.push(b);
    }

    parent.appendChild(feld);
    zeigeWert(aktuellerWert);

    feld.skalaSetzen = function (neuerWert) { zeigeWert(neuerWert); };
    feld.skalaWert = function () { return aktuellerWert; };
    return feld;
  }

  /* ---------------- Check-in: Grundlagen ---------------- */

  function katalognamenNormalisieren(katalognamen) {
    var namen = {};
    var reihenfolge = [];
    var i;
    if (istObjekt(katalognamen)) {
      for (i in katalognamen) {
        if (!Object.prototype.hasOwnProperty.call(katalognamen, i)) continue;
        var wert = textVon(katalognamen[i]);
        namen[i] = (wert === '') ? i : wert;
        if (!enthaelt(reihenfolge, i)) reihenfolge.push(i);
      }
    } else if (istListe(katalognamen)) {
      for (i = 0; i < katalognamen.length; i++) {
        var zeile = katalognamen[i];
        var id = '';
        var name = '';
        if (istObjekt(zeile)) {
          id = textVon(zeile.id);
          name = textVon(zeile.name);
        } else if (typeof zeile === 'string') {
          id = zeile;
          name = zeile;
        }
        if (id === '' || enthaelt(reihenfolge, id)) continue;
        namen[id] = (name === '') ? id : name;
        reihenfolge.push(id);
      }
    }
    return { namen: namen, reihenfolge: reihenfolge };
  }

  function katalogName(symptomId) {
    var id = textVon(symptomId);
    if (id === '') return 'Symptom';
    var name = textVon(checkin.katalognamen[id]);
    if (name !== '') return name;
    if (STANDARD_NAMEN[id]) return STANDARD_NAMEN[id];
    return id;
  }

  function protokollFuer(symptomId) {
    var id = textVon(symptomId);
    var i;
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (istObjekt(checkin.protokolle[i]) && textVon(checkin.protokolle[i].symptomId) === id) {
        return checkin.protokolle[i];
      }
    }
    return null;
  }

  function protokollAufnehmen(protokoll) {
    var id = textVon(protokoll.symptomId);
    var i;
    if (id === '') return null;
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (istObjekt(checkin.protokolle[i]) && textVon(checkin.protokolle[i].symptomId) === id) {
        checkin.protokolle[i] = protokoll;
        return protokoll;
      }
    }
    checkin.protokolle.push(protokoll);
    return protokoll;
  }

  function protokollEntfernen(symptomId) {
    var i;
    var out = [];
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (istObjekt(checkin.protokolle[i]) &&
        textVon(checkin.protokolle[i].symptomId) === textVon(symptomId)) continue;
      out.push(checkin.protokolle[i]);
    }
    checkin.protokolle = out;
  }

  function protokollNeu(symptomId) {
    return {
      symptomId: textVon(symptomId),
      intensitaet: 5,
      regionen: [],
      status: 'neu',
      einschraenkungen: [],
      haltAngegeben: false,
      endeAngegeben: false
    };
  }

  function neueSymptomId() {
    if (hatKern() && typeof window.Kern.neueId === 'function') {
      try {
        var id = textVon(window.Kern.neueId('eigen_'));
        if (id !== '') return id;
      } catch (e) {
        /* Rueckfall unten */
      }
    }
    return 'eigen_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  }

  function aenderungMelden(feld, wert) {
    if (typeof konfigur.aufAenderung !== 'function') return;
    try {
      konfigur.aufAenderung(feld, wert);
    } catch (e) {
      /* die App fuehrt nur nach, ein Fehler ist hier nicht wichtig */
    }
  }

  function chipSchalten(chip, an) {
    if (!chip) return;
    setzeKlasse(chip, 'an', an);
    chip.setAttribute('aria-pressed', an ? 'true' : 'false');
  }

  function chipBauen(text, an, wirkung) {
    var chip = knopfBauen(text, an ? 'chip an' : 'chip', wirkung);
    chip.setAttribute('aria-pressed', an ? 'true' : 'false');
    return chip;
  }

  /* ---------------- Check-in: Skalen, Ausloeser, Felder ---------------- */

  /* Einstufungstext fuer einen Erschöpfungswert von 0 bis 10. */
  var REGULER_STUFEN = [
    { bis: 0, text: 'gar nicht' },
    { bis: 3, text: 'kaum' },
    { bis: 5, text: 'mäßig' },
    { bis: 7, text: 'spürbar' },
    { bis: 9, text: 'stark' },
    { bis: 10, text: 'sehr stark' }
  ];

  function reglerEinstufung(wert) {
    var gez = zahlVon(wert);
    if (gez === null) return 'noch keine Angabe';
    var i;
    for (i = 0; i < REGULER_STUFEN.length; i++) {
      if (gez <= REGULER_STUFEN[i].bis) return REGULER_STUFEN[i].text;
    }
    return 'sehr stark';
  }

  /* Schieberegler 0 bis 10 mit Skala, Wertanzeige und Einstufung. */
  function reglerBauen(parent, wert, beschriftung, rueckgabe) {
    if (!parent || !document.createElement) return skalaBauen(parent, wert, 11, beschriftung, rueckgabe);
    var aktuellerWert = zahlVon(wert);
    if (aktuellerWert === null) aktuellerWert = 0;

    var rahmen = baue('div', 'regler-rahmen', null);
    var kopf = baue('div', 'regler-kopf', null);
    kopf.appendChild(baue('span', 'regler-label', textVon(beschriftung)));
    var anzeige = baue('span', 'regler-anzeige', null);
    kopf.appendChild(anzeige);
    rahmen.appendChild(kopf);

    var regler = document.createElement('input');
    regler.setAttribute('type', 'range');
    regler.setAttribute('min', '0');
    regler.setAttribute('max', '10');
    regler.setAttribute('step', '1');
    regler.className = 'regler';
    regler.value = String(aktuellerWert);
    rahmen.appendChild(regler);

    var skala = baue('div', 'regler-skala', null);
    var i;
    for (i = 0; i <= 10; i++) skala.appendChild(baue('span', null, String(i)));
    rahmen.appendChild(skala);

    function zeigeWert(neuerWert) {
      var gez = zahlVon(neuerWert);
      if (gez === null) gez = 0;
      if (gez < 0) gez = 0;
      if (gez > 10) gez = 10;
      aktuellerWert = gez;
      anzeige.textContent = gez + ' / 10 ' + reglerEinstufung(gez);
      regler.setAttribute('aria-label', textVon(beschriftung));
      regler.setAttribute('aria-valuetext', gez + ' von 10, ' + reglerEinstufung(gez));
      regler.setAttribute('style', '--fuellung: ' + (gez * 10) + '%');
    }

    function verarbeite() {
      var gez = zahlVon(regler.value);
      zeigeWert(gez);
      if (typeof rueckgabe === 'function') {
        try {
          rueckgabe(zahlVon(regler.value));
        } catch (e) {
          statusMelden('Die Eingabe konnte nicht verarbeitet werden.');
        }
      }
    }

    if (regler.addEventListener) {
      regler.addEventListener('input', verarbeite, false);
      regler.addEventListener('change', verarbeite, false);
    }

    parent.appendChild(rahmen);
    zeigeWert(aktuellerWert);
    regler.setAttribute('style', '--fuellung: ' + (aktuellerWert * 10) + '%');

    rahmen.skalaSetzen = function (neuerWert) { zeigeWert(neuerWert); };
    rahmen.skalaWert = function () { return aktuellerWert; };
    return rahmen;
  }

  function checkinSkalen(parent) {
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Erschöpfung heute'));
    karte.appendChild(baue('p', 'kleiner-text', 'Beide Werte getrennt einstellen. 0 = gar nicht, 10 = sehr stark.'));
    reglerBauen(karte, checkin.eintrag ? checkin.eintrag.koerperErschoepfung : null,
      'Körperliche Erschöpfung', function (wert) {
        if (checkin.eintrag) checkin.eintrag.koerperErschoepfung = wert;
        aenderungMelden('koerperErschoepfung', wert);
      });
    reglerBauen(karte, checkin.eintrag ? checkin.eintrag.geistigeErschoepfung : null,
      'Geistige Erschöpfung', function (wert) {
        if (checkin.eintrag) checkin.eintrag.geistigeErschoepfung = wert;
        aenderungMelden('geistigeErschoepfung', wert);
      });
    var hinweis = baue('p', 'kleiner-text regler-hinweis',
      'Daten bleiben lokal auf diesem Gerät gespeichert.');
    hinweis.setAttribute('data-symbol', 'schloss');
    karte.appendChild(hinweis);
    parent.appendChild(karte);
  }

  function checkinTrigger(parent) {
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Auslöser heute'));
    karte.appendChild(baue('p', 'kleiner-text', 'Antippen, was heute eine Rolle spielte. Auch nichts ist erlaubt.'));
    var flaeche = baue('div', 'chip-flaeche', null);
    var i;
    for (i = 0; i < TRIGGER_CHIPS.length; i++) {
      (function (trigger) {
        var chip = chipBauen(trigger.text, checkin.trigger[trigger.code] === true, function () {
          checkin.trigger[trigger.code] = !(checkin.trigger[trigger.code] === true);
          chipSchalten(chip, checkin.trigger[trigger.code] === true);
          aenderungMelden('ausloeser', trigger.code);
          checkinFelderHinweis();
        });
        flaeche.appendChild(chip);
      }(TRIGGER_CHIPS[i]));
    }
    var fieber = knopfBauen('Fieber gemessen', checkin.fieber === true ? 'chip an' : 'chip', function () {
      checkin.fieber = !(checkin.fieber === true);
      chipSchalten(fieber, checkin.fieber === true);
      aenderungMelden('fieber', checkin.fieber);
    });
    flaeche.appendChild(fieber);
    karte.appendChild(flaeche);
    parent.appendChild(karte);
  }

  var feldHinweis = null;

  function checkinFelderHinweis() {
    if (!feldHinweis) return;
    var needed = checkin.trigger.wenigSchlaf === true || checkin.trigger.stress === true;
    feldHinweis.textContent = needed
      ? 'Schlafdauer und Stress helfen der Auswertung. Ohne Angabe bleibt die Uhr unscharf.'
      : 'Schlafdauer und Stress sind freiwillig. Ohne Angabe bleibt die Auswertung unscharf.';
  }

  function checkinFelder(parent) {
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Schlaf und Stress'));
    feldHinweis = baue('p', 'kleiner-text', '', null);
    karte.appendChild(feldHinweis);
    checkinFelderHinweis();

    var schlafZeile = baue('div', 'feld-zeile', null);
    var schlafLabel = baue('label', 'feld', '', null);
    schlafLabel.appendChild(baue('span', 'feld-beschriftung', 'Schlafdauer letzte Nacht in Stunden'));
    var schlafFeld = baue('input', '', null, null);
    schlafFeld.setAttribute('type', 'number');
    schlafFeld.setAttribute('inputmode', 'decimal');
    schlafFeld.setAttribute('min', '0');
    schlafFeld.setAttribute('max', '24');
    schlafFeld.setAttribute('step', '0.5');
    schlafFeld.setAttribute('placeholder', 'zum Beispiel 6.5');
    schlafFeld.value = textVon(checkin.schlafText);
    schlafFeld.addEventListener('input', function () {
      checkin.schlafText = schlafFeld.value;
      aenderungMelden('schlafDauerStunde', schlafLesen(schlafFeld.value));
    }, false);
    schlafLabel.appendChild(schlafFeld);
    schlafZeile.appendChild(schlafLabel);

    var stressZeile = baue('div', 'feld', null);
    stressZeile.appendChild(baue('span', 'feld-beschriftung', 'Stress heute von 0 bis 10'));
    skalaBauen(stressZeile, checkin.eintrag ? checkin.eintrag.stressPegel : null, 11,
      'Stress', function (wert) {
        if (checkin.eintrag) checkin.eintrag.stressPegel = wert;
        aenderungMelden('stressPegel', wert);
      });
    schlafZeile.appendChild(stressZeile);
    karte.appendChild(schlafZeile);
    parent.appendChild(karte);
  }

  function schlafLesen(rohwert) {
    var t = textVon(rohwert);
    if (t === '') return null;
    var z = zahlVon(t);
    if (z === null) return null;
    if (z < 0 || z > 24) return null;
    return Math.round(z * 10) / 10;
  }

  /* ---------------- Check-in: erfasste Einschraenkungen ---------------- */

  function checkinEinschraenkungen(parent) {
    var gesammelt = [];
    var i;
    var j;
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (!istObjekt(checkin.protokolle[i])) continue;
      var liste = istListe(checkin.protokolle[i].einschraenkungen)
        ? checkin.protokolle[i].einschraenkungen : [];
      for (j = 0; j < liste.length; j++) {
        if (!enthaelt(gesammelt, liste[j])) gesammelt.push(liste[j]);
      }
    }
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Erfasste Einschränkungen'));
    if (gesammelt.length === 0) {
      karte.appendChild(baue('p', 'kleiner-text',
        'Noch keine Einschränkung erfasst. Im Symptom-Detail können Sie welche anwählen.'));
      parent.appendChild(karte);
      return;
    }
    var flaeche = baue('div', 'chip-flaeche', null);
    for (i = 0; i < gesammelt.length; i++) {
      flaeche.appendChild(baue('div', 'chip an', einschaenkungsText(gesammelt[i])));
    }
    karte.appendChild(flaeche);
    parent.appendChild(karte);
  }

  function einschaenkungsText(code) {
    var t = textVon(code);
    var i;
    for (i = 0; i < EINSCHRAENKUNGEN.length; i++) {
      if (EINSCHRAENKUNGEN[i].code === t) return EINSCHRAENKUNGEN[i].text;
    }
    return t;
  }

  /* ---------------- Check-in: Symptome ---------------- */

  function symptomIdsFuerChips() {
    var out = [];
    var id;
    var i;
    for (id in STANDARD_NAMEN) {
      if (!Object.prototype.hasOwnProperty.call(STANDARD_NAMEN, id)) continue;
      if (!enthaelt(out, id)) out.push(id);
    }
    out.sort();
    for (i = 0; i < checkin.katalogReihenfolge.length; i++) {
      id = checkin.katalogReihenfolge[i];
      if (!enthaelt(out, id)) out.push(id);
    }
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (!istObjekt(checkin.protokolle[i])) continue;
      id = textVon(checkin.protokolle[i].symptomId);
      if (id !== '' && !enthaelt(out, id)) out.push(id);
    }
    return out;
  }

  function symptomChipText(symptomId) {
    var name = katalogName(symptomId);
    var protokoll = protokollFuer(symptomId);
    if (!protokoll) return name;
    var stufe = klemmZahl(protokoll.intensitaet, 1, 10, 5);
    return name + ' - Stufe ' + stufe;
  }

  function checkinSymptome(parent) {
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Symptome heute'));
    karte.appendChild(baue('p', 'kleiner-text',
      'Antippen, was heute da ist. Das Detailfenster fragt Stärke, Körperregion und Dauer.'));
    var flaeche = baue('div', 'chip-flaeche', null);
    var ids = symptomIdsFuerChips();
    var i;
    for (i = 0; i < ids.length; i++) {
      (function (symptomId) {
        var protokoll = protokollFuer(symptomId);
        var chip = chipBauen(symptomChipText(symptomId), protokoll !== null, function () {
          symptomAnklicken(symptomId);
        });
        flaeche.appendChild(chip);
      }(ids[i]));
    }
    var eigener = knopfBauen('Eigenes Symptom ergänzen', 'chip', function () {
      eigenesSymptomFragen();
    });
    flaeche.appendChild(eigener);
    karte.appendChild(flaeche);
    parent.appendChild(karte);
  }

  function symptomAnklicken(symptomId) {
    var protokoll = protokollFuer(symptomId);
    var neu = false;
    if (!protokoll) {
      protokoll = protokollNeu(symptomId);
      protokollAufnehmen(protokoll);
      neu = true;
    }
    var katalogEintrag = { id: symptomId, name: katalogName(symptomId) };
    detailDialogOeffnen(protokoll, katalogEintrag, function (zurueck) {
      if (istObjekt(zurueck)) {
        protokollAufnehmen(zurueck);
        if (typeof konfigur.aufAenderung === 'function') {
          aenderungMelden('symptomProtokoll', zurueck);
        }
      }
      checkinAufbauen(checkin.eintrag, checkin.protokolle, checkin.katalognamen);
      if (neu) {
        meldungAnzeigen('checkin', 'Das Symptom ist erfasst. Stärke und Region können Sie jederzeit ändern.', 'hinweis');
      }
    });
  }

  function eigenesSymptomFragen() {
    var feld = baue('input', '', null);
    feld.setAttribute('type', 'text');
    feld.setAttribute('maxlength', '60');
    feld.setAttribute('placeholder', 'Name, zum Beispiel Doppelbilder');
    var beschriftung = baue('div', 'feld', null);
    beschriftung.appendChild(baue('span', 'feld-beschriftung', 'Name des neuen Symptoms'));
    beschriftung.appendChild(feld);
    dialogOeffnen({
      titel: 'Eigenes Symptom ergänzen',
      inhalt: beschriftung,
      knoepfe: [
        {
          text: 'Hinzufügen', art: 'primaer', wirkung: function () {
            var name = textVon(feld.value).replace(/^\s+|\s+$/g, '');
            if (name === '') {
              statusMelden('Bitte einen Namen für das neue Symptom eingeben.');
              return false;
            }
            var id = neueSymptomId();
            checkin.katalognamen[id] = name;
            if (!enthaelt(checkin.katalogReihenfolge, id)) checkin.katalogReihenfolge.push(id);
            protokollAufnehmen(protokollNeu(id));
            aenderungMelden('katalogNeu', { id: id, name: name });
            checkinAufbauen(checkin.eintrag, checkin.protokolle, checkin.katalognamen);
          }
        },
        { text: 'Abbrechen', art: 'zweit', wirkung: function () { return void 0; } }
      ]
    });
  }

  /* ---------------- Check-in: Kopf, Knopfe, Aufbau ---------------- */

  function checkinKopf(parent) {
    var zeit = jetztZeitpunkt();
    var datum = (checkin.eintrag && textVon(checkin.eintrag.datum) !== '')
      ? textVon(checkin.eintrag.datum) : zeitpunktZuDatum(zeit);
    var uhrzeit = (checkin.eintrag && textVon(checkin.eintrag.uhrzeit) !== '')
      ? textVon(checkin.eintrag.uhrzeit) : zeitpunktZuUhrzeit(zeit);
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, datumLesbar(datum)));
    karte.appendChild(baue('p', null, 'Uhrzeit des Check-ins: ' + uhrzeit + ' Uhr'));
    karte.appendChild(baue('p', 'kleiner-text',
      'Alles bleibt auf diesem Gerät. Kein Konto, keine Internetverbindung.'));
    parent.appendChild(karte);
  }

  function checkinKnopfe(parent) {
    var zeile = baue('div', 'knopf-zeile', null);
    zeile.appendChild(knopfBauen('Fertig', 'primaer', function () {
      checkinSpeichern();
    }));
    zeile.appendChild(knopfBauen('Verwerfen', 'zweit', function () {
      checkinVerwerfen();
    }));
    parent.appendChild(zeile);
  }

  function checkinAusloeserCodes() {
    var out = [];
    var i;
    for (i = 0; i < TRIGGER_CHIPS.length; i++) {
      var trigger = TRIGGER_CHIPS[i];
      if (checkin.trigger[trigger.code] !== true) continue;
      if (trigger.umschaltet !== '' && !enthaelt(out, trigger.umschaltet)) out.push(trigger.umschaltet);
    }
    return out;
  }

  function checkinEintragBauen() {
    var zeit = jetztZeitpunkt();
    var grund = istObjekt(checkin.eintrag) ? checkin.eintrag : {};
    var eintrag = {};
    var feld;
    for (feld in grund) {
      if (!Object.prototype.hasOwnProperty.call(grund, feld)) continue;
      eintrag[feld] = grund[feld];
    }
    if (textVon(eintrag.id) === '') eintrag.id = neueSymptomId();
    if (textVon(eintrag.datum) === '') eintrag.datum = zeitpunktZuDatum(zeit);
    eintrag.uhrzeit = zeitpunktZuUhrzeit(zeit);
    if (zahlVon(eintrag.timestamp) === null) eintrag.timestamp = zeit;
    eintrag.geaendertTs = zeit;
    var schlaf = schlafLesen(checkin.schlafText);
    if (schlaf !== null) eintrag.schlafDauerStunde = schlaf;
    eintrag.fieber = checkin.fieber === true;
    if (checkin.fieber === true && !enthaelt(eintrag.ausloeser ? eintrag.ausloeser : [], 'infekt')) {
      eintrag.ausloeser = fuegeHinzu(kopiereListe(eintrag.ausloeser), 'infekt');
    } else {
      eintrag.ausloeser = kopiereListe(eintrag.ausloeser);
    }
    var codes = checkinAusloeserCodes();
    var i;
    for (i = 0; i < codes.length; i++) fuegeHinzu(eintrag.ausloeser, codes[i]);
    eintrag.symptome = [];
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (istObjekt(checkin.protokolle[i])) eintrag.symptome.push(checkin.protokolle[i]);
    }
    return eintrag;
  }

  function checkinSpeichern() {
    var eintrag = checkinEintragBauen();
    var protokolle = [];
    var i;
    for (i = 0; i < checkin.protokolle.length; i++) {
      if (istObjekt(checkin.protokolle[i])) protokolle.push(checkin.protokolle[i]);
    }
    if (zahlVon(eintrag.koerperErschoepfung) === null &&
      zahlVon(eintrag.geistigeErschoepfung) === null && protokolle.length === 0) {
      meldungAnzeigen('checkin', 'Bitte mindestens eine Erschöpfungs-Skala antippen.', 'fehler');
      return;
    }
    if (typeof konfigur.aufCheckinSpeichern === 'function') {
      try {
        konfigur.aufCheckinSpeichern(eintrag, protokolle);
      } catch (e) {
        statusMelden('Der Check-in konnte nicht übergeben werden.');
        return;
      }
    }
    checkin.eintrag = eintrag;
    meldungAnzeigen('checkin', 'Check-in gespeichert. Vielen Dank.', 'ok');
  }

  function checkinVerwerfen() {
    if (typeof konfigur.aufDialogSchliessen === 'function') {
      /* die App entscheidet, ob sie den Entwurf neu lädt */
    }
    meldungAnzeigen('checkin', 'Der Entwurf ist verworfen. Gelöscht ist noch nichts.', 'hinweis');
    checkinAufbauen(checkin.eintragGrund, checkin.protokollGrund, null);
  }

  /* ---------------- Check-in aufbauen ---------------- */

  function checkinZustandSetzen(eintrag, protokolle, katalognamen) {
    var katalog = katalognamenNormalisieren(katalognamen);
    var i;
    checkin.eintragGrund = istObjekt(eintrag) ? eintrag : null;
    checkin.eintrag = {};
    if (istObjekt(eintrag)) {
      var feld;
      for (feld in eintrag) {
        if (!Object.prototype.hasOwnProperty.call(eintrag, feld)) continue;
        checkin.eintrag[feld] = eintrag[feld];
      }
      checkin.eintrag.ausloeser = kopiereListe(eintrag.ausloeser);
      checkin.eintrag.symptome = [];
    } else {
      checkin.eintrag.ausloeser = [];
      checkin.eintrag.symptome = [];
    }
    checkin.katalognamen = katalog.namen;
    checkin.katalogReihenfolge = katalog.reihenfolge;
    checkin.protokolle = [];
    var quelle = istListe(protokolle) ? protokolle : [];
    var kopie;
    for (i = 0; i < quelle.length; i++) {
      if (!istObjekt(quelle[i])) continue;
      kopie = protokollNeu(quelle[i].symptomId);
      kopie.intensitaet = klemmZahl(quelle[i].intensitaet, 1, 10, 5);
      kopie.regionen = kopiereListe(quelle[i].regionen);
      kopie.status = textVon(quelle[i].status) === 'bekanntAufgeflammt'
        ? 'bekanntAufgeflammt' : 'neu';
      kopie.einschraenkungen = kopiereListe(quelle[i].einschraenkungen);
      kopie.haltAngegeben = quelle[i].haltAngegeben === true;
      kopie.endeAngegeben = quelle[i].endeAngegeben === true;
      checkin.protokolle.push(kopie);
    }
    checkin.protokollGrund = kopiereListe(checkin.protokolle);
    checkin.trigger = {};
    var codes = kopiereListe(checkin.eintrag.ausloeser);
    for (i = 0; i < TRIGGER_CHIPS.length; i++) {
      if (TRIGGER_CHIPS[i].primar === true && enthaelt(codes, TRIGGER_CHIPS[i].umschaltet)) {
        checkin.trigger[TRIGGER_CHIPS[i].code] = true;
      }
    }
    checkin.fieber = checkin.eintrag.fieber === true;
    var schlaf = zahlVon(checkin.eintrag.schlafDauerStunde);
    checkin.schlafText = (schlaf === null) ? '' : String(schlaf);
  }

  function checkinAufbauen(eintrag, protokolle, katalognamen) {
    checkinZustandSetzen(eintrag, protokolle, katalognamen);
    feldHinweis = null;
    var behaelter = baue('div', '', null);
    var kinder = [];
    checkinKopf(behaelter);
    checkinSkalen(behaelter);
    checkinTrigger(behaelter);
    checkinFelder(behaelter);
    checkinSymptome(behaelter);
    checkinEinschraenkungen(behaelter);
    checkinKnopfe(behaelter);
    while (behaelter.firstChild) {
      kinder.push(behaelter.firstChild);
      behaelter.removeChild(behaelter.firstChild);
    }
    fuelleBildschirm('checkin', kinder);
    return finde('inhalt-checkin');
  }

  /* ---------------- Koerper-Silhouette als eigenes SVG ---------------- */

  function svgElement(tag, attribute) {
    var el = null;
    try {
      el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    } catch (e) {
      el = null;
    }
    if (!el) return null;
    if (istObjekt(attribute)) {
      var name;
      for (name in attribute) {
        if (!Object.prototype.hasOwnProperty.call(attribute, name)) continue;
        try {
          el.setAttribute(name, String(attribute[name]));
        } catch (e2) {
          /* aeltere WebViews: Attribut fallt weg */
        }
      }
    }
    return el;
  }

  function svgVorhanden() {
    var test = svgElement('svg', { width: '1', height: '1' });
    return test !== null;
  }

  function regionMarkieren(gruppe, chip, an) {
    if (gruppe) setzeKlasse(gruppe, 'gewaehlt', an);
    if (chip) {
      setzeKlasse(chip, 'silhouette-feld', true);
      setzeKlasse(chip, 'an', an);
      chip.setAttribute('aria-pressed', an ? 'true' : 'false');
    }
  }

  /* Silhouette bauen: Klick auf eine Region waehlt sie an oder ab.
     Rueckgabe bekommt die aktuelle Liste der Region-Codes. */
  function regionenSilhouette(parent, selectedRegionen, rueckgabe) {
    if (!parent) return null;
    var gewaehlt = kopiereListe(selectedRegionen);
    var gruppen = {};
    var chips = {};
    var karten = baue('div', 'karte', null);
    karten.appendChild(baue('h3', null, 'Körperregion'));
    karten.appendChild(baue('p', 'kleiner-text',
      'Region antippen, mehrmals möglich. Ohne Auswahl bleibt die Angabe offen.'));

    var flaeche = baue('div', 'silhouette-flaeche', null);
    var zeichnung = svgElement('svg', {
      viewBox: '0 0 220 320', width: '200', height: '290', role: 'img'
    });
    if (zeichnung) {
      zeichnung.setAttribute('aria-label', 'Körper-Kontur zum Anwählen der Regionen');
      flaeche.appendChild(zeichnung);
    }

    function melde() {
      if (typeof rueckgabe === 'function') {
        try {
          rueckgabe(kopiereListe(gewaehlt));
        } catch (e) {
          statusMelden('Die Regions-Auswahl konnte nicht gemeldet werden.');
        }
      }
    }

    function schalten(region) {
      var an = !enthaelt(gewaehlt, region);
      if (an) gewaehlt.push(region);
      else gewaehlt = entferneAus(gewaehlt, region);
      regionMarkieren(gruppen[region], chips[region], an);
      melde();
    }

    var i;
    if (zeichnung) {
      for (i = 0; i < SILHOUETTE_FORMEN.length; i++) {
        (function (form) {
          var gruppe = svgElement('g', { 'data-region': form.region });
          if (!gruppe) return;
          gruppe.setAttribute('fill', '#243141');
          gruppe.setAttribute('stroke', '#5E7387');
          gruppe.setAttribute('stroke-width', '2');
          var zeichen = null;
          if (form.form === 'kreis') {
            zeichen = svgElement('circle', {
              cx: form.daten[0], cy: form.daten[1], r: form.daten[2]
            });
          } else {
            zeichen = svgElement('rect', {
              x: form.daten[0], y: form.daten[1],
              width: form.daten[2], height: form.daten[3], rx: 6
            });
          }
          if (zeichen) {
            zeichen.setAttribute('fill', 'inherit');
            zeichen.setAttribute('stroke', 'inherit');
            gruppe.appendChild(zeichen);
          }
          var titel = svgElement('title', null);
          if (titel && titel.appendChild) {
            titel.appendChild(document.createTextNode(REGION_NAMEN[form.region] || form.region));
            gruppe.appendChild(titel);
          }
          horche(gruppe, function () { schalten(form.region); });
          zeichnung.appendChild(gruppe);
          gruppen[form.region] = gruppe;
        }(SILHOUETTE_FORMEN[i]));
      }
    }
    karten.appendChild(flaeche);

    var chipRahmen = baue('div', 'chip-flaeche', null);
    for (i = 0; i < REGION_REIHENFOLGE.length; i++) {
      (function (region) {
        var chip = knopfBauen(REGION_NAMEN[region] || region, 'silhouette-feld', function () {
          schalten(region);
        });
        chip.setAttribute('aria-pressed', 'false');
        chipRahmen.appendChild(chip);
        chips[region] = chip;
      }(REGION_REIHENFOLGE[i]));
    }
    karten.appendChild(chipRahmen);
    parent.appendChild(karten);

    for (i = 0; i < REGION_REIHENFOLGE.length; i++) {
      regionMarkieren(gruppen[REGION_REIHENFOLGE[i]], chips[REGION_REIHENFOLGE[i]],
        enthaelt(gewaehlt, REGION_REIHENFOLGE[i]));
    }

    var feld = {
      regionen: function () { return kopiereListe(gewaehlt); },
      setzen: function (liste) {
        gewaehlt = kopiereListe(liste);
        var j;
        for (j = 0; j < REGION_REIHENFOLGE.length; j++) {
          regionMarkieren(gruppen[REGION_REIHENFOLGE[j]], chips[REGION_REIHENFOLGE[j]],
            enthaelt(gewaehlt, REGION_REIHENFOLGE[j]));
        }
      }
    };
    feld.feld = karten;
    return feld;
  }

  /* ---------------- Symptom-Detail als Dialog ---------------- */

  function detailDialogOeffnen(protokoll, katalogEintrag, rueckgabe) {
    var grund = istObjekt(protokoll) ? protokoll : protokollNeu('');
    var aktuell = {
      symptomId: textVon(grund.symptomId),
      intensitaet: klemmZahl(grund.intensitaet, 1, 10, 5),
      regionen: kopiereListe(grund.regionen),
      status: textVon(grund.status) === 'bekanntAufgeflammt' ? 'bekanntAufgeflammt' : 'neu',
      einschraenkungen: kopiereListe(grund.einschraenkungen),
      haltAngegeben: grund.haltAngegeben === true,
      endeAngegeben: grund.endeAngegeben === true
    };
    var name = 'Symptom';
    if (istObjekt(katalogEintrag) && textVon(katalogEintrag.name) !== '') {
      name = textVon(katalogEintrag.name);
    } else if (textVon(aktuell.symptomId) !== '') {
      name = katalogName(aktuell.symptomId);
    }

    var inhalt = baue('div', '', null);
    var hinweis = baue('p', 'kleiner-text',
      'Stärke und Region helfen später im Bericht. Die App stellt keine Diagnose.');
    inhalt.appendChild(hinweis);

    skalaBauen(inhalt, aktuell.intensitaet, 10, 'Stärke heute', function (wert) {
      aktuell.intensitaet = wert;
    });

    var silhouette = regionenSilhouette(inhalt, aktuell.regionen, function (liste) {
      aktuell.regionen = liste;
    });

    var statusZeile = baue('div', 'knopf-zeile', null);
    var statusN = chipBauen('Neu aufgetreten', aktuell.status === 'neu', function () {
      aktuell.status = 'neu';
      chipSchalten(statusN, true);
      chipSchalten(statusB, false);
    });
    var statusB = chipBauen('Bekannt, heute aufgeflammt', aktuell.status === 'bekanntAufgeflammt', function () {
      aktuell.status = 'bekanntAufgeflammt';
      chipSchalten(statusB, true);
      chipSchalten(statusN, false);
    });
    statusZeile.appendChild(statusN);
    statusZeile.appendChild(statusB);
    inhalt.appendChild(baue('p', 'kleiner-text', 'Wie schätzen Sie das ein?'));
    inhalt.appendChild(statusZeile);

    inhalt.appendChild(baue('p', 'kleiner-text', 'Einschränkungen heute, mehrere möglich:'));
    var einschraenkungsFlaeche = baue('div', 'chip-flaeche', null);
    var einschraenkungsChips = {};
    var i;
    for (i = 0; i < EINSCHRAENKUNGEN.length; i++) {
      (function (eintrag) {
        var chip = chipBauen(eintrag.text, enthaelt(aktuell.einschraenkungen, eintrag.code), function () {
          var an = !enthaelt(aktuell.einschraenkungen, eintrag.code);
          if (eintrag.code === 'keine') {
            aktuell.einschraenkungen = an ? ['keine'] : [];
            var j;
            for (j = 0; j < EINSCHRAENKUNGEN.length; j++) {
              chipSchalten(einschraenkungsChips[EINSCHRAENKUNGEN[j].code],
                EINSCHRAENKUNGEN[j].code === 'keine' && an);
            }
          } else {
            if (an) fuegeHinzu(aktuell.einschraenkungen, eintrag.code);
            else aktuell.einschraenkungen = entferneAus(aktuell.einschraenkungen, eintrag.code);
            chipSchalten(chip, an);
            var ohne = enthaelt(aktuell.einschraenkungen, 'keine');
            aktuell.einschraenkungen = entferneAus(aktuell.einschraenkungen, 'keine');
            if (ohne !== enthaelt(aktuell.einschraenkungen, 'keine')) {
              chipSchalten(einschraenkungsChips.keine, false);
            }
          }
        });
        einschraenkungsFlaeche.appendChild(chip);
        einschraenkungsChips[eintrag.code] = chip;
      }(EINSCHRAENKUNGEN[i]));
    }
    inhalt.appendChild(einschraenkungsFlaeche);

    function fertigmelden() {
      if (silhouette) aktuell.regionen = silhouette.regionen();
      if (typeof rueckgabe === 'function') {
        try {
          rueckgabe(aktuell);
        } catch (e) {
          statusMelden('Die Details konnten nicht übernommen werden.');
        }
      }
    }

    dialogOeffnen({
      titel: name,
      inhalt: inhalt,
      knoepfe: [
        {
          text: 'Hält an', art: 'primaer', wirkung: function () {
            aktuell.haltAngegeben = true;
            aktuell.endeAngegeben = false;
            fertigmelden();
          }
        },
        {
          text: 'Ist vorbei', art: 'zweit', wirkung: function () {
            aktuell.endeAngegeben = true;
            aktuell.haltAngegeben = false;
            fertigmelden();
          }
        },
        {
          text: 'Ende später bestätigen', art: 'zweit', wirkung: function () {
            aktuell.endeAngegeben = false;
            fertigmelden();
          }
        },
        {
          text: 'Zurück', art: 'zweit', wirkung: function () { return void 0; }
        }
      ]
    });
    return aktuell;
  }

  /* ---------------- Schub-Bildschirm ---------------- */

  function ampelTextVon(ergebnis) {
    if (hatPrueflogik() && typeof window.Prueflogik.tekstFuerAmpel === 'function') {
      try {
        var t = textVon(window.Prueflogik.tekstFuerAmpel(ergebnis));
        if (t !== '') return t;
      } catch (e) {
        /* Rueckfall unten */
      }
    }
    if (istObjekt(ergebnis) && textVon(ergebnis.text) !== '') return textVon(ergebnis.text);
    return HINWEIS_GRUND;
  }

  function episodeBewerten(episode, jetztTs, zustand) {
    if (hatPrueflogik() && typeof window.Prueflogik.ampelFuerEpisode === 'function') {
      var kontext = {};
      if (istObjekt(zustand)) {
        if (istListe(zustand.eintraege)) kontext.eintraege = zustand.eintraege;
        if (istObjekt(zustand.einstellungen)) kontext.einstellungen = zustand.einstellungen;
      }
      try {
        var ergebnis = window.Prueflogik.ampelFuerEpisode(episode, jetztTs, kontext);
        if (istObjekt(ergebnis)) return ergebnis;
      } catch (e) {
        /* Rueckfall unten */
      }
    }
    var offen = zahlVon(episode.endeTs) === null;
    var dauer = offen ? dauerBis(jetztTs, episode.startTs, null)
      : dauerBis(jetztTs, episode.startTs, episode.endeTs);
    return {
      episodeId: textVon(episode.id),
      symptomId: textVon(episode.symptomId),
      symptomName: textVon(episode.symptomName) === '' ? textVon(episode.symptomId) : textVon(episode.symptomName),
      farbe: offen ? 'beobachten' : 'beendet',
      stufe: offen ? 1 : 0,
      text: offen ? ('Läuft. ' + dauer + '. ' + HINWEIS_GRUND)
        : ('Beendet. ' + dauer + '. Der Verlauf bleibt im Bericht.')
    };
  }

  function episodenReihenfolge(zustand, jetztTs) {
    var alle = (istObjekt(zustand) && istListe(zustand.episoden)) ? zustand.episoden : [];
    var out = [];
    var i;
    for (i = 0; i < alle.length; i++) {
      if (istObjekt(alle[i])) out.push(alle[i]);
    }
    out.sort(function (a, b) {
      var az = zahlVon(a.startTs);
      var bz = zahlVon(b.startTs);
      if (az === null) az = 0;
      if (bz === null) bz = 0;
      if (az === bz) return 0;
      return (az < bz) ? 1 : -1;
    });
    return out;
  }

  function episodenLegende() {
    var karte = baue('div', 'karte karte-hinweis', null);
    karte.appendChild(baue('h3', null, 'Legende der Laufzeit-Uhren'));
    var stufen = [
      { farbe: 'beobachten', text: 'Beobachten: noch unter 24 Stunden.' },
      { farbe: 'gelb', text: 'Gelb: möglicherweise Pseudoschub, ein Auslöser liegt in der Nähe.' },
      { farbe: 'orange', text: 'Orange: halten lange an, aber ein Schub ist nicht sicher.' },
      { farbe: 'rot', text: 'Rot: möglicher Schub, über 24 Stunden ohne erkennbaren Auslöser.' }
    ];
    var i;
    for (i = 0; i < stufen.length; i++) {
      var zeile = baue('div', 'melde-zeile', null);
      zeile.appendChild(baue('div', 'ampel ' + stufen[i].farbe, stufen[i].text));
      karte.appendChild(zeile);
    }
    return karte;
  }

  function episodenAktualisieren(zustand, jetztTs) {
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = jetztZeitpunkt();
    var kinder = [];
    var karte = baue('div', 'karte', null);
    karte.appendChild(baue('h2', null, 'Laufzeit-Uhren'));
    karte.appendChild(baue('p', 'kleiner-text',
      'Eine Uhr läuft, seit ein Symptom neu aufgefallen ist. Nach 24 Stunden ohne Auslöser wird die Warnung deutlicher. ' + HINWEIS_GRUND));
    kinder.push(karte);

    var liste = episodenReihenfolge(zustand, zeit);
    if (liste.length === 0) {
      var leer = baue('div', 'karte', null);
      leer.appendChild(baue('h3', null, 'Zur Zeit läuft keine Laufzeit-Uhr.'));
      leer.appendChild(baue('p', 'kleiner-text',
        'Wenn ein Symptom neu beginnt, oeffnen Sie es im Check-in und tippen auf „Hält an“.'));
      kinder.push(leer);
    }
    var i;
    var offeneAnzahl = 0;
    for (i = 0; i < liste.length; i++) {
      (function (episode) {
        var ergebnis = episodeBewerten(episode, zeit, zustand);
        var offen = zahlVon(episode.endeTs) === null;
        if (offen) offeneAnzahl = offeneAnzahl + 1;
        var zeile = baue('div', offen ? 'karte' : 'karte karte-hinweis', null);
        zeile.appendChild(baue('h3', null, textVon(ergebnis.symptomName) === '' ? 'Symptom' : textVon(ergebnis.symptomName)));
        var dauer = textVon(ergebnis.dauerText);
        if (dauer === '') dauer = offen ? dauerBis(zeit, episode.startTs, null) : dauerBis(zeit, episode.startTs, episode.endeTs);
        var laufzeit = baue('p', null, offen ? (dauer === '' ? 'Läuft gerade.' : dauer) : (dauer + ' • beendet'));
        zeile.appendChild(laufzeit);
        if (offen) {
          zeile.appendChild(baue('p', 'kleiner-text', 'Endzeit: läuft noch.'));
        } else {
          var endeTs = zahlVon(episode.endeTs);
          zeile.appendChild(baue('p', 'kleiner-text',
            endeTs === null ? 'Endzeit: nicht erfasst.' : ('Endzeit: ' + zeitpunktLesbar(endeTs))));
        }
        zeile.appendChild(baue('div', 'ampel ' + ampelKlasse(ergebnis.farbe), ampelTextVon(ergebnis)));
        if (offen) {
          var knopfZeile = baue('div', 'knopf-zeile', null);
          knopfZeile.appendChild(knopfBauen('Symptom ist vorbei', 'zweit', function () {
            episodeBeenden(textVon(episode.id));
          }));
          zeile.appendChild(knopfZeile);
        }
        kinder.push(zeile);
      }(liste[i]));
    }
    kinder.push(episodenLegende());
    fuelleBildschirm('schub', kinder);
    var ampel = hoechsteAmpel(zustand, zeit);
    ampelSetzen(ampel.farbe, ampel.text);
    return { anzahl: liste.length, offen: offeneAnzahl };
  }

  function episodeBeenden(episodeId) {
    if (episodeId === '') return;
    if (typeof konfigur.aufEpisodeBeenden === 'function') {
      try {
        konfigur.aufEpisodeBeenden(episodeId);
      } catch (e) {
        statusMelden('Das Beenden wurde nicht übernommen.');
        return;
      }
    }
    meldungAnzeigen('schub', 'Die Uhr ist gestoppt. Der Verlauf bleibt im Bericht erhalten.', 'ok');
  }

  /* ---------------- Start-Bildschirm ---------------- */

  /* Die letzten sieben Kalendertage als ISO-Datumstexte,aeltester zuerst. */
  function letzteSiebenTage(jetztTs) {
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = jetztZeitpunkt();
    var jetzt = new Date(zeit);
    var tage = [];
    var i;
    for (i = 6; i >= 0; i--) {
      var tag = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - i);
      tage.push(zeitpunktZuDatum(tag.getTime()));
    }
    return tage;
  }

  /* Zaehlt pro Tag die erfassten Skalenwerte; fuer das Wochen-Diagramm. */
  function werteProTag(eintraege, tage) {
    var FELDER = ['koerperErschoepfung', 'geistigeErschoepfung', 'stressPegel', 'schlafDauerStunde'];
    var ergebnis = [];
    var i;
    var j;
    for (i = 0; i < tage.length; i++) {
      var treffer = null;
      for (j = 0; j < eintraege.length; j++) {
        if (istObjekt(eintraege[j]) && textVon(eintraege[j].datum) === tage[i]) {
          treffer = eintraege[j];
          break;
        }
      }
      var werte = 0;
      if (treffer) {
        for (j = 0; j < FELDER.length; j++) {
          if (zahlVon(treffer[FELDER[j]]) !== null) werte = werte + 1;
        }
      }
      ergebnis.push({ datum: tage[i], getroffen: treffer !== null, werte: werte });
    }
    return ergebnis;
  }

  /* Kachel fuer das Schnellzugriff-Raster: Outline-Symbol plus Beschriftung. */
  function kachelBauen(text, klassen, pfadHtml, wirkung) {
    var knopf = knopfBauen('', klassen, wirkung);
    var symbol = baue('span', 'kachel-symbol', null);
    symbol.setAttribute('aria-hidden', 'true');
    symbol.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + pfadHtml + '</svg>';
    var beschriftung = baue('span', null, text);
    knopf.appendChild(symbol);
    knopf.appendChild(beschriftung);
    return knopf;
  }

  function letzterEintrag(zustand) {
    var eintraege = (istObjekt(zustand) && istListe(zustand.eintraege)) ? zustand.eintraege : [];
    var bester = null;
    var besterWert = -1;
    var i;
    for (i = 0; i < eintraege.length; i++) {
      if (!istObjekt(eintraege[i])) continue;
      var wert = zahlVon(eintraege[i].timestamp);
      if (wert === null) wert = zahlVon(eintraege[i].geaendertTs);
      if (wert === null) wert = 0;
      if (wert > besterWert) {
        besterWert = wert;
        bester = eintraege[i];
      }
    }
    return bester;
  }

  function offeneFragen(zustand) {
    var notizen = (istObjekt(zustand) && istListe(zustand.notizen)) ? zustand.notizen : [];
    var anzahl = 0;
    var i;
    for (i = 0; i < notizen.length; i++) {
      if (!istObjekt(notizen[i])) continue;
      if (notizen[i].fragenAnArzt === true && notizen[i].beantwortet !== true) anzahl = anzahl + 1;
    }
    return anzahl;
  }

  function letzterMrt(zustand, jetztTs) {
    var termine = (istObjekt(zustand) && istListe(zustand.termine)) ? zustand.termine : [];
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = jetztZeitpunkt();
    var bester = null;
    var besterWert = -1;
    var i;
    for (i = 0; i < termine.length; i++) {
      if (!istObjekt(termine[i])) continue;
      if (textVon(termine[i].art) !== 'mrt') continue;
      var ts = zeitpunktAusDatumUhrzeit(textVon(termine[i].datum), textVon(termine[i].uhrzeit));
      if (ts === null) ts = zahlVon(termine[i].timestamp);
      if (ts === null || ts > zeit) continue;
      if (ts > besterWert) {
        besterWert = ts;
        bester = termine[i];
      }
    }
    return { termin: bester, zeitpunkt: (besterWert < 0) ? null : besterWert };
  }

  function zeitpunktAusDatumUhrzeit(datumText, uhrzeitText) {
    var d = textVon(datumText);
    if (hatKern() && typeof window.Kern.zeitpunktAusDatumUhrzeit === 'function') {
      try {
        var z = zahlVon(window.Kern.zeitpunktAusDatumUhrzeit(d, textVon(uhrzeitText)));
        if (z !== null) return z;
      } catch (e) {
        /* Rueckfall unten */
      }
    }
    if (d.length !== 10) return null;
    var u = textVon(uhrzeitText);
    var stunde = 0;
    var minute = 0;
    if (u.length >= 5 && u.charAt(2) === ':') {
      stunde = klemmZahl(u.substring(0, 2), 0, 23, 0);
      minute = klemmZahl(u.substring(3, 5), 0, 59, 0);
    }
    var jahre = klemmZahl(d.substring(0, 4), 1, 9999, 1970);
    var monat = klemmZahl(d.substring(5, 7), 1, 12, 1);
    var tag = klemmZahl(d.substring(8, 10), 1, 31, 1);
    var datum = new Date(jahre, monat - 1, tag, stunde, minute, 0, 0);
    if (isNaN(datum.getTime())) return null;
    return datum.getTime();
  }

  function begruessung(ts) {
    var zeit = zahlVon(ts);
    if (zeit === null) zeit = jetztZeitpunkt();
    var stunde = new Date(zeit).getHours();
    if (stunde < 5) return 'Gute Nacht. Wenn Sie wach sind: kurze Notiz genügt.';
    if (stunde < 11) return 'Guten Morgen.';
    if (stunde < 18) return 'Guten Tag.';
    return 'Guten Abend.';
  }

  function startAktualisieren(zustand, jetztTs, zusammenfassung) {
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = jetztZeitpunkt();
    var kinder = [];

    var eintraege = (istObjekt(zustand) && istListe(zustand.eintraege)) ? zustand.eintraege : [];
    var tage = letzteSiebenTage(zeit);
    var proTageszahl = werteProTag(eintraege, tage);
    var erfasstTage = 0;
    var i;
    for (i = 0; i < proTageszahl.length; i++) {
      if (proTageszahl[i].getroffen) erfasstTage++;
    }
    var anteil = Math.round((erfasstTage / 7) * 100);
    var letzter = letzterEintrag(zustand);
    var heute = zeitpunktZuDatum(zeit);
    var heuteErfasst = false;
    for (i = 0; i < proTageszahl.length; i++) {
      if (proTageszahl[i].datum === heute && proTageszahl[i].getroffen) heuteErfasst = true;
    }

    /* Uebersicht & Status: Begruessung links, Fortschritts-Ring rechts,
       Status-Pills darunter. */
    var kopf = baue('div', 'karte status-karte pfeil-karte', null);
    var statusKopf = baue('div', 'status-kopf', null);
    statusKopf.appendChild(baue('h2', null, 'Übersicht & Status'));
    kopf.appendChild(statusKopf);

    var statusInfo = baue('div', 'status-info', null);
    statusInfo.appendChild(baue('h3', null, begruessung(zeit)));
    statusInfo.appendChild(baue('p', 'status-zeile', 'Benutzer-Metriken'));
    statusInfo.appendChild(baue('p', 'kleiner-text',
      'Letzte Aktualisierung: ' + (heuteErfasst ? 'heute' : 'kein Check-in heute') +
      (letzter && textVon(letzter.uhrzeit) !== '' ? ' um ' + textVon(letzter.uhrzeit) + ' Uhr' : '')));
    kopf.appendChild(statusInfo);

    var ring = baue('div', 'fortschritts-ring', null);
    ring.setAttribute('style', '--anteil: ' + anteil);
    ring.setAttribute('role', 'img');
    ring.setAttribute('aria-label', anteil + ' Prozent der letzten sieben Tage erfasst');
    var innen = baue('div', 'ring-innen', null);
    innen.appendChild(baue('span', 'ring-wert', anteil + ' %'));
    innen.appendChild(baue('span', 'ring-text', anteil >= 100 ? 'Bereit' : 'erfasst'));
    ring.appendChild(innen);
    kopf.appendChild(ring);

    var pills = baue('div', 'pill-reihe', null);
    pills.appendChild(baue('span', 'pill ' + (heuteErfasst ? 'gruen' : 'blau'),
      (heuteErfasst ? '✓ ' : '○ ') + (heuteErfasst ? 'Heute erfasst' : 'Heute noch offen')));
    pills.appendChild(baue('span', 'pill blau',
      '↻ Regelmäßig: ' + erfasstTage + ' von 7 Tagen'));
    pills.appendChild(baue('span', 'pill gruen', '✓ Änderungen wirksam'));
    kopf.appendChild(pills);
    kinder.push(kopf);

    var ampel = hoechsteAmpel(zustand, zeit);
    if (istObjekt(zusammenfassung)) {
      var zusammenText = textVon(zusammenfassung.text);
      if (zusammenText === '' && istListe(zusammenfassung.texte) && zusammenfassung.texte.length > 0) {
        zusammenText = textVon(zusammenfassung.texte[0]);
      }
      if (zusammenText !== '') ampel.text = zusammenText;
      if (enthaelt(['beobachten', 'gelb', 'orange', 'rot'], textVon(zusammenfassung.hoechsteFarbe))) {
        ampel.farbe = textVon(zusammenfassung.hoechsteFarbe);
      }
    }
    var ampelKasten = baue('div', 'ampel ' + ampelKlasse(ampel.farbe), ampel.text);
    kinder.push(ampelKasten);
    ampelSetzen(ampel.farbe, ampel.text);

    /* Schnellzugriff: zweispaltiges Raster wie im Referenzbild. */
    kinder.push(baue('h3', 'bereichs-ueberschrift', 'Schnellzugriff'));
    var wahl = baue('div', 'karte', null);
    var raster = baue('div', 'schnellzugriff', null);
    raster.appendChild(kachelBauen('Check-in', 'primaer',
      '<path d="M4 4h16v16H4z"/><path d="m8 12 3 3 5-6"/>', function () {
        bildschirmZeigen('checkin');
      }));
    raster.appendChild(kachelBauen('Schub-Wächter', 'zweit',
      '<path d="M3 12h4l2.5-6 4 12L16 12h5"/>', function () {
        bildschirmZeigen('schub');
      }));
    raster.appendChild(kachelBauen('Mittel', 'zweit',
      '<path d="M10.5 3.5 3.5 10.5a5 5 0 0 0 7 7l7-7a5 5 0 0 0-7-7z"/><path d="M7 7l7 7"/>', function () {
        bildschirmZeigen('medikamente');
      }));
    raster.appendChild(kachelBauen('Bericht', 'zweit',
      '<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>', function () {
        bildschirmZeigen('bericht');
      }));
    wahl.appendChild(raster);
    kinder.push(wahl);

    var zahlen = baue('div', 'karte pfeil-karte', null);
    zahlen.appendChild(baue('h3', null, 'Überblick'));
    var offene = (istObjekt(zusammenfassung) && zahlVon(zusammenfassung.offeneEpisoden) !== null)
      ? Math.round(zahlVon(zusammenfassung.offeneEpisoden)) : ampel.anzahl;
    zahlen.appendChild(baue('p', null, 'Offene Laufzeit-Uhren: ' + offene));
    zahlen.appendChild(baue('p', null, 'Offene Arztfragen: ' + offeneFragen(zustand)));
    var mrt = letzterMrt(zustand, zeit);
    if (mrt.termin) {
      var mrtText = 'Letzter MRT-Termin: ' + datumLesbar(textVon(mrt.termin.datum));
      if (typeof mrt.termin.neueLaesionen === 'string') {
        if (mrt.termin.neueLaesionen === 'ja') mrtText += ' • neue Läsionen: ja';
        else if (mrt.termin.neueLaesionen === 'nein') mrtText += ' • neue Läsionen: nein';
      }
      zahlen.appendChild(baue('p', 'kleiner-text', mrtText));
    } else {
      zahlen.appendChild(baue('p', 'kleiner-text', 'Kein abgeschlossener MRT-Termin erfasst.'));
    }
    kinder.push(zahlen);

    /* Daten & Berichte: Text links, kompaktes Wochen-Diagramm rechts. */
    var daten = baue('div', 'karte pfeil-karte daten-karte', null);
    daten.appendChild(baue('h3', null, 'Daten & Berichte'));
    var datenRumpf = baue('div', 'daten-rumpf', null);
    var datenText = baue('div', 'daten-text', null);
    datenText.appendChild(baue('p', 'status-zeile', 'Aktivität der Woche'));
    datenText.appendChild(baue('p', 'kleiner-text', 'Statistik & Analysen'));
    datenRumpf.appendChild(datenText);
    var kolumnen = baue('div', 'daten-diagramm', null);
    var diagramm = baue('div', 'diagramm', null);
    var maxWert = 1;
    for (i = 0; i < proTageszahl.length; i++) {
      if (proTageszahl[i].werte > maxWert) maxWert = proTageszahl[i].werte;
    }
    for (i = 0; i < proTageszahl.length; i++) {
      var balken = baue('div', 'balken' + (proTageszahl[i].werte > 0 ? ' mit-wert' : ''), null);
      var hoehe = proTageszahl[i].werte > 0
        ? Math.max(20, Math.round((proTageszahl[i].werte / maxWert) * 100)) : 14;
      balken.setAttribute('style', 'height: ' + hoehe + '%');
      balken.setAttribute('title', datumLesbar(proTageszahl[i].datum));
      diagramm.appendChild(balken);
    }
    kolumnen.appendChild(diagramm);
    kolumnen.appendChild(baue('p', 'kleiner-text', 'Übersicht der Woche: erfasste Werte pro Tag.'));
    datenRumpf.appendChild(kolumnen);
    daten.appendChild(datenRumpf);
    kinder.push(daten);

    fuelleBildschirm('start', kinder);
    return ampel;
  }

  /* ---------------- Bad-Day-Ebene ---------------- */

  var badDayLauscher = null;

  function badDayTastatur(ereignis) {
    var code = ereignis ? textVon(ereignis.key) : '';
    if (code !== 'Escape' && code !== 'Esc') return;
    badDaySchliessen();
  }

  function badDayLauscherAktivieren(an) {
    try {
      if (an) {
        if (badDayLauscher || typeof document === 'undefined' || !document.addEventListener) return;
        badDayLauscher = badDayTastatur;
        document.addEventListener('keydown', badDayLauscher, false);
      } else {
        if (!badDayLauscher) return;
        if (document.removeEventListener) document.removeEventListener('keydown', badDayLauscher, false);
        badDayLauscher = null;
      }
    } catch (e) {
      badDayLauscher = null;
    }
  }

  function badDayWerteZurueck() {
    return {
      koerperErschoepfung: badDay.korperlich,
      geistigeErschoepfung: badDay.geistig,
      badDayModus: true,
      timestamp: jetztZeitpunkt()
    };
  }

  function badDayFertig() {
    if (badDay.korperlich === null || badDay.geistig === null) {
      var hinweis = finde('bad-day-hinweis');
      if (hinweis) {
        leere(hinweis);
        hinweis.appendChild(baue('span', null, 'Bitte beide Werte antippen.'));
      }
      return;
    }
    var werte = badDayWerteZurueck();
    var rueckgabe = badDay.rueckgabe;
    badDaySchliessen();
    if (typeof rueckgabe === 'function') {
      try {
        rueckgabe(werte);
      } catch (e) {
        statusMelden('Die Bad-Day-Werte konnten nicht übergeben werden.');
      }
    }
  }

  function badDayOeffnen(rueckgabe) {
    var ebene = finde('bad-day-ebene');
    if (!ebene) {
      /* ohne Ebene arbeitet die normale Check-in-Ansicht weiter */
      if (typeof rueckgabe === 'function') rueckgabe(null);
      return false;
    }
    badDay.rueckgabe = (typeof rueckgabe === 'function') ? rueckgabe : null;
    badDay.korperlich = null;
    badDay.geistig = null;
    badDay.schriftVorher = schriftStufeLesen();

    var i;
    var alt;
    for (i = 0; i < badDay.einfueglinge.length; i++) {
      alt = badDay.einfueglinge[i];
      if (alt && alt.parentNode) alt.parentNode.removeChild(alt);
    }
    badDay.einfueglinge = [];

    var knoepfe = ebene.querySelectorAll ? ebene.querySelectorAll('button[data-bad-day]') : [];
    for (i = 0; i < knoepfe.length; i++) {
      if (textVon(knoepfe[i].getAttribute('data-bad-day')) !== 'fertig') {
        setzeKlasse(knoepfe[i], 'verborgen', true);
      }
    }

    var rahmen = baue('div', '', null);
    rahmen.appendChild(baue('p', 'kleiner-text', 'Ein Klick genügt. Ohne Namen, ohne Erklärung.'));
    skalaBauen(rahmen, null, 6, 'Körperlich', function (wert) {
      badDay.korperlich = wert;
    });
    skalaBauen(rahmen, null, 6, 'Geistig', function (wert) {
      badDay.geistig = wert;
    });
    ebene.appendChild(rahmen);
    badDay.einfueglinge.push(rahmen);

    var hinweis = finde('bad-day-hinweis');
    if (hinweis) {
      leere(hinweis);
      hinweis.appendChild(baue('span', null, 'Kurzfassung: beide Werte antippen, dann Fertig.'));
    }

    schriftStufeSetzen('riesig');
    setzeKlasse(ebene, 'verborgen', false);
    badDay.aktiv = true;
    badDayLauscherAktivieren(true);
    fokusiere(knoepfe.length > 0 ? knoepfe[0] : ebene);
    return true;
  }

  function badDaySchliessen() {
    var ebene = finde('bad-day-ebene');
    var i;
    var alt;
    for (i = 0; i < badDay.einfueglinge.length; i++) {
      alt = badDay.einfueglinge[i];
      if (alt && alt.parentNode) alt.parentNode.removeChild(alt);
    }
    badDay.einfueglinge = [];
    if (ebene) {
      setzeKlasse(ebene, 'verborgen', true);
      var knoepfe = ebene.querySelectorAll ? ebene.querySelectorAll('button[data-bad-day]') : [];
      for (i = 0; i < knoepfe.length; i++) {
        setzeKlasse(knoepfe[i], 'verborgen', false);
      }
    }
    if (badDay.aktiv) schriftStufeSetzen(badDay.schriftVorher);
    badDay.aktiv = false;
    badDay.korperlich = null;
    badDay.geistig = null;
    badDay.rueckgabe = null;
    badDayLauscherAktivieren(false);
  }

  /* ---------------- Start und Verkabelung ---------------- */

  function navigationVerdrahten() {
    if (!document.querySelectorAll) return;
    var knoepfe = document.querySelectorAll('.nav-knopf');
    var i;
    for (i = 0; i < knoepfe.length; i++) {
      (function (knopf) {
        horche(knopf, function () {
          var ziel = textVon(knopf.getAttribute('data-ziel'));
          if (ziel === 'mehr') {
            mehrMenueUmschalten();
            return;
          }
          mehrMenueSchliessen();
          bildschirmZeigen(ziel);
        });
      }(knoepfe[i]));
    }

    /* Menue-Eintraege fuer Mittel, Notizen und Bericht. */
    var eintraege = document.querySelectorAll('#mehr-menue .mehr-eintrag');
    for (i = 0; i < eintraege.length; i++) {
      (function (eintrag) {
        horche(eintrag, function () {
          var ziel = textVon(eintrag.getAttribute('data-ziel'));
          mehrMenueSchliessen();
          bildschirmZeigen(ziel);
        });
      }(eintraege[i]));
    }

    var flaeche = finde('mehr-rueckseite');
    if (flaeche) {
      horche(flaeche, function () {
        mehrMenueSchliessen();
      });
    }

    /* Die Schnellzugriffs-Kacheln: Hauptansicht, Notizen, Mitteilungen. */
    var haupt = finde('knopf-hauptansicht');
    if (haupt) {
      horche(haupt, function () {
        mehrMenueSchliessen();
        bildschirmZeigen('start');
      });
    }
    var suche = finde('knopf-suche');
    if (suche) {
      horche(suche, function () {
        mehrMenueSchliessen();
        bildschirmZeigen('notizen');
      });
    }
    var glocke = finde('knopf-glocke');
    if (glocke) {
      horche(glocke, function () {
        mehrMenueSchliessen();
        bildschirmZeigen('terminen');
      });
    }
  }

  function badDayVerkabeln() {
    var ebene = finde('bad-day-ebene');
    if (!ebene || !ebene.querySelectorAll) return;
    var knoepfe = ebene.querySelectorAll('button[data-bad-day]');
    var i;
    for (i = 0; i < knoepfe.length; i++) {
      if (textVon(knoepfe[i].getAttribute('data-bad-day')) === 'fertig') {
        horche(knoepfe[i], function () { badDayFertig(); });
      }
    }
  }

  function init(konfiguration) {
    konfigur = istObjekt(konfiguration) ? konfiguration : {};
    navigationVerdrahten();
    badDayVerkabeln();
    schriftStufeSetzen(schriftStufeLesen());
    dialogSchliessen();
    badDaySchliessen();
    var i;
    var start = 'start';
    for (i = 0; i < BILDSCHIRME.length; i++) {
      if (bereichFuer(BILDSCHIRME[i])) {
        setzeKlasse(bereichFuer(BILDSCHIRME[i]), 'verborgen', BILDSCHIRME[i] !== start);
      }
    }
    aktiverBildschirm = start;
    titelSetzen();
    var hilfe = finde('dialog');
    if (hilfe) hilfe.setAttribute('aria-hidden', 'true');
    return {
      bildschirme: BILDSCHIRME.length,
      version: ANSICHT_VERSION
    };
  }

  /* ---------------- Oeffentliche Schnittstelle ---------------- */

  var Ansicht = {
    version: ANSICHT_VERSION,
    init: init,
    bildschirmZeigen: bildschirmZeigen,
    bildschirmAktiv: bildschirmAktiv,
    ampelSetzen: ampelSetzen,
    kopfAktualisieren: kopfAktualisieren,
    checkinAufbauen: checkinAufbauen,
    detailDialogOeffnen: detailDialogOeffnen,
    episodenAktualisieren: episodenAktualisieren,
    startAktualisieren: startAktualisieren,
    badDayOeffnen: badDayOeffnen,
    badDaySchliessen: badDaySchliessen,
    dialogOeffnen: dialogOeffnen,
    dialogSchliessen: dialogSchliessen,
    dialogOffen: dialogOffen,
    meldungAnzeigen: meldungAnzeigen,
    statusMelden: statusMelden,
    schriftStufeSetzen: schriftStufeSetzen,
    skalaBauen: skalaBauen,
    regionenSilhouette: regionenSilhouette
  };

  if (typeof window !== 'undefined' && window) {
    window.Ansicht = Ansicht;
  }

/*---ENDE---*/
}());
