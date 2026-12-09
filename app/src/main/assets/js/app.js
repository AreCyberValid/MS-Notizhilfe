/* ==========================================================================
   app.js — Fenster: window.App und window.Bruecke
   Autor: App-Autor. Einzige Datei, die die Fachteile miteinander verbindet.
   Regeln: reines ES5 (alte Android-WebViews), keine Bibliotheken, kein Netz,
   DOM nur ueber createElement und textContent, keine Domain-Regeln hier.
   Start: wird am Dateiende einmal aufgerufen, sobald das Dokument bereit ist.
   ========================================================================== */

(function () {
  'use strict';

  /* Anzeigbare Programmversion: muss mit versionName im Bauskript uebereinstimmen. */
  var APP_VERSION = '1.02';

  /* ---------------- Zustand der Verdrahtung ---------------- */

  var bereich = {
    bereit: false,            /* Startsequenz durchgelaufen */
    blockiert: [],            /* Fachteile, die beim Start fehlten */
    zustand: null,            /* aktueller Zustand aus Kern */
    uhr: null,                /* Intervall fuer den Schub-Bildschirm */
    hinweisUhr: null,         /* Intervall waehrend der PIN-Sperre */
    pinVersuche: 0,           /* Fehlversuche in dieser Sperr-Sitzung */
    pinSperreBisTs: 0,        /* Zeitpunkt, bis zu dem die PIN pausiert */
    pinRaster: false,         /* Nummernblock ist schon gebaut */
    pinWartenTs: 0,           /* Zeitpunkt des letzten PIN-Versuchs */
    bildschirm: 'start',      /* aktuell gezeigter Bildschirm */
    notizAktiv: '',           /* Kennung der Notiz, in die gedichtet wird */
    diktatLaeuft: false,      /* Sprachaufnahme laeuft */
    memoLaeuft: false,        /* Sprachmemo laeuft */
    fingerLaeuft: false,      /* Fingerabdruck-Anfrage laeuft */
    spracheLaeuft: false,     /* Diktat ueber die Bruecke aktiv */
    importLaeuft: false,      /* Datei-Import laeuft */
    gespraeche: 0             /* Dialogzaehler fuer Bestaetigungen */
  };

  /* ---------------- Kleine Helfer ---------------- */

  function element(id) {
    try {
      if (typeof document === 'undefined' || !document || !document.getElementById) return null;
      return document.getElementById(id);
    } catch (fehler) {
      return null;
    }
  }

  function istFunktion(gegenstand, name) {
    return !!(gegenstand && typeof gegenstand[name] === 'function');
  }

  function istObjekt(wert) {
    return !!(wert && typeof wert === 'object' && Object.prototype.toString.call(wert) === '[object Object]');
  }

  function istListe(wert) {
    return !!(wert && Object.prototype.toString.call(wert) === '[object Array]');
  }

  function textVon(wert) {
    if (typeof wert === 'string') return wert;
    if (wert === null || typeof wert === 'undefined' || typeof wert === 'boolean' || typeof wert === 'number') {
      if (wert === null || typeof wert === 'undefined') return '';
      return String(wert);
    }
    return '';
  }

  function zahlVon(wert) {
    if (typeof wert === 'number' && isFinite(wert)) return wert;
    if (typeof wert === 'string' && wert !== '') {
      var gez = Number(wert);
      if (isFinite(gez)) return gez;
    }
    return null;
  }

  function wahrOderFalse(wert) {
    return wert === true || wert === 'ja' || wert === 'wahr' || wert === 1;
  }

  function kopiere(wert) {
    try {
      if (typeof wert === 'undefined') return wert;
      return JSON.parse(JSON.stringify(wert));
    } catch (fehler) {
      return wert;
    }
  }

  function knoten(tag, klasse, text) {
    try {
      if (typeof document === 'undefined' || !document || !document.createElement) return null;
      var k = document.createElement(tag);
      if (klasse) k.className = klasse;
      if (text !== null && typeof text !== 'undefined') k.textContent = String(text);
      return k;
    } catch (fehler) {
      return null;
    }
  }

  function ruecken(el) {
    try {
      if (el && typeof el.textContent === 'string') el.textContent = '';
    } catch (fehler) {
      /* Knopf ohne Textinhalt: nichts zu tun. */
    }
  }

  function fuellen(el, texte) {
    if (!el) return;
    ruecken(el);
    var i;
    for (i = 0; i < texte.length; i++) {
      if (texte[i] === null || typeof texte[i] === 'undefined') continue;
      if (typeof texte[i] === 'string') el.appendChild(knoten('span', null, texte[i]));
      else el.appendChild(texte[i]);
    }
  }

  function knopfBeschriften(knopf, texte) {
    if (!knopf) return;
    ruecken(knopf);
    var i;
    for (i = 0; i < texte.length; i++) {
      if (texte[i] === null || typeof texte[i] === 'undefined') continue;
      if (typeof texte[i] === 'string') knopf.appendChild(knoten('span', null, texte[i]));
      else knopf.appendChild(texte[i]);
    }
  }

  /* ---------------- Fachteile pruefen ---------------- */

  function kern() {
    return (typeof window !== 'undefined' && window.Kern) ? window.Kern : null;
  }

  function ansicht() {
    return (typeof window !== 'undefined' && window.Ansicht) ? window.Ansicht : null;
  }

  function pflege() {
    return (typeof window !== 'undefined' && window.Pflege) ? window.Pflege : null;
  }

  function bericht() {
    return (typeof window !== 'undefined' && window.Bericht) ? window.Bericht : null;
  }

  function prueflogik() {
    return (typeof window !== 'undefined' && window.Prueflogik) ? window.Prueflogik : null;
  }

  function hatKern() {
    return istFunktion(kern(), 'zustand');
  }

  function hatAnsicht() {
    var a = ansicht();
    return istFunktion(a, 'init') && istFunktion(a, 'bildschirmZeigen');
  }

  function hatPflege() {
    return istFunktion(pflege(), 'init');
  }

  function hatBericht() {
    return istFunktion(bericht(), 'init');
  }

  function hatPrueflogik() {
    var p = prueflogik();
    return istFunktion(p, 'startEpisode') && istFunktion(p, 'ampelFuerEpisode');
  }

  function namenDerFehlenden() {
    var fehlen = [];
    if (!hatKern()) fehlen.push('Kern');
    if (!hatPrueflogik()) fehlen.push('Prueflogik');
    if (!hatAnsicht()) fehlen.push('Ansicht');
    if (!hatPflege()) fehlen.push('Pflege');
    if (!hatBericht()) fehlen.push('Bericht');
    return fehlen;
  }

  function fehlendeDateienMelden(liste) {
    var namen = istListe(liste) && liste.length > 0 ? liste : namenDerFehlenden();
    if (namen.length === 0) return 'Alle Fachteile sind da.';
    var texte = [];
    var i;
    for (i = 0; i < namen.length; i++) texte.push(namen[i]);
    return 'Diese Datei fehlt: ' + texte.join(', ') + ' Die App zeigt deshalb nur eine kurze Meldung.';
  }

  /* ---------------- Meldungen ---------------- */

  function status(text, art) {
    var a = ansicht();
    if (istFunktion(a, 'statusMelden')) {
      try {
        a.statusMelden(textVon(text), textVon(art));
        return;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var zeile = element('statuszeile');
    if (!zeile) return;
    fuellen(zeile, [textVon(text)]);
    zeile.className = 'statuszeile' + (textVon(art) === 'fehler' ? '' : ' ok');
  }

  function meldung(bildschirm, text, art) {
    var a = ansicht();
    if (istFunktion(a, 'meldungAnzeigen')) {
      try {
        a.meldungAnzeigen(textVon(bildschirm), textVon(text), textVon(art));
        return;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var zeile = element('meldung-' + textVon(bildschirm));
    if (!zeile) return;
    fuellen(zeile, [textVon(text)]);
    var klasse = textVon(art);
    zeile.className = 'meldungszeile' + (klasse === 'fehler' || klasse === 'hinweis' || klasse === 'leer' ? ' ' + klasse : '');
  }

  function startMeldung(text) {
    meldung('start', text, 'hinweis');
    status(text, 'hinweis');
  }

  /* ---------------- Datum und Zeit ---------------- */

  function zeitStrich() {
    var k = kern();
    if (istFunktion(k, 'heute')) {
      try {
        var d = textVon(k.heute());
        if (d !== '') return d;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var jetzt = new Date();
    return jetzt.getFullYear() + '-' + zweistellig(jetzt.getMonth() + 1) + '-' + zweistellig(jetzt.getDate());
  }

  function uhrStrich() {
    var k = kern();
    if (istFunktion(k, 'jetzt')) {
      try {
        var t = textVon(k.jetzt());
        if (t !== '') return t;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var jetzt = new Date();
    return zweistellig(jetzt.getHours()) + ':' + zweistellig(jetzt.getMinutes());
  }

  function zweistellig(n) {
    var wert = zahlVon(n);
    if (wert === null) wert = 0;
    return (wert < 10 ? '0' : '') + Math.round(wert);
  }

  function datumVor(datum, tage) {
    var text = textVon(datum);
    var k = kern();
    if (text.length === 10 && istFunktion(k, 'zeitpunktAusDatumUhrzeit') && istFunktion(k, 'datumAusZeitpunkt')) {
      try {
        var punkt = zahlVon(k.zeitpunktAusDatumUhrzeit(text, '12:00'));
        if (punkt !== null) {
          var verschoben = punkt - Math.round(zahlVon(tage) === null ? 1 : zahlVon(tage)) * 86400000;
          var zurueck = textVon(k.datumAusZeitpunkt(verschoben));
          if (zurueck !== '') return zurueck;
        }
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var teile = text.split('-');
    var basis = teile.length === 3 ? new Date(Number(teile[0]), Number(teile[1]) - 1, Number(teile[2]), 12, 0, 0) : new Date();
    basis.setTime(basis.getTime() - (zahlVon(tage) === null ? 1 : Math.round(zahlVon(tage))) * 86400000);
    return basis.getFullYear() + '-' + zweistellig(basis.getMonth() + 1) + '-' + zweistellig(basis.getDate());
  }

  function zeitpunktJetzt() {
    var k = kern();
    if (istFunktion(k, 'jetztZeitpunkt')) {
      try {
        var p = zahlVon(k.jetztZeitpunkt());
        if (p !== null) return p;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    return Date.now();
  }

  /* ---------------- Lesen und Speichern ---------------- */

  function zustandLesen() {
    var k = kern();
    if (istFunktion(k, 'zustand')) {
      try {
        var z = k.zustand();
        if (istObjekt(z)) {
          bereich.zustand = z;
          return z;
        }
      } catch (fehler) {
        /* Kern meldet nichts Brauchbares: der letzte eigene Stand gilt. */
      }
    }
    if (istObjekt(bereich.zustand)) return bereich.zustand;
    if (istFunktion(k, 'standardZustand')) {
      try {
        var grund = k.standardZustand();
        if (istObjekt(grund)) {
          bereich.zustand = grund;
          return grund;
        }
      } catch (fehler2) {
        /* Fallback unten */
      }
    }
    bereich.zustand = {
      version: 1, eintraege: [], symptome: [], episoden: [], medikamente: [],
      einnahmen: [], termine: [], notizen: [], audio: [], einstellungen: {}
    };
    return bereich.zustand;
  }

  function einstellungenLesen() {
    var z = zustandLesen();
    if (istObjekt(z.einstellungen)) return z.einstellungen;
    var k = kern();
    if (istFunktion(k, 'standardEinstellungen')) {
      try {
        var e = k.standardEinstellungen();
        if (istObjekt(e)) {
          z.einstellungen = e;
          return e;
        }
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    z.einstellungen = {
      dunkelModus: true, schriftStufe: 'normal', badDayImmer: false,
      erinnerungAktiv: true, erinnerungZeit: '20:00', erinnerungMedikamentAktiv: true,
      pinHash: '', pinSalt: '', pinRunden: 10000, pinErfolglosAnzahl: 0,
      verschluesselungAktiv: false, fingerabdruckAktiv: false,
      sperreAktiv: true, facescanAktiv: false, autoSperre: 'minute', knopfStil: 'glas',
      berichtZeitraum: '30', berichtVon: '', berichtBis: '',
      zuletzteSperreTs: null, backupTs: null, zuletztGespeichertTs: null
    };
    return z.einstellungen;
  }

  function pinVorhanden() {
    var k = kern();
    if (istFunktion(k, 'pinGesetzt')) {
      try {
        return k.pinGesetzt() === true;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var e = einstellungenLesen();
    if (textVon(e.pinHash) !== '' || textVon(e.pinCode) !== '') return true;
    return false;
  }

  function verschluesselt() {
    var k = kern();
    if (istFunktion(k, 'verschluesselungAktiv')) {
      try {
        return k.verschluesselungAktiv() === true;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    return wahrOderFalse(einstellungenLesen().verschluesselungAktiv);
  }

  function gespeichertWerden(grund) {
    var k = kern();
    var sofort = textVon(grund) === 'sofort' || textVon(grund) === 'ende' ||
      textVon(grund) === 'import' || textVon(grund) === 'loeschen';
    if (sofort && istFunktion(k, 'sparenJetzt')) {
      try {
        k.sparenJetzt();
      } catch (fehler) {
        if (istFunktion(k, 'sparen')) {
          try { k.sparen(); } catch (fehler2) { /* Speicher arbeitet nicht */ }
        }
      }
      return;
    }
    if (istFunktion(k, 'sparen')) {
      try { k.sparen(); } catch (fehler3) { /* Speicher arbeitet nicht */ }
    }
  }

  function speichern(daten, grund) {
    var z = zustandLesen();
    if (istObjekt(daten) || istListe(daten)) {
      var felder = ['eintraege', 'symptome', 'episoden', 'medikamente', 'einnahmen',
        'termine', 'notizen', 'audio'];
      var i;
      var feld;
      if (istObjekt(daten)) {
        for (i = 0; i < felder.length; i++) {
          feld = felder[i];
          if (istListe(daten[feld])) z[feld] = daten[feld];
        }
        if (istObjekt(daten.einstellungen)) {
          var e = einstellungenLesen();
          var schluessel;
          for (schluessel in daten.einstellungen) {
            if (Object.prototype.hasOwnProperty.call(daten.einstellungen, schluessel)) {
              e[schluessel] = daten.einstellungen[schluessel];
            }
          }
        }
      }
    }
    gespeichertWerden(grund);
    erinnerungenSetzen();
    return true;
  }

  /* ---------------- Ampel ---------------- */

  function ampelTextOhneLogik(z, jetztTs) {
    var texte = [];
    var offene = 0;
    var episoden = istListe(z.episoden) ? z.episoden : [];
    var i;
    for (i = 0; i < episoden.length; i++) {
      if (!istObjekt(episoden[i])) continue;
      if (zahlVon(episoden[i].endeTs) === null) offene++;
    }
    if (offene > 0) texte.push('Es laufen ' + offene + ' Zeit-Uhren.');
    var eintraege = istListe(z.eintraege) ? z.eintraege : [];
    var letzter = null;
    for (i = 0; i < eintraege.length; i++) {
      if (istObjekt(eintraege[i])) letzter = eintraege[i];
    }
    if (letzter === null) {
      texte.push('Noch ist kein Tag erfasst.');
    } else if (textVon(letzter.datum) !== zeitStrich()) {
      texte.push('Der letzte Eintrag ist älter. Bitte heute kurz ankreuzen.');
    }
    if (texte.length === 0) texte.push('Beobachten');
    return { farbe: 'beobachten', text: texte.join(' ') };
  }

  function hoechsteFarbe(farben) {
    var p = prueflogik();
    var liste = istListe(farben) ? farben : [];
    var beste = 0;
    var i;
    var stufe;
    for (i = 0; i < liste.length; i++) {
      stufe = null;
      if (istFunktion(p, 'stufenFuerFarbe')) {
        try { stufe = zahlVon(p.stufenFuerFarbe(textVon(liste[i]))); } catch (fehler) { stufe = null; }
      }
      if (stufe === null) stufe = stufeOhneLogik(textVon(liste[i]));
      if (stufe > beste) beste = stufe;
    }
    return farbeAusStufe(beste);
  }

  function stufeOhneLogik(farbe) {
    if (farbe === 'rot') return 4;
    if (farbe === 'orange') return 3;
    if (farbe === 'gelb') return 2;
    if (farbe === 'beobachten') return 1;
    return 0;
  }

  function farbeAusStufe(stufe) {
    if (stufe >= 4) return 'rot';
    if (stufe === 3) return 'orange';
    if (stufe === 2) return 'gelb';
    if (stufe === 1) return 'beobachten';
    return 'beobachten';
  }

  function ampelAktualisieren() {
    var z = zustandLesen();
    var jetztTs = zeitpunktJetzt();
    var a = ansicht();
    var p = prueflogik();
    var farben = [];
    var texte = [];
    var offene = 0;
    if (hatPrueflogik()) {
      var episoden = istListe(z.episoden) ? z.episoden : [];
      var i;
      for (i = 0; i < episoden.length; i++) {
        if (!istObjekt(episoden[i])) continue;
        if (zahlVon(episoden[i].endeTs) !== null) continue;
        offene++;
        try {
          var bewertung = p.ampelFuerEpisode(episoden[i], jetztTs,
            { eintraege: istListe(z.eintraege) ? z.eintraege : [], einstellungen: einstellungenLesen() },
            istListe(z.eintraege) ? z.eintraege : []);
          if (istObjekt(bewertung) && bewertung.ok === true) {
            farben.push(textVon(bewertung.farbe));
            if (textVon(bewertung.text) !== '') texte.push(textVon(bewertung.text));
          }
        } catch (fehler) {
          /* Diese Episode ueberspringen. */
        }
      }
      var eintraege = istListe(z.eintraege) ? z.eintraege : [];
      var letzter = eintraege.length > 0 ? eintraege[eintraege.length - 1] : null;
      if (letzter === null) {
        texte.push('Noch ist kein Tag erfasst.');
      } else if (textVon(letzter.datum) !== zeitStrich()) {
        texte.push('Der letzte Eintrag ist älter. Bitte heute kurz ankreuzen.');
      }
      if (istFunktion(p, 'frueherHinweis')) {
        try {
          var frueh = p.frueherHinweis(z);
          if (istObjekt(frueh) && textVon(frueh.text) !== '') texte.unshift(textVon(frueh.text));
          else if (typeof frueh === 'string' && frueh !== '') texte.unshift(frueh);
        } catch (fehler2) {
          /* Hinweis faellt weg. */
        }
      }
    }
    var farbe = 'beobachten';
    if (hatPrueflogik() && istFunktion(p, 'stufenFuerFarbe')) {
      farbe = hoechsteFarbe(farben);
    } else if (farben.length > 0) {
      farbe = hoechsteFarbe(farben);
    } else {
      var hilfe = ampelTextOhneLogik(z, jetztTs);
      farbe = hilfe.farbe;
      if (texte.length === 0) texte.push(hilfe.text);
    }
    var text = texte.length > 0 ? texte[0] : 'Beobachten';
    bereich.ampelText = text;
    bereich.ampelFarbe = farbe;
    if (istFunktion(a, 'ampelSetzen')) {
      try {
        a.ampelSetzen(farbe, text);
      } catch (fehler3) {
        ampelDirekt(farbe, text);
      }
    } else {
      ampelDirekt(farbe, text);
    }
    if (istFunktion(a, 'kopfAktualisieren')) {
      try { a.kopfAktualisieren(z, jetztTs); } catch (fehler4) { /* Kopf bleibt, wie er ist. */ }
    }
    return { farbe: farbe, text: text, offen: offene };
  }

  function ampelDirekt(farbe, text) {
    var ampel = element('ampel-start');
    if (!ampel) return;
    var klasse = 'beobachten';
    if (farbe === 'gelb' || farbe === 'orange' || farbe === 'rot') klasse = farbe;
    ampel.className = 'ampel ' + klasse;
    ampel.textContent = textVon(text);
  }

  /* ---------------- Bildschirme ---------------- */

  var NAMEN = ['start', 'checkin', 'schub', 'medikamente', 'terminen', 'notizen', 'bericht', 'einstellungen'];

  function bildschirmErlaubt(name) {
    var ziel = textVon(name);
    var i;
    for (i = 0; i < NAMEN.length; i++) {
      if (NAMEN[i] === ziel) return true;
    }
    return false;
  }

  function bildschirmAktivSetzen(ziel) {
    var i;
    var section;
    for (i = 0; i < NAMEN.length; i++) {
      section = element('bildschirm-' + NAMEN[i]);
      if (!section) continue;
      if (NAMEN[i] === ziel) section.className = 'bildschirm';
      else section.className = 'bildschirm verborgen';
    }
    var knoepfe = [];
    try {
      if (typeof document !== 'undefined' && document && document.querySelectorAll) {
        knoepfe = document.querySelectorAll('.nav-knopf');
      }
    } catch (fehler) {
      knoepfe = [];
    }
    var j;
    var zuMehr = (ziel === 'medikamente' || ziel === 'notizen' || ziel === 'bericht');
    for (j = 0; j < knoepfe.length; j++) {
      if (!knoepfe[j]) continue;
      var knopfZiel = textVon(knoepfe[j].getAttribute('data-ziel'));
      var treffer = (knopfZiel === ziel) || (knopfZiel === 'mehr' && zuMehr);
      if (treffer) knoepfe[j].className = 'nav-knopf aktiv';
      else knoepfe[j].className = 'nav-knopf';
    }
    var nav = element('navigation');
    var zahn = element('knopf-einstellungen');
    if (nav) {
      nav.className = ziel === 'einstellungen' ? 'verborgen' : '';
    }
    if (zahn) {
      zahn.className = 'kopf-knopf' + (ziel === 'einstellungen' ? ' aktiv' : '');
    }
  }

  function bildschirmZeigen(name) {
    var ziel = textVon(name);
    if (!bildschirmErlaubt(ziel)) ziel = 'start';
    var a = ansicht();
    if (!hatAnsicht()) {
      bildschirmAktivSetzen(ziel);
      bereich.bildschirm = ziel;
      startMeldung(fehlendeDateienMelden(null));
      return ziel;
    }
    try {
      a.bildschirmZeigen(ziel);
    } catch (fehler) {
      bildschirmAktivSetzen(ziel);
    }
    bereich.bildschirm = ziel;
    bildschirmAuffrischen(ziel);
    return ziel;
  }

  function bildschirmAuffrischen(name) {
    var ziel = textVon(name);
    if (!bildschirmErlaubt(ziel)) return false;
    var z = zustandLesen();
    var jetztTs = zeitpunktJetzt();
    var a = ansicht();
    var pf = pflege();
    var bt = bericht();
    bereich.bildschirm = ziel;

    if (ziel === 'start') {
      ampelAktualisieren();
      if (istFunktion(a, 'startAktualisieren')) {
        try {
          a.startAktualisieren(z, jetztTs, zusammenfassungLesen(z, jetztTs));
        } catch (fehler) {
          /* Ansicht malt selbst weiter. */
        }
      }
      return true;
    }
    if (ziel === 'checkin') {
      if (istFunktion(a, 'checkinAufbauen')) {
        try {
          a.checkinAufbauen(tagesEintrag(z, zeitStrich()), protokolleLesen(z), katalognamen(z));
        } catch (fehler2) {
          meldung('checkin', 'Die Check-in-Ansicht konnte nicht aufgebaut werden.', 'fehler');
        }
      }
      return true;
    }
    if (ziel === 'schub') {
      ampelAktualisieren();
      if (istFunktion(a, 'episodenAktualisieren')) {
        try { a.episodenAktualisieren(z, jetztTs); } catch (fehler3) { /* Uhren bleiben stehen. */ }
      }
      return true;
    }
    if (ziel === 'medikamente') {
      if (istFunktion(pf, 'medikamenteAktualisieren')) {
        try { pf.medikamenteAktualisieren(z, jetztTs); } catch (fehler4) { /* Liste bleibt. */ }
      }
      if (istFunktion(pf, 'einnahmenKalenderZeigen')) {
        try { pf.einnahmenKalenderZeigen(z, monatAnfang(jetztTs)); } catch (fehler5) { /* Kalender bleibt. */ }
      }
      return true;
    }
    if (ziel === 'terminen') {
      if (istFunktion(pf, 'termineAktualisieren')) {
        try { pf.termineAktualisieren(z, jetztTs); } catch (fehler6) { /* Liste bleibt. */ }
      }
      return true;
    }
    if (ziel === 'notizen') {
      if (istFunktion(pf, 'notizenAktualisieren')) {
        try { pf.notizenAktualisieren(z); } catch (fehler7) { /* Liste bleibt. */ }
      }
      return true;
    }
    if (ziel === 'bericht') {
      if (istFunktion(bt, 'berichtAktualisieren')) {
        try { bt.berichtAktualisieren(z, jetztTs); } catch (fehler8) { /* Bericht bleibt. */ }
      }
      return true;
    }
    if (ziel === 'einstellungen') {
      einstellungenAufbauen();
      return true;
    }
    return false;
  }

  function monatAnfang(jetztTs) {
    var zeit = zahlVon(jetztTs);
    if (zeit === null) zeit = Date.now();
    var datum = new Date(zeit);
    return new Date(datum.getFullYear(), datum.getMonth(), 1, 12, 0, 0).getTime();
  }

  function tagesEintrag(z, datum) {
    var tag = textVon(datum);
    if (tag === '') tag = zeitStrich();
    var k = kern();
    if (istFunktion(k, 'eintragFuerDatum')) {
      try {
        var gefunden = k.eintragFuerDatum(z, tag);
        if (istObjekt(gefunden)) return gefunden;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    var eintraege = istListe(z.eintraege) ? z.eintraege : [];
    var i;
    for (i = 0; i < eintraege.length; i++) {
      if (istObjekt(eintraege[i]) && textVon(eintraege[i].datum) === tag) return eintraege[i];
    }
    return null;
  }

  function protokolleLesen(z) {
    var eintrag = tagesEintrag(z, zeitStrich());
    if (eintrag && istListe(eintrag.symptome)) return eintrag.symptome;
    return [];
  }

  function katalognamen(z) {
    var out = [];
    var symptome = istListe(z.symptome) ? z.symptome : [];
    var i;
    for (i = 0; i < symptome.length; i++) {
      if (!istObjekt(symptome[i])) continue;
      out.push({ id: textVon(symptome[i].id), name: textVon(symptome[i].name) });
    }
    return out;
  }

  function zusammenfassungLesen(z, jetztTs) {
    var p = prueflogik();
    var eintrag = tagesEintrag(z, zeitStrich());
    if (istFunktion(p, 'zusammenfassungFuerTag') && istObjekt(eintrag)) {
      try {
        var text = p.zusammenfassungFuerTag(eintrag);
        if (typeof text === 'string' && text !== '') return { text: text, hoechsteFarbe: bereich.ampelFarbe };
        if (istObjekt(text)) {
          return {
            text: textVon(text.text),
            hoechsteFarbe: textVon(text.hoechsteFarbe) !== '' ? textVon(text.hoechsteFarbe) : bereich.ampelFarbe,
            offeneEpisoden: zahlVon(text.offeneEpisoden)
          };
        }
      } catch (fehler) {
        /* Ohne Zusammenfassung arbeitet Ansicht mit der Ampel weiter. */
      }
    }
    return { text: textVon(bereich.ampelText), hoechsteFarbe: textVon(bereich.ampelFarbe) };
  }

  function katalogNameFuer(z, symptomId) {
    var id = textVon(symptomId);
    var symptome = istListe(z.symptome) ? z.symptome : [];
    var i;
    for (i = 0; i < symptome.length; i++) {
      if (istObjekt(symptome[i]) && textVon(symptome[i].id) === id) {
        var name = textVon(symptome[i].name);
        if (name !== '') return name;
      }
    }
    return id;
  }

  /* ---------------- Check-in speichern ---------------- */

  function protokollAusEintrag(eintrag, symptomId) {
    if (!istObjekt(eintrag) || !istListe(eintrag.symptome)) return null;
    var id = textVon(symptomId);
    var i;
    for (i = 0; i < eintrag.symptome.length; i++) {
      if (istObjekt(eintrag.symptome[i]) && textVon(eintrag.symptome[i].symptomId) === id) {
        return eintrag.symptome[i];
      }
    }
    return null;
  }

  function episodenSichern(z) {
    if (!istListe(z.episoden)) z.episoden = [];
    return z.episoden;
  }

  function protokolleEinArbeiten(z, eintrag, protokolle) {
    var p = prueflogik();
    var texte = [];
    var liste = episodenSichern(z);
    var katalog = istListe(z.symptome) ? z.symptome : [];
    var vorher = tagesEintrag(z, datumVor(textVon(eintrag.datum), 1));
    var i;
    var protokoll;
    var vortag;
    var ergebnis;
    if (!hatPrueflogik()) {
      texte.push('Die Prueflogik fehlt: Laufzeit-Uhren wurden nicht geführt.');
      return texte;
    }
    for (i = 0; i < protokolle.length; i++) {
      protokoll = protokolle[i];
      if (!istObjekt(protokoll)) continue;
      if (textVon(protokoll.symptomId) === '') continue;
      if (textVon(protokoll.symptomName) === '') {
        protokoll.symptomName = katalogNameFuer(z, protokoll.symptomId);
      }
      vortag = vorher !== null ? protokollAusEintrag(vorher, protokoll.symptomId) : null;
      if (wahrOderFalse(protokoll.endeAngegeben)) {
        ergebnis = episodeBeenden(z, protokoll.symptomId, 'nutzer', zeitpunktJetzt());
      } else {
        try {
          ergebnis = p.startEpisode(eintrag, protokoll, liste, katalog, vortag);
        } catch (fehler) {
          ergebnis = null;
        }
      }
      if (istObjekt(ergebnis) && textVon(ergebnis.text) !== '') texte.push(textVon(ergebnis.text));
    }
    return texte;
  }

  function episodeBeenden(z, symptomId, grund, zeitpunkt) {
    var p = prueflogik();
    var liste = episodenSichern(z);
    var id = textVon(symptomId);
    var i;
    var episode;
    for (i = 0; i < liste.length; i++) {
      episode = liste[i];
      if (!istObjekt(episode)) continue;
      if (textVon(episode.symptomId) !== id) continue;
      if (zahlVon(episode.endeTs) !== null) continue;
      if (!istFunktion(p, 'beendeEpisode')) return null;
      try {
        return p.beendeEpisode(episode, textVon(grund) === '' ? 'nutzer' : textVon(grund), zeitpunkt, z);
      } catch (fehler) {
        return null;
      }
    }
    return null;
  }

  function checkinSpeichern(eintrag, protokolle) {
    if (!hatKern()) {
      startMeldung(fehlendeDateienMelden(['Kern']));
      return false;
    }
    var z = zustandLesen();
    var k = kern();
    var p = prueflogik();
    var tag = eintrag && textVon(eintrag.datum) !== '' ? textVon(eintrag.datum) : zeitStrich();
    var protokollListe = istListe(protokolle) ? protokolle : [];
    var protokolleKopie = [];
    var i;
    for (i = 0; i < protokollListe.length; i++) {
      if (istObjekt(protokollListe[i])) protokolleKopie.push(protokollListe[i]);
    }
    var daten = {
      datum: tag,
      uhrzeit: uhrStrich(),
      timestamp: zeitpunktJetzt(),
      symptome: protokolleKopie
    };
    var felder = ['koerperErschoepfung', 'geistigeErschoepfung', 'schlafDauerStunde',
      'stressPegel', 'fieber', 'temperaturCelsius', 'ausloeser', 'badDayModus', 'id'];
    for (i = 0; i < felder.length; i++) {
      if (istObjekt(eintrag) && typeof eintrag[felder[i]] !== 'undefined') {
        daten[felder[i]] = eintrag[felder[i]];
      }
    }
    var gesetzt = null;
    if (istFunktion(k, 'setzeTagesEintrag')) {
      try {
        gesetzt = k.setzeTagesEintrag(z, daten);
      } catch (fehler) {
        gesetzt = null;
      }
    }
    if (!istObjekt(gesetzt)) {
      startMeldung('Der Tag konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.');
      return false;
    }
    var texte = protokolleEinArbeiten(z, gesetzt, protokolleKopie);
    gespeichertWerden('sofort');
    ampelAktualisieren();
    erinnerungenSetzen();
    var art = 'ok';
    var meldungsText = 'Gespeichert.';
    if (texte.length > 0) {
      meldungsText = texte[0];
      art = 'hinweis';
    }
    meldung('checkin', meldungsText, art);
    bildschirmAuffrischen(bereich.bildschirm === 'schub' ? 'schub' : 'start');
    return true;
  }

  /* ---------------- Bad-Day ---------------- */

  function badDayStart() {
    var a = ansicht();
    if (!istFunktion(a, 'badDayOeffnen')) {
      startMeldung('Der Bad-Day-Bildschirm fehlt. Bitte den normalen Check-in benutzen.');
      return false;
    }
    try {
      a.badDayOeffnen(function (werte) {
        badDayVerarbeiten(werte);
      });
    } catch (fehler) {
      startMeldung('Der Bad-Day-Bildschirm konnte nicht geöffnet werden.');
    }
    return true;
  }

  function badDayVerarbeiten(werte) {
    if (!istObjekt(werte)) return false;
    var koerper = zahlVon(werte.koerperErschoepfung);
    var geistig = zahlVon(werte.geistigeErschoepfung);
    if (koerper === null && geistig === null) return false;
    var eintrag = {
      datum: zeitStrich(),
      uhrzeit: uhrStrich(),
      timestamp: zeitpunktJetzt(),
      geaendertTs: zeitpunktJetzt(),
      koerperErschoepfung: koerper,
      geistigeErschoepfung: geistig,
      schlafDauerStunde: null,
      fieber: false,
      temperaturCelsius: null,
      ausloeser: istListe(werte.ausloeser) ? werte.ausloeser : [],
      symptome: [],
      badDayModus: true
    };
    if (zahlVon(werte.stressPegel) !== null) eintrag.stressPegel = zahlVon(werte.stressPegel);
    var erfolg = checkinSpeichern(eintrag, []);
    if (erfolg) {
      var s = ansicht();
      if (istFunktion(s, 'badDaySchliessen')) {
        try { s.badDaySchliessen(); } catch (fehler) { /* Ebene ist bereits zu. */ }
      }
      status('Gespeichert.', 'ok');
    }
    return erfolg;
  }

  /* ---------------- Pflege-Rueckrufe ---------------- */

  function sammlungsName(art) {
    var name = textVon(art);
    if (name === 'medikament') return 'medikamente';
    if (name === 'termin') return 'termine';
    if (name === 'notiz') return 'notizen';
    if (name === 'audio') return 'audio';
    if (name === 'einnahme') return 'einnahmen';
    if (name === 'eintrag' || name === 'checkin') return 'eintraege';
    if (name === 'episode') return 'episoden';
    if (name === 'symptom') return 'symptome';
    return '';
  }

  function datensatzSpeichern(art, datensatz) {
    if (!hatKern()) {
      startMeldung(fehlendeDateienMelden(['Kern']));
      return false;
    }
    var sammlung = sammlungsName(art);
    var z = zustandLesen();
    var k = kern();
    if (sammlung === '' || !istObjekt(datensatz)) {
      /* Unbekannte Art: Zustand unveraendert nur speichern. */
      gespeichertWerden('sofort');
      return true;
    }
    if (!istListe(z[sammlung])) z[sammlung] = [];
    var liste = z[sammlung];
    var ident = textVon(datensatz.id);
    var index = -1;
    var i;
    if (ident !== '') {
      for (i = 0; i < liste.length; i++) {
        if (istObjekt(liste[i]) && textVon(liste[i].id) === ident) { index = i; break; }
      }
    }
    if (index >= 0) liste[index] = datensatz;
    else liste.push(datensatz);
    if (istFunktion(k, 'sortiereSammlungen')) {
      try { k.sortiereSammlungen(z); } catch (fehler) { /* Reihenfolge bleibt. */ }
    }
    gespeichertWerden('sofort');
    erinnerungenSetzen();
    bildschirmAuffrischen(bereich.bildschirm);
    return true;
  }

  function datensatzLoeschen(art, id) {
    if (!hatKern()) {
      startMeldung(fehlendeDateienMelden(['Kern']));
      return false;
    }
    var sammlung = sammlungsName(art);
    var z = zustandLesen();
    var k = kern();
    var ident = textVon(id);
    if (sammlung === '' || ident === '') return false;
    var entfernt = 0;
    if (istFunktion(k, 'loescheAusSammlungen')) {
      try {
        entfernt = zahlVon(k.loescheAusSammlungen(z, sammlung, ident));
      } catch (fehler) {
        entfernt = null;
      }
    }
    if (entfernt === null) {
      var liste = istListe(z[sammlung]) ? z[sammlung] : [];
      var out = [];
      var i;
      for (i = 0; i < liste.length; i++) {
        if (istObjekt(liste[i]) && textVon(liste[i].id) === ident) continue;
        out.push(liste[i]);
      }
      z[sammlung] = out;
      entfernt = liste.length - out.length;
    }
    gespeichertWerden('sofort');
    erinnerungenSetzen();
    bildschirmAuffrischen(bereich.bildschirm);
    return entfernt > 0;
  }

  function einnahmeSetzen(medikamentId, datum, statusWert, extra) {
    if (!hatKern()) return false;
    var z = zustandLesen();
    var k = kern();
    if (!istListe(z.einnahmen)) z.einnahmen = [];
    var tag = textVon(datum) !== '' ? textVon(datum) : zeitStrich();
    var ident = textVon(medikamentId);
    var liste = z.einnahmen;
    var i;
    var eintrag;
    var gefunden = null;
    for (i = 0; i < liste.length; i++) {
      eintrag = liste[i];
      if (!istObjekt(eintrag)) continue;
      if (textVon(eintrag.medikamentId) !== ident) continue;
      if (textVon(eintrag.datum) !== tag) continue;
      if (zeit !== '' && textVon(eintrag.uhrzeit) !== '' && textVon(eintrag.uhrzeit) !== zeit) continue;
      gefunden = eintrag;
      break;
    }
    var zeit = textVon(extra && extra.uhrzeit);
    var grund = textVon(extra && extra.grund);
    var wert = textVon(statusWert);
    if (gefunden === null) {
      var neu = {
        id: neueKennung('n'),
        medikamentId: ident,
        datum: tag,
        uhrzeit: zeit !== '' ? zeit : uhrStrich(),
        status: wert,
        grund: grund,
        nebenwirkung: textVon(extra && extra.nebenwirkung)
      };
      liste.push(neu);
    } else {
      gefunden.status = wert;
      if (zeit !== '') gefunden.uhrzeit = zeit;
      if (grund !== '') gefunden.grund = grund;
    }
    gespeichertWerden('sofort');
    erinnerungenSetzen();
    bildschirmAuffrischen('medikamente');
    return true;
  }

  function neueKennung(basis) {
    var k = kern();
    if (istFunktion(k, 'neueId')) {
      try {
        var id = textVon(k.neueId(basis));
        if (id !== '') return id;
      } catch (fehler) {
        /* Fallback unten */
      }
    }
    return basis + Date.now() + '' + Math.floor(Math.random() * 10000);
  }

  /* ---------------- Geraet anschliessen: Bruecke und Notfallweg ---------------- */

  var erinnerungsHinweisGegeben = false;
  var pinZurueckGemeldet = false;
  var pinKnoepfe = [];
  var loeschBestaetigung = '';

  function nativeBruecke() {
    try {
      if (typeof window === 'undefined' || !window) return null;
      if (window.androidBruecke && typeof window.androidBruecke === 'object') return window.androidBruecke;
      if (window.bruecke && typeof window.bruecke === 'object') return window.bruecke;
    } catch (fehler) {
      /* ohne Fenster ist nichts zu machen */
    }
    return null;
  }

  function nativeKann(name) {
    var nativ = nativeBruecke();
    return !!(nativ && typeof nativ[name] === 'function');
  }

  /* Die native Seite meldet, ob Biometrie bereitsteht:
     'bereit', 'nicht_hinterlegt', 'kein_sensor', 'zu_alt', 'nicht_verfuegbar'
     oder 'unbekannt', wenn keine Bruecke erreichbar ist. */
  function biometrieStatusLesen(art) {
    if (!nativeKann('biometrieStatus')) return 'unbekannt';
    try {
      var wert = nativeAufruf('biometrieStatus', textVon(art));
      return (typeof wert === 'string' && wert) ? wert : 'unbekannt';
    } catch (fehlerStatus) {
      return 'unbekannt';
    }
  }

  function biometrieHinweisText(art, status) {
    var was = (art === 'gesicht') ? 'Facescan / Biometrie' : 'Fingerabdruck';
    if (status === 'nicht_hinterlegt') {
      return was + ': Auf diesem Ger\u00e4t ist noch nichts hinterlegt. Richte es in den Android-Einstellungen ein, dann erscheint der Schalter hier.';
    }
    if (status === 'kein_sensor') {
      return was + ': Dieses Ger\u00e4t hat keinen passenden Sensor. Die PIN bleibt der sichere Zugang.';
    }
    if (status === 'zu_alt') {
      return was + ': Daf\u00fcr ist eine neuere Android-Version n\u00f6tig. Die PIN bleibt der sichere Zugang.';
    }
    return was + ': Zurzeit nicht verf\u00fcgbar. Die PIN bleibt der sichere Zugang.';
  }

  function nativeAufruf(name, arg1, arg2, arg3, arg4) {
    var nativ = nativeBruecke();
    if (!nativ || typeof nativ[name] !== 'function') return null;
    /* Die Android-Bruecke vergibt den Aufruf nach Name UND Anzahl der Uebergaben.
       Deshalb werden nur die Argumente weitergegeben, die wirklich gesetzt sind. */
    var argumente = [];
    if (typeof arg1 !== 'undefined') { argumente.push(arg1); }
    if (typeof arg2 !== 'undefined') { argumente.push(arg2); }
    if (typeof arg3 !== 'undefined') { argumente.push(arg3); }
    if (typeof arg4 !== 'undefined') { argumente.push(arg4); }
    try {
      if (argumente.length === 1) { return nativ[name](argumente[0]); }
      if (argumente.length === 2) { return nativ[name](argumente[0], argumente[1]); }
      if (argumente.length === 3) { return nativ[name](argumente[0], argumente[1], argumente[2]); }
      if (argumente.length === 4) { return nativ[name](argumente[0], argumente[1], argumente[2], argumente[3]); }
      return nativ[name]();
    } catch (fehler) {
      try {
        console.warn('BRUECKENFEHLER ' + name + ': '
          + (fehler && fehler.message ? fehler.message : fehler));
      } catch (egal) { /* Konsole nicht erreichbar */ }
      status('Die Gerätefunktion war nicht zu erreichen.', 'fehler');
      return null;
    }
  }

  /* Link ausserhalb der App oeffnen (Browser oder anderer Dienst). */
  function externOeffnen(url) {
    var ziel = textVon(url);
    if (ziel === '') return false;
    var ergebnis = nativeAufruf('oeffneUrl', ziel);
    if (ergebnis === true) return true;
    try {
      if (typeof window !== 'undefined' && window && typeof window.open === 'function') {
        var fenster = window.open(ziel, '_blank');
        if (fenster) return true;
      }
    } catch (fehler) { /* Fenster hat nicht geklappt */ }
    return false;
  }

  /* Zeitstempel in lesbare Form bringen (fuer die App-Info). */
  function zeitLesbar(wert) {
    var zahl = zahlVon(wert);
    if (zahl === null || zahl <= 0) return textVon(wert);
    try {
      var d = new Date(zahl);
      var tag = d.getDate();
      var monat = d.getMonth() + 1;
      var stunde = d.getHours();
      var minute = d.getMinutes();
      return String(tag < 10 ? '0' + tag : tag) + '.' + String(monat < 10 ? '0' + monat : monat) + '.' +
        d.getFullYear() + ' ' + String(stunde < 10 ? '0' + stunde : stunde) + ':' +
        String(minute < 10 ? '0' + minute : minute) + ' Uhr';
    } catch (fehler) {
      return textVon(wert);
    }
  }

  function laeuftAlsApp() {
    var nativ = nativeBruecke();
    if (!nativ) return false;
    if (typeof nativ.umgebung === 'function') {
      try {
        var text = textVon(nativ.umgebung());
        if (text !== '') return text.indexOf('android') >= 0;
      } catch (fehler) {
        /* antwortet die Umgebung nicht, gilt das Objekt selbst als Beweis */
      }
    }
    return true;
  }

  function basis64AusText(text) {
    var felder = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var texte = textVon(text);
    var bytes = [];
    var i;
    var code;
    for (i = 0; i < texte.length; i++) {
      code = texte.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else if (code < 2048) {
        bytes.push(192 + (code >> 6));
        bytes.push(128 + (code & 63));
      } else {
        bytes.push(224 + (code >> 12));
        bytes.push(128 + ((code >> 6) & 63));
        bytes.push(128 + (code & 63));
      }
    }
    var ausgabe = '';
    var zwei;
    var drei;
    for (i = 0; i < bytes.length; i += 3) {
      zwei = (i + 1 < bytes.length) ? bytes[i + 1] : -1;
      drei = (i + 2 < bytes.length) ? bytes[i + 2] : -1;
      ausgabe += felder.charAt(bytes[i] >> 2);
      ausgabe += felder.charAt(((bytes[i] & 3) << 4) | (zwei < 0 ? 0 : ((zwei >> 4) & 15)));
      ausgabe += (zwei < 0) ? '=' : felder.charAt(((zwei & 15) << 2) | (drei < 0 ? 0 : ((drei >> 6) & 3)));
      ausgabe += (drei < 0) ? '=' : felder.charAt(drei & 63);
    }
    return ausgabe;
  }

  function dateiHerunterladen(name, base64, mimeTyp) {
    var typ = textVon(mimeTyp) === '' ? 'application/octet-stream' : textVon(mimeTyp);
    try {
      if (typeof document === 'undefined' || !document || !document.createElement || !document.body) return false;
      var anker = document.createElement('a');
      if (!anker) return false;
      anker.setAttribute('href', 'data:' + typ + ';base64,' + textVon(base64));
      anker.setAttribute('download', textVon(name));
      anker.style.display = 'none';
      document.body.appendChild(anker);
      var erfolg = false;
      if (typeof anker.click === 'function') {
        anker.click();
        erfolg = true;
      }
      if (anker.parentNode && typeof anker.parentNode.removeChild === 'function') {
        anker.parentNode.removeChild(anker);
      }
      return erfolg;
    } catch (fehler) {
      return false;
    }
  }

  function dateiAnbieten(name, base64, mimeTyp) {
    var b = (typeof window !== 'undefined' && window && window.Bruecke) ? window.Bruecke : null;
    if (b && typeof b.dateiSpeichern === 'function') {
      try {
        return b.dateiSpeichern(textVon(name), textVon(base64), textVon(mimeTyp)) === true;
      } catch (fehler) {
        return false;
      }
    }
    return dateiHerunterladen(name, base64, mimeTyp);
  }

  function empfangSenden(name, arg1, arg2) {
    var empfang = (typeof window !== 'undefined' && window && window.brueckeEmpfang) ? window.brueckeEmpfang : null;
    if (!empfang || typeof empfang[name] !== 'function') return false;
    try {
      empfang[name](arg1, arg2);
      return true;
    } catch (fehler) {
      status('Die Antwort vom Gerät war nicht zu verarbeiten.', 'fehler');
      return false;
    }
  }

  function brueckeUmgebung() {
    if (nativeKann('umgebung')) {
      var text = textVon(nativeAufruf('umgebung'));
      if (text !== '') return text;
    }
    return nativeBruecke() ? 'android' : 'browser';
  }

  function brueckeSpracheStarten() {
    if (nativeKann('spracheStarten')) {
      bereich.spracheLaeuft = true;
      nativeAufruf('spracheStarten');
      return true;
    }
    bereich.spracheLaeuft = false;
    status('Spracherkennung ist hier nicht angeschlossen. Bitte Text selbst schreiben.', 'hinweis');
    empfangSenden('sprachErgebnis', '');
    return false;
  }

  function brueckeSpracheBeenden() {
    if (nativeKann('spracheBeenden')) {
      nativeAufruf('spracheBeenden');
      bereich.spracheLaeuft = false;
      return true;
    }
    if (bereich.spracheLaeuft) status('Aufnahme beendet.', 'ok');
    bereich.spracheLaeuft = false;
    return false;
  }

  function brueckeFingerabdruckPruefen() {
    if (nativeKann('fingerabdruckPruefen')) {
      bereich.fingerLaeuft = true;
      nativeAufruf('fingerabdruckPruefen');
      return true;
    }
    status('Fingerabdruck ist hier nicht verfügbar. Bitte PIN eingeben.', 'hinweis');
    return false;
  }

  /* Gesichtserkennung: derselbe Weg wie der Fingerabdruck, nur mit dem Gesicht. */
  function brueckeGesichtPruefen() {
    if (nativeKann('gesichtPruefen')) {
      bereich.fingerLaeuft = true;
      nativeAufruf('gesichtPruefen');
      return true;
    }
    if (nativeKann('fingerabdruckPruefen')) return brueckeFingerabdruckPruefen();
    status('Gesichtserkennung ist hier nicht verfügbar. Bitte PIN eingeben.', 'hinweis');
    return false;
  }

  /* Den fertigen Bericht dem Gerät zum Drucken oder als PDF geben. */
  function brueckeBerichtDrucken(html) {
    var inhalt = textVon(html);
    if (inhalt === '') return false;
    if (nativeKann('berichtDrucken')) {
      var ruckmeldung = nativeAufruf('berichtDrucken', inhalt);
      return (typeof ruckmeldung === 'boolean') ? ruckmeldung : true;
    }
    return berichtDruckenImBrowser(inhalt);
  }

  function brueckeDateiSpeichern(name, base64, mimeTyp) {
    var dateiName = textVon(name);
    var inhalt = textVon(base64);
    var typ = textVon(mimeTyp) === '' ? 'application/octet-stream' : textVon(mimeTyp);
    var erfolg;
    if (dateiName === '' || inhalt === '') return false;
    if (nativeKann('dateiSpeichern')) {
      var ruckmeldung = nativeAufruf('dateiSpeichern', dateiName, inhalt, typ);
      erfolg = (typeof ruckmeldung === 'boolean') ? (ruckmeldung === true) : true;
    } else {
      erfolg = dateiHerunterladen(dateiName, inhalt, typ);
    }
    empfangSenden('dateiErgebnis', dateiName, erfolg);
    return erfolg;
  }

  function brueckeTeilen(titel, text, dateipfad) {
    if (nativeKann('teilen')) {
      nativeAufruf('teilen', textVon(titel), textVon(text), textVon(dateipfad));
      return true;
    }
    status('Teilen ist hier nicht angeschlossen. Bitte den Export benutzen.', 'hinweis');
    return false;
  }

  function brueckeErinnerungSetzen(id, zeitString, text, an) {
    if (nativeKann('erinnerungSetzen')) {
      nativeAufruf('erinnerungSetzen', textVon(id), textVon(zeitString), textVon(text), an === true);
      return true;
    }
    if (!erinnerungsHinweisGegeben) {
      erinnerungsHinweisGegeben = true;
      status('Erinnerungen gibt es nur in der App auf dem Gerät. Im Browser entfallen sie.', 'hinweis');
    }
    return false;
  }

  function brueckeAudioStarten() {
    if (nativeKann('audioStarten')) {
      bereich.memoLaeuft = true;
      nativeAufruf('audioStarten');
      return true;
    }
    status('Sprachaufnahme ist hier nicht angeschlossen. Texteingabe geht weiter.', 'hinweis');
    return false;
  }

  function brueckeAudioStoppen() {
    if (nativeKann('audioStoppen')) {
      nativeAufruf('audioStoppen');
      return true;
    }
    if (bereich.memoLaeuft) status('Aufnahme beendet. Texteingabe geht wie gehabt.', 'hinweis');
    bereich.memoLaeuft = false;
    return false;
  }

  /* ---------------- Antworten vom Geraet annehmen ---------------- */

  function empfangSprachErgebnis(text) {
    bereich.spracheLaeuft = false;
    var inhalt = textVon(text).replace(/^\s+|\s+$/g, '');
    if (inhalt === '') {
      status('Es wurde kein Text erkannt. Bitte selbst schreiben.', 'hinweis');
      return false;
    }
    return diktatTextVerarbeiten(inhalt);
  }

  function empfangFingerabdruckErgebnis(ok) {
    bereich.fingerLaeuft = false;
    if (ok === true) {
      if (sperreOffen()) {
        bereich.pinVersuche = 0;
        pinVersuchVerarbeiten(true, null);
      } else {
        status('Fingerabdruck angenommen.', 'ok');
      }
      return true;
    }
    if (sperreOffen()) {
      bereich.pinVersuche = (zahlVon(bereich.pinVersuche) === null ? 0 : zahlVon(bereich.pinVersuche)) + 1;
      sperreHinweisSetzen('Fingerabdruck hat nicht gepasst. Bitte PIN eingeben.');
    } else {
      status('Fingerabdruck hat nicht geklappt. Bitte PIN benutzen.', 'hinweis');
    }
    return false;
  }

  function empfangDateiErgebnis(name, ok) {
    if (ok === true) status('Datei gespeichert: ' + textVon(name), 'ok');
    else status('Datei konnte nicht gespeichert werden: ' + textVon(name), 'fehler');
    return ok === true;
  }

  function empfangAudioErgebnis(base64, dauerSekunden) {
    bereich.memoLaeuft = false;
    var inhalt = textVon(base64);
    if (inhalt === '') {
      status('Memo blieb leer. Bitte erneut aufnehmen.', 'hinweis');
      return false;
    }
    var sekunden = zahlVon(dauerSekunden);
    if (sekunden === null || sekunden < 0) sekunden = 0;
    datensatzSpeichern('audio', {
      id: neueKennung('a'),
      timestamp: zeitpunktJetzt(),
      dauerSekunden: Math.round(sekunden),
      mimeTyp: 'audio/webm',
      datenBase64: inhalt,
      quelle: 'android'
    });
    status('Memo gespeichert: ' + Math.round(sekunden) + ' Sekunden.', 'ok');
    return true;
  }

  /* ---------------- Erinnerungen an die App melden ---------------- */

  function terminErinnerungsText(termin) {
    var art = textVon(termin.art);
    var namen = {
      mrt: 'MRT-Termin',
      infusion: 'Infusion',
      blutkontrolle: 'Blutentnahme',
      kortisonstoss: 'Kortison-Spritze',
      arzttermin: 'Arztbesuch',
      reha: 'Reha'
    };
    var text = namen[art] ? namen[art] : 'Termin';
    return 'Erinnerung aus dem Tagebuch: ' + text + ' am ' + textVon(termin.datum) + '.';
  }

  function erinnerungenSetzen() {
    try {
      var e = einstellungenLesen();
      var zeit = textVon(e.erinnerungZeit);
      if (zeit.length !== 5 || zeit.indexOf(':') !== 2) zeit = '20:00';
      var taeglichAn = (typeof e.erinnerungAktiv === 'undefined') || wahrOderFalse(e.erinnerungAktiv);
      if (!laeuftAlsApp()) {
        if (!erinnerungsHinweisGegeben) {
          erinnerungsHinweisGegeben = true;
          status('Erinnerungen gibt es nur in der App auf dem Gerät. Im Browser entfallen sie.', 'hinweis');
        }
        return false;
      }
      var b = (typeof window !== 'undefined' && window) ? window.Bruecke : null;
      if (!b || typeof b.erinnerungSetzen !== 'function') return false;
      b.erinnerungSetzen('checkin-taeglich', zeit, 'Tagebuch: Heute bitte kurz eintragen.', taeglichAn);
      var z = zustandLesen();
      var medikamente = istListe(z.medikamente) ? z.medikamente : [];
      var termine = istListe(z.termine) ? z.termine : [];
      var mittelAn = (typeof e.erinnerungMedikamentAktiv === 'undefined') || wahrOderFalse(e.erinnerungMedikamentAktiv);
      var i;
      var objekt;
      var plan;
      for (i = 0; i < medikamente.length; i++) {
        objekt = medikamente[i];
        if (!istObjekt(objekt)) continue;
        plan = textVon(objekt.planZeit);
        if (plan.length !== 5 || plan.indexOf(':') !== 2) continue;
        if (objekt.aktiv === false) {
          b.erinnerungSetzen('medikament-' + textVon(objekt.id), plan, '', false);
          continue;
        }
        b.erinnerungSetzen('medikament-' + textVon(objekt.id), plan,
          'Tagebuch: Medikament ' + textVon(objekt.name) + ' um ' + plan + '.', mittelAn);
      }
      for (i = 0; i < termine.length; i++) {
        objekt = termine[i];
        if (!istObjekt(objekt)) continue;
        if (objekt.erledigt === true) {
          b.erinnerungSetzen('termin-' + textVon(objekt.id), '09:00', '', false);
          continue;
        }
        var uhr = textVon(objekt.uhrzeit);
        if (uhr.length !== 5 || uhr.indexOf(':') !== 2) uhr = '09:00';
        b.erinnerungSetzen('termin-' + textVon(objekt.id), uhr, terminErinnerungsText(objekt), true);
      }
      return true;
    } catch (fehler) {
      /* Erinnerungen sind ein Extra: nichts darf werfen */
      return false;
    }
  }

  /* ---------------- Sicherung: Export und Import ---------------- */

  function dateinameFuerBackup() {
    return 'schubwaechter-backup-' + zeitStrich() + '.json';
  }

  function backupExportieren() {
    var k = kern();
    if (!k) {
      status('Export braucht den Datenteil. Der fehlt gerade.', 'fehler');
      return false;
    }
    var text = '';
    if (typeof k.backupText === 'function') {
      try { text = textVon(k.backupText()); } catch (fehler) { text = ''; }
    }
    if (text === '' && typeof k.zustand === 'function') {
      try {
        text = JSON.stringify({
          app: 'schubwaechter',
          version: 1,
          exportiertAm: zeitStrich() + 'T' + uhrStrich(),
          verschluesselt: false,
          daten: k.zustand()
        });
      } catch (fehler2) {
        text = '';
      }
    }
    if (text === '') {
      status('Es gibt keine Daten für einen Export.', 'hinweis');
      return false;
    }
    var basis64 = '';
    var bt = bericht();
    if (bt && typeof bt.basis64AusText === 'function') {
      try { basis64 = textVon(bt.basis64AusText(text)); } catch (fehler3) { basis64 = ''; }
    }
    if (basis64 === '') basis64 = basis64AusText(text);
    var name = dateinameFuerBackup();
    var erfolg = dateiAnbieten(name, basis64, 'application/json');
    if (erfolg) {
      einstellungenLesen().backupTs = zeitpunktJetzt();
      gespeichertWerden('sofort');
      status('Export geschrieben: ' + name, 'ok');
    } else {
      status('Die Datei konnte nicht zum Speichern angeboten werden.', 'fehler');
    }
    return erfolg;
  }

  function backupUebergeben(basis64) {
    var inhalt = textVon(basis64);
    if (inhalt === '') {
      status('Der Bericht hat keine Datei mitgegeben.', 'fehler');
      return false;
    }
    return dateiAnbieten(dateinameFuerBackup(), inhalt, 'application/json');
  }

  function csvExportieren() {
    var bt = bericht();
    if (!bt) {
      status('Der Berichtsteil fehlt hier.', 'hinweis');
      return false;
    }
    var erfolg = false;
    if (typeof bt.csvGesamtExportieren === 'function') {
      try { erfolg = bt.csvGesamtExportieren() === true; } catch (fehler) { erfolg = false; }
    }
    if (!erfolg && typeof bt.csvBereichExportieren === 'function') {
      try { erfolg = bt.csvBereichExportieren('checkins') === true; } catch (fehler2) { erfolg = false; }
    }
    if (!erfolg) status('Export hat nicht geklappt. Bitte im Bericht neu versuchen.', 'fehler');
    return erfolg;
  }

  function importErgebnisMelden(ergebnis) {
    if (istObjekt(ergebnis) && ergebnis.ok === true) {
      var uebernommen = zahlVon(ergebnis.uebernommen);
      var uebersprungen = zahlVon(ergebnis.uebersprungen);
      zustandLesen();
      try {
        ampelAktualisieren();
        erinnerungenSetzen();
        bildschirmAuffrischen(bereich.bildschirm);
      } catch (fehler) {
        /* Bildschirme fuellen sich beim naechsten Wechsel */
      }
      status((uebernommen === null ? 0 : uebernommen) + ' Einträge übernommen, ' +
        (uebersprungen === null ? 0 : uebersprungen) + ' ausgelassen.', 'ok');
      return true;
    }
    var grund = (istObjekt(ergebnis) && textVon(ergebnis.grund) !== '') ? textVon(ergebnis.grund) : 'Datei ging nicht zu lesen. Bitte andere wählen.';
    status(grund + ' Ihre bisherigen Daten blieben unverändert.', 'fehler');
    return false;
  }

  function importTextAnwenden(text) {
    bereich.importLaeuft = false;
    var objekt = null;
    try { objekt = JSON.parse(textVon(text)); } catch (fehler) { objekt = null; }
    if (!istObjekt(objekt)) {
      status('Datei ging nicht zu lesen. Bitte andere wählen.', 'fehler');
      return false;
    }
    if (textVon(objekt.app).toLowerCase() !== 'schubwaechter' || zahlVon(objekt.version) !== 1) {
      status('Diese Datei passt nicht zur MS-Notizhilfe.', 'fehler');
      return false;
    }
    var daten = istObjekt(objekt.daten) ? objekt.daten : null;
    var k = kern();
    if (k && typeof k.backupEinlesen === 'function') {
      var versprechen = null;
      try { versprechen = k.backupEinlesen(textVon(text)); } catch (fehler2) { versprechen = null; }
      if (versprechen && typeof versprechen.then === 'function') {
        versprechen.then(function (ergebnis) { importErgebnisMelden(ergebnis); },
          function () { status('Datei ging nicht zu lesen. Bitte andere wählen.', 'fehler'); });
        return true;
      }
      importErgebnisMelden(versprechen);
      return true;
    }
    if (daten === null) {
      status('Diese Datei passt nicht zur MS-Notizhilfe.', 'fehler');
      return false;
    }
    speichern(daten, 'import');
    try {
      ampelAktualisieren();
      erinnerungenSetzen();
      bildschirmAuffrischen(bereich.bildschirm);
    } catch (fehler3) {
      /* Bildschirme fuellen sich spaeter */
    }
    status('Daten wurden übernommen.', 'ok');
    return true;
  }

  function backupImportieren(datei) {
    if (bereich.importLaeuft) return false;
    if (!datei) {
      status('Bitte zuerst eine Datei aussuchen.', 'hinweis');
      return false;
    }
    if (typeof FileReader === 'undefined') {
      status('Dieser Browser kann keine Dateien lesen.', 'fehler');
      return false;
    }
    bereich.importLaeuft = true;
    var leser = new FileReader();
    leser.onload = function () { importTextAnwenden(textVon(leser.result)); };
    leser.onerror = function () {
      bereich.importLaeuft = false;
      status('Datei ging nicht zu lesen. Bitte andere wählen.', 'fehler');
    };
    try {
      leser.readAsText(datei);
    } catch (fehler) {
      bereich.importLaeuft = false;
      status('Datei ging nicht zu lesen. Bitte andere wählen.', 'fehler');
    }
    return true;
  }

  /* ---------------- Sperrbildschirm ---------------- */

  function sperreOffen() {
    var sperre = element('sperre');
    return !!(sperre && textVon(sperre.className).indexOf('verborgen') < 0);
  }

  function sperreHinweisSetzen(text) {
    var hinweis = element('sperre-hinweis');
    if (hinweis) fuellen(hinweis, [textVon(text)]);
  }

  function pinFeldWert() {
    var feld = element('pin-eingabe');
    if (!feld) return '';
    return textVon(feld.value).replace(/[^0-9]/g, '');
  }

  function pinFeldSetzen(wert) {
    var feld = element('pin-eingabe');
    if (!feld) return;
    try { feld.value = textVon(wert); } catch (fehler) { /* das Feld steht fest */ }
  }

  function pinZifferAnhaengen(ziffer) {
    if (pinSperreLaeuft()) return;
    var wert = pinFeldWert() + textVon(ziffer);
    if (wert.length > 6) wert = wert.substring(0, 6);
    pinFeldSetzen(wert);
  }

  function pinZifferLoeschen() {
    if (pinSperreLaeuft()) return;
    var wert = pinFeldWert();
    pinFeldSetzen(wert.length > 0 ? wert.substring(0, wert.length - 1) : '');
  }

  function pinTasteAnlegen(raster, beschriftung, handler) {
    var taste = knoten('button', 'pin-taste', beschriftung);
    if (!taste) return null;
    try { taste.setAttribute('type', 'button'); } catch (fehler) { /* altes Feld nimmt das nicht */ }
    horchen(taste, handler);
    if (raster) raster.appendChild(taste);
    pinKnoepfe.push(taste);
    return taste;
  }

  function pinRasterBauen() {
    if (bereich.pinRaster) return true;
    var sperre = element('sperre');
    if (!sperre) return false;
    var raster = knoten('div', 'pin-raster');
    if (!raster) return false;
    var werte = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    var i;
    var ziffer;
    for (i = 0; i < werte.length; i++) {
      ziffer = werte[i];
      pinTasteAnlegen(raster, ziffer, (function (wert) {
        return function () { pinZifferAnhaengen(wert); };
      })(ziffer));
    }
    pinTasteAnlegen(raster, 'Loschen', function () { pinZifferLoeschen(); });
    pinTasteAnlegen(raster, 'OK', function () { pinPruefen(''); });
    sperre.appendChild(raster);
    bereich.pinRaster = true;
    return true;
  }

  function pinKnoepfeSperren() {
    var i;
    for (i = 0; i < pinKnoepfe.length; i++) {
      try { pinKnoepfe[i].disabled = true; } catch (fehler) { /* taste ohne sperre */ }
    }
    try {
      var feld = element('pin-eingabe');
      if (feld) feld.disabled = true;
    } catch (fehler2) { /* feld ohne sperre */ }
    try {
      var knopf = element('pin-bestaetigen');
      if (knopf) knopf.disabled = true;
    } catch (fehler3) { /* knopf ohne sperre */ }
  }

  function pinKnoepfeFreigeben() {
    var i;
    for (i = 0; i < pinKnoepfe.length; i++) {
      try { pinKnoepfe[i].disabled = false; } catch (fehler) { /* taste bleibt an */ }
    }
    try {
      var feld = element('pin-eingabe');
      if (feld) feld.disabled = false;
    } catch (fehler2) { /* feld bleibt an */ }
    try {
      var knopf = element('pin-bestaetigen');
      if (knopf) knopf.disabled = false;
    } catch (fehler3) { /* knopf bleibt an */ }
  }

  function pinSperreLaeuft() {
    var bis = zahlVon(bereich.pinSperreBisTs);
    if (bis === null || bis <= Date.now()) {
      if (bis !== null && bis !== 0) {
        bereich.pinSperreBisTs = 0;
        pinKnoepfeFreigeben();
        sperreHinweisSetzen('Bitte PIN eingeben.');
      }
      return false;
    }
    return true;
  }

  function pinTaktGelaufen() {
    var bis = zahlVon(bereich.pinSperreBisTs);
    if (bis === null || bis <= Date.now()) {
      bereich.pinSperreBisTs = 0;
      pinKnoepfeFreigeben();
      sperreHinweisSetzen('Bitte PIN eingeben.');
      pinTaktStoppen();
      return;
    }
    var sekunden = Math.ceil((bis - Date.now()) / 1000);
    sperreHinweisSetzen('PIN passt nicht. Bitte noch ' + sekunden + ' Sekunden warten.');
  }

  function pinTaktStarten() {
    if (bereich.hinweisUhr) return;
    try { bereich.hinweisUhr = setInterval(pinTaktGelaufen, 1000); } catch (fehler) { /* Uhr laeuft hier nicht */ }
  }

  function pinTaktStoppen() {
    if (!bereich.hinweisUhr) return;
    try { clearInterval(bereich.hinweisUhr); } catch (fehler) { /* Uhr stand schon still */ }
    bereich.hinweisUhr = null;
  }

  function pinPruefenOhneKern(pin) {
    var k = kern();
    var e = einstellungenLesen();
    var hash = textVon(e.pinHash);
    if (hash === '' && textVon(e.pinCode) === '') return true;
    if (k && typeof k.pinHashBerechnen === 'function') {
      try {
        var runden = zahlVon(e.pinRunden);
        if (runden === null || runden < 1000) runden = 10000;
        return textVon(k.pinHashBerechnen(pin, textVon(e.pinSalt), runden)) === hash;
      } catch (fehler) {
        /* weiter zur naechsten Moeglichkeit */
      }
    }
    if (k && typeof k.pinPasst === 'function') {
      try { return k.pinPasst(pin) === true; } catch (fehler2) { /* gleich nach unten */ }
    }
    return textVon(e.pinCode) !== '' ? textVon(e.pinCode) === pin : false;
  }

  function pinVersuchVerarbeiten(gut, rueckgabe) {
    if (gut) {
      bereich.pinVersuche = 0;
      bereich.pinSperreBisTs = 0;
      pinZurueckGemeldet = false;
      pinTaktStoppen();
      sperreVerstecken();
      status('Wieder offen.', 'ok');
      try {
        ampelAktualisieren();
        bildschirmAuffrischen(bereich.bildschirm);
        erinnerungenSetzen();
      } catch (fehler) {
        /* Bildschirme fuellen sich spaeter */
      }
    } else {
      bereich.pinVersuche = (zahlVon(bereich.pinVersuche) === null ? 0 : zahlVon(bereich.pinVersuche)) + 1;
      pinFeldSetzen('');
      if (bereich.pinVersuche >= 5) {
        bereich.pinVersuche = 0;
        bereich.pinSperreBisTs = Date.now() + 30000;
        pinKnoepfeSperren();
        pinTaktStarten();
        sperreHinweisSetzen('PIN passt nicht. Bitte 30 Sekunden warten.');
      } else {
        sperreHinweisSetzen('Die PIN passt nicht. Versuch ' + bereich.pinVersuche + ' von 5.');
      }
    }
    if (typeof rueckgabe === 'function') {
      try { rueckgabe(gut); } catch (fehler2) { /* der Anrufer haelt das aus */ }
    }
    return gut;
  }

  function pinPruefen(eingabe, rueckgabe) {
    var pin = textVon(eingabe).replace(/[^0-9]/g, '');
    if (pin === '') pin = pinFeldWert();
    bereich.pinWartenTs = Date.now();
    if (!hatKern()) {
      status('Der Datenteil fehlt. Die PIN kann hier nicht geprüft werden.', 'fehler');
      return false;
    }
    if (pinSperreLaeuft()) {
      pinTaktStarten();
      return false;
    }
    if (pin.length < 4) {
      sperreHinweisSetzen('Die PIN hat 4 bis 6 Ziffern.');
      return false;
    }
    var k = kern();
    var versprechen = null;
    if (typeof k.entsperren === 'function') {
      try { versprechen = k.entsperren(pin); } catch (fehler) { versprechen = null; }
    }
    if (versprechen && typeof versprechen.then === 'function') {
      versprechen.then(function (gut) { pinVersuchVerarbeiten(gut === true, rueckgabe); },
        function () { pinVersuchVerarbeiten(false, rueckgabe); });
      return null;
    }
    var ok = pinPruefenOhneKern(pin);
    pinVersuchVerarbeiten(ok, rueckgabe);
    return ok;
  }

  function pinVergessenGeklickt() {
    var knopf = element('pin-vergessen');
    if (!pinZurueckGemeldet) {
      pinZurueckGemeldet = true;
      bereich.gespraeche = (zahlVon(bereich.gespraeche) === null ? 0 : zahlVon(bereich.gespraeche)) + 1;
      sperreHinweisSetzen('Ohne PIN gibt es kein Zurück. Die Daten bleiben verschlossen und sind ohne PIN nicht zu lesen. Nur das Zurücksetzen löscht alles und beginnt neu. Ein lesbares JSON-Backup kann später wieder importiert werden. Nochmal tippen zum Zurücksetzen.');
      if (knopf) knopfBeschriften(knopf, ['Zurücksetzen und alles löschen']);
      return true;
    }
    pinZurueckGemeldet = false;
    if (knopf) knopfBeschriften(knopf, ['PIN vergessen']);
    bereich.pinVersuche = 0;
    bereich.pinSperreBisTs = 0;
    pinTaktStoppen();
    allesLoeschen();
    sperreVerstecken();
    status('Alles gelöscht. Das Tagebuch beginnt leer.', 'ok');
    return true;
  }

  function sperreZeigen() {
    var sperre = element('sperre');
    if (!sperre) return false;
    pinRasterBauen();
    sperre.className = 'sperre';
    pinFeldSetzen('');
    if (pinSperreLaeuft()) {
      pinKnoepfeSperren();
      pinTaktStarten();
    } else {
      bereich.pinVersuche = 0;
      pinKnoepfeFreigeben();
      sperreHinweisSetzen('Bitte PIN eingeben.');
    }
    var e = einstellungenLesen();
    var b = (typeof window !== 'undefined' && window) ? window.Bruecke : null;
    if (wahrOderFalse(e.fingerabdruckAktiv) && nativeKann('fingerabdruckPruefen')) {
      if (b && typeof b.fingerabdruckPruefen === 'function') {
        try { b.fingerabdruckPruefen(); } catch (fehler) { /* PIN bleibt der Hauptweg */ }
      }
    } else if (wahrOderFalse(e.facescanAktiv) && nativeKann('gesichtPruefen')) {
      if (b && typeof b.gesichtPruefen === 'function') {
        try { b.gesichtPruefen(); } catch (fehlerGesicht) { /* PIN bleibt der Hauptweg */ }
      }
    }
    var feld = element('pin-eingabe');
    if (feld && typeof feld.focus === 'function') {
      try { feld.focus(); } catch (fehler2) { /* Fokus ist freiwillig */ }
    }
    return true;
  }

  function sperreVerstecken() {
    pinTaktStoppen();
    var sperre = element('sperre');
    if (sperre) sperre.className = 'sperre verborgen';
    pinFeldSetzen('');
    pinKnoepfeFreigeben();
    bereich.fingerLaeuft = false;
    return true;
  }

  /* ---------------- Einstellungen ---------------- */

  function settingsInfoAnzeigen(text) {
    var feld = element('meldung-einstellungen');
    if (feld) fuellen(feld, [textVon(text)]);
  }

  function settingsSpeichern(text) {
    gespeichertWerden('sofort');
    if (text !== '') settingsInfoAnzeigen(text);
    return true;
  }

  function settingsKarte(titel) {
    var inhalt = element('inhalt-einstellungen');
    if (!inhalt) return null;
    var karte = knoten('section', 'karte');
    if (!karte) return null;
    var ueberschrift = knoten('h3', '', titel);
    if (ueberschrift) karte.appendChild(ueberschrift);
    inhalt.appendChild(karte);
    return karte;
  }

  function settingsKnopf(karte, beschriftung, klasse, handler) {
    if (!karte) return null;
    var knopf = knoten('button', 'knopf ' + textVon(klasse), beschriftung);
    if (!knopf) return null;
    try { knopf.setAttribute('type', 'button'); } catch (fehler) { /* altes Feld nimmt das nicht */ }
    horchen(knopf, handler);
    karte.appendChild(knopf);
    return knopf;
  }

  function settingsText(karte, text, klasse) {
    if (!karte) return null;
    var feld = knoten('p', textVon(klasse), text);
    if (feld) karte.appendChild(feld);
    return feld;
  }

  function settingsFeld(karte, typ, wert, zusatz) {
    if (!karte) return null;
    var feld = knoten(typ === 'select' ? 'select' : 'input', 'feld');
    if (!feld) return null;
    if (typ !== 'select') {
      try { feld.setAttribute('type', typ); } catch (fehler) { /* Feld bleibt ein Eingabefeld */ }
    }
    try { if (wert !== null && typeof wert !== 'undefined') feld.value = String(wert); } catch (fehler2) { /* Wert steht fest */ }
    if (zusatz && typeof zusatz === 'object') {
      var namen = ['min', 'max', 'step', 'maxlength', 'placeholder'];
      var i;
      var name;
      for (i = 0; i < namen.length; i++) {
        name = namen[i];
        if (typeof zusatz[name] !== 'undefined') {
          try { feld.setAttribute(name, String(zusatz[name])); } catch (fehler3) { /* Zusatz ist freiwillig */ }
        }
      }
    }
    karte.appendChild(feld);
    return feld;
  }

  function settingsZeile(karte, beschriftung) {
    if (!karte) return null;
    var zeile = knoten('div', 'zeile');
    if (!zeile) return null;
    var text = knoten('span', '', beschriftung);
    if (text) zeile.appendChild(text);
    karte.appendChild(zeile);
    return zeile;
  }

  function schalterZeile(karte, beschriftung, an, handler) {
    var zeile = settingsZeile(karte, beschriftung);
    if (!zeile) return null;
    var schalter = knoten('button', 'chip ' + (an ? 'an' : 'aus'), an ? 'An' : 'Aus');
    if (!schalter) return null;
    try { schalter.setAttribute('type', 'button'); } catch (fehler) { /* altes Feld nimmt das nicht */ }
    horchen(schalter, function () {
      var jetzt = textVon(schalter.className).indexOf('an') >= 0 && textVon(schalter.className).indexOf('aus') < 0;
      handler(!jetzt, schalter);
    });
    zeile.appendChild(schalter);
    return schalter;
  }

  /* ---------------- Neue Bausteine fuer die drei Einstellungs-Karten -------- */

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var SVG_PFADE = {
    schloss: ['M7 11V8a5 5 0 0 1 10 0v3', 'M5.5 11h13v9.5h-13z', 'M12 14.6v2.6'],
    stift: ['M4.5 19.5h4L20 8a2.1 2.1 0 0 0-3-3L5.5 16.5z', 'M14.5 6.5l3 3'],
    loeschen: ['M4.5 7.5h15', 'M9.5 7.5V5h5v2.5', 'M6.5 7.5l1 13h9l1-13'],
    github: ['M12 2.2a9.8 9.8 0 0 0-3.1 19.1c.5.09.68-.22.68-.48v-1.7c-2.7.6-3.27-1.3-3.27-1.3-.44-1.13-1.08-1.43-1.08-1.43-.88-.6.07-.59.07-.59.98.07 1.49 1 1.49 1 .87 1.49 2.29 1.06 2.85.81.09-.63.34-1.06.61-1.3-2.16-.25-4.43-1.08-4.43-4.82 0-1.07.38-1.94 1-1.94-.1-.24-.43-1.2.09-2.06 0 0 .8-.26 2.62.98a9.3 9.3 0 0 1 4.78 0c1.82-1.24 2.62-.98 2.62-.98.52.86.19 1.82.09 2.06.62.64 1 1.4 1 2.4 0 3.36-2.28 4.09-4.45 4.3.35.3.66.89.66 1.8v2.24c0 .27.18.58.69.48A9.8 9.8 0 0 0 12 2.2z']
  };

  function svgZeichen(name) {
    var pfade = SVG_PFADE[textVon(name)];
    if (!pfade) return null;
    try {
      if (typeof document === 'undefined' || !document || !document.createElementNS) return null;
      var kachel = document.createElementNS(SVG_NS, 'svg');
      if (!kachel) return null;
      kachel.setAttribute('viewBox', '0 0 24 24');
      kachel.setAttribute('fill', 'none');
      kachel.setAttribute('stroke', 'currentColor');
      kachel.setAttribute('stroke-width', '1.7');
      kachel.setAttribute('stroke-linecap', 'round');
      kachel.setAttribute('stroke-linejoin', 'round');
      kachel.setAttribute('aria-hidden', 'true');
      var i;
      for (i = 0; i < pfade.length; i++) {
        var linie = document.createElementNS(SVG_NS, 'path');
        if (!linie) continue;
        linie.setAttribute('d', pfade[i]);
        kachel.appendChild(linie);
      }
      return kachel;
    } catch (fehler) {
      return null;
    }
  }

  /* Zeile mit runder Glasschalter: weisser Knopf, Bahn im Verlauf Cyan -> Violett. */
  function schalterKapsel(karte, beschriftung, an, handler) {
    if (!karte) return null;
    var zeile = knoten('div', 'einstell-zeile');
    if (!zeile) return null;
    var text = knoten('span', 'einstell-text', beschriftung);
    if (text) zeile.appendChild(text);
    var kapsel = knoten('button', 'schalter-kapsel' + (an ? ' an' : ''));
    if (!kapsel) return zeile;
    try {
      kapsel.setAttribute('type', 'button');
      kapsel.setAttribute('aria-label', textVon(beschriftung));
      kapsel.setAttribute('aria-pressed', an ? 'true' : 'false');
    } catch (fehler) { /* altes Feld nimmt das nicht */ }
    horchen(kapsel, function () {
      var aktuell = textVon(kapsel.className).indexOf(' an') >= 0;
      var neu = !aktuell;
      try {
        kapsel.className = 'schalter-kapsel' + (neu ? ' an' : '');
        kapsel.setAttribute('aria-pressed', neu ? 'true' : 'false');
      } catch (fehler2) { /* Optik bleibt stehen */ }
      handler(neu);
    });
    zeile.appendChild(kapsel);
    karte.appendChild(zeile);
    return kapsel;
  }

  /* Chip-Reihe: mehrere gleichartige Optionen, eine davon ist aktiv. */
  function wahlChips(karte, beschriftung, optionen, aktuell, handler) {
    if (!karte) return null;
    var zwischen = knoten('p', 'kleiner-text', beschriftung);
    if (zwischen) {
      zwischen.setAttribute('style', 'margin:0.55rem 0 0.2rem;');
      karte.appendChild(zwischen);
    }
    var reihe = knoten('div', 'chip-reihe');
    if (!reihe) return null;
    karte.appendChild(reihe);
    var knoepfe = [];
    var i;
    var setzen = function (wert) {
      var j;
      for (j = 0; j < knoepfe.length; j++) {
        try {
          knoepfe[j].className = 'wahl-chip' + (textVon(knoepfe[j].getAttribute('data-wert')) === textVon(wert) ? ' an' : '');
        } catch (fehlerK) { /* Optik bleibt stehen */ }
      }
    };
    for (i = 0; i < optionen.length; i++) {
      var knopf = knoten('button', 'wahl-chip' + (textVon(optionen[i][0]) === textVon(aktuell) ? ' an' : ''), textVon(optionen[i][1]));
      if (!knopf) continue;
      try {
        knopf.setAttribute('type', 'button');
        knopf.setAttribute('data-wert', textVon(optionen[i][0]));
      } catch (fehler) { /* altes Feld nimmt das nicht */ }
      (function (wert) {
        horchen(knopf, function () {
          setzen(wert);
          handler(wert);
        });
      }(textVon(optionen[i][0])));
      reihe.appendChild(knopf);
      knoepfe.push(knopf);
    }
    return { reihe: reihe, setzen: setzen };
  }

  /* Tippbare Zeile mit Symbol links und Pfeil rechts. */
  function aktionsZeile(karte, symbol, beschriftung, handler) {
    if (!karte) return null;
    var zeile = knoten('button', 'aktions-zeile');
    if (!zeile) return null;
    try { zeile.setAttribute('type', 'button'); } catch (fehler) { /* altes Feld nimmt das nicht */ }
    var bild = svgZeichen(symbol);
    if (bild) zeile.appendChild(bild);
    var text = knoten('span', 'aktions-text', beschriftung);
    if (text) zeile.appendChild(text);
    var pfeil = knoten('span', 'aktions-pfeil', '\u203A');
    if (pfeil) zeile.appendChild(pfeil);
    horchen(zeile, handler);
    karte.appendChild(zeile);
    return zeile;
  }

  /* Ruhiger Hinweis mit Schloss-Symbol statt einer eingeblendeten Bannerleiste. */
  function sicherungsHinweis(karte, text) {
    if (!karte) return null;
    var zeile = knoten('div', 'sicherungs-hinweis');
    if (!zeile) return null;
    var bild = svgZeichen('schloss');
    if (bild) zeile.appendChild(bild);
    var feld = knoten('span', '', text);
    if (feld) zeile.appendChild(feld);
    karte.appendChild(zeile);
    return zeile;
  }

  /* Reihe mit mehreren gleich breiten Buttons nebeneinander. */
  function aktionReihe(karte) {
    if (!karte) return null;
    var reihe = knoten('div', 'aktion-reihe');
    if (!reihe) return null;
    karte.appendChild(reihe);
    return reihe;
  }

  function knopfIn(behalter, beschriftung, klasse, handler) {
    if (!behalter) return null;
    var knopf = knoten('button', 'knopf ' + textVon(klasse), beschriftung);
    if (!knopf) return null;
    try { knopf.setAttribute('type', 'button'); } catch (fehler) { /* altes Feld nimmt das nicht */ }
    horchen(knopf, handler);
    behalter.appendChild(knopf);
    return knopf;
  }

  /* Aufklappbarer Bereich fuer alles, was nicht in die drei Karten gehoert. */
  function mehrBereich() {
    var inhalt = element('inhalt-einstellungen');
    if (!inhalt) return null;
    var rahmen = knoten('details', 'mehr-bereich');
    if (!rahmen) return null;
    var titel = knoten('summary', '', 'Weitere Einstellungen und Informationen');
    if (titel) rahmen.appendChild(titel);
    var teil = knoten('div', 'mehr-inhalt');
    if (!teil) return rahmen;
    rahmen.appendChild(teil);
    inhalt.appendChild(rahmen);
    return teil;
  }

  /* Abschnitt innerhalb des aufklappbaren Bereichs: Ueberschrift plus Bereich als Sammelbehaelter. */
  function infoAbschnitt(behälter, titel) {
    if (!behälter) return null;
    var rahmen = knoten('div', 'info-bereich');
    if (!rahmen) return null;
    var titelFeld = knoten('h3', '', titel);
    if (titelFeld) rahmen.appendChild(titelFeld);
    behälter.appendChild(rahmen);
    return rahmen;
  }

  function settingsUeberschrift(karte, text) {
    if (!karte) return null;
    var feld = knoten('h4', '', text);
    if (feld) karte.appendChild(feld);
    return feld;
  }

  function dunkelAnwenden(an) {
    try {
      if (typeof document === 'undefined' || !document || !document.body) return false;
      document.body.className = an ? 'dunkel' : 'hell';
      /* Der Dunkel-Schalter ist eine Kurzfassung der Stile: aus = Tag,
         an = der zuletzt gewählte dunkle Stil (Standard: Wald). */
      stilAnwenden(an ? letzterDunklerStil() : 'tag');
      return true;
    } catch (fehler) {
      return false;
    }
  }

  /* ---------------- Farbstile: Nacht, Wald, Abend, Tag ---------------- */

  var STIL_REIHE = ['nacht', 'oled', 'wald', 'abend', 'tag'];
  var STIL_TEXT = {
    nacht: 'Stil: Nacht',
    oled: 'Stil: OLED-Schwarz',
    wald: 'Stil: Wald',
    abend: 'Stil: Abend',
    tag: 'Stil: Tag'
  };
  /* Eigene Grundstile: OLED baut auf dem Nacht-Stil auf, Kontrast ist der helle Tag-Stil. */
  var STIL_GRUND = { nacht: 'nacht', oled: 'nacht', wald: 'wald', abend: 'abend', tag: 'tag' };
  var KNOPF_STIL_REIHE = ['glas', 'pill', 'dezent'];
  var KNOPF_STIL_TEXT = { glas: 'Glas-Kacheln', pill: 'Abgerundet / Pill', dezent: 'Dezent' };
  var STIL_SPEICHER = 'schubwaechter_theme';

  function stilText(zeiger) {
    var t = textVon(STIL_TEXT[textVon(zeiger)]);
    return t === '' ? 'Stil: Nacht' : t;
  }

  function stilLesen() {
    var wert = '';
    /* Erste Wahl: der vorgeschriebene localStorage-Schluessel. */
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        wert = textVon(localStorage.getItem(STIL_SPEICHER));
      }
    } catch (fehler) { wert = ''; }
    if (STIL_REIHE.indexOf(wert) >= 0) return wert;
    /* Zweite Wahl: der Wert aus den Einstellungen (Backup auf dem Geraet). */
    try {
      var e = einstellungenLesen();
      var ausE = textVon(e.thema);
      if (STIL_REIHE.indexOf(ausE) >= 0) return ausE;
      if (wahrOderFalse(e.dunkelModus) === false) return 'tag';
    } catch (fehler2) { /* Standard bleibt oben */ }
    return 'nacht';
  }

  function stilMerken(zeiger) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(STIL_SPEICHER, textVon(zeiger));
      }
    } catch (fehler) { /* Speicher voll oder blockiert: Stil bleibt trotzdem an */ }
    try {
      var e = einstellungenLesen();
      e.thema = textVon(zeiger);
      e.dunkelModus = textVon(zeiger) !== 'tag';
      gespeichertWerden('sofort');
    } catch (fehler2) { /* die Kopie in den Einstellungen ist freiwillig */ }
    return true;
  }

  function letzterDunklerStil() {
    var wert = stilLesen();
    if (wert !== 'tag' && STIL_REIHE.indexOf(wert) >= 0) return wert;
    try {
      var dunkel = textVon(bereich.lastDunklerStil);
      if (STIL_REIHE.indexOf(dunkel) >= 0 && dunkel !== 'tag') return dunkel;
    } catch (fehler) { /* Standard */ }
    return 'nacht';
  }

  function knopfStilLesen() {
    try {
      var wert = textVon(einstellungenLesen().knopfStil);
      if (KNOPF_STIL_REIHE.indexOf(wert) >= 0) return wert;
    } catch (fehler) { /* Standard */ }
    return 'glas';
  }

  /* Die Klassen am Körper tragen Grundstil, OLED und die Button-Form. */
  function korperKlassen(dunkel, zeiger) {
    var listen = [dunkel ? 'dunkel' : 'hell'];
    if (textVon(zeiger) === 'oled') listen.push('oled');
    var stil = knopfStilLesen();
    if (stil !== 'glas') listen.push('knopf-' + stil);
    return listen.join(' ');
  }

  function knopfStilAnwenden(stil) {
    var ziel = textVon(stil);
    if (KNOPF_STIL_REIHE.indexOf(ziel) < 0) ziel = 'glas';
    try {
      var e = einstellungenLesen();
      e.knopfStil = ziel;
      gespeichertWerden('sofort');
    } catch (fehler) { /* Stil bleibt trotzdem gesetzt */ }
    try {
      if (typeof document !== 'undefined' && document && document.body) {
        var klassen = document.body.className.split(' ');
        var gehalten = [];
        var i;
        for (i = 0; i < klassen.length; i++) {
          if (klassen[i] === '' || klassen[i].indexOf('knopf-') === 0) continue;
          gehalten.push(klassen[i]);
        }
        if (ziel !== 'glas') gehalten.push('knopf-' + ziel);
        document.body.className = gehalten.join(' ');
      }
    } catch (fehler2) { /* CSS bleibt auf den Grundformen */ }
    return ziel;
  }

  function stilAnwenden(zeiger) {
    var ziel = textVon(zeiger);
    if (STIL_REIHE.indexOf(ziel) < 0) ziel = 'nacht';
    var grund = textVon(STIL_GRUND[ziel]);
    if (STIL_REIHE.indexOf(grund) < 0) grund = ziel;
    try {
      if (typeof document !== 'undefined' && document && document.documentElement) {
        document.documentElement.setAttribute('data-theme', grund);
      }
    } catch (fehler) { /* CSS bleibt auf den Grundfarben */ }
    if (ziel !== 'tag') {
      try {
        if (typeof document !== 'undefined' && document && document.body) {
          document.body.className = korperKlassen(true, ziel);
        }
      } catch (fehler2) { /* Klasse ist nur die Sicherheitsdecke */ }
      bereich.lastDunklerStil = ziel;
    } else {
      try {
        if (typeof document !== 'undefined' && document && document.body) {
          document.body.className = korperKlassen(false, ziel);
        }
      } catch (fehler3) { /* Klasse ist nur die Sicherheitsdecke */ }
    }
    var knopf = element('knopf-stil');
    if (knopf) {
      /* Der Knopf traegt ein Icon; der Text steht im inneren Beschriftungs-Feld. */
      var schriftFeld = null;
      try {
        if (knopf.querySelector) schriftFeld = knopf.querySelector('span');
      } catch (fehler3b) { schriftFeld = null; }
      try {
        if (schriftFeld) schriftFeld.textContent = stilText(ziel);
        else knopf.textContent = stilText(ziel);
      } catch (fehler4) { /* Beschriftung bleibt stehen */ }
      try { knopf.setAttribute('aria-label', 'Farbstil wechseln, aktuell ' + stilText(ziel)); } catch (fehler5) { /* zusaetzliche Beschriftung ist freiwillig */ }
    }
    return ziel;
  }

  function stilWechseln() {
    var aktuell = stilLesen();
    var pos = STIL_REIHE.indexOf(aktuell);
    if (pos < 0) pos = 0;
    var ziel = STIL_REIHE[(pos + 1) % STIL_REIHE.length];
    stilAnwenden(ziel);
    stilMerken(ziel);
    var e = null;
    try { e = einstellungenLesen(); } catch (fehler) { e = null; }
    status('Der Stil ist gewechselt: ' + stilText(ziel).replace('Stil: ', '') + '.', 'ok');
    return ziel;
  }

  function schriftAnwenden(stufe) {
    var stufeText = textVon(stufe);
    if (stufeText !== 'gross' && stufeText !== 'riesig' && stufeText !== 'kompakt') stufeText = 'normal';
    var a = ansicht();
    if (a && typeof a.schriftStufeSetzen === 'function') {
      try { if (a.schriftStufeSetzen(stufeText) === true) return true; } catch (fehler) { /* klassischer Weg */ }
    }
    try {
      if (typeof document === 'undefined' || !document || !document.documentElement) return false;
      document.documentElement.className = 'schrift-' + stufeText;
      return true;
    } catch (fehler2) {
      return false;
    }
  }

  function pinWuenschen(karte, aktion) {
    var altFeld = settingsFeld(karte, 'password', '', { maxlength: 6, placeholder: 'alte PIN' });
    var neuFeld = settingsFeld(karte, 'password', '', { maxlength: 6, placeholder: 'neue PIN (4-6 Ziffern)' });
    settingsKnopf(karte, aktion === 'aendern' ? 'PIN ändern' : 'PIN setzen', 'primaer', function () {
      var alt = altFeld ? textVon(altFeld.value).replace(/[^0-9]/g, '') : '';
      var neu = neuFeld ? textVon(neuFeld.value).replace(/[^0-9]/g, '') : '';
      var k = kern();
      if (!hatKern() || !k) {
        settingsInfoAnzeigen('Der Datenteil fehlt. Die PIN kann hier nicht gesetzt werden.', 'fehler');
        return;
      }
      var versprechen = null;
      var grundtext = '';
      try {
        if (aktion === 'aendern' && typeof k.pinAendern === 'function') versprechen = k.pinAendern(alt, neu);
        else if (typeof k.pinSetzen === 'function') versprechen = k.pinSetzen(neu);
      } catch (fehler) {
        grundtext = textVon(fehler && fehler.message) !== '' ? textVon(fehler.message) : 'Die PIN-Änderung hat nicht geklappt.';
      }
      if (grundtext !== '') {
        settingsInfoAnzeigen(grundtext);
        return;
      }
      if (versprechen && typeof versprechen.then === 'function') {
        settingsInfoAnzeigen('Die PIN wird geprüft.');
        versprechen.then(function (gut) {
          if (gut === false) settingsInfoAnzeigen('Die PIN-Änderung hat nicht geklappt. Prüfe die alte PIN.');
          else {
            if (altFeld) { try { altFeld.value = ''; } catch (fehlerF) { /* Feld bleibt voll */ } }
            if (neuFeld) { try { neuFeld.value = ''; } catch (fehlerG) { /* Feld bleibt voll */ } }
            settingsInfoAnzeigen('Die PIN ist gespeichert. Vergiss sie nicht: ohne PIN sind die Daten nicht zu lesen.');
          }
        }, function (fehler2) {
          settingsInfoAnzeigen(textVon(fehler2 && fehler2.message) !== '' ? textVon(fehler2.message) : 'Die PIN-Änderung hat nicht geklappt.');
        });
        return;
      }
      settingsInfoAnzeigen('Der Datenteil kann die PIN hier nicht setzen.');
    });
  }

  function pinEntfernenWuenschen(karte) {
    var altFeld = settingsFeld(karte, 'password', '', { maxlength: 6, placeholder: 'aktuelle PIN' });
    settingsKnopf(karte, 'PIN entfernen', 'zweit', function () {
      var alt = altFeld ? textVon(altFeld.value).replace(/[^0-9]/g, '') : '';
      var k = kern();
      if (!hatKern() || !k || typeof k.pinEntfernen !== 'function') {
        settingsInfoAnzeigen('Der Datenteil kann die PIN hier nicht entfernen.');
        return;
      }
      var versprechen = null;
      try { versprechen = k.pinEntfernen(alt); } catch (fehler) { versprechen = null; }
      if (versprechen && typeof versprechen.then === 'function') {
        settingsInfoAnzeigen('Die PIN wird entfernt.');
        versprechen.then(function (gut) {
          settingsInfoAnzeigen(gut === true ? 'Die PIN ist entfernt. Die App startet ohne Abfrage.' : 'Die PIN passt nicht und wurde nicht entfernt.');
        }, function () {
          settingsInfoAnzeigen('Die PIN passt nicht und wurde nicht entfernt.');
        });
        return;
      }
      settingsInfoAnzeigen('Die PIN passt nicht und wurde nicht entfernt.');
    });
  }

  function verschluesselungUmschalten(karte, an) {
    var pinFeld = settingsFeld(karte, 'password', '', { maxlength: 6, placeholder: 'PIN für die Verschlüsselung' });
    settingsKnopf(karte, an ? 'Verschlüsselung einschalten' : 'Verschlüsselung ausschalten', 'zweit', function () {
      var pin = pinFeld ? textVon(pinFeld.value).replace(/[^0-9]/g, '') : '';
      var k = kern();
      if (!hatKern() || !k) {
        settingsInfoAnzeigen('Der Datenteil fehlt. Verschlüsselung geht hier nicht.');
        return;
      }
      var versprechen = null;
      try {
        versprechen = an ? k.verschluesselungAn(pin) : k.verschluesselungAus(pin);
      } catch (fehler) {
        settingsInfoAnzeigen(textVon(fehler && fehler.message) !== '' ? textVon(fehler.message) : 'Die Verschlüsselung hat nicht geklappt.');
        return;
      }
      if (versprechen && typeof versprechen.then === 'function') {
        settingsInfoAnzeigen('Die Verschlüsselung wird umgestellt.');
        versprechen.then(function (gut) {
          settingsInfoAnzeigen(gut === false ? 'Das hat nicht geklappt. Prüfe die PIN.' : (an ? 'Die Daten sind jetzt verschlüsselt. Ohne PIN ist alles zu.' : 'Die Verschlüsselung ist aus. Die Daten sind im Speicher wieder lesbar.'));
          gespeichertWerden('sofort');
          einstellungenAufbauen();
        }, function (fehler2) {
          settingsInfoAnzeigen(textVon(fehler2 && fehler2.message) !== '' ? textVon(fehler2.message) : 'Das hat nicht geklappt. Prüfe die PIN.');
        });
        return;
      }
      settingsInfoAnzeigen('Der Datenteil kann die Verschlüsselung hier nicht umstellen.');
    });
  }

  /* ---------------- Beschriftungen, Schalter-Paare und der Druckbericht ---- */

  var gesichtSchalter = null;
  var fingerSchalter = null;
  var datumFelder = {};

  var AUTO_SPERRE_TEXT = { sofort: 'Sofort', minute: '1 Min.', manuell: 'Manuell' };
  var SCHRIFT_STUFEN_TEXT = { kompakt: 'Kompakt', normal: 'Normal', gross: 'Groß', riesig: 'Riesig' };
  var BERICHT_ZEITRAUM_TEXT = {
    '7': 'Letzte 7 Tage', '30': 'Letzte 30 Tage', '90': 'Letzte 90 Tage',
    alle: 'Alle Daten', eigen: 'Eigener Zeitraum'
  };

  function autoSperreText(wert) {
    var t = textVon(AUTO_SPERRE_TEXT[textVon(wert)]);
    return t === '' ? '1 Min.' : t;
  }

  function schriftStufenText(stufe) {
    var t = textVon(SCHRIFT_STUFEN_TEXT[textVon(stufe)]);
    return t === '' ? 'Normal' : t;
  }

  function schriftStufeLesen() {
    try {
      var stufe = textVon(einstellungenLesen().schriftStufe);
      if (stufe === 'kompakt' || stufe === 'gross' || stufe === 'riesig') return stufe;
    } catch (fehler) { /* Standard */ }
    return 'normal';
  }

  function berichtZeitraumLesen() {
    try {
      var wert = textVon(einstellungenLesen().berichtZeitraum);
      if (wert === '7' || wert === '90' || wert === 'alle' || wert === 'eigen') return wert;
    } catch (fehler) { /* Standard */ }
    return '30';
  }

  function berichtZeitraumText(wert) {
    var t = textVon(BERICHT_ZEITRAUM_TEXT[textVon(wert)]);
    return t === '' ? 'Letzte 30 Tage' : t;
  }

  function berichtZeitraumSetzen(wert) {
    var ziel = textVon(wert);
    try {
      var e = einstellungenLesen();
      e.berichtZeitraum = ziel;
      gespeichertWerden('sofort');
    } catch (fehler) { /* Auswahl bleibt ohne Folge */ }
    return ziel;
  }

  /* Zeitgrenzen des Berichts: von ist null, wenn der Bericht alles umfassen soll. */
  function berichtZeitraumGrenzen() {
    var e = einstellungenLesen();
    var modus = berichtZeitraumLesen();
    var jetzt = new Date();
    var bisTs = jetzt.getTime();
    var vonTs = null;
    var von = textVon(e.berichtVon);
    var bis = textVon(e.berichtBis);
    if (modus === 'alle') return { von: null, bis: bisTs };
    if (modus === 'eigen' && (von !== '' || bis !== '')) {
      if (von !== '') vonTs = dateiTagAnfang(von);
      if (bis !== '') {
        var ende = dateiTagAnfang(bis);
        if (ende !== null) bisTs = ende + 86399999;
      }
      return { von: vonTs, bis: bisTs };
    }
    var tage = 30;
    if (modus === '7') tage = 7;
    else if (modus === '90') tage = 90;
    vonTs = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - tage + 1, 0, 0, 0, 0).getTime();
    return { von: vonTs, bis: bisTs };
  }

  /* Der Anfang eines Tages aus einem JJJJ-MM-TT-Text, null wenn nichts taugt. */
  function dateiTagAnfang(text) {
    var wert = textVon(text);
    var treffer = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wert);
    if (!treffer) return null;
    var probe = new Date(parseInt(treffer[1], 10), parseInt(treffer[2], 10) - 1, parseInt(treffer[3], 10), 0, 0, 0, 0);
    if (isNaN(probe.getTime())) return null;
    return probe.getTime();
  }

  function datumLesbar(ts) {
    var zeit = zahlVon(ts);
    if (zeit === null) return '';
    var d = new Date(zeit);
    if (isNaN(d.getTime())) return '';
    var monat = d.getMonth() + 1;
    var tag = d.getDate();
    return (tag < 10 ? '0' : '') + tag + '.' + (monat < 10 ? '0' : '') + monat + '.' + d.getFullYear();
  }

  function uhrzeitLesbar(ts) {
    var zeit = zahlVon(ts);
    if (zeit === null) return '';
    var d = new Date(zeit);
    if (isNaN(d.getTime())) return '';
    var minuten = d.getMinutes();
    return d.getHours() + ':' + (minuten < 10 ? '0' : '') + minuten;
  }

  function htmlSichern(text) {
    var wert = textVon(text);
    wert = wert.replace(/&/g, '&amp;');
    wert = wert.replace(/</g, '&lt;');
    wert = wert.replace(/>/g, '&gt;');
    wert = wert.replace(/"/g, '&quot;');
    return wert;
  }

  /* Ein Eintrag liegt im Zeitraum, wenn sein Datum oder Zeitstempel dazwischen liegt. */
  function liegtImZeitraum(ts, datumText, grenzen) {
    var zeit = zahlVon(ts);
    if (zeit === null) {
      zeit = dateiTagAnfang(textVon(datumText));
      if (zeit !== null) zeit = zeit + 12 * 3600000;
    }
    if (zeit === null) return false;
    if (grenzen.von !== null && zeit < grenzen.von) return false;
    if (zeit > grenzen.bis) return false;
    return true;
  }

  function berichtAbschnitt(titel, kopf, zeilen) {
    var text = '<section class="abschnitt"><h2>' + htmlSichern(titel) + '</h2>';
    if (!zeilen || zeilen.length === 0) {
      text += '<p class="leer">Keine Einträge in diesem Zeitraum.</p>';
      text += '</section>';
      return text;
    }
    text += '<table><thead><tr>';
    var i;
    for (i = 0; i < kopf.length; i++) text += '<th>' + htmlSichern(kopf[i]) + '</th>';
    text += '</tr></thead><tbody>';
    var j;
    for (j = 0; j < zeilen.length; j++) {
      text += '<tr>';
      var k;
      for (k = 0; k < kopf.length; k++) text += '<td>' + htmlSichern(typeof zeilen[j][k] === 'undefined' ? '' : zeilen[j][k]) + '</td>';
      text += '</tr>';
    }
    text += '</tbody></table></section>';
    return text;
  }

  /* Der gedruckte Bericht: alle Bereiche, nach dem gewählten Zeitraum gefiltert. */
  function berichtHtmlBauen() {
    var z = zustandLesen();
    if (!istObjekt(z)) return '';
    var grenzen = berichtZeitraumGrenzen();
    var e = einstellungenLesen();
    var bereichText = '';
    if (grenzen.von === null) bereichText = 'Alle Daten';
    else bereichText = datumLesbar(grenzen.von) + ' – ' + datumLesbar(grenzen.bis);

    var checkins = [];
    var erschoepfung = [];
    var eintraege = istListe(z.eintraege) ? z.eintraege : [];
    var i;
    var koerper;
    var geist;
    for (i = 0; i < eintraege.length; i++) {
      if (!istObjekt(eintraege[i])) continue;
      if (!liegtImZeitraum(eintraege[i].timestamp, eintraege[i].datum, grenzen)) continue;
      koerper = zahlVon(eintraege[i].koerperErschoepfung);
      geist = zahlVon(eintraege[i].geistigeErschoepfung);
      checkins.push([
        datumLesbar(eintraege[i].timestamp || dateiTagAnfang(eintraege[i].datum)),
        uhrzeitLesbar(eintraege[i].timestamp),
        koerper === null ? '-' : koerper,
        geist === null ? '-' : geist,
        zahlVon(eintraege[i].schlafDauerStunde) === null ? '-' : zahlVon(eintraege[i].schlafDauerStunde),
        wahrOderFalse(eintraege[i].badDayModus) ? 'Bad Day' : ''
      ]);
      if (koerper !== null || geist !== null) erschoepfung.push([koerper, geist]);
    }
    var mittelKoerper = 0;
    var mittelGeist = 0;
    var zaehler = 0;
    for (i = 0; i < erschoepfung.length; i++) {
      if (erschoepfung[i][0] !== null) mittelKoerper += erschoepfung[i][0];
      if (erschoepfung[i][1] !== null) mittelGeist += erschoepfung[i][1];
      zaehler++;
    }
    if (zaehler > 0) {
      mittelKoerper = Math.round((mittelKoerper / zaehler) * 10) / 10;
      mittelGeist = Math.round((mittelGeist / zaehler) * 10) / 10;
    }

    var schuebe = [];
    var episoden = istListe(z.episoden) ? z.episoden : [];
    for (i = 0; i < episoden.length; i++) {
      if (!istObjekt(episoden[i])) continue;
      if (!liegtImZeitraum(episoden[i].startTs, '', grenzen)) continue;
      schuebe.push([
        datumLesbar(episoden[i].startTs),
        episoden[i].endeTs ? datumLesbar(episoden[i].endeTs) : 'läuft',
        textVon(episoden[i].symptomName),
        textVon(episoden[i].notiz)
      ]);
    }

    var terminZeilen = [];
    var termine = istListe(z.termine) ? z.termine : [];
    for (i = 0; i < termine.length; i++) {
      if (!istObjekt(termine[i])) continue;
      if (!liegtImZeitraum(null, termine[i].datum, grenzen)) continue;
      terminZeilen.push([
        textVon(termine[i].datum),
        textVon(termine[i].uhrzeit),
        textVon(termine[i].art),
        wahrOderFalse(termine[i].erledigt) ? 'erledigt' : 'offen',
        istObjekt(termine[i].ergebnis) ? textVon(termine[i].ergebnis.befundText) : ''
      ]);
    }

    var notizZeilen = [];
    var notizen = istListe(z.notizen) ? z.notizen : [];
    for (i = 0; i < notizen.length; i++) {
      if (!istObjekt(notizen[i])) continue;
      if (!liegtImZeitraum(notizen[i].timestamp, '', grenzen)) continue;
      notizZeilen.push([
        datumLesbar(notizen[i].timestamp) + ' ' + uhrzeitLesbar(notizen[i].timestamp),
        textVon(notizen[i].text),
        wahrOderFalse(notizen[i].fragenAnArzt) ? 'Frage an die Praxis' : ''
      ]);
    }

    var einnahmen = istListe(z.einnahmen) ? z.einnahmen : [];
    var medikamentZeilen = [];
    var medikamente = istListe(z.medikamente) ? z.medikamente : [];
    var j;
    var t;
    var treffer;
    for (i = 0; i < medikamente.length; i++) {
      if (!istObjekt(medikamente[i])) continue;
      treffer = 0;
      for (j = 0; j < einnahmen.length; j++) {
        if (!istObjekt(einnahmen[j])) continue;
        if (textVon(einnahmen[j].medikamentId) !== textVon(medikamente[i].id)) continue;
        if (!liegtImZeitraum(null, einnahmen[j].datum, grenzen)) continue;
        treffer++;
      }
      medikamentZeilen.push([
        textVon(medikamente[i].name),
        textVon(medikamente[i].wirkstoff),
        textVon(medikamente[i].art),
        treffer,
        wahrOderFalse(medikamente[i].aktiv) ? 'aktiv' : 'puhend'
      ]);
    }

    var einnahmeZeilen = [];
    for (i = 0; i < einnahmen.length; i++) {
      if (!istObjekt(einnahmen[i])) continue;
      if (!liegtImZeitraum(null, einnahmen[i].datum, grenzen)) continue;
      einnahmeZeilen.push([
        textVon(einnahmen[i].datum),
        textVon(einnahmen[i].uhrzeit),
        textVon(einnahmen[i].status),
        textVon(einnahmen[i].nebenwirkung)
      ]);
    }

    var kopf = '<!doctype html><html lang="de"><head><meta charset="utf-8">' +
      '<title>MS-Notizhilfe Bericht</title><style>' +
      'html,body{background:#FFFFFF;color:#111827;font-family:sans-serif;font-size:12pt;margin:0;padding:0;}' +
      '.seite{padding:14mm 12mm;}' +
      'h1{font-size:19pt;margin:0 0 2mm;color:#111827;}' +
      '.zeitraum{font-size:13pt;font-weight:700;margin:0 0 1mm;}' +
      '.stand{font-size:10pt;color:#4B5563;margin:0 0 6mm;}' +
      'h2{font-size:13pt;margin:6mm 0 2mm;padding-bottom:1mm;border-bottom:1px solid #9CA3AF;}' +
      'table{width:100%;border-collapse:collapse;font-size:10pt;}' +
      'th,td{border:1px solid #9CA3AF;padding:1.4mm 2mm;text-align:left;vertical-align:top;word-wrap:break-word;}' +
      'th{background:#F3F4F6;}' +
      'tr{page-break-inside:avoid;}' +
      '.abschnitt{page-break-inside:auto;}' +
      '.leer{font-size:10pt;color:#4B5563;margin:0;}' +
      '.fuss{margin-top:8mm;font-size:9pt;color:#4B5563;}' +
      '@page{size:A4;margin:10mm;}' +
      '</style></head><body><div class="seite">';

    var text = kopf + '<h1>MS-Notizhilfe – Bericht</h1>' +
      '<p class="zeitraum">Berichtszeitraum: ' + htmlSichern(bereichText) + '</p>' +
      '<p class="stand">Erstellt am ' + htmlSichern(datumLesbar(Date.now())) + ' um ' + htmlSichern(uhrzeitLesbar(Date.now())) +
      ' Uhr. Gewählte Auswahl: ' + htmlSichern(berichtZeitraumText(berichtZeitraumLesen())) + '.</p>';

    if (zaehler > 0) {
      text += '<section class="abschnitt"><h2>Erschöpfung im Zeitraum</h2>' +
        '<p class="leer">Durchschnitt körperliche Erschöpfung: ' + mittelKoerper + ' von 10. ' +
        'Durchschnitt geistige Erschöpfung: ' + mittelGeist + ' von 10. ' +
        'Gezählte Check-ins: ' + checkins.length + '.</p></section>';
    }

    text += berichtAbschnitt('Check-ins', ['Datum', 'Zeit', 'Körper', 'Geist', 'Schlaf h', 'Bad Day'], checkins);
    text += berichtAbschnitt('Schübe', ['Beginn', 'Ende', 'Symptom', 'Notiz'], schuebe);
    text += berichtAbschnitt('Termine', ['Datum', 'Zeit', 'Art', 'Status', 'Ergebnis'], terminZeilen);
    text += berichtAbschnitt('Medikamente', ['Name', 'Wirkstoff', 'Art', 'Einnahmen im Zeitraum', 'Status'], medikamentZeilen);
    text += berichtAbschnitt('Einnahmen', ['Datum', 'Zeit', 'Status', 'Nebenwirkung'], einnahmeZeilen);
    text += berichtAbschnitt('Notizen', ['Zeitpunkt', 'Text', 'Hinweis'], notizZeilen);

    text += '<p class="fuss">' +
      'Vom Tagebuch erstellte Vermutung, keine ärztliche Diagnose. ' +
      'Alle Daten stammen von diesem Gerät.</p></div></body></html>';
    return text;
  }

  /* Drucken im Browser: ein verdeckter Rahmen enthält nur den Bericht. */
  function berichtDruckenImBrowser(html) {
    try {
      if (typeof document === 'undefined' || !document || !document.body) return false;
      var rahmen = document.createElement('iframe');
      rahmen.setAttribute('style', 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;');
      document.body.appendChild(rahmen);
      var doc = rahmen.contentWindow ? rahmen.contentWindow.document : null;
      if (!doc) {
        document.body.removeChild(rahmen);
        return false;
      }
      doc.open();
      doc.write(html);
      doc.close();
      var fenster = rahmen.contentWindow;
      try {
        fenster.focus();
        fenster.print();
      } catch (fehlerDruck) { /* der Drucker ist hier vielleicht nicht da */ }
      try {
        window.setTimeout(function () {
          try { if (rahmen.parentNode) rahmen.parentNode.removeChild(rahmen); } catch (fehlerRahmen) { /* Rahmen bleibt */ }
        }, 4000);
      } catch (fehlerZeit) { /* Rahmen bleibt unauffaellig stehen */ }
      return true;
    } catch (fehler) {
      return false;
    }
  }

  function berichtDruckenWuenschen() {
    var html = berichtHtmlBauen();
    if (html === '') {
      settingsInfoAnzeigen('Der Bericht konnte nicht gebaut werden.');
      return false;
    }
    if (nativeKann('berichtDrucken')) {
      var ruckmeldung = nativeAufruf('berichtDrucken', html);
      if (ruckmeldung === true) {
        settingsInfoAnzeigen('Der Druckdialog ist offen. Dort lässt sich auch als PDF speichern.');
        return true;
      }
      /* Das Gerät hat nicht geantwortet: der Weg ueber die Bildschirm-Seite uebernimmt. */
    }
    var erfolg = berichtDruckenImBrowser(html);
    settingsInfoAnzeigen(erfolg ? 'Der Druckdialog wird geöffnet.' : 'Hier kann kein Druckdialog geöffnet werden.');
    return erfolg;
  }

  function erneureFingerSchalter() {
    if (!fingerSchalter) return false;
    try {
      var an = wahrOderFalse(einstellungenLesen().fingerabdruckAktiv);
      fingerSchalter.className = 'schalter-kapsel' + (an ? ' an' : '');
      fingerSchalter.setAttribute('aria-pressed', an ? 'true' : 'false');
      return true;
    } catch (fehler) {
      return false;
    }
  }

  function erneureGesichtSchalter() {
    if (!gesichtSchalter) return false;
    try {
      var an = wahrOderFalse(einstellungenLesen().facescanAktiv);
      gesichtSchalter.className = 'schalter-kapsel' + (an ? ' an' : '');
      gesichtSchalter.setAttribute('aria-pressed', an ? 'true' : 'false');
      return true;
    } catch (fehler) {
      return false;
    }
  }

  /* Automatische Sperre: merkt den Moment des Verlassens und sperrt beim Zurückkehren. */
  function autoSperrePruefen(wegTs) {
    var e = einstellungenLesen();
    if (!wahrOderFalse((typeof e.sperreAktiv === 'undefined') ? true : e.sperreAktiv)) return false;
    if (!pinVorhanden() && !verschluesselt()) return false;
    var modus = textVon(e.autoSperre);
    if (modus === 'manuell') return false;
    var weg = zahlVon(wegTs);
    if (weg === null) return false;
    var dauer = Date.now() - weg;
    if (modus === 'minute' && dauer < 60000) return false;
    sperreZeigen();
    return true;
  }

  function autoSperreUeberwachungStarten() {
    try {
      if (typeof document === 'undefined' || !document || !document.addEventListener) return false;
      document.addEventListener('visibilitychange', function () {
        var e = einstellungenLesen();
        if (document.hidden) {
          try {
            bereich.wegTs = Date.now();
            e.zuletzteWegTs = bereich.wegTs;
            gespeichertWerden('sofort');
          } catch (fehlerSpeicher) { /* Zeitpunkt bleibt im Speicher der Seite */ }
          return;
        }
        var zeitpunkt = zahlVon(bereich.wegTs);
        if (zeitpunkt === null) zeitpunkt = zahlVon(e.zuletzteWegTs);
        autoSperrePruefen(zeitpunkt);
      });
      try {
        window.addEventListener('pagehide', function () {
          try {
            bereich.wegTs = Date.now();
            einstellungenLesen().zuletzteWegTs = bereich.wegTs;
          } catch (fehlerVerstecken) { /* Zeitpunkt bleibt ohne Folge */ }
        });
      } catch (fehlerFenster) { /* das Fenster hoert nicht auf */ }
      return true;
    } catch (fehler) {
      return false;
    }
  }

  function einstellungenAufbauen() {
    var inhalt = element('inhalt-einstellungen');
    if (!inhalt) return false;
    ruecken(inhalt);
    loeschBestaetigung = '';
    var e = einstellungenLesen();
    var k = kern();
    var a = ansicht();

    /* ---------- Karte 1: Sicherheit und App-Sperre ---------- */

    var karteSperre = settingsKarte('Sicherheit & App-Sperre');
    if (karteSperre) {
      var sperreAn = (typeof e.sperreAktiv === 'undefined') ? true : wahrOderFalse(e.sperreAktiv);
      schalterKapsel(karteSperre, 'App-Sperre aktiv', sperreAn, function (neu) {
        e.sperreAktiv = neu;
        settingsSpeichern(neu ? 'Die App wird wieder gesperrt.' : 'Die App bleibt offen, auch mit PIN.');
      });

      var fingerAn = (typeof e.fingerabdruckAktiv === 'undefined') ? false : wahrOderFalse(e.fingerabdruckAktiv);
      var fingerStatus = biometrieStatusLesen('finger');
      var fingerMoeglich = (fingerStatus === 'bereit');
      if (fingerStatus === 'unbekannt') { fingerMoeglich = nativeKann('fingerabdruckPruefen'); }
      fingerSchalter = null;
      if (fingerMoeglich) {
        fingerSchalter = schalterKapsel(karteSperre, 'Fingerabdruck verwenden', fingerAn, function (neu) {
          e.fingerabdruckAktiv = neu;
          if (neu) {
            try { e.facescanAktiv = false; } catch (fehlerFace) { /* bleibt wie es ist */ }
            erneureGesichtSchalter();
          }
          settingsSpeichern(neu ? 'Der Fingerabdruck entsperrt die App.' : 'Der Fingerabdruck ist aus.');
        });
      } else {
        try {
          settingsText(karteSperre, biometrieHinweisText('finger', fingerStatus), 'kleiner-text');
        } catch (fehlerHinweisFinger) { /* Hinweis f\u00e4llt aus */ }
      }

      var gesichtStatus = biometrieStatusLesen('gesicht');
      var gesichtMoeglich = (gesichtStatus === 'bereit');
      if (gesichtStatus === 'unbekannt') {
        gesichtMoeglich = nativeKann('gesichtPruefen') || nativeKann('fingerabdruckPruefen');
      }
      gesichtSchalter = null;
      if (gesichtMoeglich) {
        var gesichtAn = (typeof e.facescanAktiv === 'undefined') ? false : wahrOderFalse(e.facescanAktiv);
        gesichtSchalter = schalterKapsel(karteSperre, 'Facescan / Gesichtserkennung verwenden', gesichtAn, function (neu) {
          e.facescanAktiv = neu;
          if (neu) {
            try { e.fingerabdruckAktiv = false; } catch (fehlerFinger2) { /* bleibt wie es ist */ }
            erneureFingerSchalter();
          }
          settingsSpeichern(neu ? 'Das Gesicht entsperrt die App.' : 'Die Gesichtserkennung ist aus.');
        });
      } else {
        try {
          settingsText(karteSperre, biometrieHinweisText('gesicht', gesichtStatus), 'kleiner-text');
        } catch (fehlerHinweisGesicht) { /* Hinweis f\u00e4llt aus */ }
      }

      var pinBereich = knoten('div', 'klappe-zu');
      if (pinBereich) {
        if (pinVorhanden()) {
          pinWuenschen(pinBereich, 'aendern');
          pinEntfernenWuenschen(pinBereich);
        } else {
          pinWuenschen(pinBereich, 'setzen');
        }
        karteSperre.appendChild(pinBereich);
      }
      aktionsZeile(karteSperre, 'schloss', pinVorhanden() ? 'PIN ändern' : 'PIN einrichten', function () {
        if (!pinBereich) return;
        var zu = textVon(pinBereich.className).indexOf('klappe-zu') >= 0;
        try { pinBereich.className = zu ? '' : 'klappe-zu'; } catch (fehlerKlasse) { /* Bereich bleibt offen */ }
        if (zu) settingsInfoAnzeigen('Bitte die neue PIN mit vier bis sechs Ziffern eingeben.');
      });

      wahlChips(karteSperre, 'Automatisch sperren', [
        ['sofort', 'Sofort'],
        ['minute', '1 Min.'],
        ['manuell', 'Manuell']
      ], (typeof e.autoSperre === 'undefined') ? 'minute' : textVon(e.autoSperre), function (wert) {
        e.autoSperre = textVon(wert);
        settingsSpeichern('Die App sperrt sich jetzt: ' + autoSperreText(wert) + '.');
      });

      sicherungsHinweis(karteSperre, 'Die PIN bleibt immer der sichere Rückweg: ohne Fingerabdruck oder Gesicht geht es mit der PIN.');
    }

    /* ---------- Karte 2: Darstellung und Button-Stil ---------- */

    var karteOptik = settingsKarte('Darstellung & Button-Stil');
    if (karteOptik) {
      wahlChips(karteOptik, 'Farbstil', [
        ['nacht', 'Nacht'],
        ['oled', 'OLED-Schwarz'],
        ['tag', 'Kontrast']
      ], stilLesen(), function (wert) {
        stilAnwenden(wert);
        stilMerken(wert);
        settingsSpeichern('Der Farbstil ist: ' + stilText(wert).replace('Stil: ', '') + '.');
      });

      wahlChips(karteOptik, 'Button-Stil', [
        ['glas', KNOPF_STIL_TEXT.glas],
        ['pill', KNOPF_STIL_TEXT.pill],
        ['dezent', KNOPF_STIL_TEXT.dezent]
      ], knopfStilLesen(), function (wert) {
        knopfStilAnwenden(wert);
        settingsSpeichern('Der Button-Stil ist: ' + textVon(KNOPF_STIL_TEXT[wert]) + '.');
      });

      wahlChips(karteOptik, 'Textgröße', [
        ['kompakt', 'Kompakt'],
        ['normal', 'Normal'],
        ['gross', 'Groß']
      ], schriftStufeLesen(), function (wert) {
        e.schriftStufe = textVon(wert);
        schriftAnwenden(wert);
        settingsSpeichern('Die Textgröße ist: ' + schriftStufenText(wert) + '.');
      });

      var badDayAn = (typeof e.badDayImmer === 'undefined') ? false : wahrOderFalse(e.badDayImmer);
      schalterKapsel(karteOptik, 'Bad-Day-Knopf immer zeigen', badDayAn, function (neu) {
        e.badDayImmer = neu;
        gespeichertWerden('sofort');
        if (a && typeof a.badDayVerkabeln === 'function') {
          try { a.badDayVerkabeln(); } catch (fehlerBad) { /* Knopf kommt spaeter */ }
        }
        settingsSpeichern(neu ? 'Der Bad-Day-Knopf ist überall zu sehen.' : 'Der Bad-Day-Knopf ist nur auf dem Startbildschirm.');
      });

      settingsText(karteOptik, 'Der Farbstil gilt sofort f\u00fcr alle Bildschirme und bleibt nach einem Neustart erhalten. Der Knopf in der Kopfzeile ist entfallen.', 'kleiner-text');
    }

    /* ---------- Karte 3: Lokale Daten und Sicherung ---------- */

    var karteDaten = settingsKarte('Lokale Daten & Sicherung');
    if (karteDaten) {
      var dateiReihe = aktionReihe(karteDaten);
      knopfIn(dateiReihe, 'Backup speichern', 'primaer', function () { backupExportieren(); });
      knopfIn(dateiReihe, 'Backup laden', 'zweit', function () {
        var dateiFeld = element('datei-import');
        if (dateiFeld && typeof dateiFeld.click === 'function') {
          try { dateiFeld.click(); } catch (fehlerKlick) { settingsInfoAnzeigen('Bitte die Datei über die Liste auswählen.'); }
        } else {
          settingsInfoAnzeigen('Dieser Browser kann keine Dateien oeffnen.');
        }
      });

      wahlChips(karteDaten, 'Zeitraum für den gedruckten Bericht', [
        ['7', 'Letzte 7 Tage'],
        ['30', 'Letzte 30 Tage'],
        ['90', 'Letzte 90 Tage'],
        ['alle', 'Alle Daten']
      ], berichtZeitraumLesen(), function (wert) {
        berichtZeitraumSetzen(wert);
        settingsSpeichern('Der Bericht umfasst: ' + berichtZeitraumText(wert) + '.');
      });

      var datumReihe = knoten('div', 'datum-reihe');
      if (datumReihe) {
        var feldPaar = [['berichtVon', 'Von'], ['berichtBis', 'Bis']];
        var p;
        for (p = 0; p < feldPaar.length; p++) {
          var umschlag = knoten('div', 'datum-feld');
          if (!umschlag) continue;
          var beschriftung = knoten('label', '', feldPaar[p][1]);
          if (beschriftung) umschlag.appendChild(beschriftung);
          var feld = settingsFeld(umschlag, 'date', textVon(e[feldPaar[p][0]]), null);
          datumFelder[feldPaar[p][0]] = feld;
          (function (key, feldchen) {
            if (!feldchen) return;
            var reagieren = function () {
              var wert = textVon(feldchen.value);
              if (wert === '') { e[key] = ''; } else if (wert.length !== 10) {
                settingsInfoAnzeigen('Bitte ein vollständiges Datum wählen.');
                return;
              } else { e[key] = wert; }
              gespeichertWerden('sofort');
              berichtZeitraumSetzen('eigen');
              settingsInfoAnzeigen('Der Bericht nutzt den eigenen Zeitraum.');
            };
            try {
              feldchen.addEventListener('change', reagieren);
              feldchen.addEventListener('input', reagieren);
            } catch (fehlerHorer) { /* Eingabe bleibt ohne Reaktion */ }
          }(feldPaar[p][0], feld));
          datumReihe.appendChild(umschlag);
        }
        karteDaten.appendChild(datumReihe);
      }

      var druckReihe = aktionReihe(karteDaten);
      knopfIn(druckReihe, 'Als PDF speichern / drucken', 'primaer', function () { berichtDruckenWuenschen(); });
      knopfIn(druckReihe, 'CSV-Export', 'zweit', function () { csvExportieren(); });

      sicherungsHinweis(karteDaten, 'Alle Daten bleiben lokal auf diesem Gerät gespeichert.');
    }

    /* ---------- Aufklappbarer Bereich fuer den Rest, damit es bei drei Karten bleibt ---------- */

    var anhang = mehrBereich();

    if (anhang) {
      var blockErinnerung = infoAbschnitt(anhang, 'Erinnerungen');
      var erinnAn = (typeof e.erinnerungAktiv === 'undefined') ? true : wahrOderFalse(e.erinnerungAktiv);
      schalterKapsel(blockErinnerung, 'Tägliche Erinnerung', erinnAn, function (neu) {
        e.erinnerungAktiv = neu;
        gespeichertWerden('sofort');
        erinnerungenSetzen();
        settingsSpeichern(neu ? 'Die tägliche Erinnerung ist an.' : 'Die tägliche Erinnerung ist aus.');
      });
      var zeitFeld = settingsFeld(blockErinnerung, 'time', textVon(e.erinnerungZeit) !== '' ? textVon(e.erinnerungZeit) : '20:00', null);
      if (zeitFeld) {
        var zeitReagieren = function () {
          var zeit = textVon(zeitFeld.value);
          if (zeit.length !== 5 || zeit.indexOf(':') !== 2) {
            settingsInfoAnzeigen('Bitte eine Zeit wie 20:00 angeben.');
            return;
          }
          e.erinnerungZeit = zeit;
          gespeichertWerden('sofort');
          erinnerungenSetzen();
          settingsSpeichern('Die Erinnerungszeit steht auf ' + zeit + '.');
        };
        try {
          zeitFeld.addEventListener('change', zeitReagieren);
          zeitFeld.addEventListener('input', zeitReagieren);
        } catch (fehlerZeit) { /* Zeit bleibt ohne Reaktion */ }
      }
      var mittelAn = (typeof e.erinnerungMedikamentAktiv === 'undefined') ? true : wahrOderFalse(e.erinnerungMedikamentAktiv);
      schalterKapsel(blockErinnerung, 'Erinnerung an Medikamente', mittelAn, function (neu) {
        e.erinnerungMedikamentAktiv = neu;
        gespeichertWerden('sofort');
        erinnerungenSetzen();
        settingsSpeichern(neu ? 'An Medikamente wird erinnert.' : 'An Medikamente wird nicht mehr erinnert.');
      });
      if (!laeuftAlsApp()) settingsText(blockErinnerung, 'Erinnerungen erscheinen nur in der App auf dem Gerät, nicht im Browser.', 'kleiner-text');

      var blockSchluessel = infoAbschnitt(anhang, 'Verschlüsselung');
      var schluesselAn = verschluesselt();
      settingsText(blockSchluessel, schluesselAn ? 'Die Daten sind im Speicher verschlüsselt.' : 'Die Daten sind im Speicher lesbar abgelegt.', 'kleiner-text');
      if (hatKern()) verschluesselungUmschalten(blockSchluessel, !schluesselAn);

      var blockÜben = infoAbschnitt(anhang, 'Üben und Löschen');
      if (datensatzLeer()) {
        settingsKnopf(blockÜben, 'Beispiel-Daten laden', 'zweit', function () {
          beispielDatenLaden();
          settingsInfoAnzeigen('Die Beispiele sind geladen. Zum Üben können sie wieder gelöscht werden.');
        });
      }
      var loeschKnopf = settingsKnopf(blockÜben, 'Alle Daten löschen', 'gefahr-knopf', function () {
        if (loeschBestaetigung !== 'gelb') {
          loeschBestaetigung = 'gelb';
          bereich.gespraeche = (zahlVon(bereich.gespraeche) === null ? 0 : zahlVon(bereich.gespraeche)) + 1;
          settingsInfoAnzeigen('Wirklich alles löschen? Ein Backup gibt es nur, wenn du vorher exportiert hast. Nochmal tippen zum endgültigen Löschen.');
          if (loeschKnopf) knopfBeschriften(loeschKnopf, ['Jetzt endgültig löschen']);
          return;
        }
        loeschBestaetigung = '';
        if (loeschKnopf) knopfBeschriften(loeschKnopf, ['Alle Daten löschen']);
        allesLoeschen();
        settingsInfoAnzeigen('Alles ist gelöscht. Das Tagebuch beginnt leer.');
      });
      settingsText(blockÜben, 'Vor dem Löschen erst exportieren: ein JSON-Backup lässt sich jederzeit wieder einlesen.', 'kleiner-text');
    }

    /* ---------- Rueckmeldungen: Text bleibt erhalten ---------- */

    function textKnoten() {
      var feld = null;
      try { feld = document.createElement('textarea'); } catch (fehlerFeld) { feld = null; }
      if (!feld) return null;
      try {
        feld.setAttribute('class', 'rueckmelde-feld');
        feld.setAttribute('rows', '4');
        feld.setAttribute('placeholder', 'Text eingeben, bleibt gespeichert.');
      } catch (fehlerAttribute) { /* class ist das Wichtigste */ }
      return feld;
    }

    function inZwischenablage(text) {
      var wert = textVon(text);
      if (wert === '') return false;
      var glueck = false;
      try {
        if (typeof navigator !== 'undefined' && navigator && navigator.clipboard &&
          typeof navigator.clipboard.writeText === 'function') {
          var versprechen = navigator.clipboard.writeText(wert);
          if (versprechen && typeof versprechen.then === 'function') {
            versprechen.then(function () { /* laeuft nebenbei */ }, function () { /* Fehler bleibt ohne Folge */ });
            return true;
          }
          if (versprechen === true) return true;
        }
      } catch (fehlerClip) { glueck = false; }
      /* Alter Weg ueber ein Hilfsfeld, weil der WebView die API oft nicht hat. */
      try {
        var hilfe = document.createElement('textarea');
        hilfe.value = wert;
        hilfe.setAttribute('readonly', 'readonly');
        document.body.appendChild(hilfe);
        hilfe.select();
        if (typeof document.execCommand === 'function') glueck = document.execCommand('copy') === true;
        document.body.removeChild(hilfe);
      } catch (fehlerHilfe) { glueck = false; }
      return glueck;
    }

    function rueckmeldungSpeichern(art, wert) {
      var e = einstellungenLesen();
      if (!istObjekt(e.rueckmeldungen)) e.rueckmeldungen = {};
      e.rueckmeldungen[art] = textVon(wert);
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.setItem('schubwaechter_rueckmeldung_' + art, textVon(wert));
        }
      } catch (fehlerSpeicher) { /* die Kopie in den Einstellungen genuegt */ }
      gespeichertWerden('sofort');
      return true;
    }

    function rueckmeldungLesen(art) {
      var e = einstellungenLesen();
      if (istObjekt(e.rueckmeldungen) && typeof e.rueckmeldungen[art] !== 'undefined') {
        return textVon(e.rueckmeldungen[art]);
      }
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          return textVon(localStorage.getItem('schubwaechter_rueckmeldung_' + art));
        }
      } catch (fehlerLeser) { /* bleibt leer */ }
      return '';
    }

    function rueckmeldeBlock(karte, art, ueberschrift, hinweis) {
      if (!karte) return null;
      var titel = knoten('h4', '', ueberschrift);
      if (titel) karte.appendChild(titel);
      settingsText(karte, hinweis, 'kleiner-text Unterstützung-text');
      var feld = textKnoten();
      if (feld) {
        try { feld.value = rueckmeldungLesen(art); } catch (fehlerWert) { /* Feld bleibt leer */ }
        karte.appendChild(feld);
        horchen(feld, function () {
          rueckmeldungSpeichern(art, feld.value);
        });
        var zeile = knoten('div', 'kopf-zeile');
        if (zeile) {
          var speicher = knoten('button', 'knopf zweit', 'Text merken');
          if (speicher) {
            try { speicher.setAttribute('type', 'button'); } catch (fehlerTyp) { /* Knopf bleibt */ }
            horchen(speicher, function () {
              rueckmeldungSpeichern(art, feld.value);
              settingsInfoAnzeigen(ueberschrift + ' ist gemerkt.');
            });
            zeile.appendChild(speicher);
          }
          var kopieren = knoten('button', 'knopf zweit', 'Kopieren');
          if (kopieren) {
            try { kopieren.setAttribute('type', 'button'); } catch (fehlerTyp2) { /* Knopf bleibt */ }
            horchen(kopieren, function () {
              settingsInfoAnzeigen(inZwischenablage(textVon(feld.value)) ?
                'Der Text ist in der Zwischenablage.' : 'Kopieren klappt hier nicht. Der Text bleibt gemerkt.');
            });
            zeile.appendChild(kopieren);
          }
          karte.appendChild(zeile);
        }
      }
      return feld;
    }

    var karteRueckmeldung = anhang ? infoAbschnitt(anhang, 'Vorschläge, Änderungen, Kritik') : settingsKarte('Vorschläge, Änderungen, Kritik');
    if (karteRueckmeldung) {
      settingsText(karteRueckmeldung,
        'Notizen hier bleiben auf dem Gerät erhalten. Sie können sie später kopieren und mitnehmen.',
        'kleiner-text Unterstützung-text');
      rueckmeldeBlock(karteRueckmeldung, 'vorschlag', 'Vorschläge und Verbesserungen',
        'Was koennte die App besser können?');
      rueckmeldeBlock(karteRueckmeldung, 'enderung', 'Änderungen',
        'Was soll anders werden? Zum Beispiel Texte, Reihenfolge, Größen.');
      rueckmeldeBlock(karteRueckmeldung, 'kritik', 'Kritik',
        'Was stört oder fehlt? Auch das wird festgehalten.');
    }

    /* ---------- Projekt unterstuetzen ---------- */

    var karteUnterstitzung = anhang ? infoAbschnitt(anhang, 'Projekt unterstützen') : settingsKarte('Projekt unterstützen');
    if (karteUnterstitzung) {
      settingsText(karteUnterstitzung,
        'Die MS-Notizhilfe ist kostenlos und werbefrei. Wer die Arbeit unterstützen möchte, kann das freiwillig über PayPal tun.',
        'kleiner-text Unterstützung-text');
      var linkFeld = knoten('p', 'unterstuetzung-link', 'https://paypal.me/arehandy');
      if (linkFeld) karteUnterstitzung.appendChild(linkFeld);
      var knopfZeile = knoten('div', 'kopf-zeile');
      if (knopfZeile) {
        var kopierKnopf = knoten('button', 'knopf zweit', 'Link kopieren');
        if (kopierKnopf) {
          try { kopierKnopf.setAttribute('type', 'button'); } catch (fehlerTyp3) { /* Knopf bleibt */ }
          horchen(kopierKnopf, function () {
            settingsInfoAnzeigen(inZwischenablage('https://paypal.me/arehandy') ?
              'Der PayPal-Link ist in der Zwischenablage.' : 'Kopieren klappt hier nicht. Der Link steht oben zum Abschreiben.');
          });
          knopfZeile.appendChild(kopierKnopf);
        }
        var offnenKnopf = knoten('button', 'knopf primaer', 'Extern oeffnen');
        if (offnenKnopf) {
          try { offnenKnopf.setAttribute('type', 'button'); } catch (fehlerTyp4) { /* Knopf bleibt */ }
          horchen(offnenKnopf, function () {
            settingsInfoAnzeigen(externOeffnen('https://paypal.me/arehandy') ?
              'Der Link wird außerhalb der App geöffnet.' :
              'Hier kann kein Browser geöffnet werden. Bitte den Link kopieren.');
          });
          knopfZeile.appendChild(offnenKnopf);
        }
        karteUnterstitzung.appendChild(knopfZeile);
      }
      settingsText(karteUnterstitzung, 'Die App bleibt auch ohne Unterstützung komplett offline und kostenlos.', 'kleiner-text');
    }

    /* ---------- Feedback und Fehler ueber GitHub ---------- */

    /* Geraet und Android-Stand aus dem Geratetext holen, damit das
       GitHub-Formular moeglichst viel schon ausfuellt. Ohne Treffer bleiben
       die Felder als Platzhalter stehen; es verlaesst nichts das Geraet. */
    function geratetekstLesen() {
      var tekst = '';
      try {
        if (typeof navigator !== 'undefined' && navigator && typeof navigator.userAgent === 'string') {
          tekst = navigator.userAgent;
        }
      } catch (fehler) { /* ohne Geratetext ist nichts zu machen */ }
      return tekst;
    }

    function androidAus(tekst) {
      var treffer = /Android\s+([0-9.]+)/i.exec(textVon(tekst));
      return treffer ? treffer[1] : '';
    }

    function geraetAus(tekst) {
      var grund = textVon(tekst);
      var name = '';
      /*ueblich: "(Linux; Android 13; SM-G991B Build/TP1A.220905.015; wv)" */
      var treffer = /;\s*([^;)]+?)\s+Build[\/\s]/i.exec(grund);
      if (treffer) {
        name = treffer[1];
      } else {
        /* Fallback: das Stueck vor dem Schliessen, ohne die Wortmeldungen. */
        var klammer = /\(([^)]*)\)/.exec(grund);
        if (klammer) {
          var teile = String(klammer[1]).split(';');
          var i;
          for (i = teile.length - 1; i >= 0; i--) {
            var stueck = String(teile[i]).replace(/^\s+|\s+$/g, '');
            if (stueck === '' || /^wv$/i.test(stueck) || /^linux$/i.test(stueck) ||
              /^android\b/i.test(stueck)) continue;
            name = stueck;
            break;
          }
        }
      }
      name = String(name).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
      if (name === '' || /^wv$/i.test(name)) return '';
      return name.length > 40 ? name.slice(0, 40) : name;
    }

    function githubIssueUrl() {
      var grund = 'https://github.com/AreCyberValid/MS-Notizhilfe/issues/new';
      var tekst = geratetekstLesen();
      var titel = '[Feedback/Fehler] Kurze Beschreibung';
      var zeilen = [
        '**App-Version:** ' + APP_VERSION,
        '**Ger\u00e4t:** ' + (geraetAus(tekst) === '' ? '[Handy-Modell]' : geraetAus(tekst)),
        '**Android-Version:** ' + (androidAus(tekst) === '' ? '[Version]' : androidAus(tekst)),
        '',
        '**Beschreibung / Fehler / Idee:**',
        '[Bitte hier beschreiben, was passiert ist oder was verbessert werden soll]',
        '',
        '**Schritte zum Nachstellen (falls Fehler):**',
        '1.',
        '2.'
      ];
      var frag = '';
      try {
        frag = '?title=' + encodeURIComponent(titel) + '&body=' + encodeURIComponent(zeilen.join('\n'));
      } catch (fehler) {
        frag = '?title=' + encodeURIComponent(titel);
      }
      return grund + frag;
    }

    var karteFeedback = anhang ? infoAbschnitt(anhang, 'Feedback & Fehler melden (GitHub)') : settingsKarte('Feedback & Fehler melden (GitHub)');
    if (karteFeedback) {
      var feedbackZeile = knoten('button', 'feedback-zeile');
      if (feedbackZeile) {
        try { feedbackZeile.setAttribute('type', 'button'); } catch (fehlerTyp) { /* Knopf bleibt */ }
        var feedbackBild = svgZeichen('github');
        if (feedbackBild) feedbackZeile.appendChild(feedbackBild);
        var feedbackText = knoten('span', 'feedback-text');
        if (feedbackText) {
          var feedbackTitel = knoten('span', 'feedback-titel', 'Feedback & Fehler auf GitHub melden');
          if (feedbackTitel) feedbackText.appendChild(feedbackTitel);
          var feedbackUntertitel = knoten('span', 'feedback-untert',
            'Fehler, Ideen oder Verbesserungsvorschläge direkt auf GitHub einreichen');
          if (feedbackUntertitel) feedbackText.appendChild(feedbackUntertitel);
          feedbackZeile.appendChild(feedbackText);
        }
        var feedbackPfeil = knoten('span', 'feedback-pfeil', '\u2197');
        if (feedbackPfeil) feedbackZeile.appendChild(feedbackPfeil);
        horchen(feedbackZeile, function () {
          settingsInfoAnzeigen(externOeffnen(githubIssueUrl()) ?
            'GitHub wird im externen Browser ge\u00f6ffnet. Die App bleibt offline.' :
            'Hier kann kein Browser ge\u00f6ffnet werden. Der Link lautet: github.com/AreCyberValid/MS-Notizhilfe/issues');
        });
        karteFeedback.appendChild(feedbackZeile);
      }
      settingsText(karteFeedback,
        'Deine Daten bleiben lokal. Der Link öffnet GitHub im externen Browser, wo du sicher Feedback und Abstürze melden kannst.',
        'kleiner-text feedback-hinweis');
    }

    /* ---------- Vorwort, Impressum, App-Info ---------- */

    var karteVorwort = anhang ? infoAbschnitt(anhang, 'Vorwort und Info') : settingsKarte('Vorwort und Info');
    if (karteVorwort) {
      var vorwortTitel = knoten('h4', '', 'Vorwort: Warum ich das mache');
      if (vorwortTitel) karteVorwort.appendChild(vorwortTitel);
      settingsText(karteVorwort,
        'An schweren MS-Tagen kostet jedes extra Formular Kraft. Diese App sammelt in wenigen Sekunden, was wichtig ist: Erschöpfung, Symptome, Auslöser, Medikamente. Der Bericht zeigt Muster, die man im Alltag leicht vergisst.',
        'kleiner-text Unterstützung-text');
      settingsText(karteVorwort,
        'Alles bleibt zu 100 Prozent auf diesem Gerät: kein Konto, keine Cloud, kein Internet, keine Werbung. Niemand sieht die Einträge außer dir.',
        'kleiner-text Unterstützung-text');
      var impressumTitel = knoten('h4', '', 'Impressum und Hinweis');
      if (impressumTitel) karteVorwort.appendChild(impressumTitel);
      settingsText(karteVorwort,
        'Projekt: MS-Notizhilfe - ein freies Offline-Tagebuch für Menschen mit Multipler Sklerose.',
        'kleiner-text Unterstützung-text');
      settingsText(karteVorwort,
        'Kontakt und Rückfragen über die Projektseite; für Unterstützung paypal.me/arehandy.',
        'kleiner-text Unterstützung-text');
      settingsText(karteVorwort,
        'Wichtiger Hinweis: Dieses Tagebuch ersetzt keine ärztliche Diagnose und keine Behandlung. Bei neuen oder stärkeren Beschwerden bitte eine Praxis oder Klinik ansprechen. Der Bericht ersetzt das Gespräch nicht, er ergaenzt es.',
        'kleiner-text Unterstützung-text');
      settingsKnopf(karteVorwort, 'App-Info anzeigen', 'zweit', function () {
        var stand = textVon(e.backupTs);
        settingsInfoAnzeigen('MS-Notizhilfe Version ' + APP_VERSION + ' - 100% lokal, kein Konto, keine Cloud. ' +
          (stand === '' ? 'Ein JSON-Backup wurde noch nicht exportiert.' : 'Letzter Export: ' + zeitLesbar(stand)));
      });
    }

    var karteUeber = anhang ? infoAbschnitt(anhang, 'Über die App') : settingsKarte('Über die App');
    if (karteUeber) {
      settingsText(karteUeber, 'Die MS-Notizhilfe ist ein Tagebuch für Menschen mit Multipler Sklerose. Alles läuft auf diesem Gerät: ohne Konto, ohne Internet, ohne Werbung und ohne Spuren im Netz.', 'kleiner-text');
      settingsText(karteUeber, 'Die App ersetzt keine ärztliche Beratung. Der Bericht hilft beim Gespräch mit der Arztin oder dem Arzt.', 'kleiner-text');
    }

    var knopfZurueck = knoten('button', 'knopf zweit', 'Zurück');
    if (knopfZurueck) {
      try { knopfZurueck.setAttribute('type', 'button'); } catch (fehlerZurueck) { /* Knopf bleibt */ }
      horchen(knopfZurueck, function () { bildschirmZeigen('start'); });
      inhalt.appendChild(knopfZurueck);
    }
    return true;
  }

  /* ---------------- Horchen und Sammlungs-Helfer ---------------- */

  function horchen(knotenObjekt, handler) {
    if (!knotenObjekt || typeof handler !== 'function') return false;
    if (typeof knotenObjekt.addEventListener !== 'function') return false;
    try {
      knotenObjekt.addEventListener('click', handler);
      return true;
    } catch (fehler) {
      /* ganz alte WebViews kennen keinen Listener: Knopf bleibt ohne Reaktion */
      return false;
    }
  }

  function eintragOhneInhalt(eintrag) {
    if (!istObjekt(eintrag)) return true;
    if (zahlVon(eintrag.koerperErschoepfung) !== null && zahlVon(eintrag.koerperErschoepfung) !== 0) return false;
    if (zahlVon(eintrag.geistigeErschoepfung) !== null && zahlVon(eintrag.geistigeErschoepfung) !== 0) return false;
    if (zahlVon(eintrag.schlafDauerStunde) !== null && zahlVon(eintrag.schlafDauerStunde) !== 0) return false;
    if (zahlVon(eintrag.stressPegel) !== null && zahlVon(eintrag.stressPegel) !== 0) return false;
    if (eintrag.fieber === true) return false;
    if (zahlVon(eintrag.temperaturCelsius) !== null) return false;
    if (eintrag.badDayModus === true) return false;
    if (istListe(eintrag.ausloeser) && eintrag.ausloeser.length > 0) return false;
    if (istListe(eintrag.symptome) && eintrag.symptome.length > 0) return false;
    return true;
  }

  function datensatzLeer() {
    var z = zustandLesen();
    var felder = ['eintraege', 'symptome', 'episoden', 'medikamente', 'einnahmen',
      'termine', 'notizen', 'audio'];
    var i;
    for (i = 0; i < felder.length; i++) {
      if (istListe(z[felder[i]]) && z[felder[i]].length > 0) {
        if (felder[i] === 'symptome') continue;
        if (felder[i] === 'eintraege') {
          var eintraege = z.eintraege;
          var inhalt = false;
          var j;
          for (j = 0; j < eintraege.length; j++) {
            if (!eintragOhneInhalt(eintraege[j])) {
              inhalt = true;
              break;
            }
          }
          if (!inhalt) continue;
        }
        return false;
      }
    }
    return true;
  }

  function diktatTextVerarbeiten(inhalt) {
    var text = textVon(inhalt).replace(/^\s+|\s+$/g, '');
    if (text === '') return false;
    var pf = pflege();
    var ident = textVon(bereich.notizAktiv);
    if (ident !== '') {
      var z = zustandLesen();
      var liste = istListe(z.notizen) ? z.notizen : [];
      var i;
      var notiz = null;
      for (i = 0; i < liste.length; i++) {
        if (istObjekt(liste[i]) && textVon(liste[i].id) === ident) { notiz = liste[i]; break; }
      }
      if (istObjekt(notiz)) {
        var alt = textVon(notiz.text);
        notiz.text = alt === '' ? text : alt + ' ' + text;
        notiz.timestamp = notiz.timestamp ? notiz.timestamp : zeitpunktJetzt();
        bereich.notizAktiv = '';
        bereich.diktatLaeuft = false;
        datensatzSpeichern('notiz', notiz);
        status('Diktat ist in der Notiz.', 'ok');
        return true;
      }
      bereich.notizAktiv = '';
    }
    if (istFunktion(pf, 'notizSpeichern')) {
      try {
        if (pf.notizSpeichern(text, false) === true) {
          bereich.diktatLaeuft = false;
          status('Diktat als neue Notiz gespeichert.', 'ok');
          return true;
        }
      } catch (fehler) {
        /* Notizteil lehnt ab: neuer Weg unten */
      }
    }
    var erfolg = datensatzSpeichern('notiz', {
      id: neueKennung('z'),
      timestamp: zeitpunktJetzt(),
      text: text,
      fragenAnArzt: false,
      beantwortet: false,
      audioId: null
    });
    bereich.diktatLaeuft = false;
    if (erfolg) status('Diktat als neue Notiz gespeichert.', 'ok');
    return erfolg;
  }

  /* ---------------- Beispiel und vollstaendiges Loeschen ---------------- */

  function beispielDatenLaden() {
    if (!datensatzLeer()) {
      status('Die Beispiele gibt es nur in einem leeren Tagebuch.', 'hinweis');
      return false;
    }
    if (!hatKern()) {
      status(fehlendeDateienMelden(['Kern']), 'fehler');
      return false;
    }
    var z = zustandLesen();
    var heute = zeitStrich();
    var gestern = datumVor(heute, 1);
    var vorgestern = datumVor(heute, 2);
    var vorDrei = datumVor(heute, 3);
    var vorSieben = datumVor(heute, 7);

    z.eintraege = [
      {
        id: neueKennung('e'), datum: vorSieben, uhrzeit: '20:05', timestamp: zeitpunktJetzt(),
        geaendertTs: zeitpunktJetzt(), koerperErschoepfung: 4, geistigeErschoepfung: 3,
        schlafDauerStunde: 6.5, stressPegel: 4, fieber: false, temperaturCelsius: null,
        ausloeser: ['stress'], symptome: [
          { symptomId: 'paraesthoesen', intensitaet: 4, regionen: ['handRechts'], status: 'bekanntAufgeflammt', einschraenkungen: [], haltAngegeben: false, endeAngegeben: false }
        ], badDayModus: false
      },
      {
        id: neueKennung('e'), datum: vorDrei, uhrzeit: '20:12', timestamp: zeitpunktJetzt(),
        geaendertTs: zeitpunktJetzt(), koerperErschoepfung: 6, geistigeErschoepfung: 5,
        schlafDauerStunde: 5.5, stressPegel: 6, fieber: false, temperaturCelsius: null,
        ausloeser: ['hitze'], symptome: [
          { symptomId: 'gehenGleichgewicht', intensitaet: 6, regionen: ['beinRechts'], status: 'bekanntAufgeflammt', einschraenkungen: ['gehrstreckeVerkuerzt'], haltAngegeben: false, endeAngegeben: false }
        ], badDayModus: false
      },
      {
        id: neueKennung('e'), datum: gestern, uhrzeit: '20:00', timestamp: zeitpunktJetzt(),
        geaendertTs: zeitpunktJetzt(), koerperErschoepfung: 8, geistigeErschoepfung: 7,
        schlafDauerStunde: 4.5, stressPegel: 7, fieber: false, temperaturCelsius: null,
        ausloeser: ['schlechterSchlaf'], symptome: [
          { symptomId: 'sehstoerungen', intensitaet: 7, regionen: ['kopf'], status: 'neu', einschraenkungen: ['arbeitAbgebrochen'], haltAngegeben: true, endeAngegeben: false }
        ], badDayModus: false
      },
      {
        id: neueKennung('e'), datum: heute, uhrzeit: '09:30', timestamp: zeitpunktJetzt(),
        geaendertTs: zeitpunktJetzt(), koerperErschoepfung: 7, geistigeErschoepfung: 6,
        schlafDauerStunde: 5, stressPegel: 5, fieber: false, temperaturCelsius: null,
        ausloeser: [], symptome: [
          { symptomId: 'muskelschwaercheSpastik', intensitaet: 6, regionen: ['beinRechts'], status: 'bekanntAufgeflammt', einschraenkungen: ['treppenNichtMoeglich'], haltAngegeben: false, endeAngegeben: false }
        ], badDayModus: false
      }
    ];

    z.medikamente = [
      {
        id: neueKennung('m'), name: 'Interferon beta-1a', wirkstoff: 'Interferon beta-1a',
        art: 'dmt', einnahmeRhythmus: 'woechentlich', planZeit: '20:00', aktiv: true,
        hinweis: 'Beispiel: Spritze am Abend, Tag frei eintragen.'
      },
      {
        id: neueKennung('m'), name: 'Amantadin', wirkstoff: 'Amantadin',
        art: 'bedarf', einnahmeRhythmus: 'taeglich', planZeit: '08:00', aktiv: true,
        hinweis: 'Beispiel gegen die Morgenmüdigkeit.'
      }
    ];

    z.einnahmen = [
      {
        id: neueKennung('n'), medikamentId: z.medikamente[1].id, datum: gestern,
        uhrzeit: '08:10', status: 'genommen', grund: '', nebenwirkung: ''
      },
      {
        id: neueKennung('n'), medikamentId: z.medikamente[1].id, datum: heute,
        uhrzeit: '', status: 'ausgelassen', grund: 'Schwindel', nebenwirkung: 'Schwindel'
      }
    ];

    z.termine = [
      {
        id: neueKennung('t'), art: 'mrt', datum: datumVor(heute, -14), uhrzeit: '10:30',
        erinnerungTageVor: 3, erledigt: false,
        ergebnis: { kontrastmittel: null, neueLaesionen: null, befundText: '', werteText: '', kortisonMilligramm: null }
      },
      {
        id: neueKennung('t'), art: 'blutkontrolle', datum: datumVor(heute, -30), uhrzeit: '08:00',
        erinnerungTageVor: 2, erledigt: false,
        ergebnis: { kontrastmittel: null, neueLaesionen: null, befundText: '', werteText: '', kortisonMilligramm: null }
      }
    ];

    z.notizen = [
      {
        id: neueKennung('z'), timestamp: zeitpunktJetzt(),
        text: 'Beispiel: Seit drei Tagen wird das rechte Bein beim Treppensteigen schwächer.',
        fragenAnArzt: false, beantwortet: false, audioId: null
      },
      {
        id: neueKennung('z'), timestamp: zeitpunktJetzt(),
        text: 'Ist die aktuelle Verschlechterung ein echter Schub oder eine Überlastungsreaktion?',
        fragenAnArzt: true, beantwortet: false, audioId: null
      }
    ];

    z.audio = [];
    var k = kern();
    if (istFunktion(k, 'sortiereSammlungen')) {
      try { k.sortiereSammlungen(z); } catch (fehler) { /* Reihenfolge wird beim Lesen geordnet */ }
    }
    gespeichertWerden('sofort');
    try {
      ampelAktualisieren();
      erinnerungenSetzen();
      bildschirmAuffrischen(bereich.bildschirm);
    } catch (fehler2) {
      /* Bildschirme fuellen sich beim naechsten Wechsel */
    }
    status('Die Beispiele sind geladen.', 'ok');
    return true;
  }

  function allesLoeschen() {
    var k = kern();
    if (k && typeof k.loeschen === 'function') {
      var versprechen = null;
      try { versprechen = k.loeschen(); } catch (fehler) { versprechen = null; }
      if (versprechen && typeof versprechen.then === 'function') {
        versprechen.then(function () {
          bereich.zustand = null;
          zustandLesen();
          bereich.pinVersuche = 0;
          bereich.pinSperreBisTs = 0;
          pinZurueckGemeldet = false;
          loeschBestaetigung = '';
          try {
            ampelAktualisieren();
            erinnerungenSetzen();
            bildschirmZeigen('start');
          } catch (fehler2) { /* Bildschirme kommen spaeter */ }
        }, function () {
          status('Das Löschen hat nicht geklappt. Bitte erneut versuchen.', 'fehler');
        });
        return true;
      }
    }
    var felder = ['eintraege', 'episoden', 'medikamente', 'einnahmen', 'termine', 'notizen', 'audio'];
    var z = zustandLesen();
    var i;
    for (i = 0; i < felder.length; i++) z[felder[i]] = [];
    if (istObjekt(z.einstellungen)) {
      z.einstellungen.pinHash = '';
      z.einstellungen.pinSalt = '';
      z.einstellungen.pinCode = '';
      z.einstellungen.verschluesselungAktiv = false;
      z.einstellungen.fingerabdruckAktiv = false;
      z.einstellungen.pinErfolglosAnzahl = 0;
    }
    var grund = istFunktion(k, 'standardSymptomKatalog') ? 'symptome' : '';
    if (grund === '') z.symptome = [];
    gespeichertWerden('loeschen');
    bereich.zustand = null;
    zustandLesen();
    loeschBestaetigung = '';
    try {
      ampelAktualisieren();
      erinnerungenSetzen();
      bildschirmAuffrischen(bereich.bildschirm);
    } catch (fehler3) { /* Bildschirme kommen spaeter */ }
    return true;
  }

  function nachAenderung(art) {
    gespeichertWerden('sofort');
    try {
      ampelAktualisieren();
      erinnerungenSetzen();
      bildschirmAuffrischen(istListe(art) || textVon(art) === '' ? bereich.bildschirm : textVon(art));
    } catch (fehler) { /* die naechste Ansicht fuellt sich neu */ }
    return true;
  }

  /* ---------------- Knöpfe und Dauerlauf ---------------- */

  function knopfVerdrahten() {
    horchen(element('knopf-sperre'), function () { sperreZeigen(); });
    horchen(element('knopf-einstellungen'), function () {
      bildschirmZeigen(bereich.bildschirm === 'einstellungen' ? 'start' : 'einstellungen');
    });
    horchen(element('knopf-bad-day'), function () { badDayStart(); });
    /* Stil-Knopf: Wald -> Abend -> Tag -> Wald, sofort gemerkt. */
    horchen(element('knopf-stil'), function () {
      stilWechseln();
      if (bereich.bildschirm === 'einstellungen') {
        try { einstellungenAufbauen(); } catch (fehlerStil) { /* Karten kommen neu */ }
      }
    });
    stilAnwenden(stilLesen());
    horchen(element('pin-bestaetigen'), function () { pinPruefen(''); });
    horchen(element('pin-vergessen'), function () { pinVergessenGeklickt(); });
    var feld = element('pin-eingabe');
    if (feld && typeof feld.addEventListener === 'function') {
      try {
        feld.addEventListener('keydown', function (ereignis) {
          var kode = ereignis && (ereignis.keyCode || 0);
          if (kode === 13) pinPruefen('');
        });
      } catch (fehler) { /* Taste bleibt ohne Sonderweg */ }
    }
    var importFeld = element('datei-import');
    if (importFeld && typeof importFeld.addEventListener === 'function') {
      try {
        importFeld.addEventListener('change', function () {
          var dateien = istObjekt(importFeld.files) ? importFeld.files : null;
          if (!dateien || dateien.length === 0) return;
          backupImportieren(dateien[0]);
          try { importFeld.value = ''; } catch (fehler2) { /* Feld bleibt gesetzt */ }
        });
      } catch (fehler3) { /* Import bleibt ohne Reaktion */ }
    }
    if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
      try {
        document.addEventListener('keydown', function (ereignis) {
          var kode = ereignis && (ereignis.keyCode || 0);
          if (kode !== 27) return;
          var a = ansicht();
          if (istFunktion(a, 'dialogOffen') && istFunktion(a, 'dialogSchliessen')) {
            try { if (a.dialogOffen() === true) a.dialogSchliessen(); } catch (fehler4) { /* Dialog bleibt offen */ }
          }
          if (istFunktion(a, 'badDaySchliessen')) {
            try { a.badDaySchliessen(); } catch (fehler5) { /* Ebene ist schon zu */ }
          }
        });
      } catch (fehler6) { /* Tastatur wird nicht begleitet */ }
    }
  }

  function uhrTakt() {
    if (sperreOffen()) return;
    try {
      ampelAktualisieren();
      if (bereich.bildschirm === 'schub') bildschirmAuffrischen('schub');
    } catch (fehler) { /* die naechste Minute bringt neuen Stand */ }
  }

  /* ---------------- Start ---------------- */

  function starten() {
    if (bereich.bereit) return false;
    var fehlende = namenDerFehlenden();
    bereich.blockiert = fehlende;
    if (!hatKern()) {
      startMeldung(fehlendeDateienMelden(fehlende));
      return false;
    }
    var k = kern();
    var einstands = null;
    if (istFunktion(k, 'initialisieren')) {
      try { einstands = k.initialisieren(); } catch (fehler) { einstands = null; }
    }
    if (einstands && typeof einstands.then === 'function') {
      einstands.then(function () { bereitEinrichten(fehlende); }, function () { bereitEinrichten(fehlende); });
      bereich.bereit = true;
      return true;
    }
    bereich.bereit = true;
    bereitEinrichten(fehlende);
    return true;
  }

  function bereitEinrichten(fehlende) {
    zustandLesen();
    var e = einstellungenLesen();
    /* Der gespeicherte Farbstil entscheidet beim Start ueber Aussehen. */
    stilAnwenden(stilLesen());
    schriftAnwenden(e.schriftStufe);
    autoSperreUeberwachungStarten();

    var a = ansicht();
    if (hatAnsicht()) {
      try {
        a.init({
          zustand: bereich.zustand,
          aufBildschirm: function (name) {
            /* Die Ansicht hat den Wechsel schon vollzogen; hier nur nachziehen und neu malen. */
            var ziel = textVon(name);
            if (!bildschirmErlaubt(ziel)) ziel = 'start';
            bereich.bildschirm = ziel;
            bildschirmAuffrischen(ziel);
            return ziel;
          },
          aufAenderung: function (art) { nachAenderung(art); },
          aufCheckinSpeichern: function (eintrag, protokolle) { return checkinSpeichern(eintrag, protokolle); },
          aufEpisodeBeenden: function (episodeId) { return episodenUhrStoppen(episodeId); },
          aufDialogSchliessen: function () { return true; }
        });
      } catch (fehler) {
        startMeldung('Die Bildschirm-Seite hat nicht reagiert. Die Knöpfe funktionieren weiter.');
      }
    }

    var pf = pflege();
    if (hatPflege()) {
      try {
        pf.init({
          zustand: bereich.zustand,
          aufSpeichern: function (art, datensatz) { return datensatzSpeichern(art, datensatz); },
          aufLoeschen: function (art, id) { return datensatzLoeschen(art, id); },
          aufEinnahme: function (medikamentId, datum, statusWert, extra) {
            return einnahmeSetzen(medikamentId, datum, statusWert, extra);
          },
          aufTerminErledigt: function (id) {
            var z = zustandLesen();
            var liste = istListe(z.termine) ? z.termine : [];
            var i;
            for (i = 0; i < liste.length; i++) {
              if (istObjekt(liste[i]) && textVon(liste[i].id) === textVon(id)) {
                liste[i].erledigt = true;
                gespeichertWerden('sofort');
                bildschirmAuffrischen('terminen');
                return true;
              }
            }
            return false;
          },
          aufDiktatErgebnis: function (text) { return diktatTextVerarbeiten(text); },
          aufAudioAufnahme: function (stand) {
            if (textVon(stand) === 'fertig') bereich.memoLaeuft = false;
            return true;
          },
          bruecke: (typeof window !== 'undefined' && window) ? window.Bruecke : null
        });
      } catch (fehler2) {
        startMeldung('Die Pflege-Seite hat nicht reagiert. Medikamente und Termine bleiben leer.');
      }
    }

    var bt = bericht();
    if (hatBericht()) {
      try {
        bt.init({
          zustand: bereich.zustand,
          aufBackupExportieren: function () { return backupExportieren(); },
          aufDateiGespeichert: function (name, ok) { return empfangDateiErgebnis(name, ok); },
          bruecke: (typeof window !== 'undefined' && window) ? window.Bruecke : null
        });
      } catch (fehler3) {
        startMeldung('Die Bericht-Seite hat nicht reagiert. Exporte gibt es in den Einstellungen.');
      }
    }

    knopfVerdrahten();
    try { bereich.uhr = setInterval(uhrTakt, 60000); } catch (fehler4) { /* Uhr laeuft in dieser Umgebung nicht */ }

    if (pinVorhanden()) sperreZeigen();
    else sperreVerstecken();

    bildschirmZeigen('start');
    erinnerungenSetzen();
    if (istListe(fehlende) && fehlende.length > 0) startMeldung(fehlendeDateienMelden(fehlende));

    try {
      window.onerror = function (text, quell, zeile, spalte, fehlerObjekt) {
        var grund = textVon(text);
        if (grund === '') grund = 'Unbekannte Ursache.';
        status('Es gab einen Fehler: ' + grund + ' Die Daten bleiben erhalten.', 'fehler');
        try {
          if (quell !== null && typeof quell === 'string') {
            status('Ort: ' + quell + ' Zeile ' + textVon(zeile), 'hinweis');
          }
        } catch (fehler5) { /* Einzelheiten bleiben verborgen */ }
        if (fehlerObjekt && typeof fehlerObjekt.stack === 'string') {
          try { status('Näheres: ' + textVon(fehlerObjekt.stack).substring(0, 160), 'hinweis'); } catch (fehler6) { /* reicht so */ }
        }
        return false;
      };
    } catch (fehler7) { /* Fehlermeldung bleibt aus */ }

    try {
      if (typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
        window.addEventListener('beforeunload', function () { gespeichertWerden('ende'); });
        window.addEventListener('pagehide', function () { gespeichertWerden('ende'); });
      }
    } catch (fehler8) { /* Speicherlauf bleibt beim regulaeren Weg */ }

    status('Bereit. Alles bleibt auf diesem Gerät.', 'ok');
    return true;
  }

  function episodenUhrStoppen(episodeId) {
    var ident = textVon(episodeId);
    if (ident === '') return false;
    var z = zustandLesen();
    var p = prueflogik();
    var liste = episodenSichern(z);
    var i;
    var episode = null;
    for (i = 0; i < liste.length; i++) {
      if (istObjekt(liste[i]) && textVon(liste[i].id) === ident) { episode = liste[i]; break; }
    }
    if (!istObjekt(episode)) {
      for (i = 0; i < liste.length; i++) {
        if (istObjekt(liste[i]) && textVon(liste[i].symptomId) === ident && liste[i].endeTs === null) {
          episode = liste[i];
          break;
        }
      }
    }
    if (!istObjekt(episode)) {
      status('Diese Uhr ist nicht mehr da.', 'hinweis');
      return false;
    }
    var endeTs = zeitpunktJetzt();
    if (istFunktion(p, 'beendeEpisode')) {
      try {
        var ergebnis = p.beendeEpisode(episode.id, 'selbstBeendet', endeTs, z);
        if (istObjekt(ergebnis) && ergebnis.ok === true) {
          gespeichertWerden('sofort');
          ampelAktualisieren();
          bildschirmAuffrischen('schub');
          return true;
        }
      } catch (fehler) {
        /* der eigene Weg unten übernimmt */
      }
    }
    episode.endeTs = endeTs;
    episode.endGrund = 'selbstBeendet';
    gespeichertWerden('sofort');
    ampelAktualisieren();
    bildschirmAuffrischen('schub');
    return true;
  }

  /* ---------------- Fenster nach aussen ---------------- */

  var Bruecke = {
    umgebung: function () { return brueckeUmgebung(); },
    spracheStarten: function () { return brueckeSpracheStarten(); },
    spracheBeenden: function () { return brueckeSpracheBeenden(); },
    fingerabdruckPruefen: function () { return brueckeFingerabdruckPruefen(); },
    gesichtPruefen: function () { return brueckeGesichtPruefen(); },
    berichtDrucken: function (html) { return brueckeBerichtDrucken(html); },
    dateiSpeichern: function (name, base64, mimeTyp) { return brueckeDateiSpeichern(name, base64, mimeTyp); },
    teilen: function (titel, text, dateipfad) { return brueckeTeilen(titel, text, dateipfad); },
    erinnerungSetzen: function (id, zeitString, text, an) { return brueckeErinnerungSetzen(id, zeitString, text, an); },
    audioStarten: function () { return brueckeAudioStarten(); },
    audioStoppen: function () { return brueckeAudioStoppen(); }
  };

  var empfang = {
    sprachErgebnis: function (text) { return empfangSprachErgebnis(text); },
    fingerabdruckErgebnis: function (ok) { return empfangFingerabdruckErgebnis(ok); },
    gesichtErgebnis: function (ok) { return empfangFingerabdruckErgebnis(ok); },
    druckErgebnis: function (ok) {
      settingsInfoAnzeigen(wahrOderFalse(ok) ? 'Der Druckauftrag ist übergeben.' : 'Der Druckauftrag wurde abgebrochen.');
      return true;
    },
    dateiErgebnis: function (name, ok) { return empfangDateiErgebnis(name, ok); },
    audioErgebnis: function (base64, dauerSekunden) { return empfangAudioErgebnis(base64, dauerSekunden); }
  };

  var App = {
    version: '1.0',
    starten: function () { return starten(); },
    zustandLesen: function () { return zustandLesen(); },
    speichern: function (daten, grund) { return speichern(daten, grund); },
    bildschirmZeigen: function (name) { return bildschirmZeigen(name); },
    sperreZeigen: function () { return sperreZeigen(); },
    sperreVerstecken: function () { return sperreVerstecken(); },
    pinPruefen: function (eingabe, rueckgabe) { return pinPruefen(eingabe, rueckgabe); },
    einstellungenAufbauen: function () { return einstellungenAufbauen(); },
    erinnerungenSetzen: function () { return erinnerungenSetzen(); },
    ampelAktualisieren: function () { return ampelAktualisieren(); },
    backupExportieren: function () { return backupExportieren(); },
    backupImportieren: function (datei) { return backupImportieren(datei); },
    beispielDatenLaden: function () { return beispielDatenLaden(); },
    allesLoeschen: function () { return allesLoeschen(); },
    nachAenderung: function (art) { return nachAenderung(art); }
  };

  if (typeof window !== 'undefined' && window) {
    window.App = App;
    window.Bruecke = Bruecke;
    window.brueckeEmpfang = empfang;
  }

  /* ---------------- Einmal starten, sobald das Dokument bereit ist ---------------- */

  function bereitZumStart() {
    try {
      if (document.readyState === 'complete' || document.readyState === 'interactive') {
        if (!bereich.bereit) starten();
        return;
      }
      document.addEventListener('DOMContentLoaded', function () {
        if (!bereich.bereit) starten();
      });
    } catch (fehler) {
      /* ohne Dokument: der Aufruf von Hand bleibt der Weg */
      try {
        if (!bereich.bereit) starten();
      } catch (fehler2) { /* Startuebernahme liegt beim Nutzer der Datei */ }
    }
  }

  bereitZumStart();

/*---ENDE---*/
}());
