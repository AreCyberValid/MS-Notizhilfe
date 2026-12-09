/* =============================================================
   SchubWaechter - bericht.js
   Fenster: window.Bericht
   Zustaendigkeit: Berichtsabschnitte, Zeitraumwaehler, Diagramme,
   CSV-Export, JSON-Backup, Druckdarstellung.
   Kein Speichern von Daten, kein Internet, keine Bibliotheken.
   Reines ES5-artiges JavaScript fuer alte Android-WebViews.
   Reihenfolge der Skripte: kern, prueflogik, ansicht, pflege,
   bericht, app.
   ============================================================= */

(function () {
  'use strict';

  /* ---------------- Konstanten ---------------- */

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var BASIS_TAGE = 30;
  var ERLAUBTE_TAGE = [7, 30, 90];
  var SPEICHER_SCHLUESSEL = 'schubwaechter_bericht_zeitraum';

  var DRUCK_KLASSE = 'bericht-druck';
  var ANDERE_BILDSCHRINER = [
    'bildschirm-start',
    'bildschirm-checkin',
    'bildschirm-schub',
    'bildschirm-medikamente',
    'bildschirm-terminen',
    'bildschirm-notizen',
    'bildschirm-einstellungen'
  ];

  /* CSV-Bereiche: Name, Ueberschrift, Datei-Kuerzel. */
  var BEREICHE = [
    { name: 'checkIns', datei: 'checkins', titel: 'Tages-Check-ins' },
    { name: 'symptome', datei: 'symptome', titel: 'Symptom-Protokoll' },
    { name: 'episoden', datei: 'episoden', titel: 'Laufzeit-Uhren (24-h-Regel)' },
    { name: 'einnahmen', datei: 'einnahmen', titel: 'Medikamenten-Einnahmen' },
    { name: 'termine', datei: 'termine', titel: 'Termine' },
    { name: 'notizen', datei: 'notizen', titel: 'Notizen und Arzt-Fragen' }
  ];

  var BEREICH_NAMEN = ['checkIns', 'symptome', 'episoden', 'einnahmen', 'termine', 'notizen'];

  var AUSLOESER_NAME = {
    hitze: 'Wärme oder Hitze',
    infekt: 'Infekt oder Fieber',
    schlechterSchlaf: 'Schlechter Schlaf',
    stress: 'Stress oder Überanstrengung'
  };
  var AUSLOESER_CODES = ['hitze', 'infekt', 'schlechterSchlaf', 'stress'];

  var AMPEL_WORT = {
    beobachten: 'Beobachten',
    gelb: 'Gelb - möglicherweise Pseudoschub',
    orange: 'Orange - Schub nicht sicher',
    rot: 'Rot - möglicher Schub',
    beendet: 'Beendet',
    keine: 'Keine Angabe'
  };
  var AMPEL_KURZ = {
    beobachten: 'Beobachten',
    gelb: 'Gelb',
    orange: 'Orange',
    rot: 'Rot',
    beendet: 'Beendet',
    keine: 'Keine Angabe'
  };
  var AMPEL_FARBE_HEX = {
    beobachten: '#5E7387',
    gelb: '#E8B23A',
    orange: '#D97F45',
    rot: '#E5605E',
    beendet: '#7A8894',
    keine: '#7A8894'
  };

  var TERMIN_ART_NAME = {
    mrt: 'MRT',
    infusion: 'Infusion',
    blutkontrolle: 'Blutkontrolle',
    kortisonstoss: 'Kortisonstoß',
    arzttermin: 'Arzttermin',
    reha: 'Reha'
  };
  var MED_ART_NAME = { dmt: 'Basistherapie (DMT)', bedarf: 'Bedarf', sonstig: 'Sonstiges' };
  var RHYTHMUS_NAME = {
    taeglich: 'täglich',
    woechentlich: 'wöchentlich',
    monatlich: 'monatlich',
    nachBedarf: 'nach Bedarf'
  };
  var STATUS_NAME = {
    neu: 'neu',
    bekanntAufgeflammt: 'bekannt aufgeflammt',
    genommen: 'genommen',
    ausgelassen: 'ausgelassen',
    verzoegert: 'verspätet eingenommen'
  };
  var END_GRUND_NAME = {
    nutzer: 'von Ihnen gemeldet',
    automatisch: 'ohne weitere Meldung automatisch beendet'
  };
  var REGION_NAME = {
    kopf: 'Kopf', nacken: 'Nacken', brust: 'Brust', bauch: 'Bauch', ruecken: 'Rücken',
    becken: 'Becken', armLinks: 'Arm links', armRechts: 'Arm rechts',
    handLinks: 'Hand links', handRechts: 'Hand rechts',
    beinLinks: 'Bein links', beinRechts: 'Bein rechts',
    fussLinks: 'Fuß links', fussRechts: 'Fuß rechts', unklar: 'unklar'
  };
  var EINSCHRANKUNG_NAME = {
    gehrstreckeVerkuerzt: 'Gehstrecke kürzer',
    hilfsmittelNoetig: 'Hilfsmittel nötig',
    pauseErzwungen: 'Pause erzwungen',
    arbeitAbgebrochen: 'Arbeit abgebrochen',
    treppenNichtMoeglich: 'Treppen nicht möglich',
    autoFahrenNichtMoeglich: 'Auto fahren nicht möglich',
    sozialReduziert: 'Sozial reduziert',
    schlafUnterbrochen: 'Schlaf unterbrochen',
    pflegeErschwert: 'Pflege erschwert',
    keine: 'keine Angabe'
  };

  var FUSSZEILE = 'Vom Tagebuch erstellte Vermutung, keine ärztliche Diagnose.';

  /* Farben der Diagramme: auf dunklem und auf weissem Grund lesbar. */
  var FARBE_KOERPER = '#4FA3D1';
  var FARBE_GEISTIG = '#E8B23A';
  var FARBE_ACHSE = '#7A8894';
  var FARBE_RASTER = '#566373';
  var FARBE_TEXT = '#6B7A87';

  var BASIS64_TABELLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  /* ---------------- Zustand der Datei ---------------- */

  var konfig = {
    zustand: null,
    aufBackupExportieren: null,
    aufDateiGespeichert: null,
    bruecke: null
  };

  var zeitraum = { modus: 'tage', tage: BASIS_TAGE, von: '', bis: '' };
  var letzterZeitstempel = 0;
  var letzterBericht = null;
  /* Auswahl der CSV-Bereiche (true = markiert). */
  var csvAuswahl = {
    checkIns: true, symptome: true, episoden: true,
    einnahmen: true, termine: true, notizen: true
  };
  var csvFeldAn = false;

  /* ---------------- Weiche Helfer ---------------- */

  function istObjekt(w) {
    return w !== null && typeof w === 'object' && !istListe(w);
  }

  function istListe(w) {
    return Object.prototype.toString.call(w) === '[object Array]';
  }

  function textVon(w) {
    if (typeof w === 'string') return w;
    if (typeof w === 'number' && isFinite(w)) return String(w);
    if (typeof w === 'boolean') return w ? 'ja' : 'nein';
    return '';
  }

  function zahlVon(w, unten, oben) {
    var z = null;
    if (typeof w === 'number' && isFinite(w)) z = w;
    else if (typeof w === 'string' && w !== '') {
      var gelesene = parseFloat(w);
      if (isFinite(gelesene)) z = gelesene;
    }
    if (z === null) return null;
    if (unten !== void 0 && z < unten) return null;
    if (oben !== void 0 && z > oben) return null;
    return z;
  }

  function boolVon(w) {
    return w === true;
  }

  function listeAus(w) {
    return istListe(w) ? w : [];
  }

  function sammlung(zustand, feld) {
    if (!istObjekt(zustand)) return [];
    return listeAus(zustand[feld]);
  }

  function eInstellungen(zustand) {
    if (istObjekt(zustand) && istObjekt(zustand.einstellungen)) return zustand.einstellungen;
    return {};
  }

  function kernHol() {
    if (typeof window !== 'undefined' && window && window.Kern) return window.Kern;
    return null;
  }

  function prueflogikHol() {
    if (typeof window !== 'undefined' && window && window.Prueflogik) return window.Prueflogik;
    return null;
  }

  function brueckeHol() {
    if (istObjekt(konfig.bruecke)) return konfig.bruecke;
    if (typeof window !== 'undefined' && window && istObjekt(window.Bruecke)) return window.Bruecke;
    return null;
  }

  /* Deutsche Schreibweise mit Punkt als Tausender- und Komma als Dezimalzeichen. */
  function zahlDe(wert, stellen) {
    var z = zahlVon(wert, void 0, void 0);
    if (z === null) return '–';
    var fak = 1;
    var i;
    for (i = 0; i < stellen; i++) fak = fak * 10;
    var gerundet = Math.round(z * fak) / fak;
    var negativ = gerundet < 0;
    var text = String(Math.abs(gerundet));
    var trenner = text.indexOf('.');
    var ganz = (trenner >= 0) ? text.slice(0, trenner) : text;
    var rest = (trenner >= 0) ? text.slice(trenner + 1) : '';
    var gruppen = '';
    while (ganz.length > 3) {
      gruppen = '.' + ganz.slice(ganz.length - 3) + gruppen;
      ganz = ganz.slice(0, ganz.length - 3);
    }
    ganz = ganz + gruppen;
    if (stellen <= 0) return (negativ ? '-' : '') + ganz;
    while (rest.length < stellen) rest = rest + '0';
    rest = rest.slice(0, stellen);
    return (negativ ? '-' : '') + ganz + ',' + rest;
  }

  function anteilDe(anteil) {
    var z = zahlVon(anteil, 0, 100);
    if (z === null) return '–';
    return zahlDe(Math.round(z), 0) + ' %';
  }

  function fuellen(text, laenge) {
    var t = textVon(text);
    while (t.length < laenge) t = '0' + t;
    return t;
  }

  /* ---------------- Zeit nur lokal ---------------- */

  function gueltigesDatum(text) {
    var t = textVon(text);
    var treffer = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!treffer) return '';
    var jahr = parseInt(treffer[1], 10);
    var monat = parseInt(treffer[2], 10);
    var tag = parseInt(treffer[3], 10);
    if (jahr < 1900 || jahr > 2200 || monat < 1 || monat > 12 || tag < 1 || tag > 31) return '';
    var probe = new Date(jahr, monat - 1, tag);
    if (isNaN(probe.getTime())) return '';
    if (probe.getFullYear() !== jahr || probe.getMonth() !== monat - 1 || probe.getDate() !== tag) return '';
    return t;
  }

  function zeitpunktVonZeit(ms) {
    var z = zahlVon(ms, void 0, void 0);
    if (z === null) return null;
    var d = new Date(z);
    if (isNaN(d.getTime())) return null;
    return z;
  }

  /* Datum JJJJ-MM-TT aus einem Millisekunden-Wert, lokale Zeitzone. */
  function datumVon(ms) {
    var z = zeitpunktVonZeit(ms);
    var d = (z === null) ? new Date() : new Date(z);
    return d.getFullYear() + '-' + fuellen(d.getMonth() + 1, 2) + '-' + fuellen(d.getDate(), 2);
  }

  function uhrzeitVon(ms) {
    var z = zeitpunktVonZeit(ms);
    if (z === null) return '';
    var d = new Date(z);
    return fuellen(d.getHours(), 2) + ':' + fuellen(d.getMinutes(), 2);
  }

  /* Zeitstempel eines Tagesanfangs oder Tagesendes, lokal. */
  function zeitpunktVonDatum(datumText, endeVomTag) {
    var d = gueltigesDatum(datumText);
    if (d === '') return null;
    var jahr = parseInt(d.slice(0, 4), 10);
    var monat = parseInt(d.slice(5, 7), 10);
    var tag = parseInt(d.slice(8, 10), 10);
    var result = new Date(jahr, monat - 1, tag, 0, 0, 0, 0);
    if (endeVomTag === true) result = new Date(jahr, monat - 1, tag, 23, 59, 59, 999);
    if (isNaN(result.getTime())) return null;
    return result.getTime();
  }

  var MILLISEKUNDE_TAG = 86400000;

  function datumPlus(datumText, tage) {
    var z = zeitpunktVonDatum(datumText, false);
    if (z === null) return datumText;
    return datumVon(z + tage * MILLISEKUNDE_TAG);
  }

  function tageZwischen(vonDatum, bisDatum) {
    var a = zeitpunktVonDatum(vonDatum, false);
    var b = zeitpunktVonDatum(bisDatum, false);
    if (a === null || b === null || b < a) return 0;
    return Math.round((b - a) / MILLISEKUNDE_TAG) + 1;
  }

  /* Liste aller Daten zwischen zwei Daten inklusive beider Enden. */
  function datumsListe(vonDatum, bisDatum) {
    var out = [];
    var anzahl = tageZwischen(vonDatum, bisDatum);
    var i;
    for (i = 0; i < anzahl; i++) out.push(datumPlus(vonDatum, i));
    return out;
  }

  function zeitpunktAusEintrag(eintrag) {
    if (!istObjekt(eintrag)) return null;
    var z = zeitpunktVonZeit(eintrag.timestamp);
    if (z !== null) return z;
    var d = gueltigesDatum(textVon(eintrag.datum));
    if (d === '') return null;
    return zeitpunktVonDatum(d, false);
  }

  function datumAusEintrag(eintrag) {
    if (!istObjekt(eintrag)) return '';
    var d = gueltigesDatum(textVon(eintrag.datum));
    if (d !== '') return d;
    var z = zeitpunktVonZeit(eintrag.timestamp);
    if (z !== null) return datumVon(z);
    return '';
  }

  function stundenAus(ms) {
    var z = zahlVon(ms, 0, void 0);
    if (z === null) return 0;
    return Math.round((z / 3600000) * 10) / 10;
  }

  function dauerTextAus(ms) {
    var std = stundenAus(ms);
    if (std <= 0) return 'keine Laufzeit';
    if (std < 48) return zahlDe(std, 1) + ' Std.';
    return zahlDe(Math.round((std / 24) * 10) / 10, 1) + ' Tagen';
  }

  function zeitstempelDateiname(ms) {
    var z = zeitpunktVonZeit(ms);
    var d = (z === null) ? new Date() : new Date(z);
    return d.getFullYear() + '-' + fuellen(d.getMonth() + 1, 2) + '-' + fuellen(d.getDate(), 2) +
      '_' + fuellen(d.getHours(), 2) + fuellen(d.getMinutes(), 2);
  }

  function zeitstempelLesbar(ms) {
    var z = zeitpunktVonZeit(ms);
    var d = (z === null) ? new Date() : new Date(z);
    return d.getFullYear() + '-' + fuellen(d.getMonth() + 1, 2) + '-' + fuellen(d.getDate(), 2) +
      ', ' + fuellen(d.getHours(), 2) + ':' + fuellen(d.getMinutes(), 2) + ' Uhr';
  }

  /* ---------------- Zeitraum ---------------- */

  function zeitraumSpeichern() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(SPEICHER_SCHLUESSEL, JSON.stringify({
          modus: zeitraum.modus, tage: zeitraum.tage, von: zeitraum.von, bis: zeitraum.bis
        }));
      }
    } catch (fehler) {
      /* Kein Speicher: die Auswahl bleibt nur in diesem Durchlauf erhalten. */
    }
  }

  function zeitraumLaden() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      var text = localStorage.getItem(SPEICHER_SCHLUESSEL);
      if (textVon(text) === '') return;
      var gelesene = JSON.parse(text);
      if (!istObjekt(gelesene)) return;
      if (gelesene.modus === 'vonbis') {
        var v = gueltigesDatum(gelesene.von);
        var b = gueltigesDatum(gelesene.bis);
        if (v !== '' && b !== '') {
          if (v > b) { var hilfs = v; v = b; b = hilfs; }
          zeitraum.modus = 'vonbis';
          zeitraum.von = v;
          zeitraum.bis = b;
          if (enthaelt(ERLAUBTE_TAGE, zahlVon(gelesene.tage, void 0, void 0))) {
            zeitraum.tage = gelesene.tage;
          }
          return;
        }
      }
      var tage = zahlVon(gelesene.tage, void 0, void 0);
      if (tage !== null && enthaelt(ERLAUBTE_TAGE, tage)) {
        zeitraum.modus = 'tage';
        zeitraum.tage = tage;
      }
    } catch (fehler) {
      /* unlesbar: Standard bleibt stehen */
    }
  }

  function enthaelt(liste, wert) {
    var i;
    for (i = 0; i < liste.length; i++) if (liste[i] === wert) return true;
    return false;
  }

  function zeitraumErmitteln(jetztTs) {
    var jetz = zeitpunktVonZeit(jetztTs);
    if (jetz === null) jetz = Date.now();
    if (zeitraum.modus === 'vonbis' && zeitraum.von !== '' && zeitraum.bis !== '') {
      var vonTs = zeitpunktVonDatum(zeitraum.von, false);
      var bisTs = zeitpunktVonDatum(zeitraum.bis, true);
      if (vonTs !== null && bisTs !== null && bisTs >= vonTs) {
        return {
          vonTs: vonTs, bisTs: bisTs,
          vonDatum: zeitraum.von, bisDatum: zeitraum.bis,
          tage: tageZwischen(zeitraum.von, zeitraum.bis),
          modus: 'vonbis'
        };
      }
    }
    var tage = zahlVon(zeitraum.tage, 1, 3650);
    if (tage === null) tage = BASIS_TAGE;
    var bisDatum = datumVon(jetz);
    var vonDatum = datumVon(jetz - (tage - 1) * MILLISEKUNDE_TAG);
    return {
      vonTs: zeitpunktVonDatum(vonDatum, false) !== null ? zeitpunktVonDatum(vonDatum, false) : (jetz - tage * MILLISEKUNDE_TAG),
      bisTs: zeitpunktVonDatum(bisDatum, true) !== null ? zeitpunktVonDatum(bisDatum, true) : jetz,
      vonDatum: vonDatum, bisDatum: bisDatum, tage: tage, modus: 'tage'
    };
  }

  /* ---------------- DOM-Grundlagen ---------------- */

  function domHol(id) {
    if (typeof document === 'undefined' || !document || !document.getElementById) return null;
    return document.getElementById(id);
  }

  function el(tag, klasse, text) {
    var knoten = document.createElement(tag);
    if (klasse) knoten.setAttribute('class', klasse);
    if (text !== void 0 && text !== null) knoten.textContent = String(text);
    return knoten;
  }

  function svgEl(name, attribute) {
    var knoten = null;
    if (typeof document.createElementNS === 'function') {
      knoten = document.createElementNS(SVG_NS, name);
    } else {
      knoten = document.createElement(name);
    }
    if (istObjekt(attribute)) {
      var schlussel;
      for (schlussel in attribute) {
        if (!Object.prototype.hasOwnProperty.call(attribute, schlussel)) continue;
        knoten.setAttribute(schlussel, String(attribute[schlussel]));
      }
    }
    return knoten;
  }

  function leeren(knoten) {
    if (!knoten) return;
    while (knoten.firstChild) {
      if (typeof knoten.removeChild === 'function') knoten.removeChild(knoten.firstChild);
      else break;
    }
  }

  function karte(ueberschrift) {
    var rahmen = el('div', 'karte');
    if (ueberschrift) {
      var kopf = el('div', 'karte-ueberschrift');
      var titel = el('h2', null, ueberschrift);
      kopf.appendChild(titel);
      rahmen.appendChild(kopf);
    }
    return rahmen;
  }

  function hinweis(rahmen, text) {
    var zeile = el('p', 'karte-hinweis', text);
    rahmen.appendChild(zeile);
    return zeile;
  }

  function textAbsatz(rahmen, text, klasse) {
    var absatz = el('p', klasse ? klasse : null, text);
    rahmen.appendChild(absatz);
    return absatz;
  }

  function meldungSetzen(text, art) {
    var feld = domHol('meldung-bericht');
    if (!feld) return;
    var t = textVon(text);
    if (t === '') {
      feld.textContent = '';
      feld.setAttribute('class', 'meldungszeile leer');
      return;
    }
    feld.textContent = t;
    var klasse = 'meldungszeile';
    if (art === 'fehler') klasse = 'meldungszeile fehler';
    else if (art === 'hinweis') klasse = 'meldungszeile hinweis';
    feld.setAttribute('class', klasse);
  }

  function knopf(rahmen, beschriftung, klasse,aktion, deaktiviert) {
    var feld = el('button', klasse ? klasse : 'zweit', beschriftung);
    feld.setAttribute('type', 'button');
    if (typeof aktion === 'function') {
      if (typeof feld.addEventListener === 'function') {
        feld.addEventListener('click', aktion, false);
      } else {
        feld.onclick = aktion;
      }
    }
    if (deaktiviert === true) {
      feld.setAttribute('disabled', 'disabled');
      feld.disabled = true;
    }
    rahmen.appendChild(feld);
    return feld;
  }

  function tabelle(rahmen, kopfzeile, zeilen) {
    var tabelleFeld = el('table', 'tabelle');
    var thead = el('thead');
    var kopfReihe = el('tr');
    var i;
    for (i = 0; i < kopfzeile.length; i++) {
      kopfReihe.appendChild(el('th', null, kopfzeile[i]));
    }
    thead.appendChild(kopfReihe);
    tabelleFeld.appendChild(thead);
    var leib = el('tbody');
    for (i = 0; i < zeilen.length; i++) {
      var reihe = el('tr');
      var zellen = listeAus(zeilen[i]);
      var j;
      for (j = 0; j < kopfzeile.length; j++) {
        var inhaltZelle = (j < zellen.length) ? zellen[j] : '';
        reihe.appendChild(el('td', null, textVon(inhaltZelle)));
      }
      leib.appendChild(reihe);
    }
    tabelleFeld.appendChild(leib);
    rahmen.appendChild(tabelleFeld);
    return tabelleFeld;
  }

  function legende(rahmen, eintraege) {
    var zeile = el('div', 'kleiner-text');
    var i;
    for (i = 0; i < eintraege.length; i++) {
      var punkt = el('span', 'punkt');
      if (punkt.setAttribute) punkt.setAttribute('style', 'background:' + eintraege[i].farbe);
      zeile.appendChild(punkt);
      zeile.appendChild(el('span', null, eintraege[i].text + '   '));
    }
    rahmen.appendChild(zeile);
    return zeile;
  }

  /* ---------------- Berichtdaten sammeln ---------------- */

  function eintraegeImZeitraum(zustand, raum) {
    var liste = sammlung(zustand, 'eintraege');
    var out = [];
    var i;
    var eintrag;
    var zeit;
    for (i = 0; i < liste.length; i++) {
      eintrag = liste[i];
      if (!istObjekt(eintrag)) continue;
      zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null) continue;
      if (zeit < raum.vonTs || zeit > raum.bisTs) continue;
      out.push(eintrag);
    }
    out.sort(function (a, b) {
      var az = zeitpunktAusEintrag(a);
      var bz = zeitpunktAusEintrag(b);
      if (az === bz) return 0;
      return (az < bz) ? -1 : 1;
    });
    return out;
  }

  function symptomName(zustand, symptomId) {
    var id = textVon(symptomId);
    if (id === '') return '';
    var katalog = sammlung(zustand, 'symptome');
    var i;
    for (i = 0; i < katalog.length; i++) {
      if (!istObjekt(katalog[i])) continue;
      if (textVon(katalog[i].id) === id) {
        var name = textVon(katalog[i].name);
        if (name !== '') return name;
      }
    }
    return id;
  }

  function namenListe(liste, namensWorterbuch) {
    var out = [];
    var i;
    for (i = 0; i < liste.length; i++) {
      var code = textVon(liste[i]);
      if (code === '') continue;
      var name = namensWorterbuch[code] ? namensWorterbuch[code] : code;
      if (!enthaelt(out, name)) out.push(name);
    }
    return out;
  }

  function episodenImZeitraum(zustand, raum, jetztTs) {
    var liste = sammlung(zustand, 'episoden');
    var jetz = zeitpunktVonZeit(jetztTs);
    if (jetz === null) jetz = Date.now();
    var logik = prueflogikHol();
    var out = [];
    var i;
    var uhr;
    var start;
    var ende;
    var bewertung;
    for (i = 0; i < liste.length; i++) {
      uhr = liste[i];
      if (!istObjekt(uhr)) continue;
      start = zeitpunktVonZeit(uhr.startTs);
      if (start === null) continue;
      ende = zeitpunktVonZeit(uhr.endeTs);
      var laeuft = (ende === null);
      var bezugsEnde = laeuft ? jetz : ende;
      if (start > raum.bisTs) continue;
      if (bezugsEnde < raum.vonTs) continue;
      bewertung = null;
      if (logik && typeof logik.ampelFuerEpisode === 'function') {
        try {
          bewertung = logik.ampelFuerEpisode(uhr, jetz, {
            einstellungen: eInstellungen(zustand),
            eintraege: sammlung(zustand, 'eintraege')
          });
        } catch (fehler) {
          bewertung = null;
        }
      }
      var dauerMs = (bezugsEnde >= start) ? (bezugsEnde - start) : 0;
      var farbe = (bewertung && textVon(bewertung.farbe)) ? textVon(bewertung.farbe) : 'keine';
      if (!AMPEL_WORT[farbe]) farbe = 'keine';
      var dauerStd = (bewertung && zahlVon(bewertung.dauerStd, 0, void 0) !== null)
        ? zahlVon(bewertung.dauerStd, 0, void 0)
        : stundenAus(dauerMs);
      out.push({
        episode: uhr,
        startTs: start,
        endeTs: laeuft ? null : ende,
        laeuft: laeuft,
        dauerMs: dauerMs,
        dauerStd: dauerStd,
        dauerText: dauerTextAus(dauerMs),
        farbe: farbe,
        stufe: (bewertung && zahlVon(bewertung.stufe, 0, 10)) ? zahlVon(bewertung.stufe, 0, 10) : 0,
        bewertungsText: (bewertung && textVon(bewertung.text)) ? textVon(bewertung.text) : AMPEL_WORT[farbe],
        symptomName: textVon(uhr.symptomName) !== '' ? textVon(uhr.symptomName) : symptomName(zustand, uhr.symptomId),
        endGrund: uhr.endGrund === void 0 ? null : uhr.endGrund,
        notiz: textVon(uhr.notiz)
      });
    }
    out.sort(function (a, b) {
      if (a.startTs === b.startTs) return 0;
      return (a.startTs > b.startTs) ? -1 : 1;
    });
    return out;
  }

  function mittelwerte(eintraege, vonTs, bisTs) {
    var koerperSumme = 0;
    var koerperAnzahl = 0;
    var geistigSumme = 0;
    var geistigAnzahl = 0;
    var i;
    var eintrag;
    var zeit;
    var wert;
    for (i = 0; i < eintraege.length; i++) {
      eintrag = eintraege[i];
      zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null || zeit < vonTs || zeit > bisTs) continue;
      wert = zahlVon(eintrag.koerperErschoepfung, 0, 10);
      if (wert !== null) { koerperSumme += wert; koerperAnzahl++; }
      wert = zahlVon(eintrag.geistigeErschoepfung, 0, 10);
      if (wert !== null) { geistigSumme += wert; geistigAnzahl++; }
    }
    return {
      koerper: koerperAnzahl > 0 ? Math.round((koerperSumme / koerperAnzahl) * 10) / 10 : null,
      geistig: geistigAnzahl > 0 ? Math.round((geistigSumme / geistigAnzahl) * 10) / 10 : null,
      tage: koerperAnzahl + geistigAnzahl
    };
  }

  function fatigueBericht(eintraege, raum) {
    var ersteVon = raum.vonTs;
    var ersteBis = Math.min(raum.bisTs, raum.vonTs + 6 * MILLISEKUNDE_TAG + 86399999);
    var letzteVon = Math.max(raum.vonTs, raum.bisTs - 6 * MILLISEKUNDE_TAG);
    var letzteBis = raum.bisTs;
    var erste = mittelwerte(eintraege, ersteVon, ersteBis);
    var letzte = mittelwerte(eintraege, letzteVon, letzteBis);
    function vergleich(a, b) {
      if (a === null || b === null) return 'keine Angabe';
      var d = Math.round((b - a) * 10) / 10;
      if (d >= 0.5) return 'gestiegen';
      if (d <= -0.5) return 'gesunken';
      return 'gleich geblieben';
    }
    return {
      erste: erste,
      letzte: letzte,
      ersteZeitraum: datumPlus(raum.vonDatum, 0) + ' bis ' +
        datumVon(Math.min(zeitpunktVonDatum(raum.vonDatum, false) + 6 * MILLISEKUNDE_TAG, raum.bisTs)),
      letzteZeitraum: datumVon(Math.max(raum.vonTs, raum.bisTs - 6 * MILLISEKUNDE_TAG)) + ' bis ' + raum.bisDatum,
      koerperTrend: vergleich(erste.koerper, letzte.koerper),
      geistigTrend: vergleich(erste.geistig, letzte.geistig)
    };
  }

  function triggerAuswertung(zustand, raum, eintraege) {
    var logik = prueflogikHol();
    var ergebnis = { ok: false, quelle: 'eigene', ausloeser: [], texte: [], schlafVergleich: null, episodeZuordnung: [], fieberTage: [], checkInTage: eintraege.length };
    if (logik && typeof logik.verdaechtigeAusloeser === 'function') {
      try {
        var probe = logik.verdaechtigeAusloeser(zustand, raum.tage);
        if (probe && probe.ok === true && istListe(probe.ausloeser) && probe.ausloeser.length > 0) {
          ergebnis.ok = true;
          ergebnis.quelle = 'prueflogik';
          ergebnis.ausloeser = probe.ausloeser;
          ergebnis.texte = listeAus(probe.texte);
          ergebnis.schlafVergleich = istObjekt(probe.schlafVergleich) ? probe.schlafVergleich : null;
          ergebnis.episodeZuordnung = listeAus(probe.episodeZuordnung);
          ergebnis.fieberTage = listeAus(probe.fieberTage);
          if (zahlVon(probe.checkInTage, 0, void 0) !== null) ergebnis.checkInTage = probe.checkInTage;
          return ergebnis;
        }
      } catch (fehler) {
        /* eigene Zaehlung unten */
      }
    }
    var zaehler = {};
    var i;
    var j;
    var code;
    var eintrag;
    for (i = 0; i < AUSLOESER_CODES.length; i++) zaehler[AUSLOESER_CODES[i]] = 0;
    var schlafSumme = 0;
    var schlafAnzahl = 0;
    for (i = 0; i < eintraege.length; i++) {
      eintrag = eintraege[i];
      if (!istObjekt(eintrag)) continue;
      var aktive = {};
      var chipListe = listeAus(eintrag.ausloeser);
      for (j = 0; j < chipListe.length; j++) {
        code = textVon(chipListe[j]);
        if (enthaelt(AUSLOESER_CODES, code)) aktive[code] = true;
      }
      if (boolVon(eintrag.fieber)) aktive.infekt = true;
      var dauer = zahlVon(eintrag.schlafDauerStunde, 0, 24);
      if (dauer !== null) { schlafSumme += dauer; schlafAnzahl++; if (dauer < 6) aktive.schlechterSchlaf = true; }
      var pegel = zahlVon(eintrag.stressPegel, 0, 10);
      if (pegel !== null && pegel >= 7) aktive.stress = true;
      for (code in aktive) {
        if (!Object.prototype.hasOwnProperty.call(aktive, code)) continue;
        if (zaehler[code] !== void 0) zaehler[code]++;
      }
    }
    var gesamt = eintraege.length;
    for (i = 0; i < AUSLOESER_CODES.length; i++) {
      code = AUSLOESER_CODES[i];
      ergebnis.ausloeser.push({
        code: code,
        name: AUSLOESER_NAME[code] ? AUSLOESER_NAME[code] : code,
        anzahl: zaehler[code],
        anteil: gesamt > 0 ? Math.round((zaehler[code] / gesamt) * 100) : 0,
        symptomTage: 0
      });
      if (zaehler[code] > 0) {
        ergebnis.texte.push('An ' + zaehler[code] + ' von ' + gesamt + ' Tagen war ' +
          (AUSLOESER_NAME[code] ? AUSLOESER_NAME[code] : code) + ' ein Thema.');
      }
    }
    if (schlafAnzahl > 0) {
      ergebnis.schlafVergleich = { allgemein: Math.round((schlafSumme / schlafAnzahl) * 10) / 10, beiSchlechtemSchlaf: null };
    }
    if (ergebnis.texte.length === 0) ergebnis.texte.push('In diesem Zeitraum ist kein Auslöser aufgefallen.');
    ergebnis.texte.push('Das ist eine Beobachtung, kein Hinweis auf eine Ursache.');
    ergebnis.ok = true;
    return ergebnis;
  }

  function medikamentenBericht(zustand, raum) {
    var liste = sammlung(zustand, 'medikamente');
    var einnahmen = sammlung(zustand, 'einnahmen');
    var out = [];
    var i;
    var medikament;
    var planTage = null;
    var genommene = [];
    var verspaetete = [];
    var ausgelassene = [];
    var nebenwirkung = {};
    var alleTage = datumsListe(raum.vonDatum, raum.bisDatum);
    var einnahmeJeTag = {};
    for (i = 0; i < einnahmen.length; i++) {
      var markierung = einnahmen[i];
      if (!istObjekt(markierung)) continue;
      var datum = gueltigesDatum(textVon(markierung.datum));
      if (datum === '' || datum < raum.vonDatum || datum > raum.bisDatum) continue;
      var status = textVon(markierung.status);
      var neben = textVon(markierung.nebenwirkung);
      var text = neben.replace(/^\s+|\s+$/g, '');
      if (text !== '') {
        if (einnahmeJeTag['NW_' + text] === void 0) einnahmeJeTag['NW_' + text] = 0;
        einnahmeJeTag['NW_' + text]++;
      }
    }
    var reihen = [];
    var schlussel;
    for (schlussel in einnahmeJeTag) {
      if (!Object.prototype.hasOwnProperty.call(einnahmeJeTag, schlussel)) continue;
      if (schlussel.indexOf('NW_') !== 0) continue;
      reihen.push({ text: schlussel.slice(3), anzahl: einnahmeJeTag[schlussel] });
    }
    reihen.sort(function (a, b) { return b.anzahl - a.anzahl; });
    for (i = 0; i < liste.length; i++) {
      medikament = liste[i];
      if (!istObjekt(medikament)) continue;
      if (medikament.aktiv === false) continue;
      var id = textVon(medikament.id);
      var rhythmus = textVon(medikament.einnahmeRhythmus);
      genommene = [];
      verspaetete = [];
      ausgelassene = [];
      var fehlende = [];
      var einnahmeDesMedikaments = {};
      var j;
      var markierung2;
      for (j = 0; j < einnahmen.length; j++) {
        markierung2 = einnahmen[j];
        if (!istObjekt(markierung2)) continue;
        if (textVon(markierung2.medikamentId) !== id) continue;
        var tag = gueltigesDatum(textVon(markierung2.datum));
        if (tag === '' || tag < raum.vonDatum || tag > raum.bisDatum) continue;
        einnahmeDesMedikaments[tag] = textVon(markierung2.status);
      }
      if (rhythmus === 'taeglich') {
        planTage = alleTage.length;
        for (j = 0; j < alleTage.length; j++) {
          var statusHeute = einnahmeDesMedikaments[alleTage[j]];
          if (statusHeute === 'genommen') genommene.push(alleTage[j]);
          else if (statusHeute === 'verzoegert') { genommene.push(alleTage[j]); verspaetete.push(alleTage[j]); }
          else if (statusHeute === 'ausgelassen') ausgelassene.push(alleTage[j]);
          else fehlende.push(alleTage[j]);
        }
      } else if (rhythmus === 'woechentlich') {
        planTage = Math.max(1, Math.round(alleTage.length / 7));
        for (j = 0; j < alleTage.length; j++) {
          var s2 = einnahmeDesMedikaments[alleTage[j]];
          if (s2 === 'genommen' || s2 === 'verzoegert') genommene.push(alleTage[j]);
          else if (s2 === 'ausgelassen') ausgelassene.push(alleTage[j]);
        }
      } else if (rhythmus === 'monatlich') {
        planTage = Math.max(1, Math.round(alleTage.length / 30));
        for (j = 0; j < alleTage.length; j++) {
          var s3 = einnahmeDesMedikaments[alleTage[j]];
          if (s3 === 'genommen' || s3 === 'verzoegert') genommene.push(alleTage[j]);
          else if (s3 === 'ausgelassen') ausgelassene.push(alleTage[j]);
        }
      } else {
        planTage = null;
        for (j = 0; j < alleTage.length; j++) {
          var s4 = einnahmeDesMedikaments[alleTage[j]];
          if (s4 === 'genommen' || s4 === 'verzoegert') genommene.push(alleTage[j]);
          else if (s4 === 'ausgelassen') ausgelassene.push(alleTage[j]);
        }
      }
      var quote = null;
      if (planTage !== null && planTage > 0) quote = Math.round((genommene.length / planTage) * 100);
      if (quote !== null && quote > 100) quote = 100;
      out.push({
        name: textVon(medikament.name) !== '' ? textVon(medikament.name) : 'Ohne Namen',
        art: MED_ART_NAME[textVon(medikament.art)] ? MED_ART_NAME[textVon(medikament.art)] : textVon(medikament.art),
        rhythmus: RHYTHMUS_NAME[rhythmus] ? RHYTHMUS_NAME[rhythmus] : (rhythmus === '' ? 'keine Angabe' : rhythmus),
        planZeit: textVon(medikament.planZeit),
        planTage: planTage,
        genommen: genommene.length,
        verspaetet: verspaetete.length,
        ausgelassen: ausgelassene.length,
        fehlende: fehlende,
        quote: quote
      });
    }
    return { eintraege: out, nebenwirkungen: reihen.slice(0, 6) };
  }

  function terminBericht(zustand, raum) {
    var liste = sammlung(zustand, 'termine');
    var out = [];
    var i;
    var termin;
    for (i = 0; i < liste.length; i++) {
      termin = liste[i];
      if (!istObjekt(termin)) continue;
      var datum = gueltigesDatum(textVon(termin.datum));
      if (datum === '' || datum < raum.vonDatum || datum > raum.bisDatum) continue;
      out.push(termin);
    }
    out.sort(function (a, b) {
      var az = textVon(a.datum);
      var bz = textVon(b.datum);
      if (az === bz) return 0;
      return (az < bz) ? -1 : 1;
    });
    return out;
  }

  function offeneFragen(zustand) {
    var liste = sammlung(zustand, 'notizen');
    var out = [];
    var i;
    var notiz;
    for (i = 0; i < liste.length; i++) {
      notiz = liste[i];
      if (!istObjekt(notiz)) continue;
      if (notiz.fragenAnArzt !== true) continue;
      if (notiz.beantwortet === true) continue;
      out.push(notiz);
    }
    out.sort(function (a, b) {
      var az = zeitpunktVonZeit(a.timestamp);
      var bz = zeitpunktVonZeit(b.timestamp);
      if (az === null) az = 0;
      if (bz === null) bz = 0;
      if (az === bz) return 0;
      return (az < bz) ? -1 : 1;
    });
    return out;
  }

  function berichtDaten(zustand, jetztTs) {
    var raum = zeitraumErmitteln(jetztTs);
    var eintraege = eintraegeImZeitraum(zustand, raum);
    var alleTage = datumsListe(raum.vonDatum, raum.bisDatum);
    var tageSet = {};
    var i;
    for (i = 0; i < eintraege.length; i++) {
      var d = datumAusEintrag(eintraege[i]);
      if (d !== '') tageSet[d] = eintraege[i];
    }
    var fehltage = [];
    for (i = 0; i < alleTage.length; i++) {
      if (tageSet[alleTage[i]] === void 0) fehltage.push(alleTage[i]);
    }
    return {
      zustand: istObjekt(zustand) ? zustand : {},
      jetztTs: jetztTs,
      raum: raum,
      alleTage: alleTage,
      eintraege: eintraege,
      checkInTage: eintraege.length,
      fehltage: fehltage,
      episoden: episodenImZeitraum(zustand, raum, jetztTs),
      fatigue: fatigueBericht(eintraege, raum),
      trigger: triggerAuswertung(zustand, raum, eintraege),
      medikamente: medikamentenBericht(zustand, raum),
      termine: terminBericht(zustand, raum),
      fragen: offeneFragen(zustand)
    };
  }

  /* ---------------- Verlaufskurve als SVG ---------------- */

  function reiheFuerTag(punkte, feld) {
    var out = [];
    var i;
    for (i = 0; i < punkte.length; i++) {
      var eintrag = punkte[i].eintrag;
      var wert = (eintrag === null) ? null : zahlVon(eintrag[feld], 0, 10);
      out.push({ index: punkte[i].index, wert: wert });
    }
    return out;
  }

  function linieZeichnen(gruppe, werte, xVonIndex, yVonWert, farbe) {
    var letzterPunkt = null;
    var lauf = [];
    var i;
    function flush() {
      if (lauf.length > 1) {
        var punkte = [];
        var j;
        for (j = 0; j < lauf.length; j++) punkte.push(lauf[j][0] + ',' + lauf[j][1]);
        gruppe.appendChild(svgEl('polyline', {
          points: punkte.join(' '),
          fill: 'none',
          stroke: farbe,
          'stroke-width': 2.4,
          'stroke-linecap': 'round'
        }));
      }
      lauf = [];
    }
    for (i = 0; i < werte.length; i++) {
      if (werte[i].wert === null) continue;
      var x = xVonIndex(werte[i].index);
      var y = yVonWert(werte[i].wert);
      var punkt = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
      if (letzterPunkt !== null) {
        var abstand = werte[i].index - letzterPunkt.index;
        if (abstand > 1) {
          flush();
          gruppe.appendChild(svgEl('line', {
            x1: letzterPunkt.punkt[0], y1: letzterPunkt.punkt[1],
            x2: punkt[0], y2: punkt[1],
            stroke: farbe, 'stroke-width': 1.6, 'stroke-dasharray': '4 4', opacity: 0.75
          }));
        }
      }
      lauf.push(punkt);
      letzterPunkt = { index: werte[i].index, punkt: punkt };
    }
    flush();
    for (i = 0; i < werte.length; i++) {
      if (werte[i].wert === null) continue;
      gruppe.appendChild(svgEl('circle', {
        cx: Math.round(xVonIndex(werte[i].index) * 10) / 10,
        cy: Math.round(yVonWert(werte[i].wert) * 10) / 10,
        r: 2.4, fill: farbe
      }));
    }
  }

  function verlaufDiagramm(rahmen, daten) {
    var breite = 340;
    var hoehe = 210;
    var randLinks = 30;
    var randRechts = 12;
    var randOben = 12;
    var AchsenHoehe = 130;
    var xAchse = randOben + AchsenHoehe;
    var spielfeld = breite - randLinks - randRechts;
    var punkte = [];
    var i;
    var tagesSet = {};
    for (i = 0; i < daten.eintraege.length; i++) {
      var d = datumAusEintrag(daten.eintraege[i]);
      if (d !== '') tagesSet[d] = daten.eintraege[i];
    }
    for (i = 0; i < daten.alleTage.length; i++) {
      punkte.push({ index: i, eintrag: tagesSet[daten.alleTage[i]] ? tagesSet[daten.alleTage[i]] : null });
    }
    var schritte = Math.max(1, daten.alleTage.length - 1);
    function xVonIndex(index) {
      if (daten.alleTage.length <= 1) return randLinks + spielfeld / 2;
      return randLinks + (index / schritte) * spielfeld;
    }
    function yVonWert(wert) {
      return randOben + ((10 - wert) / 10) * AchsenHoehe;
    }

    var feld = svgEl('svg', {
      viewBox: '0 0 ' + breite + ' ' + hoehe,
      width: '100%',
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'Verlauf der körperlichen und geistigen Erschöpfung'
    });
    if (feld.setAttribute) feld.setAttribute('style', 'width:100%;height:auto;display:block');

    var stufe;
    for (stufe = 0; stufe <= 10; stufe = stufe + 2) {
      var y = Math.round(yVonWert(stufe) * 10) / 10;
      feld.appendChild(svgEl('line', {
        x1: randLinks, y1: y, x2: breite - randRechts, y2: y,
        stroke: (stufe === 0) ? FARBE_ACHSE : FARBE_RASTER,
        'stroke-width': (stufe === 0) ? 1.4 : 0.8,
        'stroke-dasharray': (stufe === 0) ? 'none' : '2 4'
      }));
      feld.appendChild(svgEl('text', {
        x: randLinks - 6, y: y + 3.5, 'text-anchor': 'end',
        'font-size': 9, fill: FARBE_TEXT
      })).textContent = String(stufe);
    }
    feld.appendChild(svgEl('line', {
      x1: randLinks, y1: randOben, x2: randLinks, y2: xAchse,
      stroke: FARBE_ACHSE, 'stroke-width': 1.2
    }));

    var linien = svgEl('g', {});
    feld.appendChild(linien);
    linieZeichnen(linien, reiheFuerTag(punkte, 'koerperErschoepfung'), xVonIndex, yVonWert, FARBE_KOERPER);
    linieZeichnen(linien, reiheFuerTag(punkte, 'geistigeErschoepfung'), xVonIndex, yVonWert, FARBE_GEISTIG);

    /* Datumsbeschriftung: Anfang, Mitte, Ende. */
    var marken = [0, Math.floor((daten.alleTage.length - 1) / 2), daten.alleTage.length - 1];
    var schon = {};
    for (i = 0; i < marken.length; i++) {
      var spaltenIndex = marken[i];
      if (schon[spaltenIndex] === true) continue;
      schon[spaltenIndex] = true;
      if (!daten.alleTage[spaltenIndex]) continue;
      feld.appendChild(svgEl('text', {
        x: Math.round(xVonIndex(spaltenIndex) * 10) / 10, y: xAchse + 14,
        'text-anchor': (i === 0) ? 'start' : ((i === marken.length - 1) ? 'end' : 'middle'),
        'font-size': 9, fill: FARBE_TEXT
      })).textContent = daten.alleTage[spaltenIndex];
    }

    /* Episoden als farbige Bänder unter der Achse. */
    var bandY = xAchse + 22;
    for (i = 0; i < daten.episoden.length; i++) {
      var uhr = daten.episoden[i];
      var startTag = Math.max(0, Math.round((uhr.startTs - zeitpunktVonDatum(daten.raum.vonDatum, false)) / MILLISEKUNDE_TAG));
      var endTs = (uhr.endeTs === null) ? daten.raum.bisTs : uhr.endeTs;
      var endTag = Math.min(daten.alleTage.length - 1, Math.round((endTs - zeitpunktVonDatum(daten.raum.vonDatum, false)) / MILLISEKUNDE_TAG));
      if (endTag < startTag) endTag = startTag;
      var x1 = xVonIndex(startTag);
      var x2 = xVonIndex(endTag);
      if (x2 - x1 < 3) x2 = x1 + 3;
      feld.appendChild(svgEl('rect', {
        x: Math.round(x1 * 10) / 10, y: bandY,
        width: Math.round((x2 - x1) * 10) / 10, height: 7, rx: 3,
        fill: AMPEL_FARBE_HEX[uhr.farbe] ? AMPEL_FARBE_HEX[uhr.farbe] : AMPEL_FARBE_HEX.keine,
        opacity: 0.9
      }));
    }

    rahmen.appendChild(feld);
    legende(rahmen, [
      { farbe: FARBE_KOERPER, text: 'Körperliche Erschöpfung' },
      { farbe: FARBE_GEISTIG, text: 'Geistige Erschöpfung' }
    ]);
    if (daten.fehltage.length > 0) {
      hinweis(rahmen, 'An ' + zahlDe(daten.fehltage.length, 0) + ' von ' + zahlDe(daten.alleTage.length, 0) +
        ' Tagen fehlt ein Check-in. Die gestrichelte Linie ist nur eine Verbindung und kein gemessener Wert.');
    } else {
      hinweis(rahmen, 'Alle Tage des Zeitraums sind erfasst. Durchgezogene Linien zeigen gemeldete Werte.');
    }
    if (daten.episoden.length > 0) {
      hinweis(rahmen, 'Die farbigen Bänder unter der Achse zeigen die Laufzeit-Uhren im gleichen Zeitraum.');
    }
  }

  function balkenDiagramm(rahmen, eintraege, gesamt) {
    var breite = 340;
    var zeilenHoehe = 26;
    var hoehe = eintraege.length * zeilenHoehe + 12;
    var feld = svgEl('svg', {
      viewBox: '0 0 ' + breite + ' ' + hoehe,
      width: '100%',
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': 'Häufigkeit der Auslöser'
    });
    if (feld.setAttribute) feld.setAttribute('style', 'width:100%;height:auto;display:block');
    var i;
    var y;
    var balkenBreite;
    var maximum = 1;
    for (i = 0; i < eintraege.length; i++) if (eintraege[i].anzahl > maximum) maximum = eintraege[i].anzahl;
    var spielfeld = breite - 120;
    for (i = 0; i < eintraege.length; i++) {
      y = i * zeilenHoehe + 10;
      feld.appendChild(svgEl('text', {
        x: 0, y: y + 4, 'font-size': 10, fill: FARBE_TEXT
      })).textContent = eintraege[i].name;
      balkenBreite = Math.round((eintraege[i].anzahl / maximum) * spielfeld);
      if (balkenBreite < 1 && eintraege[i].anzahl > 0) balkenBreite = 1;
      feld.appendChild(svgEl('rect', {
        x: 116, y: y - 6, width: spielfeld, height: 12, rx: 3,
        fill: FARBE_RASTER, opacity: 0.35
      }));
      feld.appendChild(svgEl('rect', {
        x: 116, y: y - 6, width: balkenBreite, height: 12, rx: 3,
        fill: FARBE_KOERPER
      }));
      feld.appendChild(svgEl('text', {
        x: 116 + balkenBreite + 4, y: y + 4, 'font-size': 10, fill: FARBE_TEXT
      })).textContent = eintraege[i].anzahl + ' Tage';
    }
    rahmen.appendChild(feld);
    if (gesamt === 0) {
      hinweis(rahmen, 'Ohne Check-ins im Zeitraum ist der Anteil nicht berechenbar.');
    }
  }

  /* ---------------- Abschnitte ---------------- */

  function abschnittKopf(rahmen, daten) {
    textAbsatz(rahmen, 'MS-Notizhilfe – Tagesbericht', 'karte-ueberschrift');
    var liste = el('div', null);
    liste.appendChild(el('p', null, 'Zeitraum: ' + daten.raum.vonDatum + ' bis ' + daten.raum.bisDatum +
      ' (' + zahlDe(daten.raum.tage, 0) + ' Tage)'));
    liste.appendChild(el('p', null, 'Erstellt am: ' + zeitstempelLesbar(letzterZeitstempel)));
    liste.appendChild(el('p', null, 'Check-in-Tage: ' + zahlDe(daten.checkInTage, 0) +
      ' · Fehltage: ' + zahlDe(daten.fehltage.length, 0)));
    if (daten.episoden.length > 0) {
      liste.appendChild(el('p', null, 'Laufzeit-Uhren im Zeitraum: ' + zahlDe(daten.episoden.length, 0)));
    }
    rahmen.appendChild(liste);
    hinweis(rahmen, FUSSZEILE);
  }

  function abschnittVerlauf(rahmen, daten) {
    if (daten.checkInTage === 0) {
      hinweis(rahmen, 'Für diesen Zeitraum gibt es keine Check-ins. Die Verlaufskurve bleibt leer, weil keine Werte vorliegen.');
      return;
    }
    verlaufDiagramm(rahmen, daten);
  }

  function abschnittFatigue(rahmen, daten) {
    var fatigue = daten.fatigue;
    if (daten.checkInTage === 0 || (fatigue.erste.koerper === null && fatigue.erste.geistig === null &&
      fatigue.letzte.koerper === null && fatigue.letzte.geistig === null)) {
      hinweis(rahmen, 'Ohne Erschöpfungs-Angaben können die Mittelwerte nicht gebildet werden.');
      return;
    }
    tabelle(rahmen,
      ['Skala', 'erste Woche (' + fatigue.ersteZeitraum + ')', 'letzte Woche (' + fatigue.letzteZeitraum + ')', 'Entwicklung'],
      [
        ['Körperlich', fatigue.erste.koerper === null ? 'keine Angabe' : zahlDe(fatigue.erste.koerper, 1) + ' von 10',
          fatigue.letzte.koerper === null ? 'keine Angabe' : zahlDe(fatigue.letzte.koerper, 1) + ' von 10',
          fatigue.koerperTrend],
        ['Geistig', fatigue.erste.geistig === null ? 'keine Angabe' : zahlDe(fatigue.erste.geistig, 1) + ' von 10',
          fatigue.letzte.geistig === null ? 'keine Angabe' : zahlDe(fatigue.letzte.geistig, 1) + ' von 10',
          fatigue.geistigTrend]
      ]);
    textAbsatz(rahmen, 'Deutung: Die Zahlen beschreiben nur, was in diesem Zeitraum eingetragen wurde. ' +
      'Eine Veränderung ' + (fatigue.koerperTrend === 'gestiegen' || fatigue.geistigTrend === 'gestiegen'
        ? 'könnte mit dem Verlauf der Symptome zusammenhängen'
        : (fatigue.koerperTrend === 'gesunken' || fatigue.geistigTrend === 'gesunken'
          ? 'könnte auf eine Entlastung hindeuten'
          : 'ist nicht erkennbar')) + '. Das ist eine Beobachtung, keine Diagnose.', 'kleiner-text');
  }

  function abschnittEpisoden(rahmen, daten) {
    if (daten.episoden.length === 0) {
      hinweis(rahmen, 'In diesem Zeitraum ist keine Laufzeit-Uhr aufgezeichnet. Wenn Sie Symptome ankreuzen, startet die Uhr automatisch.');
      return;
    }
    var zeilen = [];
    var i;
    for (i = 0; i < daten.episoden.length; i++) {
      var uhr = daten.episoden[i];
      var beginn = datumVon(uhr.startTs) + ' ' + uhrzeitVon(uhr.startTs);
      var ende = uhr.laeuft ? 'läuft' : (datumVon(uhr.endeTs) + ' ' + uhrzeitVon(uhr.endeTs));
      var dauer = zahlDe(uhr.dauerStd, 1) + ' Std. (' + zahlDe(Math.round((uhr.dauerStd / 24) * 10) / 10, 1) + ' Tagen)';
      var grund = (uhr.endGrund === null || uhr.endGrund === '') ? (uhr.laeuft ? '–' : 'keine Angabe') :
        (END_GRUND_NAME[textVon(uhr.endGrund)] ? END_GRUND_NAME[textVon(uhr.endGrund)] : textVon(uhr.endGrund));
      zeilen.push([uhr.symptomName === '' ? 'Ohne Namen' : uhr.symptomName, beginn, ende, dauer,
        AMPEL_WORT[uhr.farbe] ? AMPEL_WORT[uhr.farbe] : AMPEL_WORT.keine, grund,
        uhr.notiz === '' ? '–' : uhr.notiz]);
    }
    tabelle(rahmen, ['Symptom', 'Beginn', 'Ende', 'Dauer', 'Ampelstufe', 'Endgrund', 'Notiz'], zeilen);
    hinweis(rahmen, 'Die Ampelstufe stammt aus der 24-h-Regel und ist eine Vermutung. ' +
      'Der Text der höchsten Stufe: ' + daten.episoden[0].bewertungsText);
  }

  function abschnittTrigger(rahmen, daten) {
    var trigger = daten.trigger;
    var nutzbare = [];
    var i;
    for (i = 0; i < trigger.ausloeser.length; i++) {
      if (!istObjekt(trigger.ausloeser[i])) continue;
      nutzbare.push({
        code: textVon(trigger.ausloeser[i].code),
        name: textVon(trigger.ausloeser[i].name) !== '' ? textVon(trigger.ausloeser[i].name)
          : (AUSLOESER_NAME[textVon(trigger.ausloeser[i].code)] || textVon(trigger.ausloeser[i].code)),
        anzahl: zahlVon(trigger.ausloeser[i].anzahl, 0, void 0) || 0,
        anteil: zahlVon(trigger.ausloeser[i].anteil, 0, 100) || 0,
        symptomTage: zahlVon(trigger.ausloeser[i].symptomTage, 0, void 0) || 0
      });
    }
    if (nutzbare.length === 0) {
      hinweis(rahmen, 'Zu den Auslösern liegen keine Angaben vor.');
      return;
    }
    balkenDiagramm(rahmen, nutzbare, daten.checkInTage);
    var zeilen = [];
    for (i = 0; i < nutzbare.length; i++) {
      zeilen.push([nutzbare[i].name, zahlDe(nutzbare[i].anzahl, 0),
        anteilDe(nutzbare[i].anteil),
        nutzbare[i].symptomTage > 0 ? zahlDe(nutzbare[i].symptomTage, 0) : '–']);
    }
    tabelle(rahmen, ['Auslöser', 'Anzahl Tage', 'Anteil an den Check-in-Tagen', 'Tage mit Symptomen'], zeilen);
    for (i = 0; i < trigger.texte.length; i++) {
      textAbsatz(rahmen, textVon(trigger.texte[i]), 'kleiner-text');
    }
    if (istObjekt(trigger.schlafVergleich) && trigger.schlafVergleich.beiSchlechtemSchlaf !== null &&
      trigger.schlafVergleich.beiSchlechtemSchlaf !== void 0) {
      textAbsatz(rahmen, 'Schlafzeit insgesamt im Mittel ' + zahlDe(trigger.schlafVergleich.allgemein, 1) +
        ' Std., an Tagen mit schlechtem Schlaf ' + zahlDe(trigger.schlafVergleich.beiSchlechtemSchlaf, 1) +
        ' Std. Das ist ein Hinweis, kein Befund.', 'kleiner-text');
    }
    if (listeAus(trigger.fieberTage).length > 0) {
      var termine = [];
      var j;
      for (j = 0; j < daten.termine.length; j++) {
        if (textVon(daten.termine[j].art) === 'arzttermin') termine.push(textVon(daten.termine[j].datum));
      }
      textAbsatz(rahmen, 'Tage mit Fieber oder Infekt: ' + listeAus(trigger.fieberTage).join(', ') +
        (termine.length > 0 ? '. Arzttermine im Zeitraum: ' + termine.join(', ') : '.'), 'kleiner-text');
    }
    if (listeAus(trigger.episodeZuordnung).length > 0) {
      for (i = 0; i < trigger.episodeZuordnung.length; i++) {
        if (istObjekt(trigger.episodeZuordnung[i])) {
          textAbsatz(rahmen, textVon(trigger.episodeZuordnung[i].text), 'kleiner-text');
        }
      }
    }
  }

  function abschnittMedikamente(rahmen, daten) {
    var medikamente = daten.medikamente;
    if (medikamente.eintraege.length === 0) {
      hinweis(rahmen, 'Es sind keine Medikamente erfasst. Bitte im Bereich Medikamente nachtragen, dann erscheint hier die Einnahmequote.');
      return;
    }
    var zeilen = [];
    var fehlSumme = 0;
    var i;
    for (i = 0; i < medikamente.eintraege.length; i++) {
      var medikament = medikamente.eintraege[i];
      fehlSumme += medikament.fehlende.length;
      var quote = (medikament.quote === null)
        ? 'nach Bedarf, keine feste Planung'
        : (zahlDe(medikament.genommen, 0) + ' von ' + zahlDe(medikament.planTage, 0) + ' geplanten Tagen = ' + anteilDe(medikament.quote));
      zeilen.push([medikament.name, medikament.art, medikament.rhythmus, quote,
        zahlDe(medikament.verspaetet, 0), zahlDe(medikament.ausgelassen, 0),
        medikament.fehlende.length === 0 ? 'keine' : zahlDe(medikament.fehlende.length, 0)]);
    }
    tabelle(rahmen,
      ['Medikament', 'Art', 'Rhythmus', 'Einnahmequote', 'verspätet', 'ausgelassen', 'fehlende Tage'],
      zeilen);

    var auffaellig = [];
    for (i = 0; i < medikamente.eintraege.length; i++) {
      if (medikamente.eintraege[i].fehlende.length > 0) {
        var texte = [];
        var k;
        for (k = 0; k < medikamente.eintraege[i].fehlende.length && k < 8; k++) {
          texte.push(medikamente.eintraege[i].fehlende[k]);
        }
        if (medikamente.eintraege[i].fehlende.length > 8) texte.push('u. a.');
        auffaellig.push(medikamente.eintraege[i].name + ': ' + texte.join(', '));
      }
    }
    if (auffaellig.length > 0) {
      textAbsatz(rahmen, 'Fehlende Eintragungen: ' + auffaellig.join(' · '), 'kleiner-text');
    }
    if (medikamente.nebenwirkungen.length > 0) {
      var nebenTexte = [];
      for (i = 0; i < medikamente.nebenwirkungen.length; i++) {
        nebenTexte.push(medikamente.nebenwirkungen[i].text + ' (' + zahlDe(medikamente.nebenwirkungen[i].anzahl, 0) + ' ×)');
      }
      textAbsatz(rahmen, 'Oft gemeldete Nebenwirkungen: ' + nebenTexte.join(', ') + '. Häufigkeit ist kein Beleg für eine Ursache.', 'kleiner-text');
    } else {
      textAbsatz(rahmen, 'Es wurden keine Nebenwirkungen gemeldet.', 'kleiner-text');
    }

    var kurze = [];
    for (i = 0; i < daten.termine.length; i++) {
      var termin = daten.termine[i];
      var art = TERMIN_ART_NAME[textVon(termin.art)] ? TERMIN_ART_NAME[textVon(termin.art)] : textVon(termin.art);
      var zusatz = '';
      if (istObjekt(termin.ergebnis)) {
        var mg = zahlVon(termin.ergebnis.kortisonMilligramm, 0, 100000);
        if (mg !== null) zusatz = ' · ' + zahlDe(mg, 0) + ' mg Kortison';
        var laesion = textVon(termin.ergebnis.neueLaesionen);
        if (laesion !== '') zusatz = ' · neue Läsionen: ' + (laesion === 'ja' ? 'ja' : (laesion === 'nein' ? 'nein' : 'unbekannt'));
      }
      kurze.push(textVon(termin.datum) + ' ' + (textVon(termin.uhrzeit) === '' ? '' : textVon(termin.uhrzeit) + ' ') +
        art + (boolVon(termin.erledigt) ? ' (erledigt)' : ' (offen)') + zusatz);
    }
    if (kurze.length > 0) {
      textAbsatz(rahmen, 'Zeitschiene der Termine: ' + kurze.join(' · '), 'kleiner-text');
    } else {
      textAbsatz(rahmen, 'In diesem Zeitraum ist kein Termin erfasst.', 'kleiner-text');
    }
    if (fehlSumme === 0) {
      textAbsatz(rahmen, 'Nach den Eintragungen fehlt keine Einnahme im Zeitraum.', 'kleiner-text');
    }
  }

  function abschnittFragen(rahmen, daten) {
    if (daten.fragen.length === 0) {
      hinweis(rahmen, 'Es ist keine offene Frage an die Ärztin oder den Arzt vorgemerkt.');
      return;
    }
    textAbsatz(rahmen, 'Zum Abhaken auf dem Ausdruck: Kreuz an, wenn die Frage besprochen ist.');
    var i;
    for (i = 0; i < daten.fragen.length; i++) {
      var notiz = daten.fragen[i];
      var zeile = el('div', 'knopf-zeile');
      var kas = el('input');
      kas.setAttribute('type', 'checkbox');
      kas.setAttribute('aria-label', 'Frage abhaken');
      var text = textVon(notiz.text);
      if (text === '') text = '(Notiz ohne Text)';
      var beschreibung = el('span', null, datumVon(zeitpunktVonZeit(notiz.timestamp) === null ? Date.now() : notiz.timestamp) +
        ' ' + (uhrzeitVon(notiz.timestamp) === '' ? '' : uhrzeitVon(notiz.timestamp) + ' · ') + text);
      kas.hakenAn = false;
      var wechseln = function (beschreibungKnoten) {
        return function () {
          var an = (beschreibungKnoten.getAttribute('data-abgehakt') === 'ja');
          if (an) {
            beschreibungKnoten.removeAttribute('data-abgehakt');
            if (beschreibungKnoten.setAttribute) beschreibungKnoten.setAttribute('style', '');
          } else {
            beschreibungKnoten.setAttribute('data-abgehakt', 'ja');
            if (beschreibungKnoten.setAttribute) beschreibungKnoten.setAttribute('style', 'text-decoration:line-through');
          }
        };
      };
      if (typeof kas.addEventListener === 'function') kas.addEventListener('change', wechseln(beschreibung), false);
      else kas.onclick = wechseln(beschreibung);
      zeile.appendChild(kas);
      zeile.appendChild(beschreibung);
      rahmen.appendChild(zeile);
    }
    hinweis(rahmen, 'Das Abhaken hier gilt nur für den Ausdruck und wird nicht gespeichert.');
  }

  /* ---------------- Buttons und Zeitraumwaehler ---------------- */

  function steuerungsKarte(bereich) {
    var rahmen = karte('Zeitraum und Export');
    var zeilen = el('div', 'knopf-zeile');
    var i;
    var aktiverModus = (zeitraum.modus === 'vonbis') ? 'vonbis' : String(zeitraum.tage);
    for (i = 0; i < ERLAUBTE_TAGE.length; i++) {
      (function (tage, aktiverWert) {
        var feld = el('button', 'zweit', tage + ' Tage');
        feld.setAttribute('type', 'button');
        if (aktiverWert === String(tage)) {
          if (feld.setAttribute) feld.setAttribute('aria-pressed', 'true');
          feld.setAttribute('class', 'zweit primaer-small');
          if (feld.setAttribute) feld.setAttribute('style', 'border-color:#4FA3D1;border-width:2px;font-weight:700');
        }
        if (typeof feld.addEventListener === 'function') {
          feld.addEventListener('click', function () { zeitraumSetzen(tage); }, false);
        } else {
          feld.onclick = function () { zeitraumSetzen(tage); };
        }
        zeilen.appendChild(feld);
      })(ERLAUBTE_TAGE[i], aktiverModus);
    }
    var eigener = el('button', 'zweit', 'Eigene Auswahl');
    eigener.setAttribute('type', 'button');
    if (zeitraum.modus === 'vonbis') {
      if (eigener.setAttribute) eigener.setAttribute('style', 'border-color:#4FA3D1;border-width:2px;font-weight:700');
    }
    if (typeof eigener.addEventListener === 'function') {
      eigener.addEventListener('click', function () {
        if (zeitraum.modus !== 'vonbis') {
          var raum = zeitraumErmitteln(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
          zeitraum.von = raum.vonDatum;
          zeitraum.bis = raum.bisDatum;
        }
        zeitraum.modus = 'vonbis';
        zeitraumSpeichern();
        berichtAktualisieren(zustandAktuell(), letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
      }, false);
    } else {
      eigener.onclick = function () { zeitraum.modus = 'vonbis'; };
    }
    zeilen.appendChild(eigener);
    rahmen.appendChild(zeilen);

    if (zeitraum.modus === 'vonbis') {
      var feldVon = el('div', null);
      feldVon.appendChild(el('label', null, 'Von (Datum)'));
      var eingabeVon = el('input');
      eingabeVon.setAttribute('type', 'date');
      eingabeVon.setAttribute('value', zeitraum.von);
      var feldBis = el('div', null);
      feldBis.appendChild(el('label', null, 'Bis (Datum)'));
      var eingabeBis = el('input');
      eingabeBis.setAttribute('type', 'date');
      eingabeBis.setAttribute('value', zeitraum.bis);
      rahmen.appendChild(feldVon);
      rahmen.appendChild(feldBis);
      rahmen.appendChild(eingabeVon);
      rahmen.appendChild(eingabeBis);
      var uebernehmen = el('button', 'zweit', 'Auswahl übernehmen');
      uebernehmen.setAttribute('type', 'button');
      var uebernehmenAktion = function () {
        var v = textVon(eingabeVon.value);
        var b = textVon(eingabeBis.value);
        if (v === '' || b === '') {
          meldungSetzen('Bitte beide Datumswerte ausfüllen.', 'fehler');
          return;
        }
        zeitraumSetzenVonBis(v, b);
      };
      if (typeof uebernehmen.addEventListener === 'function') uebernehmen.addEventListener('click', uebernehmenAktion, false);
      else uebernehmen.onclick = uebernehmenAktion;
      rahmen.appendChild(uebernehmen);
    }

    var verfuegbar = berichtVorhanden();
    var exportZeile = el('div', 'knopf-zeile');
    rahmen.appendChild(exportZeile);

    var druckKnopf = el('button', 'zweit', verfuegbar ? 'PDF oder Drucken' : 'PDF oder Drucken – keine Daten');
    druckKnopf.setAttribute('type', 'button');
    if (typeof druckKnopf.addEventListener === 'function') druckKnopf.addEventListener('click', function () { drucken(); }, false);
    else druckKnopf.onclick = function () { drucken(); };
    if (!verfuegbar) { druckKnopf.setAttribute('disabled', 'disabled'); druckKnopf.disabled = true; }
    exportZeile.appendChild(druckKnopf);

    var csvKnopf = el('button', 'zweit', verfuegbar ? 'CSV Export' : 'CSV Export – keine Daten');
    csvKnopf.setAttribute('type', 'button');
    if (typeof csvKnopf.addEventListener === 'function') csvKnopf.addEventListener('click', function () { csvFeldAnzeigen(); }, false);
    else csvKnopf.onclick = function () { csvFeldAnzeigen(); };
    if (!verfuegbar) { csvKnopf.setAttribute('disabled', 'disabled'); csvKnopf.disabled = true; }
    exportZeile.appendChild(csvKnopf);

    var jsonKnopf = el('button', 'zweit', 'JSON-Backup');
    jsonKnopf.setAttribute('type', 'button');
    if (typeof jsonKnopf.addEventListener === 'function') jsonKnopf.addEventListener('click', function () { jsonBackupExportieren(); }, false);
    else jsonKnopf.onclick = function () { jsonBackupExportieren(); };
    exportZeile.appendChild(jsonKnopf);

    var gesamtKnopf = el('button', 'zweit', verfuegbar ? 'Gesamt-CSV' : 'Gesamt-CSV – keine Daten');
    gesamtKnopf.setAttribute('type', 'button');
    if (typeof gesamtKnopf.addEventListener === 'function') {
      gesamtKnopf.addEventListener('click', function () { csvGesamtExportieren(); }, false);
    } else {
      gesamtKnopf.onclick = function () { csvGesamtExportieren(); };
    }
    if (!verfuegbar) { gesamtKnopf.setAttribute('disabled', 'disabled'); gesamtKnopf.disabled = true; }
    exportZeile.appendChild(gesamtKnopf);

    if (csvFeldAn) {
      var feld = karte('Bereiche für den CSV-Export');
      var verfuegbarkeiten = bereicheVerfuegbar();
      var bereichsListe = el('div', null);
      var j;
      var bereich;
      for (j = 0; j < BEREICHE.length; j++) {
        bereich = BEREICHE[j];
        (function (bereichEintrag, verfuegbarFlag) {
          var zeile = el('div', 'knopf-zeile');
          var kas = el('input');
          kas.setAttribute('type', 'checkbox');
          if (csvAuswahl[bereichEintrag.name] === true && verfuegbarFlag) kas.setAttribute('checked', 'checked');
          if (!verfuegbarFlag) { kas.setAttribute('disabled', 'disabled'); kas.disabled = true; }
          if (typeof kas.addEventListener === 'function') {
            kas.addEventListener('change', function () {
              csvAuswahl[bereichEintrag.name] = (kas.getAttribute('checked') === 'checked');
            }, false);
          } else {
            kas.onclick = function () {
              csvAuswahl[bereichEintrag.name] = !(kas.getAttribute('checked') === 'checked');
            };
          }
          var text = el('span', null, bereichEintrag.titel + (verfuegbarFlag ? '' : ' – keine Daten'));
          zeile.appendChild(kas);
          zeile.appendChild(text);
          bereichsListe.appendChild(zeile);
        })(bereich, verfuegbarkeiten[bereich.name] === true);
      }
      feld.appendChild(bereichsListe);
      var start = el('button', 'zweit', 'Auswahl als CSV exportieren');
      start.setAttribute('type', 'button');
      var startAktion = function () {
        var ausgewaehlt = [];
        var k;
        for (k = 0; k < BEREICHE.length; k++) {
          if (csvAuswahl[BEREICHE[k].name] === true) ausgewaehlt.push(BEREICHE[k].name);
        }
        csvBereichExportieren(ausgewaehlt);
      };
      if (typeof start.addEventListener === 'function') start.addEventListener('click', startAktion, false);
      else start.onclick = startAktion;
      feld.appendChild(start);
      rahmen.appendChild(feld);
    }
    rahmen.setAttribute('data-steuerung', 'ja');
    bereich.appendChild(rahmen);
  }

  function csvFeldAnzeigen() {
    csvFeldAn = !csvFeldAn;
    berichtAktualisieren(zustandAktuell(), letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
  }

  function berichtVorhanden() {
    var zustand = zustandAktuell();
    if (!istObjekt(zustand)) return false;
    var bereiche = bereicheVerfuegbar();
    var name;
    for (name in bereiche) {
      if (!Object.prototype.hasOwnProperty.call(bereiche, name)) continue;
      if (bereiche[name] === true) return true;
    }
    return false;
  }

  /* ---------------- Aufbau des Berichts ---------------- */

  function berichtZeichnen(daten) {
    var bereich = domHol('inhalt-bericht');
    if (!bereich) return false;
    leeren(bereich);

    steuerungsKarte(bereich);

    var abschnitte = [
      ['MS-Notizhilfe – Tagesbericht', abschnittKopf],
      ['Verlaufskurve', abschnittVerlauf],
      ['Fatigue-Verlauf', abschnittFatigue],
      ['Tabelle über 24 h', abschnittEpisoden],
      ['Trigger-Häufigkeit', abschnittTrigger],
      ['Medikamente und Einnahmen', abschnittMedikamente],
      ['Fragen an den Arzt', abschnittFragen]
    ];
    var i;
    for (i = 0; i < abschnitte.length; i++) {
      var kartenRahmen = karte(abschnitte[i][0]);
      abschnitte[i][1](kartenRahmen, daten);
      if (i === abschnitte.length - 1) {
        kartenRahmen.appendChild(el('p', 'kleiner-text', FUSSZEILE));
      }
      bereich.appendChild(kartenRahmen);
    }
    var druckFuss = el('div', 'kleiner-text', 'Zeitraum: ' + daten.raum.vonDatum + ' bis ' + daten.raum.bisDatum +
      ' · ' + FUSSZEILE);
    if (druckFuss.setAttribute) druckFuss.setAttribute('data-druck-fuss', 'ja');
    bereich.appendChild(druckFuss);
    return true;
  }

  /* ---------------- Oeffentliche Funktionen ---------------- */

  function zustandAktuell() {
    if (istObjekt(letzterBericht) && istObjekt(letzterBericht.zustand)) return letzterBericht.zustand;
    return konfig.zustand;
  }

  function init(konfiguration) {
    if (istObjekt(konfiguration)) {
      if (istObjekt(konfiguration) && konfiguration.zustand !== void 0) konfig.zustand = konfiguration.zustand;
      if (typeof konfiguration.aufBackupExportieren === 'function') konfig.aufBackupExportieren = konfiguration.aufBackupExportieren;
      if (typeof konfiguration.aufDateiGespeichert === 'function') konfig.aufDateiGespeichert = konfiguration.aufDateiGespeichert;
      if (istObjekt(konfiguration.bruecke)) konfig.bruecke = konfiguration.bruecke;
    }
    zeitraumLaden();
    var zustand = zustandAktuell();
    if (!istObjekt(zustand) && kernHol() && typeof kernHol().standardZustand === 'function') {
      try { konfig.zustand = kernHol().standardZustand(); } catch (fehler) { /* bleibt leer */ }
    }
    berichtAktualisieren(zustandAktuell(), Date.now());
    return true;
  }

  function berichtAktualisieren(zustand, jetztTs) {
    if (istObjekt(zustand)) konfig.zustand = zustand;
    var jetz = zeitpunktVonZeit(jetztTs);
    if (jetz === null) jetz = Date.now();
    letzterZeitstempel = jetz;
    letzterBericht = berichtDaten(zustandAktuell(), jetz);
    var gezeichnet = berichtZeichnen(letzterBericht);
    if (!gezeichnet) {
      meldungSetzen('Der Berichtsbereich wurde nicht gefunden. Bitte neu laden.', 'fehler');
      return letzterBericht;
    }
    if (letzterBericht.checkInTage === 0) {
      meldungSetzen('Für den gewählten Zeitraum gibt es keine Einträge. Der Bericht bleibt leer.', 'hinweis');
    } else {
      meldungSetzen('Bericht für ' + letzterBericht.raum.vonDatum + ' bis ' + letzterBericht.raum.bisDatum +
        ' erstellt: ' + zahlDe(letzterBericht.checkInTage, 0) + ' Check-in-Tage.', 'hinweis');
    }
    return letzterBericht;
  }

  function zeitraumSetzen(tage) {
    var z = zahlVon(tage, 1, 3650);
    if (z === null) return false;
    if (!enthaelt(ERLAUBTE_TAGE, z)) {
      /* auch eigene Zahlen sind erlaubt, nur die Knöpfe zeigen 7/30/90 */
    }
    zeitraum.modus = 'tage';
    zeitraum.tage = Math.round(z);
    zeitraumSpeichern();
    berichtAktualisieren(zustandAktuell(), letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
    return true;
  }

  function zeitraumSetzenVonBis(datumVon, datumBis) {
    var v = gueltigesDatum(datumVon);
    var b = gueltigesDatum(datumBis);
    if (v === '' || b === '') {
      meldungSetzen('Das Datum konnte nicht gelesen werden. Bitte JJJJ-MM-TT eingeben.', 'fehler');
      return false;
    }
    if (v > b) { var hilfs = v; v = b; b = hilfs; }
    zeitraum.modus = 'vonbis';
    zeitraum.von = v;
    zeitraum.bis = b;
    zeitraumSpeichern();
    berichtAktualisieren(zustandAktuell(), letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
    return true;
  }

  /* ---------------- Druck ---------------- */

  function druckVorbereiten() {
    var rueckgabe = { klassenVorher: '', verborgen: [], berichtVersteckt: false };
    try {
      if (typeof document !== 'undefined' && document && document.body) {
        var klassen = textVon(document.body.getAttribute ? document.body.getAttribute('class') : '');
        rueckgabe.klassenVorher = klassen;
        var neueKlassen = (klassen === '') ? DRUCK_KLASSE : (klassen + ' ' + DRUCK_KLASSE);
        document.body.setAttribute('class', neueKlassen);
      }
    } catch (fehler) {
      /* ohne Klasse druckt der Browser einfach alles */
    }
    var i;
    var feld;
    for (i = 0; i < ANDERE_BILDSCHRINER.length; i++) {
      feld = domHol(ANDERE_BILDSCHRINER[i]);
      if (!feld) continue;
      var klassenFeld = textVon(feld.getAttribute ? feld.getAttribute('class') : '');
      if (klassenFeld.indexOf('verborgen') < 0) {
        feld.setAttribute('class', (klassenFeld === '' ? 'verborgen' : klassenFeld + ' verborgen'));
        rueckgabe.verborgen.push(ANDERE_BILDSCHRINER[i]);
      }
    }
    var berichtFeld = domHol('bildschirm-bericht');
    if (berichtFeld) {
      var klassenBericht = textVon(berichtFeld.getAttribute ? berichtFeld.getAttribute('class') : '');
      if (klassenBericht.indexOf('verborgen') >= 0) {
        berichtFeld.setAttribute('class', klassenBericht.replace('verborgen', '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''));
        rueckgabe.berichtVersteckt = true;
      }
    }
    return rueckgabe;
  }

  function druckAbschliessen(rueckgabe) {
    if (!istObjekt(rueckgabe)) return;
    try {
      if (typeof document !== 'undefined' && document && document.body) {
        var klassen = textVon(document.body.getAttribute ? document.body.getAttribute('class') : '');
        var bereinigt = klassen.replace(DRUCK_KLASSE, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (bereinigt === '') document.body.removeAttribute('class');
        else document.body.setAttribute('class', bereinigt);
      }
    } catch (fehler) {
      /* Klasse bleibt notfalls stehen */
    }
    var i;
    var feld;
    for (i = 0; i < rueckgabe.verborgen.length; i++) {
      feld = domHol(rueckgabe.verborgen[i]);
      if (!feld) continue;
      var klassenFeld = textVon(feld.getAttribute ? feld.getAttribute('class') : '');
      feld.setAttribute('class', klassenFeld.replace('verborgen', '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, ''));
    }
    if (rueckgabe.berichtVersteckt === true) {
      feld = domHol('bildschirm-bericht');
      if (feld) {
        var klassenBericht = textVon(feld.getAttribute ? feld.getAttribute('class') : '');
        if (klassenBericht.indexOf('verborgen') < 0) {
          feld.setAttribute('class', (klassenBericht === '' ? 'bildschirm verborgen' : klassenBericht + ' verborgen'));
        }
      }
    }
  }

  function drucken() {
    if (!berichtVorhanden()) {
      meldungSetzen('Es gibt keine Daten für einen Bericht. Bitte zuerst einen Tag eintragen.', 'hinweis');
      return false;
    }
    if (!letzterBericht) berichtAktualisieren(zustandAktuell(), Date.now());
    var rueckgabe = druckVorbereiten();
    var erfolg = false;
    try {
      if (typeof window !== 'undefined' && window && typeof window.print === 'function') {
        window.print();
        erfolg = true;
      } else {
        meldungSetzen('Der Druckdialog ist hier nicht verfügbar. Bitte CSV oder JSON-Backup nutzen.', 'fehler');
      }
    } catch (fehler) {
      meldungSetzen('Der Druckdialog konnte nicht geöffnet werden. Bitte erneut versuchen.', 'fehler');
    }
    if (typeof setTimeout === 'function') {
      setTimeout(function () { druckAbschliessen(rueckgabe); }, 0);
    } else {
      druckAbschliessen(rueckgabe);
    }
    return erfolg;
  }

  /* ---------------- CSV nach PLAN 8 ---------------- */

  function csvText(wert) {
    if (wert === null || wert === void 0) return '';
    if (typeof wert === 'boolean') return wert ? 'ja' : 'nein';
    if (typeof wert === 'number') {
      if (!isFinite(wert)) return '';
      return String(wert);
    }
    return textVon(wert);
  }

  function csvZeile(werte) {
    var liste = listeAus(werte);
    var texte = [];
    var i;
    for (i = 0; i < liste.length; i++) {
      var rohwert = csvText(liste[i]);
      var mussBewahrt = false;
      if (rohwert.indexOf(';') >= 0) mussBewahrt = true;
      if (rohwert.indexOf('"') >= 0) mussBewahrt = true;
      if (rohwert.indexOf('\n') >= 0 || rohwert.indexOf('\r') >= 0) mussBewahrt = true;
      if (rohwert !== rohwert.replace(/^\s+|\s+$/g, '')) mussBewahrt = true;
      if (mussBewahrt) {
        texte.push('"' + rohwert.replace(/"/g, '""') + '"');
      } else {
        texte.push(rohwert);
      }
    }
    return texte.join(';');
  }

  function csvDatei(kopfzeile, zeilen) {
    var texte = [csvZeile(kopfzeile)];
    var i;
    for (i = 0; i < zeilen.length; i++) texte.push(csvZeile(zeilen[i]));
    return texte.join('\r\n') + '\r\n';
  }

  function csvZeilenFuer(bereich, zustand, jetztTs) {
    var jetz = zeitpunktVonZeit(jetztTs);
    if (jetz === null) jetz = Date.now();
    var i;
    var j;
    var eintrag;
    var protokoll;
    var zeilen = [];
    if (bereich === 'checkIns') {
      var kopf = ['Datum', 'Uhrzeit', 'Körperliche Erschöpfung', 'Geistige Erschöpfung',
        'Schlafdauer in Stunden', 'Stress-Pegel', 'Fieber', 'Temperatur in Grad',
        'Auslöser', 'Symptome', 'Bad-Day-Modus', 'Zuletzt geändert'];
      var eintraege = sammlung(zustand, 'eintraege');
      eintraege.sort(function (a, b) {
        var az = zeitpunktAusEintrag(a);
        var bz = zeitpunktAusEintrag(b);
        if (az === null) az = 0;
        if (bz === null) bz = 0;
        if (az === bz) return 0;
        return (az < bz) ? -1 : 1;
      });
      for (i = 0; i < eintraege.length; i++) {
        eintrag = eintraege[i];
        if (!istObjekt(eintrag)) continue;
        var symptomeText = [];
        var protokolle = listeAus(eintrag.symptome);
        for (j = 0; j < protokolle.length; j++) {
          if (!istObjekt(protokolle[j])) continue;
          var intensitaet = zahlVon(protokolle[j].intensitaet, 1, 10);
          symptomeText.push((textVon(protokolle[j].symptomName) !== '' ? textVon(protokolle[j].symptomName)
            : symptomName(zustand, protokolle[j].symptomId)) + ':' + (intensitaet === null ? '-' : intensitaet));
        }
        var ausloeserText = [];
        var chips = listeAus(eintrag.ausloeser);
        for (j = 0; j < chips.length; j++) {
          var code = textVon(chips[j]);
          if (AUSLOESER_NAME[code]) ausloeserText.push(AUSLOESER_NAME[code]);
        }
        if (boolVon(eintrag.fieber) && !enthaelt(ausloeserText, AUSLOESER_NAME.infekt)) {
          ausloeserText.push(AUSLOESER_NAME.infekt);
        }
        var geaendert = zeitpunktVonZeit(eintrag.geaendertTs);
        zeilen.push([
          datumAusEintrag(eintrag),
          textVon(eintrag.uhrzeit),
          eintrag.koerperErschoepfung === void 0 ? null : eintrag.koerperErschoepfung,
          eintrag.geistigeErschoepfung === void 0 ? null : eintrag.geistigeErschoepfung,
          eintrag.schlafDauerStunde === void 0 ? null : eintrag.schlafDauerStunde,
          eintrag.stressPegel === void 0 ? null : eintrag.stressPegel,
          eintrag.fieber === void 0 ? null : boolVon(eintrag.fieber),
          eintrag.temperaturCelsius === void 0 ? null : eintrag.temperaturCelsius,
          ausloeserText.join(', '),
          symptomeText.join(', '),
          boolVon(eintrag.badDayModus),
          geaendert === null ? '' : (datumVon(geaendert) + ' ' + uhrzeitVon(geaendert))
        ]);
      }
      return { kopf: kopf, zeilen: zeilen };
    }

    if (bereich === 'symptome') {
      var kopf2 = ['Datum', 'Uhrzeit', 'Symptom-ID', 'Symptom', 'Stärke 1-10', 'Körperregionen',
        'Status', 'Einschränkungen', 'Halt gemeldet', 'Ende gemeldet'];
      var alle = sammlung(zustand, 'eintraege');
      alle.sort(function (a, b) {
        var az = zeitpunktAusEintrag(a);
        var bz = zeitpunktAusEintrag(b);
        if (az === null) az = 0;
        if (bz === null) bz = 0;
        if (az === bz) return 0;
        return (az < bz) ? -1 : 1;
      });
      for (i = 0; i < alle.length; i++) {
        eintrag = alle[i];
        if (!istObjekt(eintrag)) continue;
        protokolle = listeAus(eintrag.symptome);
        for (j = 0; j < protokolle.length; j++) {
          protokoll = protokolle[j];
          if (!istObjekt(protokoll)) continue;
          zeilen.push([
            datumAusEintrag(eintrag),
            textVon(eintrag.uhrzeit),
            textVon(protokoll.symptomId),
            textVon(protokoll.symptomName) !== '' ? textVon(protokoll.symptomName) : symptomName(zustand, protokoll.symptomId),
            zahlVon(protokoll.intensitaet, 1, 10),
            namenListe(listeAus(protokoll.regionen), REGION_NAME).join(', '),
            STATUS_NAME[textVon(protokoll.status)] ? STATUS_NAME[textVon(protokoll.status)] : textVon(protokoll.status),
            namenListe(listeAus(protokoll.einschraenkungen), EINSCHRANKUNG_NAME).join(', '),
            boolVon(protokoll.haltAngegeben),
            boolVon(protokoll.endeAngegeben)
          ]);
        }
      }
      return { kopf: kopf2, zeilen: zeilen };
    }

    if (bereich === 'episoden') {
      var kopf3 = ['Episoden-ID', 'Symptom', 'Symptom-ID', 'Beginn Datum', 'Beginn Uhrzeit',
        'Ende Datum', 'Ende Uhrzeit', 'Läuft noch', 'Dauer in Stunden', 'Ampelstufe', 'Endgrund', 'Notiz'];
      var raum = zeitraumErmitteln(jetz);
      var urhren = episodenImZeitraum(zustand, raum, jetz);
      for (i = 0; i < urhren.length; i++) {
        var uhr = urhren[i];
        zeilen.push([
          textVon(uhr.episode.id),
          uhr.symptomName,
          textVon(uhr.episode.symptomId),
          datumVon(uhr.startTs),
          uhrzeitVon(uhr.startTs),
          uhr.laeuft ? '' : datumVon(uhr.endeTs),
          uhr.laeuft ? '' : uhrzeitVon(uhr.endeTs),
          uhr.laeuft ? 'ja' : 'nein',
          uhr.dauerStd,
          AMPEL_KURZ[uhr.farbe] ? AMPEL_KURZ[uhr.farbe] : AMPEL_KURZ.keine,
          uhr.endGrund === null || uhr.endGrund === '' ? '' : textVon(uhr.endGrund),
          uhr.notiz
        ]);
      }
      return { kopf: kopf3, zeilen: zeilen };
    }

    if (bereich === 'einnahmen') {
      var kopf4 = ['Datum', 'Uhrzeit', 'Medikament-ID', 'Medikament', 'Status', 'Grund', 'Nebenwirkung'];
      var namenJeId = {};
      var medikamente = sammlung(zustand, 'medikamente');
      for (i = 0; i < medikamente.length; i++) {
        if (!istObjekt(medikamente[i])) continue;
        namenJeId[textVon(medikamente[i].id)] = textVon(medikamente[i].name);
      }
      var einnahmen = sammlung(zustand, 'einnahmen');
      einnahmen.sort(function (a, b) {
        var az = textVon(a.datum) + ' ' + textVon(a.uhrzeit);
        var bz = textVon(b.datum) + ' ' + textVon(b.uhrzeit);
        if (az === bz) return 0;
        return (az < bz) ? -1 : 1;
      });
      for (i = 0; i < einnahmen.length; i++) {
        var markierung = einnahmen[i];
        if (!istObjekt(markierung)) continue;
        var statusRoh = textVon(markierung.status);
        zeilen.push([
          gueltigesDatum(textVon(markierung.datum)) !== '' ? gueltigesDatum(textVon(markierung.datum)) : textVon(markierung.datum),
          textVon(markierung.uhrzeit),
          textVon(markierung.medikamentId),
          namenJeId[textVon(markierung.medikamentId)] ? namenJeId[textVon(markierung.medikamentId)] : '',
          STATUS_NAME[statusRoh] ? STATUS_NAME[statusRoh] : statusRoh,
          textVon(markierung.grund),
          textVon(markierung.nebenwirkung)
        ]);
      }
      return { kopf: kopf4, zeilen: zeilen };
    }

    if (bereich === 'termine') {
      var kopf5 = ['Datum', 'Uhrzeit', 'Art', 'Erledigt', 'Erinnerung Tage vorher',
        'Kontrastmittel', 'Neue Läsionen', 'Befundtext', 'Werte', 'Kortison in Milligramm'];
      var termine = sammlung(zustand, 'termine');
      termine.sort(function (a, b) {
        var az = textVon(a.datum) + ' ' + textVon(a.uhrzeit);
        var bz = textVon(b.datum) + ' ' + textVon(b.uhrzeit);
        if (az === bz) return 0;
        return (az < bz) ? -1 : 1;
      });
      for (i = 0; i < termine.length; i++) {
        var termin = termine[i];
        if (!istObjekt(termin)) continue;
        var ergebnis = istObjekt(termin.ergebnis) ? termin.ergebnis : {};
        var neue = textVon(ergebnis.neueLaesionen);
        zeilen.push([
          textVon(termin.datum),
          textVon(termin.uhrzeit),
          TERMIN_ART_NAME[textVon(termin.art)] ? TERMIN_ART_NAME[textVon(termin.art)] : textVon(termin.art),
          boolVon(termin.erledigt),
          termin.erinnerungTageVor === void 0 ? null : termin.erinnerungTageVor,
          ergebnis.kontrastmittel === void 0 ? '' : csvText(ergebnis.kontrastmittel),
          neue === '' ? '' : (neue === 'ja' ? 'ja' : (neue === 'nein' ? 'nein' : 'unbekannt')),
          textVon(ergebnis.befundText),
          textVon(ergebnis.werteText),
          ergebnis.kortisonMilligramm === void 0 ? null : ergebnis.kortisonMilligramm
        ]);
      }
      return { kopf: kopf5, zeilen: zeilen };
    }

    if (bereich === 'notizen') {
      var kopf6 = ['Datum', 'Uhrzeit', 'Text', 'Frage an den Arzt', 'Beantwortet', 'Sprachmemo vorhanden'];
      var notizen = sammlung(zustand, 'notizen');
      notizen.sort(function (a, b) {
        var az = zeitpunktVonZeit(a.timestamp);
        var bz = zeitpunktVonZeit(b.timestamp);
        if (az === null) az = 0;
        if (bz === null) bz = 0;
        if (az === bz) return 0;
        return (az < bz) ? -1 : 1;
      });
      for (i = 0; i < notizen.length; i++) {
        var notiz = notizen[i];
        if (!istObjekt(notiz)) continue;
        var zeit = zeitpunktVonZeit(notiz.timestamp);
        zeilen.push([
          zeit === null ? '' : datumVon(zeit),
          zeit === null ? '' : uhrzeitVon(zeit),
          textVon(notiz.text),
          boolVon(notiz.fragenAnArzt),
          boolVon(notiz.beantwortet),
          textVon(notiz.audioId) !== ''
        ]);
      }
      return { kopf: kopf6, zeilen: zeilen };
    }

    return { kopf: ['Unbekannter Bereich'], zeilen: [] };
  }

  function bereichInfo(name) {
    var i;
    for (i = 0; i < BEREICHE.length; i++) if (BEREICHE[i].name === name) return BEREICHE[i];
    return null;
  }

  function bereicheVerfuegbar() {
    var zustand = zustandAktuell();
    var out = {
      checkIns: false, symptome: false, episoden: false,
      einnahmen: false, termine: false, notizen: false
    };
    if (!istObjekt(zustand)) return out;
    out.checkIns = sammlung(zustand, 'eintraege').length > 0;
    var eintraege = sammlung(zustand, 'eintraege');
    var i;
    for (i = 0; i < eintraege.length; i++) {
      if (istObjekt(eintraege[i]) && listeAus(eintraege[i].symptome).length > 0) { out.symptome = true; break; }
    }
    out.episoden = sammlung(zustand, 'episoden').length > 0;
    out.einnahmen = sammlung(zustand, 'einnahmen').length > 0;
    out.termine = sammlung(zustand, 'termine').length > 0;
    out.notizen = sammlung(zustand, 'notizen').length > 0;
    return out;
  }

  /* UTF-8-Bytes selbst erzeugen, inklusive Umlauten und Ersatzzeichen-Paaren. */
  function utf8Bytes(text) {
    var out = [];
    var i = 0;
    var code;
    var zweite;
    while (i < text.length) {
      code = text.charCodeAt(i);
      i = i + 1;
      if (code >= 0xD800 && code <= 0xDBFF && i < text.length) {
        zweite = text.charCodeAt(i);
        if (zweite >= 0xDC00 && zweite <= 0xDFFF) {
          code = (((code - 0xD800) << 10) + (zweite - 0xDC00)) + 0x10000;
          i = i + 1;
        }
      }
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xC0 | (code >> 6));
        out.push(0x80 | (code & 0x3F));
      } else if (code < 0x10000) {
        out.push(0xE0 | (code >> 12));
        out.push(0x80 | ((code >> 6) & 0x3F));
        out.push(0x80 | (code & 0x3F));
      } else {
        out.push(0xF0 | (code >> 18));
        out.push(0x80 | ((code >> 12) & 0x3F));
        out.push(0x80 | ((code >> 6) & 0x3F));
        out.push(0x80 | (code & 0x3F));
      }
    }
    return out;
  }

  function basis64AusBytes(bytes) {
    var texte = [];
    var i;
    var dreier;
    for (i = 0; i < bytes.length; i = i + 3) {
      dreier = bytes[i] << 16;
      if (i + 1 < bytes.length) dreier = dreier | (bytes[i + 1] << 8);
      if (i + 2 < bytes.length) dreier = dreier | bytes[i + 2];
      texte.push(BASIS64_TABELLE.charAt((dreier >> 18) & 63));
      texte.push(BASIS64_TABELLE.charAt((dreier >> 12) & 63));
      texte.push((i + 1 < bytes.length) ? BASIS64_TABELLE.charAt((dreier >> 6) & 63) : '=');
      texte.push((i + 2 < bytes.length) ? BASIS64_TABELLE.charAt(dreier & 63) : '=');
    }
    return texte.join('');
  }

  function basis64AusText(text) {
    return basis64AusBytes(utf8Bytes(textVon(text)));
  }

  function basis64ZuText(basis64) {
    var t = textVon(basis64).replace(/\s+/g, '');
    var tabelle = {};
    var i;
    for (i = 0; i < BASIS64_TABELLE.length; i++) tabelle[BASIS64_TABELLE.charAt(i)] = i;
    var bytes = [];
    var wert = 0;
    var stufe = 0;
    for (i = 0; i < t.length; i++) {
      var zeichen = t.charAt(i);
      if (zeichen === '=') break;
      if (tabelle[zeichen] === void 0) continue;
      wert = (wert << 6) | tabelle[zeichen];
      stufe = stufe + 1;
      if (stufe === 4) {
        bytes.push((wert >> 16) & 255);
        bytes.push((wert >> 8) & 255);
        bytes.push(wert & 255);
        wert = 0;
        stufe = 0;
      }
    }
    if (stufe === 2) bytes.push((wert >> 4) & 255);
    else if (stufe === 3) { bytes.push((wert >> 10) & 255); bytes.push((wert >> 2) & 255); }
    var texte = [];
    var j = 0;
    var byte;
    var zweites;
    var drittes;
    var viertes;
    while (j < bytes.length) {
      byte = bytes[j];
      if (byte < 0x80) { texte.push(String.fromCharCode(byte)); j = j + 1; }
      else if (byte >= 0xC0 && byte < 0xE0 && j + 1 < bytes.length) {
        zweites = bytes[j + 1];
        texte.push(String.fromCharCode(((byte & 31) << 6) | (zweites & 63)));
        j = j + 2;
      } else if (byte >= 0xE0 && byte < 0xF0 && j + 2 < bytes.length) {
        zweites = bytes[j + 1];
        drittes = bytes[j + 2];
        texte.push(String.fromCharCode(((byte & 15) << 12) | ((zweites & 63) << 6) | (drittes & 63)));
        j = j + 3;
      } else if (byte >= 0xF0 && j + 3 < bytes.length) {
        zweites = bytes[j + 1];
        drittes = bytes[j + 2];
        viertes = bytes[j + 3];
        var codePunkt = (((byte & 7) << 18) | ((zweites & 63) << 12) | ((drittes & 63) << 6) | (viertes & 63)) - 0x10000;
        texte.push(String.fromCharCode(0xD800 + (codePunkt >> 10), 0xDC00 + (codePunkt & 0x3FF)));
        j = j + 4;
      } else {
        j = j + 1;
      }
    }
    return texte.join('');
  }

  function dateiSpeichern(name, inhalt, mimeTyp) {
    var dateiName = textVon(name);
    var text = textVon(inhalt);
    var typ = textVon(mimeTyp) === '' ? 'text/plain' : textVon(mimeTyp);
    var basis64 = basis64AusText(text);
    var bruecke = brueckeHol();
    var gemeldet = function (ok) {
      if (typeof konfig.aufDateiGespeichert === 'function') {
        try { konfig.aufDateiGespeichert(dateiName, ok === true); } catch (fehler) { /*egal*/ }
      }
    };
    if (bruecke && typeof bruecke.dateiSpeichern === 'function') {
      try {
        var ruckgabe = bruecke.dateiSpeichern(dateiName, basis64, typ);
        if (typeof ruckgabe === 'boolean') gemeldet(ruckgabe === true);
        else gemeldet(true);
        if (typeof ruckgabe !== 'boolean' || ruckgabe === true) {
          meldungSetzen('Datei wird über die App gespeichert: ' + dateiName, 'hinweis');
        } else {
          meldungSetzen('Die Datei konnte nicht gespeichert werden: ' + dateiName, 'fehler');
        }
        return true;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    try {
      if (typeof document !== 'undefined' && document && document.createElement && document.body) {
        var anker = document.createElement('a');
        anker.setAttribute('href', 'data:' + typ + ';base64,' + basis64);
        anker.setAttribute('download', dateiName);
        anker.setAttribute('style', 'display:none');
        if (typeof document.body.appendChild === 'function') document.body.appendChild(anker);
        if (typeof anker.click === 'function') anker.click();
        if (typeof document.body.removeChild === 'function' && anker.parentNode) {
          document.body.removeChild(anker);
        }
        gemeldet(true);
        meldungSetzen('Datei als Download angeboten: ' + dateiName, 'hinweis');
        return true;
      }
    } catch (fehler2) {
      /* Meldung unten */
    }
    gemeldet(false);
    meldungSetzen('Die Datei konnte nicht gespeichert werden. Bitte die App neu öffnen.', 'fehler');
    return false;
  }

  function csvBereichExportieren(bereiche) {
    var zustand = zustandAktuell();
    if (!istObjekt(zustand)) {
      meldungSetzen('Es sind keine Daten vorhanden. Bitte zuerst einen Tag eintragen.', 'hinweis');
      return [];
    }
    var wunsch = listeAus(bereiche);
    var erlaubt = [];
    var i;
    var j;
    for (i = 0; i < wunsch.length; i++) {
      var name = textVon(wunsch[i]);
      if (!enthaelt(BEREICH_NAMEN, name)) continue;
      if (!enthaelt(erlaubt, name)) erlaubt.push(name);
    }
    if (erlaubt.length === 0) {
      /* ohne Angabe: alles nehmen, was Daten hat */
      var verfuegbarkeiten = bereicheVerfuegbar();
      for (j = 0; j < BEREICH_NAMEN.length; j++) {
        if (verfuegbarkeiten[BEREICH_NAMEN[j]] === true) erlaubt.push(BEREICH_NAMEN[j]);
      }
    }
    if (erlaubt.length === 0) {
      meldungSetzen('Für die gewählten Bereiche gibt es keine Daten.', 'hinweis');
      return [];
    }
    var stempel = zeitstempelDateiname(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
    var gespeicherte = [];
    for (i = 0; i < erlaubt.length; i++) {
      var bereich = erlaubt[i];
      var aufbau = csvZeilenFuer(bereich, zustand, letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
      if (aufbau.zeilen.length === 0) continue;
      var info = bereichInfo(bereich);
      var dateiName = 'schubwaechter-' + (info ? info.datei : bereich) + '-' + stempel + '.csv';
      if (dateiSpeichern(dateiName, csvDatei(aufbau.kopf, aufbau.zeilen), 'text/csv;charset=utf-8')) {
        gespeicherte.push(dateiName);
      }
    }
    if (gespeicherte.length === 0) {
      meldungSetzen('Keiner der gewählten Bereiche enthält Daten. Es wurde keine Datei erstellt.', 'hinweis');
      return gespeicherte;
    }
    return gespeicherte;
  }

  function csvGesamtExportieren() {
    var zustand = zustandAktuell();
    if (!istObjekt(zustand)) {
      meldungSetzen('Es sind keine Daten vorhanden. Bitte zuerst einen Tag eintragen.', 'hinweis');
      return '';
    }
    var stempel = zeitstempelDateiname(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
    var texte = [];
    var i;
    var j;
    var nutzung = 0;
    for (i = 0; i < BEREICHE.length; i++) {
      var bereich = BEREICHE[i];
      var aufbau = csvZeilenFuer(bereich.name, zustand, letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel);
      if (aufbau.zeilen.length === 0) continue;
      nutzung = nutzung + 1;
      texte.push('# ' + bereich.titel);
      texte.push(csvZeile(aufbau.kopf));
      for (j = 0; j < aufbau.zeilen.length; j++) texte.push(csvZeile(aufbau.zeilen[j]));
      texte.push('');
    }
    if (nutzung === 0) {
      meldungSetzen('Es sind keine Daten für die Gesamt-CSV vorhanden.', 'hinweis');
      return '';
    }
    var inhalt = texte.join('\r\n');
    var dateiName = 'schubwaechter-gesamt-' + stempel + '.csv';
    if (dateiSpeichern(dateiName, inhalt, 'text/csv;charset=utf-8')) return dateiName;
    return '';
  }

  function jsonBackupExportieren() {
    var zustand = zustandAktuell();
    var text = '';
    var kern = kernHol();
    if (kern && typeof kern.backupText === 'function') {
      try {
        text = textVon(kern.backupText());
      } catch (fehler) {
        text = '';
      }
    }
    if (text === '' && istObjekt(zustand)) {
      var umschlag = {
        app: 'schubwaechter',
        version: 1,
        exportiertAm: zeitstempelLesbar(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel).replace(', ', 'T').replace(' Uhr', ''),
        verschluesselt: false,
        daten: zustand
      };
      try { text = JSON.stringify(umschlag); } catch (fehler2) { text = ''; }
    }
    if (text === '') {
      meldungSetzen('Das Backup konnte nicht erstellt werden. Es sind keine Daten vorhanden.', 'fehler');
      return false;
    }
    var basis64 = basis64AusText(text);
    if (typeof konfig.aufBackupExportieren === 'function') {
      try {
        konfig.aufBackupExportieren(basis64);
        meldungSetzen('JSON-Backup übergeben. Die Datei enthält Ihre Gesundheitsdaten – bitte nicht weitergeben ohne zu wissen, wer sie liest.', 'hinweis');
        if (typeof konfig.aufDateiGespeichert === 'function') {
          try {
            konfig.aufDateiGespeichert('schubwaechter-backup-' + datumVon(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel) + '.json', true);
          } catch (fehler3) { /*egal*/ }
        }
        return true;
      } catch (fehler4) {
        /* Fallback unten */
      }
    }
    var dateiName = 'schubwaechter-backup-' + datumVon(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel) + '.json';
    var erfolg = dateiSpeichern(dateiName, text, 'application/json');
    if (erfolg) {
      meldungSetzen('JSON-Backup erstellt: ' + dateiName + '. Die Datei enthält Ihre Gesundheitsdaten.', 'hinweis');
    }
    return erfolg;
  }

  /* ---------------- Schnittstelle ---------------- */

  var Bericht = {
    init: init,
    berichtAktualisieren: berichtAktualisieren,
    zeitraumSetzen: zeitraumSetzen,
    zeitraumSetzenVonBis: zeitraumSetzenVonBis,
    drucken: drucken,
    csvBereichExportieren: csvBereichExportieren,
    csvGesamtExportieren: csvGesamtExportieren,
    jsonBackupExportieren: jsonBackupExportieren,
    bereicheVerfuegbar: bereicheVerfuegbar,

    /* zusaetzliche Helfer, die in dieser Datei bleiben */
    zeitraumHolen: function () { return zeitraumErmitteln(letzterZeitstempel === 0 ? Date.now() : letzterZeitstempel); },
    basis64AusText: basis64AusText,
    basis64ZuText: basis64ZuText,
    csvZeile: csvZeile,
    zahlDe: zahlDe,
    _datenHolen: function () { return letzterBericht; }
  };

  if (typeof window !== 'undefined' && window) {
    window.Bericht = Bericht;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Bericht;
  }

/*---ENDE---*/
}());
