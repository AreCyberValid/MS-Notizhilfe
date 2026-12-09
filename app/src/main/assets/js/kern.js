/* =============================================================
 * SchubWaechter - kern.js
 * Fenster: window.Kern
 * Zustand laden/sparen (IndexedDB mit Fallback localStorage),
 * ID- und Datumshelfer, PIN-Hash (SHA-256 in reinem JavaScript),
 * optionale Verschluesselung (Stromchiffre), JSON-Backup und Import.
 * Keine Bibliotheken, keine ES-Module, kein Netzwerk, kein DOM.
 * Syntax: altes Android-WebView (nur var und Funktionsdeklarationen).
 * ============================================================= */
(function () {
  'use strict';

  var KERN_VERSION = '1.0.0';
  var DATEN_VERSION = 1;
  var APP_NAME = 'schubwaechter';
  var PIN_RUNDEN = 10000;
  var CHIFFRE_PRUEF = 4;
  var CHIFFRE_BLOCK = 32;
  var VERSCHLASSEL_PREFIX = 'SWZ1:';
  var SPAREN_VERZOEGERUNG = 400;
  var DB_NAME = 'schubwaechter';
  var DB_VERSION = 1;
  var STORE_NAME = 'zustand';
  var STORE_RUECKFALL = 'rueckfall';
  var DB_SCHLUESSEL = 'haupt';
  var LS_HAUPT = 'schubwaechter_zustand';
  var LS_RUECKFALL = 'schubwaechter_rueckfall';
  var DB_WARTETIME_MS = 3000;
  var SPEICHER_VOLL_TEXT = 'Speicher voll - bitte Backup machen und alte Sprachmemos löschen.';
  var MAX_ZAHL = 100000000000000;

  /* ---------------- Grundraendwerke ---------------- */

  function istListe(w) {
    return Object.prototype.toString.call(w) === '[object Array]';
  }

  function istObjekt(w) {
    return w !== null && typeof w === 'object' && !istListe(w);
  }

  function istWahr(w) {
    return w === true;
  }

  function textVon(w) {
    if (typeof w === 'string') return w;
    if (w === null || w === void 0) return '';
    if (typeof w === 'number' && !isFinite(w)) return '';
    return String(w);
  }

  function boolVon(w) {
    return w === true || w === 1 || w === 'true';
  }

  function zahlVon(w) {
    if (typeof w === 'number') {
      if (!isFinite(w)) return null;
      if (w > MAX_ZAHL) return MAX_ZAHL;
      if (w < -MAX_ZAHL) return -MAX_ZAHL;
      return w;
    }
    if (typeof w === 'string' && w !== '') {
      var g = parseFloat(w);
      if (!isFinite(g)) return null;
      if (g > MAX_ZAHL) return MAX_ZAHL;
      if (g < -MAX_ZAHL) return -MAX_ZAHL;
      return g;
    }
    return null;
  }

  function klemmZahl(w, min, max, standard) {
    var z = zahlVon(w);
    if (z === null) return standard;
    if (z < min) z = min;
    if (z > max) z = max;
    return z;
  }

  function klemmGanzzahl(w, min, max, standard) {
    var z = klemmZahl(w, min, max, standard);
    if (z === null) return null;
    return Math.round(z);
  }

  function zahlOderNull(w, min, max) {
    var z = zahlVon(w);
    if (z === null) return null;
    if (z < min) return null;
    if (z > max) z = max;
    return z;
  }

  function ganzzahlOderNull(w, min, max) {
    var z = klemmGanzzahl(w, min, max, null);
    return z;
  }

  function wahrOderFalse(w) {
    return w === true;
  }

  function zweierKomplement32(w) {
    if (w >= 0) return w;
    return 4294967296 + w;
  }

  function nachStringSchieben(w, n) {
    w = w >>> 0;
    if (n <= 0) return w;
    return Math.floor(w / (1 << n));
  }

  function fuktionsRest(w, teiler) {
    return w - Math.floor(w / teiler) * teiler;
  }

  function fuellen(value, width) {
    var t = '' + value;
    while (t.length < width) t = '0' + t;
    return t;
  }

  function sortierungNach(a, b) {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  var ZUFALL_BUCHSTABEN = 'abcdefghijklmnopqrstuvwxyz0123456789';

  function zufallsText(n) {
    var erg = '';
    var i;
    for (i = 0; i < n; i++) {
      erg += ZUFALL_BUCHSTABEN.charAt(Math.floor(Math.random() * ZUFALL_BUCHSTABEN.length));
    }
    return erg;
  }

  function neueIdAus(basis, zeitpunkt) {
    var b = textVon(basis);
    if (b === '') b = 'x';
    var z = zahlVon(zeitpunkt);
    if (z === null) z = Date.now();
    return b + Math.floor(z) + '_' + zufallsText(4);
  }

  /* ---------------- Zeit und Datum (immer lokal) ---------------- */

  function heute() {
    return datumVonZeitpunkt(Date.now());
  }

  function jetzt() {
    var d = new Date();
    return fuellen(d.getHours(), 2) + ':' + fuellen(d.getMinutes(), 2);
  }

  function datumVonZeitpunkt(ms) {
    var z = zahlVon(ms);
    var d = (z === null) ? new Date() : new Date(z);
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + '-' + fuellen(d.getMonth() + 1, 2) + '-' + fuellen(d.getDate(), 2);
  }

  function zeitpunktAusDatumUhrzeit(datum, uhrzeit) {
    var d = new Date(datum + 'T' + uhrzeit + ':00');
    var t = d.getTime();
    return isNaN(t) ? Date.now() : t;
  }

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

  function gueltigeUhrzeit(text) {
    var t = textVon(text);
    var treffer = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!treffer) return '';
    var std = parseInt(treffer[1], 10);
    var min = parseInt(treffer[2], 10);
    if (std < 0 || std > 23 || min < 0 || min > 59) return '';
    return fuellen(std, 2) + ':' + fuellen(min, 2);
  }

  /* ---------------- SHA-256 in reinem JavaScript ----------------
   * Die Konstanten werden aus den Quadrat- und Kubikwurzeln der
   * ersten 64 Primzahlen abgeleitet, nicht abgetippt.
   * -------------------------------------------------------------- */

  var PRIMZAHLEN = (function () {
    var erg = [];
    var k = 2;
    var teiler;
    var istPrim;
    while (erg.length < 64) {
      istPrim = true;
      teiler = 2;
      while (teiler * teiler <= k) {
        if (k % teiler === 0) { istPrim = false; break; }
        teiler++;
      }
      if (istPrim) erg.push(k);
      k++;
    }
    return erg;
  }());

  function ganzeQuadratwurzel(n) {
    var w = Math.floor(Math.sqrt(n));
    while (w * w > n) w--;
    while ((w + 1) * (w + 1) <= n) w++;
    return w;
  }

  function kubikwurzel(n) {
    var w = Math.round(Math.pow(n, 1 / 3));
    while (w * w * w > n) w--;
    while ((w + 1) * (w + 1) * (w + 1) <= n) w++;
    return w;
  }

  /* Rundenschluessel: Kubikwurzeln der ersten 64 Primzahlen. */
  var SHA_K = (function () {
    var erg = [];
    var i;
    var bruch;
    for (i = 0; i < 64; i++) {
      bruch = Math.pow(PRIMZAHLEN[i], 1 / 3) - kubikwurzel(PRIMZAHLEN[i]);
      if (bruch >= 1) bruch = bruch - 1;
      if (bruch < 0) bruch = 0;
      erg[i] = Math.floor(bruch * 4294967296) >>> 0;
    }
    return erg;
  }());

  /* Anfangswerte: Quadratwurzeln der ersten 8 Primzahlen. */
  var SHA_H = (function () {
    var erg = [];
    var i;
    var bruch;
    for (i = 0; i < 8; i++) {
      bruch = Math.sqrt(PRIMZAHLEN[i]) - ganzeQuadratwurzel(PRIMZAHLEN[i]);
      if (bruch >= 1) bruch = bruch - 1;
      if (bruch < 0) bruch = 0;
      erg[i] = Math.floor(bruch * 4294967296) >>> 0;
    }
    return erg;
  }());

  function sha_rechtsDrehen(w, n) {
    w = w >>> 0;
    return ((w >>> n) | (w << (32 - n))) >>> 0;
  }

  function sha_nachRechtsSchieben(w, n) {
    return (w >>> 0) >>> n;
  }

  function sha_ch(x, y, z) {
    return ((x & y) ^ (~x & z)) >>> 0;
  }

  function sha_maj(x, y, z) {
    return ((x & y) ^ (x & z) ^ (y & z)) >>> 0;
  }

  function sha_grossSigma0(x) {
    return (sha_rechtsDrehen(x, 2) ^ sha_rechtsDrehen(x, 13) ^ sha_rechtsDrehen(x, 22)) >>> 0;
  }

  function sha_grossSigma1(x) {
    return (sha_rechtsDrehen(x, 6) ^ sha_rechtsDrehen(x, 11) ^ sha_rechtsDrehen(x, 25)) >>> 0;
  }

  function sha_kleinSigma0(x) {
    return (sha_rechtsDrehen(x, 7) ^ sha_rechtsDrehen(x, 18) ^ sha_nachRechtsSchieben(x, 3)) >>> 0;
  }

  function sha_kleinSigma1(x) {
    return (sha_rechtsDrehen(x, 17) ^ sha_rechtsDrehen(x, 19) ^ sha_nachRechtsSchieben(x, 10)) >>> 0;
  }

  function SHA256() {
    this.w = [];
    this.wL = 0;
    this.nachrichtenLaenge = 0;
    this.bloeckeGezaehlt = -1;
    var i;
    this.h = [];
    for (i = 0; i < 8; i++) this.h[i] = SHA_H[i];
  }

  SHA256.prototype.zuruecksetzen = function () {
    var i;
    for (i = 0; i < 8; i++) this.h[i] = SHA_H[i];
    this.w = [];
    this.wL = 0;
    this.nachrichtenLaenge = 0;
    this.bloeckeGezaehlt = -1;
    return this;
  };

  SHA256.prototype.verarbeiteBlock = function (p, off) {
    var w = this.w;
    var i;
    var t0;
    var t1;
    var a = this.h[0];
    var b = this.h[1];
    var c = this.h[2];
    var d = this.h[3];
    var e = this.h[4];
    var f = this.h[5];
    var g = this.h[6];
    var hh = this.h[7];
    for (i = 0; i < 16; i++) {
      w[i] = ((p[off + i * 4] << 24) | (p[off + i * 4 + 1] << 16) | (p[off + i * 4 + 2] << 8) | p[off + i * 4 + 3]) >>> 0;
    }
    for (i = 16; i < 64; i++) {
      w[i] = (sha_kleinSigma1(w[i - 2]) + w[i - 7] + sha_kleinSigma0(w[i - 15]) + w[i - 16]) >>> 0;
    }
    for (i = 0; i < 64; i++) {
      t1 = (hh + sha_grossSigma1(e) + sha_ch(e, f, g) + SHA_K[i] + w[i]) >>> 0;
      t0 = (sha_grossSigma0(a) + sha_maj(a, b, c)) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t0) >>> 0;
    }
    this.h[0] = (this.h[0] + a) >>> 0;
    this.h[1] = (this.h[1] + b) >>> 0;
    this.h[2] = (this.h[2] + c) >>> 0;
    this.h[3] = (this.h[3] + d) >>> 0;
    this.h[4] = (this.h[4] + e) >>> 0;
    this.h[5] = (this.h[5] + f) >>> 0;
    this.h[6] = (this.h[6] + g) >>> 0;
    this.h[7] = (this.h[7] + hh) >>> 0;
    this.bloeckeGezaehlt++;
  };

  SHA256.prototype.hinzufuegen = function (bytes) {
    var i;
    var auf = this.wL;
    for (i = 0; i < bytes.length; i++) {
      this.w[auf] = bytes[i] & 255;
      auf++;
      this.nachrichtenLaenge++;
      if (auf === 64) {
        this.verarbeiteBlock(this.w, 0);
        auf = 0;
      }
    }
    this.wL = auf;
    return this;
  };

  SHA256.prototype.fertigeLaenge = function () {
    return Math.floor((this.nachrichtenLaenge + 8) / 64) * 64 + 64;
  };

  SHA256.prototype.abschliessen = function (felder) {
    if (this.w === null) this.zuruecksetzen();
    var gesamtBytes = this.nachrichtenLaenge;
    var bitLaenge = gesamtBytes * 8;
    var polster = this.fertigeLaenge() - gesamtBytes - 9;
    var i;
    var fuenfUndachtzig = [128];
    var nullen = [];
    for (i = 0; i < polster; i++) nullen.push(0);
    var laengeBytes = [];
    var hoch = Math.floor(bitLaenge / 4294967296);
    var tief = fuktionsRest(bitLaenge, 4294967296);
    for (i = 0; i < 4; i++) laengeBytes.push(Math.floor(hoch / (1 << (24 - i * 8))) & 255);
    for (i = 0; i < 4; i++) laengeBytes.push(Math.floor(tief / (1 << (24 - i * 8))) & 255);
    this.hinzufuegen(fuenfUndachtzig);
    if (polster > 0) this.hinzufuegen(nullen);
    this.hinzufuegen(laengeBytes);
    var out = felder || [];
    for (i = 0; i < 8; i++) {
      out.push(Math.floor(this.h[i] / 16777216) & 255);
      out.push(Math.floor(this.h[i] / 65536) & 255);
      out.push(Math.floor(this.h[i] / 256) & 255);
      out.push(this.h[i] & 255);
    }
    this.zuruecksetzen();
    return out;
  };

  SHA256.prototype.hexVonText = function (text) {
    this.hinzufuegen(utf8Bytes(text));
    return this.hexVomErgebnis(this.abschliessen(null));
  };

  SHA256.prototype.hexVomErgebnis = function (out) {
    var hex = '0123456789abcdef';
    var s = '';
    var i;
    var b;
    for (i = 0; i < out.length; i++) {
      b = out[i] & 255;
      s += hex.charAt(b >> 4) + hex.charAt(b & 15);
    }
    return s;
  };

  SHA256.prototype.hexVonBytes = function (bytes) {
    this.hinzufuegen(bytes);
    return this.hexVomErgebnis(this.abschliessen(null));
  };

  var sha_werkzeug = new SHA256();

  function sha256Hex(text) {
    return sha_werkzeug.hexVonText(text);
  }

  function sha256HexBytes(bytes) {
    return sha_werkzeug.hexVonBytes(bytes);
  }

  /* ---------------- Zeichensaetze aus PLAN.md ---------------- */

  var REGIONEN = ['kopf', 'nacken', 'brust', 'bauch', 'ruecken', 'becken',
    'armLinks', 'armRechts', 'handLinks', 'handRechts',
    'beinLinks', 'beinRechts', 'fussLinks', 'fussRechts', 'unklar'];

  var EINSCHRAENKUNGEN = ['gehrstreckeVerkuerzt', 'hilfsmittelNoetig', 'pauseErzwungen',
    'arbeitAbgebrochen', 'treppenNichtMoeglich', 'autoFahrenNichtMoeglich',
    'sozialReduziert', 'schlafUnterbrochen', 'pflegeErschwert', 'keine'];

  var AUSLOESER = ['hitze', 'infekt', 'schlechterSchlaf', 'stress'];

  var SYMPTOM_STATUS = ['neu', 'bekanntAufgeflammt'];

  var ENDE_GRUENDE = ['nutzer', 'automatisch'];

  var MEDI_ARTEN = ['dmt', 'bedarf', 'sonstig'];

  var MEDI_RHYTHMEN = ['taeglich', 'woechentlich', 'monatlich', 'nachBedarf'];

  var EINNAHME_STATUS = ['genommen', 'ausgelassen', 'verzoegert'];

  var TERMIN_ARTEN = ['mrt', 'infusion', 'blutkontrolle', 'kortisonstoss', 'arzttermin', 'reha'];

  var NEUE_LESIONEN = ['ja', 'nein', 'unbekannt'];

  var SCHRIFT_STUFEN = ['kompakt', 'normal', 'gross', 'riesig'];
  var AUTO_SPERRE_WAHL = ['sofort', 'minute', 'manuell'];
  var KNOPF_STIL_WAHL = ['glas', 'pill', 'dezent'];
  var BERICHT_ZEITRAUM_WAHL = ['7', '30', '90', 'alle', 'eigen'];

  var AUDIO_QUELLEN = ['android', 'browser'];

  /* Standard-Symptomkatalog mit den festen IDs aus PLAN.md 2.6. */
  var STANDARD_SYMPTOME = [
    { id: 'paraesthoesen', name: 'Kribbeln und Taubheit' },
    { id: 'sehstoerungen', name: 'Sehstörungen' },
    { id: 'gehenGleichgewicht', name: 'Gehen und Gleichgewicht' },
    { id: 'muskelschwaercheSpastik', name: 'Muskelschwäche und Spastik' },
    { id: 'nervenschmerzMsHug', name: 'Nervenschmerz und MS-Umklammerung' },
    { id: 'blaseDarm', name: 'Blase und Darm' },
    { id: 'konzentrationGedaechtnis', name: 'Konzentration und Gedächtnis' },
    { id: 'stimmungReizbarkeit', name: 'Stimmung und Reizbarkeit' }
  ];

  /* ---------------- Aufbau und Reinigung der Datensaetze ---------------- */

  function codesNormalisieren(rohwerte, erlaubt) {
    var out = [];
    if (!istListe(rohwerte)) return out;
    var i;
    var j;
    var treffer = false;
    for (i = 0; i < rohwerte.length; i++) {
      var wert = textVon(rohwerte[i]);
      if (wert === '') continue;
      treffer = false;
      for (j = 0; j < erlaubt.length; j++) {
        if (erlaubt[j] === wert) { treffer = true; break; }
      }
      if (!treffer) continue;
      treffer = false;
      for (j = 0; j < out.length; j++) {
        if (out[j] === wert) { treffer = true; break; }
      }
      if (!treffer) out.push(wert);
    }
    return out;
  }

  function enumWaehlen(wert, erlaubt, standard) {
    var t = textVon(wert);
    var i;
    for (i = 0; i < erlaubt.length; i++) {
      if (erlaubt[i] === t) return t;
    }
    return standard;
  }

  function zeitpunktNormalisieren(wert) {
    var z = zahlVon(wert);
    if (z === null || z <= 0) return Date.now();
    return Math.floor(z);
  }

  function zeitpunktOderNull(wert) {
    var z = zahlVon(wert);
    if (z === null) return null;
    if (z <= 0) return null;
    return Math.floor(z);
  }

  function standardSymptomProtokoll() {
    return {
      symptomId: '',
      intensitaet: 5,
      regionen: [],
      status: 'neu',
      einschraenkungen: [],
      haltAngegeben: false,
      endeAngegeben: false
    };
  }

  function normalisiereSymptomProtokoll(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardSymptomProtokoll();
    e.symptomId = textVon(raw.symptomId);
    if (e.symptomId === '') return null;
    e.intensitaet = klemmGanzzahl(raw.intensitaet, 1, 10, 5);
    if (e.intensitaet === null) e.intensitaet = 5;
    e.regionen = codesNormalisieren(raw.regionen, REGIONEN);
    e.status = enumWaehlen(raw.status, SYMPTOM_STATUS, 'neu');
    e.einschraenkungen = codesNormalisieren(raw.einschraenkungen, EINSCHRAENKUNGEN);
    e.haltAngegeben = wahrOderFalse(raw.haltAngegeben);
    e.endeAngegeben = wahrOderFalse(raw.endeAngegeben);
    return e;
  }

  function standardEintrag() {
    return {
      id: '',
      datum: '',
      uhrzeit: '',
      timestamp: 0,
      koerperErschoepfung: null,
      geistigeErschoepfung: null,
      schlafDauerStunde: null,
      stressPegel: null,
      fieber: false,
      temperaturCelsius: null,
      ausloeser: [],
      symptome: [],
      badDayModus: false,
      geaendertTs: 0
    };
  }

  function normalisiereEintrag(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardEintrag();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'e' + Date.now() + '_' + zufallsText(4);
    e.datum = gueltigesDatum(raw.datum);
    e.uhrzeit = gueltigeUhrzeit(raw.uhrzeit);
    e.timestamp = zeitpunktNormalisieren(raw.timestamp);
    e.koerperErschoepfung = ganzzahlOderNull(raw.koerperErschoepfung, 0, 10);
    e.geistigeErschoepfung = ganzzahlOderNull(raw.geistigeErschoepfung, 0, 10);
    e.schlafDauerStunde = zahlOderNull(raw.schlafDauerStunde, 0, 24);
    e.stressPegel = ganzzahlOderNull(raw.stressPegel, 0, 10);
    e.fieber = wahrOderFalse(raw.fieber);
    e.temperaturCelsius = zahlOderNull(raw.temperaturCelsius, 30, 45);
    e.ausloeser = codesNormalisieren(raw.ausloeser, AUSLOESER);
    e.symptome = [];
    var proto;
    if (istListe(raw.symptome)) {
      var i;
      for (i = 0; i < raw.symptome.length; i++) {
        proto = normalisiereSymptomProtokoll(raw.symptome[i]);
        if (proto) e.symptome.push(proto);
      }
    }
    e.badDayModus = wahrOderFalse(raw.badDayModus);
    e.geaendertTs = zeitpunktNormalisieren(raw.geaendertTs);
    if (e.datum === '' && e.uhrzeit === '') {
      e.datum = datumVonZeitpunkt(e.timestamp);
      e.uhrzeit = '00:00';
    }
    return e;
  }

  function standardSymptom() {
    return { id: '', name: '', standard: false, aktiv: true };
  }

  function normalisiereSymptom(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardSymptom();
    e.id = textVon(raw.id);
    if (e.id === '') return null;
    e.name = textVon(raw.name);
    if (e.name === '') e.name = e.id;
    e.standard = wahrOderFalse(raw.standard);
    e.aktiv = (raw.aktiv === void 0) ? true : wahrOderFalse(raw.aktiv);
    return e;
  }

  function standardEpisode() {
    return {
      id: '',
      symptomId: '',
      symptomName: '',
      startTs: 0,
      startStatus: 'neu',
      letzteBestaetigungTs: 0,
      endeTs: null,
      endGrund: null,
      notiz: ''
    };
  }

  function normalisiereEpisode(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardEpisode();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'p' + Date.now() + '_' + zufallsText(4);
    e.symptomId = textVon(raw.symptomId);
    if (e.symptomId === '') return null;
    e.symptomName = textVon(raw.symptomName);
    e.startTs = zeitpunktNormalisieren(raw.startTs);
    e.startStatus = enumWaehlen(raw.startStatus, SYMPTOM_STATUS, 'neu');
    e.letzteBestaetigungTs = zeitpunktNormalisieren(raw.letzteBestaetigungTs);
    if (e.letzteBestaetigungTs < e.startTs) e.letzteBestaetigungTs = e.startTs;
    e.endeTs = zeitpunktOderNull(raw.endeTs);
    e.endGrund = (raw.endGrund === null || raw.endGrund === void 0)
      ? null
      : enumWaehlen(raw.endGrund, ENDE_GRUENDE, null);
    if (e.endeTs === null) e.endGrund = null;
    e.notiz = textVon(raw.notiz);
    return e;
  }

  function standardMedikament() {
    return {
      id: '',
      name: '',
      wirkstoff: '',
      art: 'sonstig',
      einnahmeRhythmus: 'taeglich',
      planZeit: '',
      aktiv: true,
      hinweis: ''
    };
  }

  function normalisiereMedikament(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardMedikament();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'm' + Date.now() + '_' + zufallsText(4);
    e.name = textVon(raw.name);
    if (e.name === '') return null;
    e.wirkstoff = textVon(raw.wirkstoff);
    e.art = enumWaehlen(raw.art, MEDI_ARTEN, 'sonstig');
    e.einnahmeRhythmus = enumWaehlen(raw.einnahmeRhythmus, MEDI_RHYTHMEN, 'taeglich');
    e.planZeit = gueltigeUhrzeit(raw.planZeit);
    e.aktiv = (raw.aktiv === void 0) ? true : wahrOderFalse(raw.aktiv);
    e.hinweis = textVon(raw.hinweis);
    return e;
  }

  function standardEinnahme() {
    return {
      id: '',
      medikamentId: '',
      datum: '',
      uhrzeit: '',
      status: 'genommen',
      grund: '',
      nebenwirkung: ''
    };
  }

  function normalisiereEinnahme(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardEinnahme();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'n' + Date.now() + '_' + zufallsText(4);
    e.medikamentId = textVon(raw.medikamentId);
    if (e.medikamentId === '') return null;
    e.datum = gueltigesDatum(raw.datum);
    if (e.datum === '') return null;
    e.uhrzeit = gueltigeUhrzeit(raw.uhrzeit);
    e.status = enumWaehlen(raw.status, EINNAHME_STATUS, 'genommen');
    if (e.status === 'genommen') e.grund = '';
    else e.grund = textVon(raw.grund);
    e.nebenwirkung = textVon(raw.nebenwirkung);
    return e;
  }

  function standardErgebnis() {
    return {
      kontrastmittel: null,
      neueLaesionen: 'unbekannt',
      befundText: '',
      werteText: '',
      kortisonMilligramm: null
    };
  }

  function standardTermin() {
    return {
      id: '',
      art: 'arzttermin',
      datum: '',
      uhrzeit: '',
      erinnerungTageVor: 1,
      erledigt: false,
      ergebnis: standardErgebnis()
    };
  }

  function normalisiereTermin(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardTermin();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 't' + Date.now() + '_' + zufallsText(4);
    e.art = enumWaehlen(raw.art, TERMIN_ARTEN, 'arzttermin');
    e.datum = gueltigesDatum(raw.datum);
    if (e.datum === '') return null;
    e.uhrzeit = gueltigeUhrzeit(raw.uhrzeit);
    e.erinnerungTageVor = klemmGanzzahl(raw.erinnerungTageVor, 0, 365, 1);
    if (e.erinnerungTageVor === null) e.erinnerungTageVor = 1;
    e.erledigt = wahrOderFalse(raw.erledigt);
    var er = istObjekt(raw.ergebnis) ? raw.ergebnis : {};
    e.ergebnis = standardErgebnis();
    e.ergebnis.kontrastmittel = (er.kontrastmittel === void 0 || er.kontrastmittel === null)
      ? null
      : wahrOderFalse(er.kontrastmittel);
    e.ergebnis.neueLaesionen = enumWaehlen(er.neueLaesionen, NEUE_LESIONEN, 'unbekannt');
    e.ergebnis.befundText = textVon(er.befundText);
    e.ergebnis.werteText = textVon(er.werteText);
    e.ergebnis.kortisonMilligramm = zahlOderNull(er.kortisonMilligramm, 0, 100000);
    return e;
  }

  function standardNotiz() {
    return {
      id: '',
      timestamp: 0,
      text: '',
      fragenAnArzt: false,
      beantwortet: false,
      audioId: ''
    };
  }

  function normalisiereNotiz(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardNotiz();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'z' + Date.now() + '_' + zufallsText(4);
    e.timestamp = zeitpunktNormalisieren(raw.timestamp);
    e.text = textVon(raw.text);
    e.fragenAnArzt = wahrOderFalse(raw.fragenAnArzt);
    e.beantwortet = wahrOderFalse(raw.beantwortet);
    e.audioId = textVon(raw.audioId);
    if (e.text === '' && e.audioId === '') return null;
    return e;
  }

  function standardAudio() {
    return {
      id: '',
      timestamp: 0,
      dauerSekunden: 0,
      mimeTyp: 'audio/webm',
      datenBase64: '',
      quelle: 'browser'
    };
  }

  function normalisiereAudio(raw) {
    if (!istObjekt(raw)) return null;
    var e = standardAudio();
    e.id = textVon(raw.id);
    if (e.id === '') e.id = 'a' + Date.now() + '_' + zufallsText(4);
    e.timestamp = zeitpunktNormalisieren(raw.timestamp);
    e.dauerSekunden = klemmGanzzahl(raw.dauerSekunden, 0, 86400, 0);
    if (e.dauerSekunden === null) e.dauerSekunden = 0;
    e.mimeTyp = textVon(raw.mimeTyp);
    if (e.mimeTyp === '') e.mimeTyp = 'audio/webm';
    e.datenBase64 = textVon(raw.datenBase64);
    e.quelle = enumWaehlen(raw.quelle, AUDIO_QUELLEN, 'browser');
    if (e.datenBase64 === '') return null;
    return e;
  }

  /* ---------------- Wurzel: Einstellungen und Standard-Zustand ---------------- */

  function standardEinstellungen() {
    return {
      dunkelModus: true,
      schriftStufe: 'normal',
      badDayImmer: false,
      erinnerungAktiv: true,
      erinnerungZeit: '20:00',
      erinnerungMedikamentAktiv: true,
      pinHash: '',
      pinSalt: '',
      pinErfolglosAnzahl: 0,
      verschluesselungAktiv: false,
      fingerabdruckAktiv: false,
      sperreAktiv: true,
      facescanAktiv: false,
      autoSperre: 'minute',
      knopfStil: 'glas',
      berichtZeitraum: '30',
      berichtVon: '',
      berichtBis: '',
      zuletzteSperreTs: null,
      /* Ergaenzungen (nicht in PLAN.md 2.8): */
      pinRunden: PIN_RUNDEN,
      backupTs: null,
      zuletztGespeichertTs: null
    };
  }

  function normalisiereEinstellungen(raw) {
    var e = standardEinstellungen();
    if (!istObjekt(raw)) return e;
    e.dunkelModus = (raw.dunkelModus === void 0) ? true : wahrOderFalse(raw.dunkelModus);
    e.schriftStufe = enumWaehlen(raw.schriftStufe, SCHRIFT_STUFEN, 'normal');
    e.badDayImmer = wahrOderFalse(raw.badDayImmer);
    e.erinnerungAktiv = (raw.erinnerungAktiv === void 0) ? true : wahrOderFalse(raw.erinnerungAktiv);
    e.erinnerungZeit = gueltigeUhrzeit(raw.erinnerungZeit);
    if (e.erinnerungZeit === '') e.erinnerungZeit = '20:00';
    e.erinnerungMedikamentAktiv = (raw.erinnerungMedikamentAktiv === void 0)
      ? true
      : wahrOderFalse(raw.erinnerungMedikamentAktiv);
    e.pinHash = textVon(raw.pinHash);
    e.pinSalt = textVon(raw.pinSalt);
    e.pinErfolglosAnzahl = klemmGanzzahl(raw.pinErfolglosAnzahl, 0, 1000, 0);
    if (e.pinErfolglosAnzahl === null) e.pinErfolglosAnzahl = 0;
    e.verschluesselungAktiv = wahrOderFalse(raw.verschluesselungAktiv);
    e.fingerabdruckAktiv = wahrOderFalse(raw.fingerabdruckAktiv);
    e.sperreAktiv = (raw.sperreAktiv === void 0) ? true : wahrOderFalse(raw.sperreAktiv);
    e.facescanAktiv = wahrOderFalse(raw.facescanAktiv);
    e.autoSperre = enumWaehlen(raw.autoSperre, AUTO_SPERRE_WAHL, 'minute');
    e.knopfStil = enumWaehlen(raw.knopfStil, KNOPF_STIL_WAHL, 'glas');
    e.berichtZeitraum = enumWaehlen(raw.berichtZeitraum, BERICHT_ZEITRAUM_WAHL, '30');
    e.berichtVon = gueltigesDatum(raw.berichtVon);
    e.berichtBis = gueltigesDatum(raw.berichtBis);
    e.zuletzteSperreTs = zeitpunktOderNull(raw.zuletzteSperreTs);
    var runden = klemmGanzzahl(raw.pinRunden, 1000, 2000000, PIN_RUNDEN);
    e.pinRunden = (runden === null) ? PIN_RUNDEN : runden;
    e.backupTs = zeitpunktOderNull(raw.backupTs);
    e.zuletztGespeichertTs = zeitpunktOderNull(raw.zuletztGespeichertTs);
    return e;
  }

  function standardZustand() {
    var symptome = [];
    var i;
    var grund;
    var kopie;
    for (i = 0; i < STANDARD_SYMPTOME.length; i++) {
      grund = STANDARD_SYMPTOME[i];
      kopie = standardSymptom();
      kopie.id = grund.id;
      kopie.name = grund.name;
      kopie.standard = true;
      kopie.aktiv = true;
      symptome.push(kopie);
    }
    return {
      version: DATEN_VERSION,
      eintraege: [],
      symptome: symptome,
      episoden: [],
      medikamente: [],
      einnahmen: [],
      termine: [],
      notizen: [],
      audio: [],
      einstellungen: standardEinstellungen()
    };
  }

  function kopiereZustand(z) {
    return JSON.parse(JSON.stringify(z));
  }

  var SAMMLUNGS_NORMALISIERER = [
    ['eintraege', normalisiereEintrag],
    ['symptome', normalisiereSymptom],
    ['episoden', normalisiereEpisode],
    ['medikamente', normalisiereMedikament],
    ['einnahmen', normalisiereEinnahme],
    ['termine', normalisiereTermin],
    ['notizen', normalisiereNotiz],
    ['audio', normalisiereAudio]
  ];

  function zaehlungStart() {
    return { uebernommen: 0, uebersprungen: 0 };
  }

  /* Reinigt einen geloesten oder importierten Zustand.
   * pflegeStandard: bei falscher Struktur Standardkatalog und Standard-
   * einstellungen einsetzen (fur geloosten Speicher), sonst leer lassen
   * (fur Import, damit die Backup-Daten genau bernommen werden). */
  function reinigeDaten(roh, zaehlung, pflegeStandard) {
    var ziel = standardZustand();
    if (!istObjekt(roh)) {
      if (zaehlung) zaehlung.uebersprungen++;
      return ziel;
    }
    var i;
    var j;
    var paar;
    var liste;
    var element;
    var gefiltert;
    var symptomeGrundlos = true;
    for (i = 0; i < SAMMLUNGS_NORMALISIERER.length; i++) {
      paar = SAMMLUNGS_NORMALISIERER[i];
      liste = roh[paar[0]];
      gefiltert = [];
      if (istListe(liste)) {
        for (j = 0; j < liste.length; j++) {
          element = paar[1](liste[j]);
          if (element === null) {
            if (zaehlung) zaehlung.uebersprungen++;
          } else {
            gefiltert.push(element);
            if (zaehlung) zaehlung.uebernommen++;
          }
        }
      } else if (liste !== void 0 && liste !== null) {
        if (zaehlung) zaehlung.uebersprungen++;
      }
      if (paar[0] === 'symptome' && gefiltert.length > 0) symptomeGrundlos = false;
      ziel[paar[0]] = gefiltert;
    }
    if (pflegeStandard && symptomeGrundlos) {
      ziel.symptome = standardZustand().symptome;
    }
    ziel.einstellungen = normalisiereEinstellungen(roh.einstellungen);
    ziel.version = DATEN_VERSION;
    sortiereSammlungen(ziel);
    return ziel;
  }

  function sortiereSammlungen(z) {
    z.eintraege.sort(function (a, b) { return sortierungNach(a.datum, b.datum); });
    z.einnahmen.sort(function (a, b) {
      return sortierungNach(a.datum + a.uhrzeit, b.datum + b.uhrzeit);
    });
    z.termine.sort(function (a, b) {
      return sortierungNach(a.datum + a.uhrzeit, b.datum + b.uhrzeit);
    });
    z.notizen.sort(function (a, b) { return sortierungNach(b.timestamp, a.timestamp); });
    z.audio.sort(function (a, b) { return sortierungNach(b.timestamp, a.timestamp); });
    z.episoden.sort(function (a, b) { return sortierungNach(a.startTs, b.startTs); });
  }

  /* ---------------- Eintrag je Datum: ergaenzen statt ersetzen ---------------- */

  function eintragFuerDatum(z, datum) {
    var d = gueltigesDatum(datum);
    if (d === '') d = heute();
    var i;
    var e;
    for (i = 0; i < z.eintraege.length; i++) {
      if (z.eintraege[i].datum === d) return z.eintraege[i];
    }
    e = standardEintrag();
    e.id = neueIdAus('e', Date.now());
    e.datum = d;
    e.uhrzeit = jetzt();
    e.timestamp = Date.now();
    e.geaendertTs = e.timestamp;
    z.eintraege.push(e);
    sortiereSammlungen(z);
    return e;
  }

  function fuehreSymptomListen(alt, neu) {
    var out = [];
    var i;
    var j;
    var treffer;
    for (i = 0; i < alt.length; i++) out.push(alt[i]);
    for (i = 0; i < neu.length; i++) {
      treffer = -1;
      for (j = 0; j < out.length; j++) {
        if (out[j].symptomId === neu[i].symptomId) { treffer = j; break; }
      }
      if (treffer >= 0) out[treffer] = neu[i];
      else out.push(neu[i]);
    }
    return out;
  }

  /* Ergaenzt den vorhandenen Tageseintrag, ersetzt ihn nicht. */
  function mergeEintrag(alt, neu) {
    var e = normalisiereEintrag(neu);
    if (e === null) return normalisiereEintrag(alt) || standardEintrag();
    var a = normalisiereEintrag(alt) || standardEintrag();
    var felder = ['koerperErschoepfung', 'geistigeErschoepfung', 'schlafDauerStunde',
      'stressPegel', 'temperaturCelsius'];
    var i;
    var feld;
    e.id = a.id;
    e.datum = a.datum;
    e.timestamp = a.timestamp;
    for (i = 0; i < felder.length; i++) {
      feld = felder[i];
      if (e[feld] === null && a[feld] !== null) e[feld] = a[feld];
    }
    e.fieber = a.fieber || e.fieber;
    e.badDayModus = a.badDayModus || e.badDayModus;
    e.ausloeser = codesNormalisieren(a.ausloeser.concat(e.ausloeser), AUSLOESER);
    e.symptome = fuehreSymptomListen(a.symptome, e.symptome);
    e.uhrzeit = jetzt();
    e.geaendertTs = Date.now();
    return e;
  }

  function setzeTagesEintrag(z, eintrag) {
    var d = gueltigesDatum(eintrag.datum);
    if (d === '') d = heute();
    var i;
    var gefunden = null;
    var idx = -1;
    var e;
    for (i = 0; i < z.eintraege.length; i++) {
      if (z.eintraege[i].datum === d) { gefunden = z.eintraege[i]; idx = i; break; }
    }
    if (gefunden === null) {
      e = normalisiereEintrag(eintrag) || standardEintrag();
      e.datum = d;
      if (e.id === '') e.id = neueIdAus('e', Date.now());
      z.eintraege.push(e);
    } else {
      z.eintraege[idx] = mergeEintrag(gefunden, eintrag);
    }
    sortiereSammlungen(z);
    return idx >= 0 ? z.eintraege[idx] : z.eintraege[z.eintraege.length - 1];
  }

  function loescheAusSammlungen(z, sammlungsName, id) {
    var liste = z[sammlungsName];
    if (!istListe(liste)) return 0;
    var entfernt = 0;
    var i;
    for (i = liste.length - 1; i >= 0; i--) {
      if (liste[i] && liste[i].id === id) { liste.splice(i, 1); entfernt++; }
    }
    return entfernt;
  }

  /* ---------------- Textumwandlungen (UTF-8, JSON, Basis64) ---------------- */

  function utf8Bytes(text) {
    var out = [];
    var t = textVon(text);
    var i = 0;
    var code;
    var pair;
    while (i < t.length) {
      code = t.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < t.length) {
        pair = t.charCodeAt(i + 1);
        if (pair >= 0xdc00 && pair <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (pair - 0xdc00);
          out.push(0xf0 | (code >> 18));
          out.push(0x80 | ((code >> 12) & 0x3f));
          out.push(0x80 | ((code >> 6) & 0x3f));
          out.push(0x80 | (code & 0x3f));
          i += 2;
          continue;
        }
      }
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6));
        out.push(0x80 | (code & 0x3f));
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        out.push(0xef, 0xbf, 0xbd);
      } else {
        out.push(0xe0 | (code >> 12));
        out.push(0x80 | ((code >> 6) & 0x3f));
        out.push(0x80 | (code & 0x3f));
      }
      i++;
    }
    return out;
  }

  function basis64AusText(text) {
    var bytes = utf8Bytes(text);
    var code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var out = '';
    var i;
    var d1;
    var d2;
    var d3;
    for (i = 0; i < bytes.length; i += 3) {
      d1 = bytes[i];
      d2 = (i + 1 < bytes.length) ? bytes[i + 1] : -1;
      d3 = (i + 2 < bytes.length) ? bytes[i + 2] : -1;
      out += code.charAt(d1 >> 2);
      if (d2 < 0) {
        out += code.charAt((d1 & 3) << 4) + '==';
      } else if (d3 < 0) {
        out += code.charAt(((d1 & 3) << 4) | (d2 >> 4)) + code.charAt((d2 & 15) << 2) + '=';
      } else {
        out += code.charAt(((d1 & 3) << 4) | (d2 >> 4)) +
          code.charAt(((d2 & 15) << 2) | (d3 >> 6)) + code.charAt(d3 & 63);
      }
    }
    return out;
  }

  function jsonFlucht(text) {
    var t = textVon(text);
    var out = '';
    var i;
    var c;
    for (i = 0; i < t.length; i++) {
      c = t.charCodeAt(i);
      if (c === 34) out += '\\"';
      else if (c === 92) out += '\\\\';
      else if (c === 10) out += '\\n';
      else if (c === 13) out += '\\r';
      else if (c === 9) out += '\\t';
      else if (c === 8) out += '\\b';
      else if (c === 12) out += '\\f';
      else if (c < 32 || c > 126) out += '\\u' + fuellen(c.toString(16), 4);
      else out += t.charAt(i);
    }
    return out;
  }

  function asciiJson(wert, ebenen) {
    var t = ebenen || 0;
    var pad = '';
    var padKind = '';
    var i;
    var teile;
    var key;
    if (wert === null) return 'null';
    if (wert === true) return 'true';
    if (wert === false) return 'false';
    if (typeof wert === 'number') {
      if (!isFinite(wert)) return 'null';
      return '' + wert;
    }
    if (typeof wert === 'string') return '"' + jsonFlucht(wert) + '"';
    if (istListe(wert)) {
      if (wert.length === 0) return '[]';
      for (i = 0; i < t; i++) pad += '  ';
      padKind = '\n' + pad;
      teile = [];
      for (i = 0; i < wert.length; i++) teile.push(pad + '  ' + asciiJson(wert[i], t + 1));
      return '[' + padKind + teile.join(',' + padKind) + '\n' + pad + ']';
    }
    if (istObjekt(wert)) {
      teile = [];
      for (key in wert) {
        if (!Object.prototype.hasOwnProperty.call(wert, key)) continue;
        if (wert[key] === void 0) continue;
        teile.push(':' + asciiJson(wert[key], t + 1));
        teile[teile.length - 1] = '"' + jsonFlucht(key) + '"' + teile[teile.length - 1];
      }
      if (teile.length === 0) return '{}';
      for (i = 0; i < t; i++) pad += '  ';
      padKind = '\n' + pad;
      return '{' + padKind + teile.join(',' + padKind) + '\n' + pad + '}';
    }
    return 'null';
  }

  function datenAusText(text) {
    var roh = JSON.parse(text);
    if (!istObjekt(roh)) throw new Error('kaputt');
    return roh;
  }

  /* ---------------- PIN-Kette und Stromchiffre ---------------- */

  function pinKetteHex(pin, salt, runden) {
    var bytes = utf8Bytes(textVon(salt) + ':' + textVon(pin));
    var sha = new SHA256();
    var digest = sha.hinzufuegen(bytes).abschliessen(null);
    var anzahl = zahlVon(runden);
    if (anzahl === null || anzahl < 1) anzahl = PIN_RUNDEN;
    anzahl = Math.floor(anzahl);
    var r;
    for (r = 1; r < anzahl; r++) {
      sha.zuruecksetzen();
      digest = sha.hinzufuegen(digest).abschliessen(null);
    }
    return sha.hexVomErgebnis(digest);
  }

  function kestromErzeuge(salt, pin, runden, anzahlBytes) {
    var start = utf8Bytes(textVon(salt) + ':' + textVon(pin));
    var sha = new SHA256();
    var t = [];
    var blockNr = 0;
    var kopie;
    var i;
    var k = zahlVon(runden);
    if (k === null || k < 1) k = PIN_RUNDEN;
    k = Math.floor(k);
    while (t.length < anzahlBytes && blockNr < k) {
      sha.zuruecksetzen();
      sha.hinzufuegen(start);
      sha.hinzufuegen([
        Math.floor(blockNr / 16777216) & 255,
        Math.floor(blockNr / 65536) & 255,
        Math.floor(blockNr / 256) & 255,
        blockNr & 255
      ]);
      t = t.concat(sha.abschliessen(null));
      blockNr++;
    }
    var f = [];
    var wiederholung = 0;
    var rest = anzahlBytes - t.length;
    if (rest > 0) {
      kopie = t.slice(0);
      while (f.length < anzahlBytes && wiederholung < 100000) {
        for (i = 0; i < kopie.length && f.length < anzahlBytes; i++) {
          f.push(kopie[i] ^ ((wiederholung * 31 + i) & 255));
        }
        wiederholung++;
      }
      return f;
    }
    return t.slice(0, anzahlBytes);
  }

  function verschluesselnText(text, pin, salt, runden) {
    var payload = utf8Bytes(textVon(text));
    var pruefHex = sha256HexBytes(payload).substring(0, 8);
    var i;
    /* Die vier Pruefbyte kommen hinten an die Klar-Daten. */
    for (i = 0; i < CHIFFRE_PRUEF; i++) {
      payload.push(parseInt(pruefHex.substring(i * 2, i * 2 + 2), 16));
    }
    var strom = kestromErzeuge(salt, pin, runden, payload.length);
    for (i = 0; i < payload.length; i++) payload[i] = payload[i] ^ strom[i];
    return VERSCHLASSEL_PREFIX + basis64AusBytes(payload);
  }

  function bytesAusBasis64(text) {
    var t = textVon(text);
    var out = [];
    var puffer = 0;
    var bits = 0;
    var i;
    var c;
    var wert;
    var code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (i = 0; i < t.length; i++) {
      c = t.charAt(i);
      if (c === '=' || c === '\n' || c === '\r') continue;
      wert = code.indexOf(c);
      if (wert < 0) continue;
      puffer = (puffer << 6) | wert;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((puffer >> bits) & 255);
      }
    }
    return out;
  }

  function basis64AusBytes(bytes) {
    var code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var out = '';
    var i;
    var d1;
    var d2;
    var d3;
    for (i = 0; i < bytes.length; i += 3) {
      d1 = bytes[i];
      d2 = (i + 1 < bytes.length) ? bytes[i + 1] : -1;
      d3 = (i + 2 < bytes.length) ? bytes[i + 2] : -1;
      out += code.charAt(d1 >> 2);
      if (d2 < 0) {
        out += code.charAt((d1 & 3) << 4) + '==';
      } else if (d3 < 0) {
        out += code.charAt(((d1 & 3) << 4) | (d2 >> 4)) + code.charAt((d2 & 15) << 2) + '=';
      } else {
        out += code.charAt(((d1 & 3) << 4) | (d2 >> 4)) +
          code.charAt(((d2 & 15) << 2) | (d3 >> 6)) + code.charAt(d3 & 63);
      }
    }
    return out;
  }

  function entschluesseleZuText(text, pin, salt, runden) {
    var t = textVon(text);
    if (t.indexOf(VERSCHLASSEL_PREFIX) !== 0) {
      var anfang = new Error('kaputt');
      anfang.art = 'kaputt';
      throw anfang;
    }
    var payload = bytesAusBasis64(t.substring(VERSCHLASSEL_PREFIX.length));
    if (payload.length < CHIFFRE_PRUEF) {
      var kurz = new Error('kaputt');
      kurz.art = 'kaputt';
      throw kurz;
    }
    var strom = kestromErzeuge(salt, pin, runden, payload.length);
    var i;
    for (i = 0; i < payload.length; i++) payload[i] = payload[i] ^ strom[i];
    var pruef = payload.slice(payload.length - CHIFFRE_PRUEF);
    payload = payload.slice(0, payload.length - CHIFFRE_PRUEF);
    var pruefHex = '';
    var ziffern = '0123456789abcdef';
    for (i = 0; i < pruef.length; i++) {
      pruefHex += ziffern.charAt((pruef[i] >> 4) & 15) + ziffern.charAt(pruef[i] & 15);
    }
    var soll = sha256HexBytes(payload).substring(0, 8);
    if (pruefHex !== soll) {
      var falsch = new Error('falsche PIN');
      falsch.art = 'falsche-pin';
      throw falsch;
    }
    return textAusBytes(payload);
  }

  function entschluesselnText(text, pin, salt, runden) {
    var t = textVon(text);
    var jsonText;
    if (t.indexOf(VERSCHLASSEL_PREFIX) !== 0) {
      jsonText = t;
    } else {
      jsonText = entschluesseleZuText(t, pin, salt, runden);
    }
    try {
      return datenAusText(jsonText);
    } catch (e2) {
      var kaputt = new Error('kaputt');
      kaputt.art = 'kaputt';
      throw kaputt;
    }
  }

  function textAusBytes(bytes) {
    var out = '';
    var i = 0;
    var b1;
    var b2;
    var b3;
    var b4;
    var code;
    while (i < bytes.length) {
      b1 = bytes[i] & 255;
      if (b1 < 128) {
        out += String.fromCharCode(b1);
        i += 1;
      } else if (b1 >= 194 && b1 < 224 && i + 1 < bytes.length) {
        b2 = bytes[i + 1] & 63;
        out += String.fromCharCode(((b1 & 31) << 6) | b2);
        i += 2;
      } else if (b1 >= 224 && b1 < 240 && i + 2 < bytes.length) {
        b2 = bytes[i + 1] & 63;
        b3 = bytes[i + 2] & 63;
        out += String.fromCharCode(((b1 & 15) << 12) | (b2 << 6) | b3);
        i += 3;
      } else if (b1 >= 240 && b1 < 245 && i + 3 < bytes.length) {
        b2 = bytes[i + 1] & 63;
        b3 = bytes[i + 2] & 63;
        b4 = bytes[i + 3] & 63;
        code = ((b1 & 7) << 18) | (b2 << 12) | (b3 << 6) | b4;
        code -= 0x10000;
        out += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 1023));
        i += 4;
      } else {
        out += String.fromCharCode(0xfffd);
        i += 1;
      }
    }
    return out;
  }

  /* ---------------- Speicher: IndexedDB mit Fallback localStorage ---------------- */

  var idb = null;            /* {db} nach erfolgreichem Oeffnen, sonst null */
  var idbVersuch = null;     /* laufendes/abgeschlossenes Oeffnen als Promise */
  var sparerTimer = null;
  var sparerLetzterAufruf = 0;
  var arbeit = null;         /* Live-Zustand, null wenn verschluesselt gesperrt */
  var gespeicherterText = null; /* zuletzt gelesener Rohtext, null = nichts da */
  var verschluesselterText = '';
  var rueckfallKopie = null;
  var rueckfallVorhandenFlag = false;
  var rueckfallGemeldet = false;
  var speicherVollFlag = false;
  var speicherVollGemeldet = false;
  var entsperrtFlag = false;
  var initialisiertFlag = false;
  var testSpeicher = null;   /* {lese():text|null, schreibe(text, schluessel):boolean} fuer den Selbsttest */
  var kopfDaten = null;      /* Klar-Teil des Speichers: PIN-Hash, Salt, Schalter */
  var pinText = '';          /* PIN nur im Arbeitsspeicher, nie auf der Platte */
  var leererAnzeiger = null; /* leere Standardstruktur fuer gesperrte Ansicht */

  function einmal(rueckruf) {
    var getan = false;
    return function (wert) {
      if (getan) return;
      getan = true;
      if (typeof rueckruf === 'function') rueckruf(wert);
    };
  }

  function melde(text) {
    try {
      if (Kern !== null && typeof Kern.melder === 'object' && Kern.melder !== null &&
          typeof Kern.melder.meldung === 'function') {
        Kern.melder.meldung(textVon(text));
      }
    } catch (fehler) { /* ein Fehler der Oberflaeche darf den Kern nicht brechen */ }
  }

  function brueckeVorhanden() {
    try {
      if (typeof window === 'undefined' || window === null) return false;
      var b = window.bruecke;
      return !!(b && typeof b.fingerabdruckPruefen === 'function');
    } catch (fehler) { return false; }
  }

  function neuerSalt() {
    return sha256Hex('salt:' + Date.now() + ':' + Math.random() + ':' + zufallsText(12)).substring(0, 32);
  }

  function gueltigePinFormat(pin) {
    return /^[0-9]{4,6}$/.test(textVon(pin));
  }

  /* --------- Speicher: IndexedDB ('zustand'/'haupt'), localStorage-Rueckfall --------- */

  function feldFuerSchluessel(schluessel) {
    return (schluessel === 'rueckfall') ? STORE_RUECKFALL : STORE_NAME;
  }

  function schluesselFuerLokal(schluessel) {
    return (schluessel === 'rueckfall') ? LS_RUECKFALL : LS_HAUPT;
  }

  function leseLokal(schluessel, rueckruf) {
    var text = null;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        var wert = localStorage.getItem(schluesselFuerLokal(schluessel));
        if (wert !== null && wert !== void 0) text = String(wert);
      }
    } catch (fehler) { text = null; }
    rueckruf(text);
  }

  function schreibeLokal(schluessel, text, rueckruf) {
    var ok = false;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        if (text === null) {
          localStorage.removeItem(schluesselFuerLokal(schluessel));
        } else {
          localStorage.setItem(schluesselFuerLokal(schluessel), String(text));
        }
        ok = true;
      }
    } catch (fehler) { ok = false; }
    rueckruf(ok);
  }

  function oeffneDatenbank() {
    return new Promise(function (loesen) {
      var fertig = einmal(loesen);
      var anforderung = null;
      try {
        if (typeof indexedDB === 'undefined' || !indexedDB) { fertig(null); return; }
        anforderung = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (fehler) { fertig(null); return; }
      var zeitueberschreitung = setTimeout(function () { fertig(null); }, DB_WARTETIME_MS);
      function sauber(verb) { clearTimeout(zeitueberschreitung); fertig(verb); }
      anforderung.onupgradeneeded = function () {
        try {
          var db = anforderung.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
          if (!db.objectStoreNames.contains(STORE_RUECKFALL)) db.createObjectStore(STORE_RUECKFALL);
        } catch (fehler) { /* onsuccess oder onerror entscheiden abschliessend */ }
      };
      anforderung.onsuccess = function () {
        try {
          sauber({ db: anforderung.result });
        } catch (fehler) {
          sauber(null);
        }
      };
      /* onerror (Version zu niedrig) und onblocked (andere offene Verbindung): */
      anforderung.onerror = function () { sauber(null); };
      anforderung.onblocked = function () { sauber(null); };
    });
  }

  function verbindungSichern() {
    if (testSpeicher !== null) return Promise.resolve(null);
    if (idbVersuch === null) {
      idbVersuch = oeffneDatenbank().then(function (verb) { idb = verb; return verb; });
    }
    return idbVersuch;
  }

  function idbBenutzbar() {
    return idb !== null && idb.db !== null && idb.db !== void 0;
  }

  function speicherLese(schluessel, rueckruf) {
    var fertig = einmal(rueckruf);
    if (testSpeicher !== null) {
      var wert = null;
      try { wert = testSpeicher.lese(schluessel); } catch (fehler) { wert = null; }
      fertig((wert === null || wert === void 0) ? null : String(wert));
      return;
    }
    if (!idbBenutzbar()) { leseLokal(schluessel, fertig); return; }
    try {
      var feld = feldFuerSchluessel(schluessel);
      var transaktion = idb.db.transaction([feld], 'readonly');
      var anfrage = transaktion.objectStore(feld).get(DB_SCHLUESSEL);
      var zeitueberschreitung = setTimeout(function () { fertig(null); }, DB_WARTETIME_MS);
      transaktion.oncomplete = function () {
        clearTimeout(zeitueberschreitung);
        var erg = anfrage.result;
        if (erg === null || erg === void 0) { leseLokal(schluessel, fertig); return; }
        fertig(typeof erg === 'string' ? erg : JSON.stringify(erg));
      };
      transaktion.onabort = function () { clearTimeout(zeitueberschreitung); fertig(null); };
      if ('onerror' in transaktion) {
        transaktion.onerror = function () { clearTimeout(zeitueberschreitung); fertig(null); };
      }
      anfrage.onerror = function () { clearTimeout(zeitueberschreitung); fertig(null); };
    } catch (fehler) {
      /* Kein passender Store oder defekte Verbindung: lokaler Fallback. */
      leseLokal(schluessel, fertig);
    }
  }

  function speicherSchreibe(schluessel, text, rueckruf) {
    var fertig = einmal(rueckruf);
    if (testSpeicher !== null) {
      var ok = false;
      try { ok = testSpeicher.schreibe(text, schluessel) === true; } catch (fehler) { ok = false; }
      fertig(ok);
      return;
    }
    if (!idbBenutzbar()) { schreibeLokal(schluessel, text, fertig); return; }
    try {
      var feld = feldFuerSchluessel(schluessel);
      var transaktion = idb.db.transaction([feld], 'readwrite');
      var ablage = transaktion.objectStore(feld);
      if (text === null) {
        ablage.delete(DB_SCHLUESSEL);
      } else {
        ablage.put(String(text), DB_SCHLUESSEL);
      }
      var zeitueberschreitung = setTimeout(function () { fertig(false); }, DB_WARTETIME_MS);
      transaktion.oncomplete = function () { clearTimeout(zeitueberschreitung); fertig(true); };
      /* onabort meldet zum Beispiel 'QuotaExceededError' (Speicher voll). */
      transaktion.onabort = function () { clearTimeout(zeitueberschreitung); fertig(false); };
      if ('onerror' in transaktion) {
        transaktion.onerror = function () { clearTimeout(zeitueberschreitung); fertig(false); };
      }
    } catch (fehler) {
      schreibeLokal(schluessel, text, fertig);
    }
  }

  function zustandAnzeigen() {
    if (entsperrtFlag !== true || arbeit === null) {
      if (leererAnzeiger === null) leererAnzeiger = standardZustand();
      return leererAnzeiger;
    }
    return arbeit;
  }

  /* ---------------- Klar-Teil des Speichers (Kopf) ---------------- */

  function standardKopf() {
    return {
      version: DATEN_VERSION,
      pinHash: '',
      pinSalt: '',
      pinRunden: PIN_RUNDEN,
      verschluesselungAktiv: false,
      fingerabdruckAktiv: false,
      pinErfolglosAnzahl: 0,
      zuletzteSperreTs: null
    };
  }

  function normalisiereKopf(raw) {
    var k = standardKopf();
    if (!istObjekt(raw)) return k;
    k.pinHash = textVon(raw.pinHash);
    k.pinSalt = textVon(raw.pinSalt);
    var runden = klemmGanzzahl(raw.pinRunden, 1000, 2000000, PIN_RUNDEN);
    k.pinRunden = (runden === null) ? PIN_RUNDEN : runden;
    k.verschluesselungAktiv = boolVon(raw.verschluesselungAktiv);
    k.fingerabdruckAktiv = boolVon(raw.fingerabdruckAktiv);
    var fehl = klemmGanzzahl(raw.pinErfolglosAnzahl, 0, 1000, 0);
    k.pinErfolglosAnzahl = (fehl === null) ? 0 : fehl;
    k.zuletzteSperreTs = zeitpunktOderNull(raw.zuletzteSperreTs);
    return k;
  }

  function kopfAusEinstellungen(e) {
    var k = standardKopf();
    if (!istObjekt(e)) return k;
    k.pinHash = textVon(e.pinHash);
    k.pinSalt = textVon(e.pinSalt);
    var runden = klemmGanzzahl(e.pinRunden, 1000, 2000000, PIN_RUNDEN);
    k.pinRunden = (runden === null) ? PIN_RUNDEN : runden;
    k.verschluesselungAktiv = e.verschluesselungAktiv === true;
    k.fingerabdruckAktiv = e.fingerabdruckAktiv === true;
    var fehl = klemmGanzzahl(e.pinErfolglosAnzahl, 0, 1000, 0);
    k.pinErfolglosAnzahl = (fehl === null) ? 0 : fehl;
    k.zuletzteSperreTs = zeitpunktOderNull(e.zuletzteSperreTs);
    return k;
  }

  function zaehleFehlschlag() {
    var bisher = klemmGanzzahl(kopfDaten.pinErfolglosAnzahl, 0, 1000, 0);
    kopfDaten.pinErfolglosAnzahl = (bisher === null ? 0 : bisher) + 1;
    if (kopfDaten.pinErfolglosAnzahl >= 5) kopfDaten.zuletzteSperreTs = Date.now();
    if (arbeit !== null) {
      arbeit.einstellungen.pinErfolglosAnzahl = kopfDaten.pinErfolglosAnzahl;
      arbeit.einstellungen.zuletzteSperreTs = kopfDaten.zuletzteSperreTs;
    }
  }

  function stelleFehlerFrei() {
    kopfDaten.pinErfolglosAnzahl = 0;
    kopfDaten.zuletzteSperreTs = null;
    if (arbeit !== null) {
      arbeit.einstellungen.pinErfolglosAnzahl = 0;
      arbeit.einstellungen.zuletzteSperreTs = null;
    }
  }

  function sperreAktiv() {
    if (kopfDaten.pinErfolglosAnzahl < 5) return false;
    var bis = zeitpunktOderNull(kopfDaten.zuletzteSperreTs);
    if (bis === null) return false;
    return Date.now() < bis + 30000;
  }

  /* ---------------- Rohtext des Speichers zerlegen ---------------- */

  function versucheZerlegung(text) {
    var t = textVon(text);
    if (t === '') return null;
    var roh;
    try {
      roh = datenAusText(t);
    } catch (fehler) {
      if (t.indexOf(VERSCHLASSEL_PREFIX) === 0) return { kopf: standardKopf(), daten: t };
      return null;
    }
    if (roh.daten !== void 0) return { kopf: normalisiereKopf(roh.kopf), daten: roh.daten };
    return { kopf: standardKopf(), daten: roh };
  }

  function wendeGeladenesFormatAn(zerlegt, text) {
    kopfDaten = zerlegt.kopf;
    verschluesselterText = '';
    pinText = '';
    gespeicherterText = (text === null || text === void 0) ? null : text;
    if (typeof zerlegt.daten === 'string') {
      verschluesselterText = zerlegt.daten;
      arbeit = null;
      entsperringSetzen(false);
      return;
    }
    arbeit = reinigeDaten(zerlegt.daten, null, true);
    if (kopfDaten.pinHash === '' && textVon(arbeit.einstellungen.pinHash) !== '') {
      kopfDaten = kopfAusEinstellungen(arbeit.einstellungen);
    } else if (kopfDaten.pinHash !== '') {
      arbeit.einstellungen.pinHash = kopfDaten.pinHash;
      arbeit.einstellungen.pinSalt = kopfDaten.pinSalt;
      arbeit.einstellungen.pinRunden = kopfDaten.pinRunden;
      arbeit.einstellungen.verschluesselungAktiv = kopfDaten.verschluesselungAktiv;
      arbeit.einstellungen.fingerabdruckAktiv = kopfDaten.fingerabdruckAktiv;
      arbeit.einstellungen.pinErfolglosAnzahl = kopfDaten.pinErfolglosAnzahl;
      arbeit.einstellungen.zuletzteSperreTs = kopfDaten.zuletzteSperreTs;
    }
    entsperringSetzen(!(kopfDaten.pinHash !== '' || kopfDaten.verschluesselungAktiv));
  }

  function entsperringSetzen(an) {
    entsperrtFlag = an === true;
  }

  function verarbeiteGeladenenText(text) {
    pinText = '';
    var zerlegt = versucheZerlegung(text === null ? '' : text);
    if (zerlegt === null) {
      kopfDaten = standardKopf();
      verschluesselterText = '';
      gespeicherterText = (text === null) ? null : text;
      arbeit = standardZustand();
      entsperringSetzen(true);
      if (text !== null && text !== '') {
        melde('Die gespeicherten Daten waren unlesbar. Die App startet mit leeren Daten.');
      }
      return;
    }
    wendeGeladenesFormatAn(zerlegt, text);
  }

  /* ---------------- Speichern des Umschlags ---------------- */

  function baueAktuellenSpeicherText() {
    var e = arbeit.einstellungen;
    var daten;
    if (e.verschluesselungAktiv === true && pinText !== '') {
      daten = verschluesselnText(JSON.stringify(arbeit), pinText, e.pinSalt, e.pinRunden);
    } else {
      daten = arbeit;
    }
    return JSON.stringify({
      app: APP_NAME,
      format: 1,
      kopf: kopfAusEinstellungen(e),
      daten: daten
    });
  }

  function fuehreSparlaufAus(rueckruf) {
    var fertig = einmal(rueckruf);
    if (!initialisiertFlag || entsperrtFlag !== true || arbeit === null) {
      fertig(false);
      return;
    }
    var text;
    try {
      arbeit.einstellungen.zuletztGespeichertTs = Date.now();
      text = baueAktuellenSpeicherText();
    } catch (fehler) {
      /* Serialisierung fehlgeschlagen (zum Beispiel Speicher knapp) */
      speicherVollFlag = true;
      speicherVollGemeldet = true;
      melde(SPEICHER_VOLL_TEXT);
      fertig(false);
      return;
    }
    speicherSchreibe('haupt', text, function (ok) {
      if (ok) {
        gespeicherterText = text;
        if (arbeit.einstellungen.verschluesselungAktiv === true && pinText !== '') {
          verschluesselterText = verschluesselnText(
            JSON.stringify(arbeit), pinText,
            arbeit.einstellungen.pinSalt, arbeit.einstellungen.pinRunden
          );
        } else {
          verschluesselterText = '';
        }
        if (speicherVollGemeldet) {
          speicherVollGemeldet = false;
          speicherVollFlag = false;
          melde('');
        }
      } else {
        speicherVollFlag = true;
        speicherVollGemeldet = true;
        melde(SPEICHER_VOLL_TEXT);
      }
      fertig(ok);
    });
  }

  function planeSparlauf() {
    var jetzo = Date.now();
    if (jetzo - sparerLetzterAufruf >= 2000) {
      /* Erster Aenderungsschub wird sofort gesichert, danach entprellt. */
      sparerLetzterAufruf = jetzo;
      if (sparerTimer !== null) { clearTimeout(sparerTimer); sparerTimer = null; }
      fuehreSparlaufAus(null);
      return;
    }
    if (sparerTimer !== null) {
      clearTimeout(sparerTimer);
      sparerTimer = null;
    }
    sparerTimer = setTimeout(function () {
      sparerTimer = null;
      sparerLetzterAufruf = Date.now();
      fuehreSparlaufAus(null);
    }, SPAREN_VERZOEGERUNG);
  }

  function sparenJetzt() {
    return new Promise(function (loesen) {
      if (sparerTimer !== null) { clearTimeout(sparerTimer); sparerTimer = null; }
      sparerLetzterAufruf = Date.now();
      fuehreSparlaufAus(function (ok) { loesen(ok === true); });
    });
  }

  /* ---------------- Start aus dem Speicher ---------------- */

  function initialisieren() {
    if (initialisiertFlag) return Promise.resolve();
    return verbindungSichern().then(function () {
      return new Promise(function (loesen) {
        speicherLese('rueckfall', function (textRueckfall) {
          rueckfallVorhandenFlag = (textRueckfall !== null && textRueckfall !== '');
          speicherLese('haupt', function (text) {
            verarbeiteGeladenenText(text);
            initialisiertFlag = true;
            loesen();
          });
        });
      });
    });
  }

  function loeschen() {
    return new Promise(function (loesen) {
      if (sparerTimer !== null) { clearTimeout(sparerTimer); sparerTimer = null; }
      speicherSchreibe('haupt', null, function () {
        speicherSchreibe('rueckfall', null, function () {
          arbeit = standardZustand();
          kopfDaten = standardKopf();
          gespeicherterText = null;
          verschluesselterText = '';
          rueckfallKopie = null;
          rueckfallVorhandenFlag = false;
          rueckfallGemeldet = false;
          pinText = '';
          speicherVollFlag = false;
          speicherVollGemeldet = false;
          entsperringSetzen(true);
          initialisiertFlag = true;
          loesen(true);
        });
      });
    });
  }

  /* ---------------- Umschlag sofort schreiben ---------------- */

  function schreibeUmschlag(datenWert, rueckruf) {
    var fertig = einmal(rueckruf);
    var text;
    try {
      text = JSON.stringify({
        app: APP_NAME,
        format: 1,
        kopf: kopfAusEinstellungen(arbeit.einstellungen),
        daten: datenWert
      });
    } catch (fehler) {
      speicherVollFlag = true;
      speicherVollGemeldet = true;
      melde(SPEICHER_VOLL_TEXT);
      fertig(false);
      return;
    }
    speicherSchreibe('haupt', text, function (ok) {
      if (ok) {
        gespeicherterText = text;
        verschluesselterText = (typeof datenWert === 'string') ? datenWert : '';
        speicherVollFlag = false;
        if (speicherVollGemeldet) {
          speicherVollGemeldet = false;
          melde('');
        }
      } else {
        speicherVollFlag = true;
        speicherVollGemeldet = true;
        melde(SPEICHER_VOLL_TEXT);
      }
      fertig(ok);
    });
  }

  function schreibeAktuellenUmschlag() {
    return new Promise(function (loesen) {
      var daten;
      if (arbeit !== null && arbeit.einstellungen.verschluesselungAktiv === true && pinText !== '') {
        try {
          daten = verschluesselnText(
            JSON.stringify(arbeit), pinText,
            arbeit.einstellungen.pinSalt, arbeit.einstellungen.pinRunden
          );
        } catch (fehler) {
          loesen(false);
          return;
        }
      } else {
        daten = arbeit;
      }
      schreibeUmschlag(daten, function (ok) { loesen(ok === true); });
    });
  }

  function entsperrtUndLesbar() {
    return initialisiertFlag && entsperrtFlag === true && arbeit !== null;
  }

  function wendeNeuePinAn(e, pinNeu) {
    e.pinSalt = neuerSalt();
    e.pinRunden = PIN_RUNDEN;
    e.pinHash = pinKetteHex(pinNeu, e.pinSalt, e.pinRunden);
    e.pinErfolglosAnzahl = 0;
    e.zuletzteSperreTs = null;
    kopfDaten = kopfAusEinstellungen(e);
  }

  function pinPasst(pin) {
    if (kopfDaten.pinHash === '') return textVon(pin) === '';
    return pinKetteHex(textVon(pin), kopfDaten.pinSalt, kopfDaten.pinRunden) === kopfDaten.pinHash;
  }

  /* ---------------- Entsperren und PIN-Verwaltung ---------------- */

  function entsperren(pin) {
    return new Promise(function (loesen) {
      var p = textVon(pin);
      if (!initialisiertFlag) { loesen(false); return; }
      if (entsperrtFlag) { loesen(true); return; }
      if (sperreAktiv()) { loesen(false); return; }
      var verschluesselt = verschluesselterText;
      if (kopfDaten.pinHash === '' && !verschluesselt) {
        /* Es ist keine Sperre gesetzt: leerer Text entsperrt. */
        entsperringAnwenden();
        stelleFehlerFrei();
        planeSparlauf();
        loesen(true);
        return;
      }
      if (kopfDaten.pinHash !== '' && !pinPasst(p)) {
        zaehleFehlschlag();
        loesen(false);
        return;
      }
      if (verschluesselt) {
        var roh;
        try {
          roh = entschluesselnText(verschluesselt, p, kopfDaten.pinSalt, kopfDaten.pinRunden);
        } catch (fehler) {
          if (fehler && fehler.art === 'falsche-pin') {
            zaehleFehlschlag();
          } else {
            melde('Die verschlüsselten Daten sind unlesbar.');
          }
          loesen(false);
          return;
        }
        arbeit = reinigeDaten(roh, null, true);
        pinText = p;
      }
      entsperringAnwenden();
      stelleFehlerFrei();
      planeSparlauf();
      loesen(true);
    });
  }

  function entsperringAnwenden() {
    entsperringSetzen(true);
    if (arbeit === null) arbeit = standardZustand();
  }

  function pinSetzen(neu) {
    return new Promise(function (loesen, ablehnen) {
      var p = textVon(neu);
      if (!gueltigePinFormat(p)) {
        ablehnen(new Error('Bitte eine PIN aus 4 bis 6 Ziffern wählen.'));
        return;
      }
      if (!entsperrtUndLesbar()) {
        ablehnen(new Error('Die App ist noch gesperrt.'));
        return;
      }
      wendeNeuePinAn(arbeit.einstellungen, p);
      pinText = p;
      schreibeAktuellenUmschlag().then(function () { loesen(); }, function () { loesen(); });
    });
  }

  function pinAendern(alt, neu) {
    return new Promise(function (loesen) {
      var pAlt = textVon(alt);
      var pNeu = textVon(neu);
      if (!entsperrtUndLesbar()) { loesen(false); return; }
      var e = arbeit.einstellungen;
      if (textVon(e.pinHash) !== '' &&
          pinKetteHex(pAlt, e.pinSalt, e.pinRunden) !== textVon(e.pinHash)) {
        zaehleFehlschlag();
        loesen(false);
        return;
      }
      if (!gueltigePinFormat(pNeu)) { loesen(false); return; }
      wendeNeuePinAn(e, pNeu);
      pinText = pNeu;
      schreibeAktuellenUmschlag().then(function (ok) { loesen(ok === true); });
    });
  }

  function pinEntfernen(alt) {
    return new Promise(function (loesen) {
      var pAlt = textVon(alt);
      if (!entsperrtUndLesbar()) { loesen(false); return; }
      var e = arbeit.einstellungen;
      if (textVon(e.pinHash) !== '' &&
          pinKetteHex(pAlt, e.pinSalt, e.pinRunden) !== textVon(e.pinHash)) {
        zaehleFehlschlag();
        loesen(false);
        return;
      }
      e.pinHash = '';
      e.pinSalt = '';
      e.pinRunden = PIN_RUNDEN;
      e.pinErfolglosAnzahl = 0;
      e.zuletzteSperreTs = null;
      e.verschluesselungAktiv = false;
      e.fingerabdruckAktiv = false;
      pinText = '';
      kopfDaten = kopfAusEinstellungen(e);
      schreibeUmschlag(arbeit, function (ok) { loesen(ok === true); });
    });
  }

  function verschluesselungAn(pin) {
    return new Promise(function (loesen) {
      var p = textVon(pin);
      if (!entsperrtUndLesbar()) { loesen(false); return; }
      var e = arbeit.einstellungen;
      if (textVon(e.pinHash) === '') { loesen(false); return; } /* nur zusammen mit PIN */
      if (pinKetteHex(p, e.pinSalt, e.pinRunden) !== textVon(e.pinHash)) {
        zaehleFehlschlag();
        loesen(false);
        return;
      }
      var txt;
      var klarText;
      try {
        klarText = JSON.stringify(arbeit);
        txt = verschluesselnText(klarText, p, e.pinSalt, e.pinRunden);
        var probe = datenAusText(entschluesseleZuText(txt, p, e.pinSalt, e.pinRunden));
        if (probe === null || typeof probe !== 'object') throw new Error('kaputt');
      } catch (fehler) {
        loesen(false);
        return;
      }
      e.verschluesselungAktiv = true;
      pinText = p;
      kopfDaten = kopfAusEinstellungen(e);
      schreibeUmschlag(txt, function (ok) { loesen(ok === true); });
    });
  }

  function verschluesselungAus(pin) {
    return new Promise(function (loesen) {
      if (!entsperrtUndLesbar()) { loesen(false); return; }
      var e = arbeit.einstellungen;
      if (e.verschluesselungAktiv !== true) { loesen(true); return; }
      if (textVon(e.pinHash) !== '' &&
          pinKetteHex(textVon(pin), e.pinSalt, e.pinRunden) !== textVon(e.pinHash)) {
        zaehleFehlschlag();
        loesen(false);
        return;
      }
      e.verschluesselungAktiv = false;
      pinText = '';
      kopfDaten = kopfAusEinstellungen(e);
      schreibeUmschlag(arbeit, function (ok) { loesen(ok === true); });
    });
  }

  function pinGesetzt() {
    return textVon(kopfDaten.pinHash) !== '';
  }

  function verschluesselungAktiv() {
    return kopfDaten.verschluesselungAktiv === true;
  }

  function fingerabdruckErlaubt() {
    return kopfDaten.fingerabdruckAktiv === true && brueckeVorhanden();
  }

  /* ---------------- Rueckfall-Kopie ---------------- */

  function sichereRueckfall(rueckruf) {
    var fertig = einmal(rueckruf);
    var text = null;
    try {
      if (arbeit !== null && entsperrtFlag === true) {
        text = baueAktuellenSpeicherText();
      } else if (gespeicherterText !== null) {
        text = gespeicherterText;
      }
    } catch (fehler) {
      text = gespeicherterText;
    }
    if (text === null || text === '') {
      rueckfallKopie = null;
      rueckfallVorhandenFlag = false;
      fertig();
      return;
    }
    rueckfallKopie = text;
    rueckfallVorhandenFlag = true;
    speicherSchreibe('rueckfall', text, function () { fertig(); });
  }

  function rueckfallEinsetzen() {
    return new Promise(function (loesen) {
      speicherLese('rueckfall', function (text) {
        if (text === null || text === '') text = rueckfallKopie;
        if (text === null || text === '') { loesen(false); return; }
        var zerlegt = versucheZerlegung(text);
        if (zerlegt === null) { loesen(false); return; }
        var vorherText = null;
        try {
          if (arbeit !== null && entsperrtFlag === true) {
            vorherText = baueAktuellenSpeicherText();
          } else {
            vorherText = gespeicherterText;
          }
        } catch (fehler) {
          vorherText = null;
        }
        speicherSchreibe('rueckfall', vorherText, function () {
          rueckfallKopie = vorherText;
          rueckfallVorhandenFlag = (vorherText !== null && vorherText !== '');
          wendeGeladenesFormatAn(zerlegt, text);
          if (entsperrtFlag !== true && typeof zerlegt.daten === 'string' && pinText === '') {
            /* Ohne PIN entsperabar, wenn die Chiffre einen leeren Schluessel zulaesst. */
            try {
              var roh = entschluesselnText(zerlegt.daten, '', kopfDaten.pinSalt, kopfDaten.pinRunden);
              arbeit = reinigeDaten(roh, null, true);
              entsperringAnwenden();
            } catch (fehler) { /* bleibt gesperrt: erst die PIN eingeben */ }
          }
          initialisiertFlag = true;
          if (!rueckfallGemeldet) {
            rueckfallGemeldet = true;
            melde('Vorheriger Datenstand wiederhergestellt.');
          }
          loesen(true);
        });
      });
    });
  }

  /* ---------------- Backup (JSON-Datei im Klar-Text) ---------------- */

  function zeitstempelIso(ms) {
    var d = new Date(ms);
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + '-' + fuellen(d.getMonth() + 1, 2) + '-' + fuellen(d.getDate(), 2) +
      'T' + fuellen(d.getHours(), 2) + ':' + fuellen(d.getMinutes(), 2) + ':' + fuellen(d.getSeconds(), 2);
  }

  function backupText() {
    var jetzo = Date.now();
    var daten;
    try {
      daten = kopiereZustand(zustandAnzeigen());
    } catch (fehler) {
      daten = standardZustand();
    }
    daten.einstellungen.backupTs = jetzo;
    if (arbeit !== null && entsperrtFlag === true) {
      arbeit.einstellungen.backupTs = jetzo;
    }
    var umschlag = {
      app: APP_NAME,
      version: DATEN_VERSION,
      exportiertAm: zeitstempelIso(jetzo),
      verschluesselt: false,
      daten: daten
    };
    return asciiJson(umschlag);
  }

  function backupEinlesen(text) {
    return new Promise(function (loesen) {
      var roh;
      try {
        roh = datenAusText(textVon(text));
      } catch (fehler) {
        loesen({ ok: false, grund: 'Die Datei konnte nicht gelesen werden.', uebernommen: 0, uebersprungen: 0 });
        return;
      }
      var anwendung = textVon(roh.app).toLowerCase();
      var version = klemmGanzzahl(roh.version, 0, 99999, -1);
      if (anwendung !== APP_NAME || version !== DATEN_VERSION) {
        loesen({ ok: false, grund: 'Diese Datei passt nicht zur MS-Notizhilfe.', uebernommen: 0, uebersprungen: 0 });
        return;
      }
      var zaehlung = zaehlungStart();
      var neuer = reinigeDaten(roh.daten, zaehlung, false);
      if (arbeit !== null && entsperrtFlag === true) {
        /* PIN und Schalter der laufenden Sitzung behalten, sonst waere die App sofort gesperrt. */
        var alt = arbeit.einstellungen;
        neuer.einstellungen.pinHash = textVon(alt.pinHash);
        neuer.einstellungen.pinSalt = textVon(alt.pinSalt);
        var runden = klemmGanzzahl(alt.pinRunden, 1000, 2000000, PIN_RUNDEN);
        neuer.einstellungen.pinRunden = (runden === null) ? PIN_RUNDEN : runden;
        neuer.einstellungen.verschluesselungAktiv = alt.verschluesselungAktiv === true;
        neuer.einstellungen.fingerabdruckAktiv = alt.fingerabdruckAktiv === true;
        neuer.einstellungen.pinErfolglosAnzahl = 0;
        neuer.einstellungen.zuletzteSperreTs = null;
      }
      neuer.einstellungen.backupTs = Date.now();
      sichereRueckfall(function () {
        arbeit = neuer;
        sortiereSammlungen(arbeit);
        kopfDaten = kopfAusEinstellungen(arbeit.einstellungen);
        verschluesselterText = '';
        entsperringAnwenden();
        initialisiertFlag = true;
        gespeicherterText = null;
        fuehreSparlaufAus(function () {
          loesen({
            ok: true,
            grund: '',
            uebernommen: zaehlung.uebernommen,
            uebersprungen: zaehlung.uebersprungen
          });
        });
      });
    });
  }

  /* ---------------- Eigener Selbsttest ----------------
     Laeuft ohne Speicher und ohne Oberflaeche. Die App ruft ihn beim
     Start stumm auf; im Terminal ist er die Abnahme fuer den Datenkern. */

  function _selbsttest() {
    var ergebnis = [];
    var i;
    function pruef(name, ok) {
      ergebnis.push({ name: name, ok: ok === true });
    }
    var vektoren = [
      ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
      ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
      ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
       '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1']
    ];
    for (i = 0; i < vektoren.length; i++) {
      pruef('SHA-256 Vektor ' + (i + 1), sha256Hex(vektoren[i][0]) === vektoren[i][1]);
    }
    var a56 = '';
    var a64 = '';
    for (i = 0; i < 56; i++) a56 += 'a';
    for (i = 0; i < 64; i++) a64 += 'a';
    pruef('SHA-256 56 Byte (zwei Blocks)',
      sha256Hex(a56) === 'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a');
    pruef('SHA-256 64 Byte (genau ein Block plus Füllung)',
      sha256Hex(a64) === 'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb');
    var umlautText = 'SchubWaechter: Schwindel, Muedigkeit, Maedchen, Oel, Strasse 1234567890';
    var bytes = utf8Bytes(umlautText);
    pruef('UTF-8 Hin- und Zurück', textAusBytes(bytes) === umlautText);
    pruef('Base64 Hin- und Zurück', basis64AusBytes(bytesAusBasis64(basis64AusBytes(bytes))) === basis64AusBytes(bytes));
    var salt = neuerSalt();
    pruef('Salt hat 32 Hex-Zeichen', typeof salt === 'string' && salt.length === 32);
    var kette1 = pinKetteHex('1234', salt, 3);
    var kette2 = pinKetteHex('1234', salt, 3);
    var kette3 = pinKetteHex('1235', salt, 3);
    pruef('PIN-Kette gleich bei gleicher PIN', kette1 === kette2 && kette1.length === 64);
    pruef('PIN-Kette anders bei anderer PIN', kette1 !== kette3);
    var lang = '';
    for (i = 0; i < 200; i++) lang += umlautText;
    var geheim = '';
    var langJson = asciiJson({ texte: lang, zahl: 12345 });
    try {
      geheim = verschluesselnText(langJson, '2468', salt, 5);
      pruef('Verschlüsselter Text beginnt mit Kennung', geheim.indexOf(VERSCHLASSEL_PREFIX) === 0);
      pruef('Verschlüsselter Text ist nicht der Klartext', geheim.indexOf('Schwindel') < 0);
    } catch (e1) {
      pruef('Verschlüsseln möglich', false);
    }
    try {
      var zurueck = entschluesselnText(geheim, '2468', salt, 5);
      pruef('Verschlüsselung hin und zurück', zurueck && zurueck.texte === lang && zurueck.zahl === 12345);
    } catch (e2) {
      pruef('Verschlüsselung hin und zurück', false);
    }
    var grundFalschePin = '';
    try {
      entschluesselnText(geheim, '9999', salt, 5);
    } catch (e3) {
      grundFalschePin = e3 && e3.art ? e3.art : '?';
    }
    pruef('Falsche PIN wird als falsche PIN erkannt', grundFalschePin === 'falsche-pin');
    var grundKaputt = '';
    try {
      entschluesselnText('{kaputter text', '2468', salt, 5);
    } catch (e4) {
      grundKaputt = e4 && e4.art ? e4.art : '?';
    }
    pruef('Kaputter Text wird als kaputt erkannt', grundKaputt === 'kaputt');
    var zustand = standardZustand();
    var sammlungen = ['eintraege', 'symptome', 'episoden', 'medikamente', 'einnahmen', 'termine', 'notizen', 'audio'];
    var komplett = true;
    for (i = 0; i < sammlungen.length; i++) {
      if (!istListe(zustand[sammlungen[i]])) komplett = false;
    }
    pruef('Standardzustand hat alle acht Sammlungen', komplett === true && istObjekt(zustand.einstellungen));
    var standardSymptome = 0;
    for (i = 0; i < zustand.symptome.length; i++) {
      if (zustand.symptome[i] && zustand.symptome[i].standard === true) standardSymptome++;
    }
    pruef('Standard-Symptomkatalog vorhanden (8)', standardSymptome === 8);
    var backupKopf = null;
    try {
      var text = asciiJson({ app: 'schubwaechter', version: KERN_VERSION, daten: zustand });
      backupKopf = datenAusText(text);
    } catch (e5) {
      backupKopf = null;
    }
    pruef('Backup-Aufbau lesbar', backupKopf !== null && backupKopf.app === 'schubwaechter');
    pruef('Verschlüsselung braucht mindestens 10000 Runden', PIN_RUNDEN >= 10000);
    return ergebnis;
  }

  /* ---------------- Oeffentliche Schnittstelle ---------------- */

  var Kern = {
    version: KERN_VERSION,

    /* Start und Sperre */
    initialisieren: initialisieren,
    gesperrt: function () { return entsperrtFlag !== true; },
    entsperren: entsperren,

    /* PIN und Verschluesselung */
    pinSetzen: pinSetzen,
    pinAendern: pinAendern,
    pinEntfernen: pinEntfernen,
    verschluesselungAn: verschluesselungAn,
    verschluesselungAus: verschluesselungAus,
    verschluesselungAktiv: verschluesselungAktiv,
    fingerabdruckErlaubt: fingerabdruckErlaubt,
    pinGesetzt: pinGesetzt,

    /* Daten und Sparen */
    zustand: zustandAnzeigen,
    sparen: function () { planeSparlauf(); },
    sparenJetzt: sparenJetzt,
    loeschen: loeschen,

    /* Zeit und Hilfsmittel */
    neueId: function (basis) { return neueIdAus(basis, Date.now()); },
    heute: heute,
    jetzt: jetzt,
    datumAusZeitpunkt: datumVonZeitpunkt,

    /* Backup und Rueckfall */
    backupText: backupText,
    backupEinlesen: backupEinlesen,
    rueckfallVorhanden: function () { return rueckfallVorhandenFlag === true; },
    rueckfallEinsetzen: rueckfallEinsetzen,

    /* Die Oberflaeche haengt hier ihre Meldungen an. */
    melder: {
      meldung: function (text) { /* ohne Oberflaeche passiert nichts */ }
    },

    /* ---------------- zusaetzliche Helfer fuer die Oberflaeche ---------------- */

    standardZustand: standardZustand,
    standardEinstellungen: standardEinstellungen,
    gueltigesDatum: gueltigesDatum,
    gueltigeUhrzeit: gueltigeUhrzeit,
    zeitpunktAusDatumUhrzeit: zeitpunktAusDatumUhrzeit,
    eintragFuerDatum: eintragFuerDatum,
    setzeTagesEintrag: setzeTagesEintrag,
    mergeEintrag: mergeEintrag,
    loescheAusSammlungen: loescheAusSammlungen,
    speicherVoll: function () { return speicherVollFlag === true; },
    fehlschlaege: function () {
      return {
        anzahl: klemmGanzzahl(kopfDaten.pinErfolglosAnzahl, 0, 1000, 0),
        sperrBisTs: zeitpunktOderNull(kopfDaten.zuletzteSperreTs)
      };
    },
    sperreAktiv: sperreAktiv,
    pinHashBerechnen: function (pin, salt, runden) {
      return pinKetteHex(pin, salt, (runden === void 0) ? PIN_RUNDEN : runden);
    },

    _selbsttest: _selbsttest,
    /* fuer die Nachpruefung im Terminal */
    _sha256Text: function (text) { return sha256Hex(text); },
    _chiffre: {
      verschluesseln: verschluesselnText,
      zuText: entschluesseleZuText,
      kette: pinKetteHex,
      salt: neuerSalt,
      basis64: basis64AusBytes,
      ausBasis64: bytesAusBasis64,
      strom: kestromErzeuge,
      shaBytes: sha256HexBytes
    }
  };

  if (typeof window !== 'undefined' && window) {
    window.Kern = Kern;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Kern;
  }

/*---ENDE-10---*/
}());
