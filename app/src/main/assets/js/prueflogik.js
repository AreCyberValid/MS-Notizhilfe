/* =============================================================
 * SchubWaechter - prueflogik.js
 * Fenster: window.Prueflogik
 * Prueflogik des Schub-Waechters: Episode anlegen und beenden,
 * 24-Stunden-Regel, Ampel (beobachten/gelb/orange/rot),
 * Trigger-Auswertung (Hitze, Infekt, schlechter Schlaf, Stress),
 * Pseudoschub-/Uhthoff-Vermutung, Tageszusammenfassung,
 * verdaechtige Ausloeser ueber einen Zeitraum, frueher Hinweis.
 * Autor-Hinweis: SchubWaechter, Datei-Beschreiber prueflogik.
 * Diese Datei rechnet nur mit uebergebenen Daten und braucht
 * window.Kern nicht (Kern wird nur optional und defensiv genutzt).
 * Keine Bibliotheken, keine ES-Module, kein Netzwerk, kein DOM.
 * Syntax: altes Android-WebView (nur var und Funktionsdeklarationen).
 * Ampelregeln: nur bewertende Vermutung, nie ein Befund.
 * ============================================================= */
(function () {
  'use strict';

  var PRUEF_VERSION = '1.0.0';

  var STUNDENDE = 3600000;                    /* eine Stunde in Millisekunden */
  var SCHWELLE_24 = 24 * STUNDENDE;           /* 24-Stunden-Regel */
  var LUECKE_36 = 36 * STUNDENDE;             /* Datenlücke, die die Uhr unscharf macht */
  var RASTER_48 = 48 * STUNDENDE;             /* Trigger-Suche: 48 Stunden vor Episode-Start */
  var AUTO_ENDE_14_TAGE = 14 * 24 * STUNDENDE;/* ohne weitere Bestaetigung: automatisch beendet */
  var SCHLAF_UNTER = 6;                       /* Schlafdauer unter 6 Stunden = Trigger */
  var STRESS_AB = 7;                          /* Stress-Pegel ab 7 = Trigger */
  var FIEBER_AB = 38.0;                       /* Temperatur ab 38 Grad = Infekt-Hinweis */
  var STRESS_SKALA_MAX = 10;
  var STUNDEN_MAX = 24;
  var TAGE_MAX = 3650;
  var MAX_ZAHL = 100000000000000;
  var UNBESTIMMT = 'unklar';
  var HINWEIS_TEXT = 'Das ist eine Vermutung, kein Befund.';

  /* erlaubte Werte, gespiegelt aus PLAN.md Abschnitt 2 */
  var AUSLOESER_CODES = ['hitze', 'infekt', 'schlechterSchlaf', 'stress'];
  var STATUS_WERTE = ['neu', 'bekanntAufgeflammt'];
  var ENDE_GRUENDE = ['nutzer', 'automatisch'];
  var AMPEL_FARBEN = ['beobachten', 'gelb', 'orange', 'rot', 'beendet', 'keine'];

  var AUSLOESER_NAMEN = {
    hitze: 'Wärme oder Hitze',
    infekt: 'Infekt oder Fieber',
    schlechterSchlaf: 'schlechter Schlaf',
    stress: 'Stress oder Überanstrengung'
  };

  var STATUS_NAMEN = {
    neu: 'neu aufgetreten',
    bekanntAufgeflammt: 'bekanntes Symptom, wieder stärker'
  };

  /* ---------------- Grundraendwerke (eigene, damit Kern fehlt) ---------------- */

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
    try {
      return String(w);
    } catch (e) {
      return '';
    }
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

  function zeitpunktVon(w, standard) {
    var z = zahlVon(w);
    if (z === null) return standard;
    z = Math.floor(z);
    if (z <= 0) return standard;
    return z;
  }

  function listeVon(w) {
    if (istListe(w)) return w;
    return [];
  }

  function enthaelt(liste, wert) {
    var i;
    if (!istListe(liste)) return false;
    for (i = 0; i < liste.length; i++) {
      if (liste[i] === wert) return true;
    }
    return false;
  }

  function codeWaehlen(wert, erlaubt, standard) {
    var t = textVon(wert);
    var i;
    for (i = 0; i < erlaubt.length; i++) {
      if (erlaubt[i] === t) return t;
    }
    return standard;
  }

  function codeListe(w, erlaubt) {
    var roh = listeVon(w);
    var out = [];
    var i;
    var t;
    for (i = 0; i < roh.length; i++) {
      t = textVon(roh[i]);
      if (t === '') continue;
      if (!enthaelt(erlaubt, t)) continue;
      if (!enthaelt(out, t)) out.push(t);
    }
    return out;
  }

  function jetztVon(w) {
    var z = zeitpunktVon(w, null);
    if (z !== null) return z;
    return Date.now();
  }

  /* Zeit nur in Millisekunden gerechnet, keine Zeitzonen, keine Datumsumbau. */
  function stundenDauer(ms) {
    var z = zahlVon(ms);
    if (z === null || z < 0) z = 0;
    return Math.floor((z / STUNDENDE) * 10) / 10;
  }

  function dauerText(ms) {
    var std = stundenDauer(ms);
    if (std < 1) return 'unter einer Stunde';
    if (std < 48) return 'seit ' + std + ' Std.';
    var tage = Math.floor(std / 24);
    var rest = Math.floor(std - tage * 24);
    if (rest <= 0) return 'seit ' + tage + ' Tagen';
    return 'seit ' + tage + ' Tagen und ' + rest + ' Std.';
  }

  function nameFuerCode(code) {
    var t = textVon(code);
    if (AUSLOESER_NAMEN[t]) return AUSLOESER_NAMEN[t];
    return t;
  }

  /* ---------------- Zugriff auf den Zustand (defensiv) ---------------- */

  function eintraegeAus(zustand) {
    if (istObjekt(zustand) && istListe(zustand.eintraege)) return zustand.eintraege;
    if (istListe(zustand)) return zustand;
    return [];
  }

  function episodenAus(zustand) {
    if (istObjekt(zustand) && istListe(zustand.episoden)) return zustand.episoden;
    return [];
  }

  function symptomeAus(zustand) {
    if (istObjekt(zustand) && istListe(zustand.symptome)) return zustand.symptome;
    return [];
  }

  function einstellungenAus(zustand) {
    if (istObjekt(zustand) && istObjekt(zustand.einstellungen)) return zustand.einstellungen;
    return {};
  }

  /* Name eines Symptoms: feste Angabe, sonst Katalog, sonst Kennung. */
  function symptomNameFuer(symptomId, katalog) {
    var id = textVon(symptomId);
    var liste = istListe(katalog) ? katalog : [];
    var i;
    for (i = 0; i < liste.length; i++) {
      if (istObjekt(liste[i]) && textVon(liste[i].id) === id) {
        var n = textVon(liste[i].name);
        if (n !== '') return n;
      }
    }
    return id;
  }

  function zeitpunktAusEintrag(eintrag) {
    if (!istObjekt(eintrag)) return null;
    var z = zeitpunktVon(eintrag.timestamp, null);
    if (z === null) z = zeitpunktVon(eintrag.geaendertTs, null);
    return z;
  }

  function protokolleAusEintrag(eintrag) {
    if (!istObjekt(eintrag)) return [];
    return listeVon(eintrag.symptome);
  }

  function protokollFuer(eintrag, symptomId) {
    var liste = protokolleAusEintrag(eintrag);
    var id = textVon(symptomId);
    var i;
    for (i = 0; i < liste.length; i++) {
      if (istObjekt(liste[i]) && textVon(liste[i].symptomId) === id) return liste[i];
    }
    return null;
  }

  function episodeIstOffen(episode) {
    if (!istObjekt(episode)) return false;
    return zeitpunktVon(episode.endeTs, null) === null;
  }

  function episodeFuerSymptom(episoden, symptomId, nurOffen) {
    var liste = istListe(episoden) ? episoden : [];
    var id = textVon(symptomId);
    var i;
    for (i = 0; i < liste.length; i++) {
      if (!istObjekt(liste[i])) continue;
      if (textVon(liste[i].symptomId) !== id) continue;
      if (nurOffen === true && !episodeIstOffen(liste[i])) continue;
      return liste[i];
    }
    return null;
  }

  function episodeFuerId(episoden, episodeId) {
    var liste = istListe(episoden) ? episoden : [];
    var id = textVon(episodeId);
    var i;
    for (i = 0; i < liste.length; i++) {
      if (istObjekt(liste[i]) && textVon(liste[i].id) === id) return liste[i];
    }
    return null;
  }

  /* ---------------- Episode anlegen und fuehren ---------------- */

  function neueFolgeId(basis) {
    var b = textVon(basis);
    if (b === '') b = 'p';
    try {
      if (typeof window !== 'undefined' && window && window.Kern
        && typeof window.Kern.neueId === 'function') {
        var k = textVon(window.Kern.neueId(b));
        if (k !== '') return k;
      }
    } catch (e) {
      /* Kern fehlt oder meldet Fehler: eigene Kennung reicht aus. */
    }
    return b + Date.now() + '_' + zufallstekst(4);
  }

  function zufallstekst(n) {
    var zeichen = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    var i;
    for (i = 0; i < n; i++) {
      out += zeichen.charAt(Math.floor(Math.random() * zeichen.length));
    }
    return out;
  }

  function neueEpisode(symptomId, symptomName, startTs, status) {
    return {
      id: neueFolgeId('p'),
      symptomId: textVon(symptomId),
      symptomName: textVon(symptomName),
      startTs: startTs,
      /* startStatus ist eine zusaetzliche Angabe dieser Datei fuer die Ampel.
       * Beim Speichern ueber Kern faellt sie weg; dann gilt wieder 'neu'. */
      startStatus: codeWaehlen(status, STATUS_WERTE, 'neu'),
      letzteBestaetigungTs: startTs,
      endeTs: null,
      endGrund: null,
      notiz: ''
    };
  }

  /* startEpisode: legt fuer das Symptom eines Check-ins eine Laufzeit-Uhr an
   * oder erneuert die letzte Bestaetigung einer laufenden Uhr.
   * Rueckgabe: {ok, episode, angelegt, aktualisiert, beendet, grund, text}. */
  /* intensitaetsSprung: prueft die Regel aus PLAN 5.1.
   * true  = heute mindestens 2 Punkte hoeher als am Vortag,
   * false = deutlicher Sprung liegt nicht vor,
   * null  = kein Vergleich moeglich. */
  function intensitaetsSprung(protokoll, vortagProtokoll) {
    if (!istObjekt(vortagProtokoll)) return null;
    var heuteWert = zahlVon(protokoll.intensitaet);
    var vortagWert = zahlVon(vortagProtokoll.intensitaet);
    if (heuteWert === null || vortagWert === null) return null;
    return (heuteWert - vortagWert) >= 2;
  }

  function startEpisode(eintrag, protokoll, episodenOderKatalog, katalog, vortagProtokoll) {
    var ergebnis = {
      ok: false, episode: null, angelegt: false, aktualisiert: false,
      beendet: false, grund: '', text: ''
    };
    try {
      if (!istObjekt(eintrag) || !istObjekt(protokoll)) {
        ergebnis.grund = 'unvollstaendig';
        ergebnis.text = 'Ohne Check-in und Symptomangabe entsteht keine Laufzeit-Uhr.';
        return ergebnis;
      }
      var symptomId = textVon(protokoll.symptomId);
      if (symptomId === '') {
        ergebnis.grund = 'keineSymptomId';
        ergebnis.text = 'Ohne Symptom entsteht keine Laufzeit-Uhr.';
        return ergebnis;
      }
      var zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null) {
        ergebnis.grund = 'keinZeitpunkt';
        ergebnis.text = 'Ohne Zeitangabe entsteht keine Laufzeit-Uhr.';
        return ergebnis;
      }
      var liste = episodenListeAus(episodenOderKatalog, eintrag);
      var katalogListe = istListe(katalog) ? katalog : symptomeAus(episodenOderKatalog);
      var name = textVon(protokoll.symptomName);
      if (name === '') name = textVon(eintrag.symptomName);
      if (name === '') name = symptomNameFuer(symptomId, katalogListe);
      if (name === '') name = symptomId;
      var status = codeWaehlen(protokoll.status, STATUS_WERTE, 'neu');

      if (boolVon(protokoll.endeAngegeben)) {
        var offene = episodeFuerSymptom(liste, symptomId, true);
        if (offene) {
          var beendet = beendeEpisode(offene, 'nutzer', zeit);
          ergebnis.ok = beendet.ok;
          ergebnis.episode = beendet.episode;
          ergebnis.beendet = beendet.ok;
          ergebnis.grund = 'endeAngegeben';
          ergebnis.text = 'Das Symptom ist als vorbei gespeichert. Die Uhr läuft nicht weiter.';
          return ergebnis;
        }
        ergebnis.ok = true;
        ergebnis.grund = 'bereitsBeendet';
        ergebnis.text = 'Das Symptom ist als vorbei gespeichert.';
        return ergebnis;
      }

      var laufend = episodeFuerSymptom(liste, symptomId, true);
      if (!laufend) {
        /* PLAN 5.1: zusaetzlich zur Meldung "neu" startet auch ein deutlicher
         * Intensitaetssprung (plus 2 Punkte gegenueber dem Vortag) eine Uhr. */
        var sprung = intensitaetsSprung(protokoll, vortagProtokoll);
        if (status !== 'neu' && istObjekt(vortagProtokoll) && sprung !== true) {
          ergebnis.ok = true;
          ergebnis.grund = 'keineAufwaertung';
          ergebnis.text = 'Das Symptom ist unverändert. Es läuft keine neue Uhr.';
          return ergebnis;
        }
        var episode = neueEpisode(symptomId, name, zeit, status);
        if (istListe(episodenOderKatalog)) episodenOderKatalog.push(episode);
        ergebnis.ok = true;
        ergebnis.episode = episode;
        ergebnis.angelegt = true;
        ergebnis.grund = status;
        ergebnis.text = 'Die Zeit für "' + name + '" läuft ab jetzt. Noch ist das nur eine Beobachtung.';
        return ergebnis;
      }

      /* Erneute Nennung: nur die Bestaetigung erneuern, nie die Startzeit. */
      var bisher = zeitpunktVon(laufend.letzteBestaetigungTs, 0);
      if (zeit > bisher) {
        laufend.letzteBestaetigungTs = zeit;
        ergebnis.aktualisiert = true;
      }
      if (textVon(laufend.symptomName) === '' && name !== '') {
        laufend.symptomName = name;
      }
      ergebnis.ok = true;
      ergebnis.episode = laufend;
      ergebnis.grund = 'bestaetigt';
      ergebnis.text = 'Die meldung für "' + name + '" ist erneuert. Die Startzeit bleibt stehen.';
      return ergebnis;
    } catch (f) {
      ergebnis.ok = false;
      ergebnis.grund = 'fehler';
      ergebnis.text = 'Die Prüfung konnte nicht abgeschlossen werden.';
      return ergebnis;
    }
  }

  /* episodenListeAus: Annahme der Episodenliste aus verschiedenen Angaben. */
  function episodenListeAus(w, eintrag) {
    if (istListe(w)) return w;
    if (istObjekt(w)) {
      if (istListe(w.episoden)) return w.episoden;
      if (istListe(w.episode)) return [w.episode];
    }
    if (istObjekt(eintrag) && istListe(eintrag.episoden)) return eintrag.episoden;
    return [];
  }

  /* beendeEpisode: beendet eine Laufzeit-Uhr.
   * episodeId darf die Kennung oder gleich das_episode-Objekt sein.
   * grund: 'nutzer' (gemeldet) oder 'automatisch' (Logik). Standard 'nutzer'. */
  function beendeEpisode(episodeId, grund, zeitpunkt, zustand) {
    var ergebnis = { ok: false, episode: null, grund: '', endeTs: null, text: '' };
    try {
      var episode = istObjekt(episodeId) ? episodeId : episodeFuerId(episodenAus(zustand), episodeId);
      if (!episode && typeof window !== 'undefined' && window && window.Kern
        && typeof window.Kern.zustand === 'function') {
        try {
          episode = episodeFuerId(episodenAus(window.Kern.zustand()), episodeId);
        } catch (k) {
          episode = null;
        }
      }
      if (!istObjekt(episode)) {
        ergebnis.grund = 'nichtGefunden';
        ergebnis.text = 'Laufzeit-Uhr nicht gefunden. Bitte im Schub-Bild erneut nachsehen.';
        return ergebnis;
      }
      var ende = zeitpunktVon(zeitpunkt, null);
      if (ende === null) ende = Date.now();
      var start = zeitpunktVon(episode.startTs, ende);
      if (ende < start) ende = start;
      var grundCode = codeWaehlen(grund, ENDE_GRUENDE, 'nutzer');
      episode.endeTs = ende;
      episode.endGrund = grundCode;
      if (zeitpunktVon(episode.letzteBestaetigungTs, 0) < ende) {
        episode.letzteBestaetigungTs = ende;
      }
      ergebnis.ok = true;
      ergebnis.episode = episode;
      ergebnis.grund = grundCode;
      ergebnis.endeTs = ende;
      ergebnis.text = grundCode === 'nutzer'
        ? 'Die Uhr ist beendet. Der Verlauf bleibt im Bericht erhalten.'
        : 'Die Uhr wurde automatisch geschlossen, weil keine Meldung mehr kam.';
      return ergebnis;
    } catch (e) {
      ergebnis.ok = false;
      ergebnis.grund = 'fehler';
      ergebnis.text = 'Das Beenden hat nicht geklappt.';
      return ergebnis;
    }
  }

  /* automatische Ende-Regel: lange ohne jede Bestaetigung. */
  function autoEndenNoetig(episode, jetzt) {
    if (!episodeIstOffen(episode)) return false;
    var zeit = jetztVon(jetzt);
    var bestaetigung = zeitpunktVon(episode.letzteBestaetigungTs, null);
    if (bestaetigung === null) bestaetigung = zeitpunktVon(episode.startTs, null);
    if (bestaetigung === null) return false;
    if (bestaetigung > zeit) return false;
    return (zeit - bestaetigung) >= AUTO_ENDE_14_TAGE;
  }

  /* offeneEpisoden: alle laufenden Uhren, neuste zuerst.
   * Uhren ohne jede Bestaetigung ueber 14 Tage werden automatisch beendet. */
  function offeneEpisoden(zustand, jetzt) {
    var out = [];
    try {
      var liste = episodenAus(zustand);
      var zeit = jetztVon(jetzt);
      var i;
      for (i = 0; i < liste.length; i++) {
        if (!istObjekt(liste[i])) continue;
        if (!episodeIstOffen(liste[i])) continue;
        if (autoEndenNoetig(liste[i], zeit)) {
          beendeEpisode(liste[i], 'automatisch', zeit);
          continue;
        }
        var start = zeitpunktVon(liste[i].startTs, null);
        if (start !== null && start > zeit) {
          /* Zeiteinstellung zurueckgestellt: Uhr gilt erst, wenn die Zeit sie einholt. */
          out.push(liste[i]);
          continue;
        }
        out.push(liste[i]);
      }
      out.sort(function (a, b) {
        var az = zeitpunktVon(a.startTs, 0);
        var bz = zeitpunktVon(b.startTs, 0);
        if (az === bz) return 0;
        return (az < bz) ? 1 : -1;
      });
    } catch (e) {
      return out;
    }
    return out;
  }

  /* ---------------- Trigger-Auswertung ---------------- */

  function zahlOderNullWeich(w, min, max) {
    var z = zahlVon(w);
    if (z === null) return null;
    if (z < min || z > max) return null;
    return Math.round(z * 10) / 10;
  }

  function neuerAusloeserErgebnis() {
    var out = { ok: false, aktiv: false, aktiveCodes: [], aktivNamen: [], texte: [] };
    var i;
    for (i = 0; i < AUSLOESER_CODES.length; i++) {
      out[AUSLOESER_CODES[i]] = { code: AUSLOESER_CODES[i], aktiv: false, grund: '', text: '' };
    }
    return out;
  }

  function schlafTriggerErkennen(eintrag) {
    var dauer = zahlOderNullWeich(eintrag.schlafDauerStunde, 0, STUNDEN_MAX);
    var codes = codeListe(eintrag.ausloeser, AUSLOESER_CODES);
    if (dauer !== null && dauer < SCHLAF_UNTER) {
      return { aktiv: true, grund: 'schlafDauer', text: 'Die Schlafzeit lag bei ' + dauer + ' Stunden - das zählt als schlechter Schlaf.' };
    }
    if (enthaelt(codes, 'schlechterSchlaf')) {
      if (dauer !== null) {
        return { aktiv: true, grund: 'chipMitZeit', text: 'Schlechter Schlaf ist angekreuzt, die Zeit beträgt ' + dauer + ' Stunden.' };
      }
      return { aktiv: true, grund: 'chip', text: 'Schlechter Schlaf ist als Auslöser angekreuzt.' };
    }
    if (dauer !== null) {
      return { aktiv: false, grund: 'ausreichend', text: 'Die Schlafzeit beträgt ' + dauer + ' Stunden - kein Hinweis auf schlechten Schlaf.' };
    }
    return { aktiv: false, grund: 'keineAngabe', text: 'Zur Schlafzeit fehlt die Angabe.' };
  }

  function stressTriggerErkennen(eintrag) {
    var pegel = zahlOderNullWeich(eintrag.stressPegel, 0, STRESS_SKALA_MAX);
    var codes = codeListe(eintrag.ausloeser, AUSLOESER_CODES);
    if (pegel !== null && pegel >= STRESS_AB) {
      return { aktiv: true, grund: 'pegel', text: 'Der Stress-Pegel liegt bei ' + pegel + ' von ' + STRESS_SKALA_MAX + ' - ab ' + STRESS_AB + ' gilt Stress als Auslöser.' };
    }
    if (pegel !== null) {
      return { aktiv: false, grund: 'pegelNiedrig', text: 'Der Stress-Pegel liegt bei ' + pegel + ' von ' + STRESS_SKALA_MAX + ' - unter der Marke von ' + STRESS_AB + '.' };
    }
    if (enthaelt(codes, 'stress')) {
      return { aktiv: true, grund: 'chip', text: 'Stress oder Überanstrengung ist angekreuzt, ein Pegel fehlt.' };
    }
    return { aktiv: false, grund: 'keineAngabe', text: 'Zum Stress-Pegel fehlt die Angabe.' };
  }

  function infektTriggerErkennen(eintrag) {
    var codes = codeListe(eintrag.ausloeser, AUSLOESER_CODES);
    var temperatur = zahlOderNullWeich(eintrag.temperaturCelsius, 30, 45);
    if (boolVon(eintrag.fieber)) {
      if (temperatur !== null) {
        return { aktiv: true, grund: 'chipMitTemperatur', text: 'Fieber oder Infekt ist angekreuzt, gemessen ' + temperatur + ' Grad.' };
      }
      return { aktiv: true, grund: 'chip', text: 'Fieber oder Infekt ist angekreuzt.' };
    }
    if (enthaelt(codes, 'infekt')) {
      return { aktiv: true, grund: 'chip', text: 'Ein Infekt ist als Auslöser angekreuzt.' };
    }
    if (temperatur !== null && temperatur >= FIEBER_AB) {
      return { aktiv: true, grund: 'temperatur', text: 'Gemessen ' + temperatur + ' Grad - das spricht für einen Infekt.' };
    }
    if (temperatur !== null) {
      return { aktiv: false, grund: 'temperaturNormal', text: 'Gemessen ' + temperatur + ' Grad - kein Fieber.' };
    }
    return { aktiv: false, grund: 'keineAngabe', text: 'Zu Fieber oder Infekt fehlt die Angabe.' };
  }

  function hitzeTriggerErkennen(eintrag) {
    var codes = codeListe(eintrag.ausloeser, AUSLOESER_CODES);
    if (enthaelt(codes, 'hitze')) {
      return { aktiv: true, grund: 'chip', text: 'Wärme oder Hitze ist angekreuzt - möglicherweise der Uhthoff-Effekt.' };
    }
    return { aktiv: false, grund: 'keineAngabe', text: 'Wärme oder Hitze ist nicht angekreuzt.' };
  }

  /* ausloeserBewerten: die vier Trigger getrennt bewerten und begruenden. */
  function ausloeserBewerten(eintrag) {
    var out = neuerAusloeserErgebnis();
    try {
      if (!istObjekt(eintrag)) {
        out.texte.push('Zum heutigen Tag liegen keine Angaben vor.');
        return out;
      }
      out.hitze = hitzeTriggerErkennen(eintrag);
      out.infekt = infektTriggerErkennen(eintrag);
      out.schlechterSchlaf = schlafTriggerErkennen(eintrag);
      out.stress = stressTriggerErkennen(eintrag);
      var i;
      var code;
      for (i = 0; i < AUSLOESER_CODES.length; i++) {
        code = AUSLOESER_CODES[i];
        if (out[code] && out[code].aktiv === true) {
          out.aktiv = true;
          out.aktiveCodes.push(code);
          out.aktivNamen.push(nameFuerCode(code));
          out.texte.push(out[code].text);
        }
      }
      out.ok = true;
      if (out.aktiveCodes.length === 0) out.texte.push('Heute ist kein Auslöser erkennbar.');
      return out;
    } catch (e) {
      out.ok = false;
      out.texte.push('Die Auslöser-Prüfung konnte nicht abgeschlossen werden.');
      return out;
    }
  }

  /* zeitfensterTrigger: aktive Trigger in einem Millisekunden-Zeitraum. */
  function zeitfensterTrigger(eintraege, vonTs, bisTs) {
    var out = neuerAusloeserErgebnis();
    out.zeitraum = { von: vonTs, bis: bisTs };
    out.treffer = [];
    try {
      var liste = eintraegeAus(eintraege);
      var i;
      var eintrag;
      var zeit;
      var bewertung;
      var c;
      for (i = 0; i < liste.length; i++) {
        eintrag = liste[i];
        if (!istObjekt(eintrag)) continue;
        zeit = zeitpunktAusEintrag(eintrag);
        if (zeit === null) continue;
        if (zeit < vonTs || zeit > bisTs) continue;
        bewertung = ausloeserBewerten(eintrag);
        for (c = 0; c < AUSLOESER_CODES.length; c++) {
          var code = AUSLOESER_CODES[c];
          if (!bewertung[code] || bewertung[code].aktiv !== true) continue;
          if (out[code].aktiv !== true) {
            out[code].aktiv = true;
            out[code].grund = bewertung[code].grund;
            out[code].text = bewertung[code].text;
          }
          if (!enthaelt(out.aktiveCodes, code)) {
            out.aktiveCodes.push(code);
            out.aktivNamen.push(nameFuerCode(code));
            out.texte.push(bewertung[code].text);
          }
          out.treffer.push({
            code: code, zeitpunkt: zeit,
            datum: textVon(eintrag.datum), text: bewertung[code].text
          });
        }
      }
      out.aktiv = out.aktiveCodes.length > 0;
      out.ok = true;
      if (!out.aktiv) out.texte.push('In diesem Zeitraum ist kein Auslöser belegt.');
      return out;
    } catch (e) {
      out.texte.push('Die Auslöser-Suche konnte nicht abgeschlossen werden.');
      return out;
    }
  }

  /* ---------------- Luecke und Ampel ---------------- */

  /* zeitpunkteFuerEpisode: alle Meldungen, die diese Uhr belegen. */
  function zeitpunkteFuerEpisode(episode, eintraege) {
    var out = [];
    var start = zeitpunktVon(episode.startTs, null);
    var best = zeitpunktVon(episode.letzteBestaetigungTs, null);
    if (start !== null) out.push(start);
    if (best !== null && best !== start) out.push(best);
    var liste = eintraegeAus(eintraege);
    var id = textVon(episode.symptomId);
    var i;
    var eintrag;
    var zeit;
    for (i = 0; i < liste.length; i++) {
      eintrag = liste[i];
      if (!istObjekt(eintrag)) continue;
      if (!protokollFuer(eintrag, id)) continue;
      zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null) continue;
      if (start !== null && zeit < start) continue;
      if (!enthaelt(out, zeit)) out.push(zeit);
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* lueckeFuerEpisode: groester Abstand zwischen zwei Bestaetigungen. */
  function lueckeFuerEpisode(episode, eintraege, jetzt, schwelleMs) {
    var out = { zeitpunktMs: 0, stunden: 0, lueckenhaft: false, text: '' };
    var schwelle = zahlVon(schwelleMs);
    if (schwelle === null || schwelle <= 0) schwelle = LUECKE_36;
    try {
      var zeit = jetztVon(jetzt);
      var punkte = zeitpunkteFuerEpisode(episode, eintraege);
      var ende = zeitpunktVon(episode.endeTs, null);
      var bis = (ende !== null && ende < zeit) ? ende : zeit;
      var i;
      var groesster = 0;
      if (punkte.length === 0) {
        out.zeitpunktMs = 0;
        out.text = 'Es gibt keine belastbare Zeitrechnung für dieses Symptom.';
        out.lueckenhaft = true;
        out.stunden = 0;
        return out;
      }
      for (i = 1; i < punkte.length; i++) {
        if (punkte[i] - punkte[i - 1] > groesster) groesster = punkte[i] - punkte[i - 1];
      }
      if (bis > punkte[punkte.length - 1] && (bis - punkte[punkte.length - 1]) > groesster) {
        groesster = bis - punkte[punkte.length - 1];
      }
      out.zeitpunktMs = groesster;
      out.stunden = stundenDauer(groesster);
      out.lueckenhaft = groesster > schwelle;
      if (out.lueckenhaft) {
        out.text = 'Zwischen zwei Meldungen liegen ' + out.stunden + ' Std. - die Zeitmessung ist deshalb ungenau.';
      } else {
        out.text = 'Die Meldungen liegen eng beieinander (größter Abstand ' + out.stunden + ' Std.).';
      }
      return out;
    } catch (e) {
      out.text = 'Die Lücke konnte nicht geprüft werden.';
      return out;
    }
  }

  /* statusFuerEpisode: Start-Einordnung; nach dem Speichern gilt wieder 'neu'. */
  function statusFuerEpisode(episode) {
    var s = codeWaehlen(episode.startStatus, STATUS_WERTE, '');
    if (s === '') s = codeWaehlen(episode.status, STATUS_WERTE, '');
    return s === '' ? 'neu' : s;
  }

  function stufenFuerFarbe(farbe) {
    var t = textVon(farbe);
    if (t === 'rot') return 4;
    if (t === 'orange') return 3;
    if (t === 'gelb') return 2;
    if (t === 'beobachten') return 1;
    return 0;
  };

  /* ampelFuerEpisode: Farbe und Text fuer eine Laufzeit-Uhr.
   * episode, jetzt, dritter Parameter (Einstellungen oder Kontext mit eintraege). */
  function ampelFuerEpisode(episode, jetzt, kontext, eintraegeExtra) {
    var ergebnis = {
      ok: false, episodeId: '', symptomId: '', symptomName: '',
      farbe: 'keine', stufe: 0, code: 'keine', text: '', texte: [],
      dauerMs: 0, dauerStd: 0, dauerText: '', seitText: '',
      startTs: null, letzteBestaetigungTs: null, status: '',
      ausloeser: null, luecke: null, beendet: false, endGrund: null, zeitPunkt: 0
    };
    try {
      if (!istObjekt(episode)) {
        ergebnis.text = 'Zur Zeit läuft keine Laufzeit-Uhr.';
        ergebnis.texte.push(ergebnis.text);
        return ergebnis;
      }
      var einstellungen = {};
      var eintraege = listeVon(eintraegeExtra);
      if (istObjekt(kontext)) {
        if (istListe(kontext.eintraege)) eintraege = kontext.eintraege;
        if (istObjekt(kontext.einstellungen)) einstellungen = kontext.einstellungen;
        else if (istObjekt(kontext)) einstellungen = kontext;
      }
      ergebnis.episodeId = textVon(episode.id);
      ergebnis.symptomId = textVon(episode.symptomId);
      ergebnis.symptomName = textVon(episode.symptomName);
      if (ergebnis.symptomName === '') ergebnis.symptomName = ergebnis.symptomId;
      ergebnis.status = statusFuerEpisode(episode);
      ergebnis.endGrund = istObjekt(episode) ? (episode.endGrund === void 0 ? null : episode.endGrund) : null;

      var zeit = jetztVon(jetzt);
      ergebnis.zeitPunkt = zeit;
      var start = zeitpunktVon(episode.startTs, null);
      ergebnis.startTs = start;
      ergebnis.letzteBestaetigungTs = zeitpunktVon(episode.letzteBestaetigungTs, null);

      if (!episodeIstOffen(episode)) {
        var ende = zeitpunktVon(episode.endeTs, zeit);
        ergebnis.beendet = true;
        ergebnis.farbe = 'beendet';
        ergebnis.code = 'beendet';
        ergebnis.dauerMs = (start !== null && ende >= start) ? (ende - start) : 0;
        ergebnis.dauerStd = stundenDauer(ergebnis.dauerMs);
        ergebnis.dauerText = dauerText(ergebnis.dauerMs);
        ergebnis.text = 'Diese Auszeit ist beendet (' + (ergebnis.endGrund === 'automatisch' ? 'ohne weitere Meldung' : 'von Ihnen gemeldet') + '). Der Verlauf bleibt im Bericht.';
        ergebnis.texte.push(ergebnis.text);
        ergebnis.stufe = 0;
        ergebnis.ok = true;
        return ergebnis;
      }
      if (start === null) {
        ergebnis.farbe = 'beobachten';
        ergebnis.code = 'startFehlt';
        ergebnis.text = 'Ohne Startzeit kann die Dauer nicht berechnet werden. Bitte weiter beobachten.';
        ergebnis.texte.push(ergebnis.text);
        ergebnis.stufe = stufenFuerFarbe(ergebnis.farbe);
        ergebnis.ok = true;
        return ergebnis;
      }
      if (start > zeit) {
        ergebnis.farbe = 'beobachten';
        ergebnis.code = 'zukunft';
        ergebnis.dauerMs = 0;
        ergebnis.dauerStd = 0;
        ergebnis.dauerText = 'Beginn liegt in der Zukunft';
        ergebnis.text = 'Der Beginn liegt in der Zukunft - bitte die Zeiteinstellung prüfen und weiter beobachten.';
        ergebnis.texte.push(ergebnis.text);
        ergebnis.stufe = stufenFuerFarbe(ergebnis.farbe);
        ergebnis.ok = true;
        return ergebnis;
      }

      ergebnis.dauerMs = zeit - start;
      ergebnis.dauerStd = stundenDauer(ergebnis.dauerMs);
      ergebnis.dauerText = dauerText(ergebnis.dauerMs);
      ergebnis.seitText = ergebnis.dauerText;

      if (ergebnis.dauerMs < SCHWELLE_24) {
        ergebnis.farbe = 'beobachten';
        ergebnis.code = 'beobachten';
        ergebnis.text = 'Noch unter 24 Stunden (' + ergebnis.dauerStd + ' Std.). Bitte weiter beobachten.';
        ergebnis.texte.push(ergebnis.text);
        ergebnis.stufe = stufenFuerFarbe(ergebnis.farbe);
        ergebnis.ok = true;
        return ergebnis;
      }

      var fenster = zeitfensterTrigger(eintraege, start - RASTER_48, zeit);
      ergebnis.ausloeser = fenster;
      /* Die Luecken-Marke darf in den Einstellungen geaendert werden (Standard 36 Std.). */
      var lueckeStd = klemmZahl(einstellungen.lueckeStd, 1, 168, 36);
      var luecke = lueckeFuerEpisode(episode, eintraege, zeit, lueckeStd * STUNDENDE);
      ergebnis.luecke = luecke;

      if (fenster.aktiv === true) {
        ergebnis.farbe = 'gelb';
        ergebnis.code = 'pseudoschub';
        ergebnis.texte.push('Möglicherweise ein Pseudoschub: ' + fenster.texte[0]);
        ergebnis.text = ergebnis.texte[0];
        if (enthaelt(fenster.aktiveCodes, 'hitze')) {
          ergebnis.texte.push('Wärme kann das Symptom vorübergehend verschlechtern (Uhthoff-Effekt). Nach Abkühlung wird es meist besser.');
        }
        if (enthaelt(fenster.aktiveCodes, 'infekt')) {
          ergebnis.texte.push('Bei Fieber oder Infekt ist eine vorübergehende Verschlechterung häufig. Beobachten Sie die Tage nach dem Infekt weiter.');
        }
        if (enthaelt(fenster.aktiveCodes, 'schlechterSchlaf') || enthaelt(fenster.aktiveCodes, 'stress')) {
          ergebnis.texte.push('Ein Auslöser liegt in der Nähe. Das kann die Beschwerde erklären, muss aber nicht.');
        }
        ergebnis.texte.push('Dauer: ' + ergebnis.dauerText + '. Das ist eine Vermutung, kein Befund.');
      } else if (ergebnis.status !== 'neu' || luecke.lueckenhaft === true) {
        ergebnis.farbe = 'orange';
        ergebnis.code = 'schubunsicher';
        ergebnis.texte.push('Das Symptom hält lange an, aber ein Schub ist nicht sicher: es ist ein bekanntes Symptom'
          + (luecke.lueckenhaft === true ? ' und die Angaben sind lückenhaft' : '') + '.');
        if (luecke.lueckenhaft === true) ergebnis.texte.push(luecke.text);
        ergebnis.texte.push('Dauer: ' + ergebnis.dauerText + '. Das ist eine Vermutung, kein Befund.');
      } else {
        ergebnis.farbe = 'rot';
        ergebnis.code = 'schubwahrscheinlich';
        ergebnis.texte.push('Dieses Symptom haellt seit über 24 Stunden an und hat keinen erkennbaren Auslöser. Das koennte ein Schub sein.');
        ergebnis.texte.push('Bitte sprechen Sie mit Ihrer Neurologin oder Ihrem Neurologen.');
        ergebnis.texte.push('Dauer: ' + ergebnis.dauerText + '. Das ist eine Vermutung, kein Befund.');
      }
      if (ergebnis.text === '') ergebnis.text = ergebnis.texte[0];
      ergebnis.stufe = stufenFuerFarbe(ergebnis.farbe);
      ergebnis.ok = true;
      return ergebnis;
    } catch (e) {
      ergebnis.farbe = 'beobachten';
      ergebnis.code = 'fehler';
      ergebnis.stufe = 1;
      ergebnis.text = 'Die Bewertung konnte nicht fertig gerechnet werden. Bitte weiter beobachten.';
      ergebnis.texte.push(ergebnis.text);
      return ergebnis;
    }
  }

  /* ---------------- Texte der Ampel ---------------- */

  var AMPEL_TEXTE = {
    beobachten: 'Noch unter 24 Stunden. Bitte weiter beobachten.',
    gelb: 'Möglicherweise ein Pseudoschub: ein Auslöser liegt in der Nähe. Das ist eine Vermutung, kein Befund.',
    orange: 'Das Symptom hält lange an, aber die Angaben sind lückenhaft oder es ist ein bekanntes Symptom. Ein Schub ist nicht sicher.',
    rot: 'Möglicher Schub: das Symptom hält seit über 24 Stunden an ohne erkennbaren Auslöser. Bitte sprechen Sie mit Ihrer Neurologin oder Ihrem Neurologen.',
    beendet: 'Diese Auszeit ist beendet. Der Verlauf bleibt im Bericht erhalten.',
    keine: 'Zur Zeit läuft keine Laufzeit-Uhr.'
  };

  var AMPEL_KURZ = {
    beobachten: 'Beobachten',
    gelb: 'Gelb - möglicherweise Pseudoschub',
    orange: 'Orange - Schub nicht sicher',
    rot: 'Rot - möglicher Schub',
    beendet: 'Beendet',
    keine: 'Keine Uhr'
  };

  /* tekstFuerAmpel: Text zu einer Ampel.
   * eintrag darf das Ampel-Ergebnis, eine Uhr oder ein Farbtext sein. */
  function tekstFuerAmpel(eintrag) {
    var farbe = 'beobachten';
    try {
      if (typeof eintrag === 'string') {
        farbe = codeWaehlen(eintrag, AMPEL_FARBEN, 'beobachten');
      } else if (istObjekt(eintrag)) {
        if (enthaelt(AMPEL_FARBEN, textVon(eintrag.farbe))) farbe = textVon(eintrag.farbe);
        else if (enthaelt(AMPEL_FARBEN, textVon(eintrag.code))) farbe = textVon(eintrag.code);
      }
      var grund = AMPEL_TEXTE[farbe] ? AMPEL_TEXTE[farbe] : AMPEL_TEXTE.beobachten;
      if (istObjekt(eintrag)) {
        if (istListe(eintrag.texte) && eintrag.texte.length > 0) {
          grund = textVon(eintrag.texte[0]);
        } else if (textVon(eintrag.text) !== '') {
          grund = textVon(eintrag.text);
        }
      }
      var kurz = AMPEL_KURZ[farbe] ? AMPEL_KURZ[farbe] : AMPEL_KURZ.beobachten;
      /* Die Farbe traegt die Information nie allein: der Kurztext steht immer dabei. */
      return kurz + '. ' + grund;
    } catch (e) {
      return AMPEL_KURZ.beobachten + '. ' + AMPEL_TEXTE.beobachten;
    }
  }

  /* pseudoschubVermutung: Prufliste, wie wahrscheinlich Pseudoschub oder Schub ist. */
  function pseudoschubVermutung(eintrag, episoden) {
    var out = {
      ok: false, datum: '', anzahl: 0, pruefungen: [], hoechsteFarbe: 'keine',
      hoechsteStufe: 0, texte: [], hinweis: HINWEIS_TEXT, tagesAusloeser: null
    };
    try {
      var liste = istListe(episoden) ? episoden : episodenAus(episoden);
      var eintraege = istObjekt(episoden) ? eintraegeAus(episoden) : [];
      if (istObjekt(eintrag)) {
        if (istListe(eintrag.eintraege)) eintraege = eintrag.eintraege;
        else eintraege = [eintrag];
        out.datum = textVon(eintrag.datum);
      }
      var zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null) zeit = Date.now();
      out.tagesAusloeser = ausloeserBewerten(eintrag);
      var i;
      var ampel;
      for (i = 0; i < liste.length; i++) {
        if (!istObjekt(liste[i])) continue;
        ampel = ampelFuerEpisode(liste[i], zeit, { einstellungen: {}, eintraege: eintraege });
        out.pruefungen.push({
          episodeId: ampel.episodeId,
          symptomName: ampel.symptomName,
          farbe: ampel.farbe,
          code: ampel.code,
          dauerStd: ampel.dauerStd,
          pseudoschubMoeglich: ampel.code === 'pseudoschub',
          ausloeser: ampel.ausloeser ? ampel.ausloeser.aktiveCodes : [],
          text: tekstFuerAmpel(ampel)
        });
        if (ampel.stufe > out.hoechsteStufe) {
          out.hoechsteStufe = ampel.stufe;
          out.hoechsteFarbe = ampel.farbe;
        }
      }
      out.anzahl = out.pruefungen.length;
      if (out.anzahl === 0) {
        out.texte.push('Es läuft keine Laufzeit-Uhr, deshalb gibt es keine Vermutung.');
      } else {
        for (i = 0; i < out.pruefungen.length; i++) {
          out.texte.push(out.pruefungen[i].symptomName + ': ' + out.pruefungen[i].text);
        }
      }
      if (out.tagesAusloeser && out.tagesAusloeser.aktiv === true) {
        out.texte.push('Heute dazu: ' + out.tagesAusloeser.texte[0]);
      }
      out.ok = true;
      return out;
    } catch (e) {
      out.ok = false;
      out.texte.push('Die Vermutung konnte nicht fertig gerechnet werden.');
      return out;
    }
  }

  /* zusammenfassungFuerTag: kurzer Tagestext fuer Startbild und Bericht. */
  function zusammenfassungFuerTag(eintrag) {
    var out = {
      ok: false, datum: '', uhrzeit: '', text: '', zeilen: [],
      erschoepfungKoerper: null, erschoepfungGeistig: null, symptomNamen: [],
      ausloeser: null, symptomAnzahl: 0, offeneEpisoden: 0,
      hoechsteFarbe: 'keine', hoechsteStufe: 0, badDayModus: false
    };
    try {
      if (!istObjekt(eintrag)) {
        out.text = 'Für diesen Tag gibt es noch keinen Check-in.';
        out.zeilen.push(out.text);
        return out;
      }
      out.datum = textVon(eintrag.datum);
      out.uhrzeit = textVon(eintrag.uhrzeit);
      out.erschoepfungKoerper = zahlOderNullWeich(eintrag.koerperErschoepfung, 0, 10);
      out.erschoepfungGeistig = zahlOderNullWeich(eintrag.geistigeErschoepfung, 0, 10);
      out.badDayModus = boolVon(eintrag.badDayModus);
      out.zeilen.push('Tag ' + (out.datum === '' ? UNBESTIMMT : out.datum)
        + (out.uhrzeit === '' ? '' : ', ' + out.uhrzeit + ' Uhr') + '.');
      out.zeilen.push('Körperliche Erschöpfung: '
        + (out.erschoepfungKoerper === null ? 'keine Angabe' : out.erschoepfungKoerper + ' von 10')
        + '. Geistige Erschöpfung: '
        + (out.erschoepfungGeistig === null ? 'keine Angabe' : out.erschoepfungGeistig + ' von 10') + '.');
      var protokolle = protokolleAusEintrag(eintrag);
      out.symptomAnzahl = protokolle.length;
      var i;
      var namen = [];
      var bezeichnung;
      for (i = 0; i < protokolle.length; i++) {
        if (!istObjekt(protokolle[i])) continue;
        bezeichnung = textVon(protokolle[i].symptomName);
        if (bezeichnung === '') bezeichnung = textVon(protokolle[i].symptomId);
        if (bezeichnung !== '' && !enthaelt(namen, bezeichnung)) namen.push(bezeichnung);
      }
      out.symptomNamen = namen;
      out.zeilen.push(namen.length === 0
        ? 'Kein Symptom angekreuzt.'
        : 'Symptome: ' + namen.join(', ') + '.');
      out.ausloeser = ausloeserBewerten(eintrag);
      if (out.ausloeser.aktiv === true) {
        out.zeilen.push('Auslöser: ' + out.ausloeser.aktivNamen.join(', ') + '.');
      } else {
        out.zeilen.push('Kein Auslöser angekreuzt.');
      }
      var episoden = episodenAus(eintrag);
      var zeit = zeitpunktAusEintrag(eintrag);
      if (zeit === null) zeit = Date.now();
      var ampel;
      var laufende = 0;
      for (i = 0; i < episoden.length; i++) {
        if (!istObjekt(episoden[i])) continue;
        ampel = ampelFuerEpisode(episoden[i], zeit,
          { einstellungen: einstellungenAus(eintrag), eintraege: [eintrag] });
        if (ampel.beendet !== true) laufende++;
        if (ampel.stufe > out.hoechsteStufe) {
          out.hoechsteStufe = ampel.stufe;
          out.hoechsteFarbe = ampel.farbe;
        }
      }
      out.offeneEpisoden = laufende;
      if (out.hoechsteStufe > 0) {
        out.zeilen.push('Schub-Wächter: ' + tekstFuerAmpel({ farbe: out.hoechsteFarbe }));
      } else {
        out.zeilen.push('Schub-Wächter: keine laufende Auszeit.');
      }
      if (out.badDayModus === true) {
        out.zeilen.push('Der Tag wurde im Bad-Day-Modus erfasst. Symptome können später nachgetragen werden.');
      }
      out.zeilen.push(HINWEIS_TEXT);
      out.text = out.zeilen.join(' ');
      out.ok = true;
      return out;
    } catch (e) {
      out.ok = false;
      out.text = 'Die Tagesübersicht konnte nicht fertig gerechnet werden.';
      out.zeilen.push(out.text);
      return out;
    }
  }

  /* ---------------- Ausloeser ueber einen Zeitraum ---------------- */

  /* verdaechtigeAusloeser: Häufigkeit je Trigger ueber die letzten tage Tage.
   * Rueckgabe immer ohne Kausalitaetsanspruch, nur als Beobachtung. */
  function verdaechtigeAusloeser(zustand, tage) {
    var out = {
      ok: false, tage: 7, checkInTage: 0, ausloeser: [], texte: [],
      vonTs: null, bisTs: null, schlafVergleich: null, fieberTage: [],
      episodeZuordnung: []
    };
    try {
      var anzTage = Math.round(klemmZahl(tage, 1, TAGE_MAX, 7));
      out.tage = anzTage;
      var liste = eintraegeAus(zustand);
      var i;
      var eintrag;
      var zeit;
      var neuster = null;
      var aeltester = null;
      for (i = 0; i < liste.length; i++) {
        if (!istObjekt(liste[i])) continue;
        zeit = zeitpunktAusEintrag(liste[i]);
        if (zeit === null) continue;
        if (neuster === null || zeit > neuster) neuster = zeit;
        if (aeltester === null || zeit < aeltester) aeltester = zeit;
      }
      if (neuster === null) {
        out.texte.push('Es gibt noch keine Check-ins, deshalb keine Auslöser-Beobachtung.');
        out.ok = true;
        return out;
      }
      out.bisTs = neuster;
      out.vonTs = neuster - anzTage * 24 * STUNDENDE;
      var zaehler = {};
      var symptomTage = {};
      var code;
      var bewertung;
      var symptomeHeute = 0;
      for (i = 0; i < AUSLOESER_CODES.length; i++) {
        zaehler[AUSLOESER_CODES[i]] = 0;
        symptomTage[AUSLOESER_CODES[i]] = 0;
      }
      var schlafSumme = 0;
      var schlafAnzahl = 0;
      var schlafTriggerSumme = 0;
      var schlafTriggerAnzahl = 0;
      for (i = 0; i < liste.length; i++) {
        eintrag = liste[i];
        if (!istObjekt(eintrag)) continue;
        zeit = zeitpunktAusEintrag(eintrag);
        if (zeit === null || zeit < out.vonTs || zeit > out.bisTs) continue;
        out.checkInTage++;
        var dauer = zahlOderNullWeich(eintrag.schlafDauerStunde, 0, STUNDEN_MAX);
        if (dauer !== null) {
          schlafSumme += dauer;
          schlafAnzahl++;
        }
        bewertung = ausloeserBewerten(eintrag);
        symptomeHeute = protokolleAusEintrag(eintrag).length;
        for (code = 0; code < AUSLOESER_CODES.length; code++) {
          var c = AUSLOESER_CODES[code];
          if (!bewertung[c] || bewertung[c].aktiv !== true) continue;
          zaehler[c]++;
          if (symptomeHeute > 0) symptomTage[c]++;
          if (c === 'schlechterSchlaf' && dauer !== null) {
            schlafTriggerSumme += dauer;
            schlafTriggerAnzahl++;
          }
          if (c === 'infekt') out.fieberTage.push(textVon(eintrag.datum));
        }
      }
      var gesamt = out.checkInTage;
      var anteil;
      var eintrag2;
      for (i = 0; i < AUSLOESER_CODES.length; i++) {
        code = AUSLOESER_CODES[i];
        anteil = gesamt > 0 ? Math.round((zaehler[code] / gesamt) * 100) : 0;
        out.ausloeser.push({
          code: code,
          name: nameFuerCode(code),
          anzahl: zaehler[code],
          anteil: anteil,
          symptomTage: symptomTage[code]
        });
        if (zaehler[code] > 0) {
          out.texte.push('An ' + zaehler[code] + ' von ' + gesamt + ' Tagen war '
            + nameFuerCode(code) + ' ein Thema. An ' + symptomTage[code]
            + ' dieser Tage wurden Symptome gemeldet.');
        }
      }
      if (schlafAnzahl > 0) {
        out.schlafVergleich = {
          allgemein: Math.round((schlafSumme / schlafAnzahl) * 10) / 10,
          beiSchlechtemSchlaf: schlafTriggerAnzahl > 0
            ? Math.round((schlafTriggerSumme / schlafTriggerAnzahl) * 10) / 10
            : null
        };
        if (out.schlafVergleich.beiSchlechtemSchlaf !== null) {
          out.texte.push('Durchschnittliche Schlafzeit: ' + out.schlafVergleich.allgemein
            + ' Std., an Tagen mit schlechtem Schlaf ' + out.schlafVergleich.beiSchlechtemSchlaf + ' Std.');
        }
      }
      /* Episoden den Ausloesern am Starttag oder am Tag davor zuordnen. */
      var episoden = episodenAus(zustand);
      var ampel;
      for (i = 0; i < episoden.length; i++) {
        if (!istObjekt(episoden[i])) continue;
        var start = zeitpunktVon(episoden[i].startTs, null);
        if (start === null || start < out.vonTs) continue;
        var fenster = zeitfensterTrigger(liste, start - 24 * STUNDENDE, start);
        if (fenster.aktiv !== true) continue;
        out.episodeZuordnung.push({
          episodeId: textVon(episoden[i].id),
          symptomName: textVon(episoden[i].symptomName),
          ausloeser: fenster.aktiveCodes,
          text: 'Zu Beginn von "' + textVon(episoden[i].symptomName) + '" war '
            + fenster.aktivNamen.join(', ') + ' ein Thema.'
        });
      }
      for (i = 0; i < out.episodeZuordnung.length; i++) {
        out.texte.push(out.episodeZuordnung[i].text);
      }
      if (out.texte.length === 0) {
        out.texte.push('In diesem Zeitraum ist kein Auslöser aufgefallen.');
      }
      out.texte.push('Das ist eine Beobachtung, kein Hinweis auf eine Ursache.');
      out.ok = true;
      return out;
    } catch (e) {
      out.ok = false;
      out.texte.push('Die Auslöser-Beobachtung konnte nicht fertig gerechnet werden.');
      return out;
    }
  }

  /* ---------------- Frueher Hinweis ---------------- */

  /* frueherHinweis: Meldungen, bevor die 24-Stunden-Marke erreicht ist. */
  function frueherHinweis(zustand) {
    var out = { ok: false, hinweise: [], texte: [], text: '', hoechsteEbene: 0 };
    try {
      var zust = istObjekt(zustand) ? zustand : {};
      var zeit = Date.now();
      var listen = eintraegeAus(zust);
      var i;
      var eintrag;
      var zeitEintrag;
      var neuster = null;
      for (i = 0; i < listen.length; i++) {
        if (!istObjekt(listen[i])) continue;
        zeitEintrag = zeitpunktAusEintrag(listen[i]);
        if (zeitEintrag === null) continue;
        if (neuster === null || zeitEintrag > neuster) neuster = zeitEintrag;
      }
      if (neuster !== null && (zeit - neuster) > 2 * 24 * STUNDENDE) {
        hinweisHinzufuegen(out, 'mittel', '', 'Seit ' + stundenDauer(zeit - neuster)
          + ' Std. ist kein Check-in gespeichert. Ohne Meldung bleibt die Uhr ungenau.');
      }
      var offene = offeneEpisoden(zust.episoden ? zust : { episoden: [] }, zeit);
      var ampel;
      var protokoll;
      var j;
      for (i = 0; i < offene.length; i++) {
        ampel = ampelFuerEpisode(offene[i], zeit, { einstellungen: einstellungenAus(zust), eintraege: listen });
        if (ampel.beendet === true) continue;
        if (ampel.dauerMs < SCHWELLE_24 && ampel.dauerMs >= 18 * STUNDENDE) {
          hinweisHinzufuegen(out, 'mittel', ampel.episodeId, ampel.symptomName
            + ' läuft seit ' + ampel.dauerStd + ' Std. Bald wird die 24-Stunden-Marke erreicht.'
            + ' Kreuzen Sie an, was heute dazu passt: Wärme, Infekt, Schlaf, Stress.');
        }
        if (ampel.dauerMs < SCHWELLE_24 && protokollFuer(letzterEintrag(listen), ampel.symptomId) === null) {
          hinweisHinzufuegen(out, 'niedrig', ampel.episodeId, ampel.symptomName
            + ' ist als laufend gemeldet, aber im letzten Check-in fehlt das Symptom.'
            + ' Bitte beim nächsten Mal bestätigen oder als vorbei melden.');
        }
        if (ampel.luecke && ampel.luecke.lueckenhaft === true) {
          hinweisHinzufuegen(out, 'mittel', ampel.episodeId, ampel.luecke.text);
        }
      }
      var warmeTage = 0;
      var bewertung;
      for (i = 0; i < listen.length; i++) {
        if (!istObjekt(listen[i])) continue;
        zeitEintrag = zeitpunktAusEintrag(listen[i]);
        if (zeitEintrag === null || zeit - zeitEintrag > 3 * 24 * STUNDENDE) continue;
        bewertung = ausloeserBewerten(listen[i]);
        if (bewertung.hitze && bewertung.hitze.aktiv === true) warmeTage++;
      }
      if (warmeTage >= 2) {
        hinweisHinzufuegen(out, 'niedrig', '', 'An ' + warmeTage
          + ' der letzten Tage war Wärme ein Thema. Eine vorübergehende Verschlechterung nach Wärme'
          + ' kann der Uhthoff-Effekt sein.');
      }
      if (out.hinweise.length === 0) {
        hinweisHinzufuegen(out, 'keine', '', 'Im Moment gibt es keinen frühen Hinweis.');
      }
      for (i = 0; i < out.hinweise.length; i++) {
        out.texte.push(out.hinweise[i].text);
      }
      out.text = out.texte.join(' ');
      out.ok = true;
      return out;
    } catch (e) {
      out.ok = false;
      hinweisHinzufuegen(out, 'mittel', '', 'Der frühe Hinweis konnte nicht fertig gerechnet werden.');
      out.text = out.hinweise.length > 0 ? out.hinweise[0].text : '';
      return out;
    }
  }

  function hinweisHinzufuegen(out, ebene, episodeId, text) {
    var stufe = 0;
    if (ebene === 'niedrig') stufe = 1;
    if (ebene === 'mittel') stufe = 2;
    if (ebene === 'hoch') stufe = 3;
    out.hinweise.push({ ebene: ebene, stufe: stufe, episodeId: textVon(episodeId), text: textVon(text) });
    if (stufe > out.hoechsteEbene) out.hoechsteEbene = stufe;
  }

  function letzterEintrag(liste) {
    var out = null;
    var best = null;
    var i;
    var zeit;
    if (!istListe(liste)) return null;
    for (i = 0; i < liste.length; i++) {
      if (!istObjekt(liste[i])) continue;
      zeit = zeitpunktAusEintrag(liste[i]);
      if (zeit === null) continue;
      if (best === null || zeit > best) {
        best = zeit;
        out = liste[i];
      }
    }
    return out;
  }

  /* ---------------- Selbsttest ohne Node-Module ---------------- */

  function _selbsttest() {
    var ergebnis = [];
    function pruef(name, ok) {
      ergebnis.push({ name: textVon(name), ok: ok === true });
    }
    function teilnahme(name, bedingung) {
      pruef(name, bedingung);
    }
    var basis = 1766978040000;
    var std = STUNDENDE;

    function eintragUm(ts, ausloeser, extra) {
      var e = {
        id: 'e' + ts, datum: '', uhrzeit: '', timestamp: ts,
        koerperErschoepfung: 5, geistigeErschoepfung: 5,
        schlafDauerStunde: 8, stressPegel: 3,
        fieber: false, temperaturCelsius: null,
        ausloeser: istListe(ausloeser) ? ausloeser : [],
        symptome: [], badDayModus: false, geaendertTs: ts
      };
      if (istObjekt(extra)) {
        var felder = ['fieber', 'temperaturCelsius', 'schlafDauerStunde', 'stressPegel', 'symptome'];
        var i;
        for (i = 0; i < felder.length; i++) {
          if (extra[felder[i]] !== void 0) e[felder[i]] = extra[felder[i]];
        }
      }
      return e;
    }

    function uhr(status, startTs, bestaetigungTs) {
      var e = neueEpisode('gehenGleichgewicht', 'Gehen/Gleichgewicht', startTs, status);
      e.letzteBestaetigungTs = bestaetigungTs;
      return e;
    }

    try {
      /* 1: frische Uhr unter 24 Stunden -> beobachten */
      var uhr1 = uhr('neu', basis, basis + 2 * std);
      var ampel1 = ampelFuerEpisode(uhr1, basis + 2 * std, { einstellungen: {}, eintraege: [] });
      pruef('Unter 24 Std. -> beobachten', ampel1.ok === true && ampel1.farbe === 'beobachten');

      /* 2: 30 Std. mit Fieber -> gelb */
      var uhr2 = uhr('neu', basis, basis + 30 * std);
      var hitzeFrei = eintragUm(basis + 30 * std, [], { fieber: true });
      var ampel2 = ampelFuerEpisode(uhr2, basis + 30 * std, { einstellungen: {}, eintraege: [hitzeFrei] });
      pruef('30 Std. mit Fieber -> gelb', ampel2.farbe === 'gelb' && ampel2.code === 'pseudoschub');

      /* 3: 30 Std. ohne Trigger, Status neu -> rot */
      var uhr3 = uhr('neu', basis, basis + 29 * std);
      var still = eintragUm(basis + 29 * std, []);
      var ampel3 = ampelFuerEpisode(uhr3, basis + 30 * std, { einstellungen: {}, eintraege: [still] });
      pruef('30 Std. ohne Trigger und neu -> rot', ampel3.farbe === 'rot');

      /* 4: 30 Std. ohne Trigger, aber bekannt aufgeflammt -> orange */
      var uhr4 = uhr('bekanntAufgeflammt', basis, basis + 29 * std);
      var ampel4 = ampelFuerEpisode(uhr4, basis + 30 * std, { einstellungen: {}, eintraege: [still] });
      pruef('30 Std. ohne Trigger, bekannt aufgeflammt -> orange', ampel4.farbe === 'orange');

      /* 5: Luecke ueber 36 Std. -> orange */
      var uhr5 = uhr('neu', basis, basis);
      var ampel5 = ampelFuerEpisode(uhr5, basis + 40 * std, { einstellungen: {}, eintraege: [] });
      pruef('Luecke ueber 36 Std. -> orange', ampel5.farbe === 'orange' && ampel5.luecke && ampel5.luecke.lueckenhaft === true);

      /* 6: Beenden durch den Nutzer */
      var uhr6 = uhr('neu', basis, basis + 26 * std);
      var beendet6 = beendeEpisode(uhr6, 'nutzer', basis + 26 * std);
      var ampel6 = ampelFuerEpisode(uhr6, basis + 30 * std, { einstellungen: {}, eintraege: [] });
      pruef('Beenden mit nutzer', beendet6.ok === true && uhr6.endGrund === 'nutzer'
        && uhr6.endeTs === basis + 26 * std && ampel6.farbe === 'beendet');

      /* 7: automatisches Beenden ohne weitere Meldung */
      var uhr7 = uhr('neu', basis, basis);
      var zustand7 = { episoden: [uhr7] };
      var liste7 = offeneEpisoden(zustand7, basis + 15 * 24 * std);
      pruef('Beenden mit automatisch', liste7.length === 0 && uhr7.endGrund === 'automatisch'
        && uhr7.endeTs === basis + 15 * 24 * std);

      /* 8: Trigger-Erkennung */
      var t1 = ausloeserBewerten(eintragUm(basis, ['hitze']));
      var t2 = ausloeserBewerten(eintragUm(basis, [], { fieber: true }));
      var t3 = ausloeserBewerten(eintragUm(basis, [], { schlafDauerStunde: 5 }));
      var t4 = ausloeserBewerten(eintragUm(basis, [], { stressPegel: 7 }));
      var t5 = ausloeserBewerten(eintragUm(basis, [], { schlafDauerStunde: 8, stressPegel: 6 }));
      pruef('Trigger Hitze', t1.ok === true && t1.hitze.aktiv === true && t1.infekt.aktiv === false);
      pruef('Trigger Infekt', t2.infekt.aktiv === true);
      pruef('Trigger Schlaf unter 6 Std.', t3.schlechterSchlaf.aktiv === true);
      pruef('Trigger Stress ab 7', t4.stress.aktiv === true);
      pruef('Kein Trigger bei 8 Std. Schlaf und Pegel 6',
        t5.aktiv === false && t5.schlechterSchlaf.aktiv === false && t5.stress.aktiv === false);

      /* 9: verbotene Wörter in allen Ampeltexten */
      var verbotene = ['Diagnose', 'diagnostiziert', 'Beweis', 'bewiesen', 'gesichert'];
      var texte = [];
      var proben = [ampel1, ampel2, ampel3, ampel4, ampel5, ampel6];
      var i;
      var j;
      var k;
      for (i = 0; i < proben.length; i++) {
        if (istListe(proben[i].texte)) {
          for (j = 0; j < proben[i].texte.length; j++) texte.push(textVon(proben[i].texte[j]));
        }
        texte.push(tekstFuerAmpel(proben[i]));
      }
      for (i = 0; i < AMPEL_FARBEN.length; i++) {
        texte.push(tekstFuerAmpel(AMPEL_FARBEN[i]));
      }
      var sauber = texte.length > 0;
      for (i = 0; i < texte.length; i++) {
        for (j = 0; j < verbotene.length; j++) {
          if (texte[i].indexOf(verbotene[j]) >= 0) sauber = false;
        }
      }
      pruef('Kein diagnostisches Wort in den Ampeltexten', sauber === true);

      /* 10: zu jeder Farbe existiert ein Text */
      var fehlterText = false;
      for (i = 0; i < AMPEL_FARBEN.length; i++) {
        if (textVon(tekstFuerAmpel(AMPEL_FARBEN[i])).length === 0) fehlterText = true;
        if (textVon(AMPEL_TEXTE[AMPEL_FARBEN[i]]).length === 0) fehlterText = true;
        if (textVon(AMPEL_KURZ[AMPEL_FARBEN[i]]).length === 0) fehlterText = true;
      }
      pruef('Zu jeder Farbe existiert ein Text', fehlterText === false);

      /* 11: startEpisode legt an und erneuert nur die Bestaetigung */
      var episoden11 = [];
      var start11 = startEpisode(eintragUm(basis, [], {
        symptome: [{ symptomId: 'paraesthoesen', intensitaet: 6, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: true, endeAngegeben: false }]
      }), { symptomId: 'paraesthoesen', intensitaet: 6, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: true, endeAngegeben: false }, episoden11);
      var zweiter = eintragUm(basis + 26 * std, [], {
        symptome: [{ symptomId: 'paraesthoesen', intensitaet: 7, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: true, endeAngegeben: false }]
      });
      var update11 = startEpisode(zweiter, zweiter.symptome[0], episoden11);
      pruef('startEpisode legt neue Uhr an',
        start11.ok === true && start11.angelegt === true && episoden11.length === 1
        && episoden11[0].startTs === basis && textVon(episoden11[0].id) !== '');
      pruef('Erneute Nennung erneuert nur die Bestätigung',
        update11.ok === true && update11.angelegt === false && update11.aktualisiert === true
        && episoden11.length === 1 && episoden11[0].startTs === basis
        && episoden11[0].letzteBestaetigungTs === basis + 26 * std);

      /* 12: Vorbei-Meldung im Check-in beendet die Uhr */
      var dritter = eintragUm(basis + 30 * std, [], {
        symptome: [{ symptomId: 'paraesthoesen', intensitaet: 2, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: false, endeAngegeben: true }]
      });
      var update12 = startEpisode(dritter, dritter.symptome[0], episoden11);
      pruef('Vorbei-Meldung beendet die Uhr',
        update12.ok === true && update12.beendet === true
        && episoden11[0].endeTs === basis + 30 * std && episoden11[0].endGrund === 'nutzer');

      /* 13: kaputte Eingaben werfen keine Ausnahme */
      var kaputt13 = ampelFuerEpisode(null, basis, null);
      var kaputt14 = ampelFuerEpisode(undefined, undefined, undefined);
      var kaputt15 = ausloeserBewerten(null);
      var kaputt16 = zusammenfassungFuerTag(null);
      var kaputt17 = offeneEpisoden(null, null);
      var kaputt18 = pseudoschubVermutung(null, null);
      var kaputt19 = verdaechtigeAusloeser(null, 30);
      var kaputt20 = frueherHinweis(null);
      var kaputt21 = beendeEpisode('unbekannt', 'nutzer', basis);
      pruef('Kaputte Eingaben bleiben ungefährlich',
        kaputt13.farbe === 'keine' && kaputt14.farbe === 'keine' && kaputt15.ok === false
        && kaputt16.ok === false && istListe(kaputt17) && kaputt18.ok === true
        && kaputt18.anzahl === 0 && kaputt19.ok === true && kaputt19.checkInTage === 0
        && kaputt20.ok === true && kaputt21.ok === false);

      /* 14: Trigger-Beobachtung ueber einen Zeitraum */
      var zustand14 = {
        eintraege: [
          eintragUm(basis, ['hitze'], { symptome: [{ symptomId: 'gehenGleichgewicht', intensitaet: 7, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: true, endeAngegeben: false }] }),
          eintragUm(basis + 24 * std, ['hitze'], {}),
          eintragUm(basis + 48 * std, ['infekt'], {})
        ],
        episoden: []
      };
      var beobachtung14 = verdaechtigeAusloeser(zustand14, 7);
      var hitze14 = null;
      for (i = 0; i < beobachtung14.ausloeser.length; i++) {
        if (beobachtung14.ausloeser[i].code === 'hitze') hitze14 = beobachtung14.ausloeser[i];
      }
      pruef('Auslöser-Beobachtung zählt Tage',
        beobachtung14.ok === true && beobachtung14.checkInTage === 3
        && hitze14 !== null && hitze14.anzahl === 2 && hitze14.symptomTage === 1);

      /* 15: Tageszusammenfassung und frueher Hinweis liefern Text */
      var tag15 = zusammenfassungFuerTag(eintragUm(basis, ['hitze'], {
        symptome: [{ symptomId: 'gehenGleichgewicht', intensitaet: 7, regionen: [], status: 'neu', einschraenkungen: [], haltAngegeben: true, endeAngegeben: false }]
      }));
      var hinweis15 = frueherHinweis({ eintraege: [eintragUm(basis, ['hitze'])], episoden: [uhr('neu', basis, basis)] });
      pruef('Tageszusammenfassung mit Text',
        tag15.ok === true && textVon(tag15.text).length > 0 && tag15.ausloeser.hitze.aktiv === true);
      pruef('Früher Hinweis mit Text',
        hinweis15.ok === true && istListe(hinweis15.hinweise) && textVon(hinweis15.text).length > 0);

      /* 16: hoechste Stufe fuer den Startbildschirm */
      pruef('Rot ist die höchste Stufe vor Orange und Gelb',
        stufenFuerFarbe('rot') > stufenFuerFarbe('orange')
        && stufenFuerFarbe('orange') > stufenFuerFarbe('gelb')
        && stufenFuerFarbe('gelb') > stufenFuerFarbe('beobachten'));

      /* 17: PLAN 5.1 - deutlicher Intensitaetssprung startet eine Uhr */
      var sprungUhren = [];
      var sprung17 = startEpisode(
        { id: 'sprung1', timestamp: basis },
        { symptomId: 'gehenGleichgewicht', intensitaet: 6, status: 'bekanntAufgeflammt', regionen: [], einschraenkungen: [], haltAngegeben: true, endeAngegeben: false },
        sprungUhren, [],
        { symptomId: 'gehenGleichgewicht', intensitaet: 3, status: 'bekanntAufgeflammt' }
      );
      var ruhigeUhren = [];
      var ruhige17 = startEpisode(
        { id: 'ruhig1', timestamp: basis },
        { symptomId: 'gehenGleichgewicht', intensitaet: 4, status: 'bekanntAufgeflammt', regionen: [], einschraenkungen: [], haltAngegeben: true, endeAngegeben: false },
        ruhigeUhren, [],
        { symptomId: 'gehenGleichgewicht', intensitaet: 3, status: 'bekanntAufgeflammt' }
      );
      pruef('Intensitätssprung um 2 Punkte startet Uhr',
        sprung17.ok === true && sprung17.angelegt === true);
      pruef('Ohne Sprung entsteht keine neue Uhr',
        ruhige17.ok === true && ruhige17.angelegt === false && ruhigeUhren.length === 0);

      teilnahme('Selbsttest vollständig', ergebnis.length >= 20);
    } catch (e) {
      ergebnis.push({ name: 'Selbsttest ohne Ausnahme', ok: false });
    }
    return ergebnis;
  }

  /* ---------------- Oeffentliche Schnittstelle ---------------- */

  var Prueflogik = {
    version: PRUEF_VERSION,
    hinweisText: HINWEIS_TEXT,
    farben: AMPEL_FARBEN,
    ausloeserCodes: AUSLOESER_CODES,

    startEpisode: startEpisode,
    beendeEpisode: beendeEpisode,
    offeneEpisoden: offeneEpisoden,
    ampelFuerEpisode: ampelFuerEpisode,
    tekstFuerAmpel: tekstFuerAmpel,
    ausloeserBewerten: ausloeserBewerten,
    pseudoschubVermutung: pseudoschubVermutung,
    zusammenfassungFuerTag: zusammenfassungFuerTag,
    verdaechtigeAusloeser: verdaechtigeAusloeser,
    frueherHinweis: frueherHinweis,
    stufenFuerFarbe: stufenFuerFarbe,

    _selbsttest: _selbsttest
  };

  if (typeof window !== 'undefined' && window) {
    window.Prueflogik = Prueflogik;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Prueflogik;
  }

/*---ENDE---*/
}());
