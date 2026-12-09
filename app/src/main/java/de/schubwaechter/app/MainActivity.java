// MainActivity.java
// Shell of the offline diary web app "SchubWaechter" as a plain Android
// activity (android.app.Activity, no AndroidX, no AppCompat, no Material).
// The UI is a WebView loading file:///android_asset/index.html. A Java
// object is exposed to JavaScript under the name "androidBruecke" with the
// @JavascriptInterface methods umgebung, spracheStarten, spracheBeenden,
// fingerabdruckPruefen, dateiSpeichern, teilen, erinnerungSetzen,
// audioStarten and audioStoppen. Callbacks into JavaScript always run on
// the UI thread via evaluateJavascript with JSONObject.quote escaping.
// Every entry point is wrapped in try/catch and must never crash.
package de.schubwaechter.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.StrictMode;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

public class MainActivity extends Activity {

    private static final String TAG = "SchubWaechter";
    /* true = Bauart-Pruefungen laufen nach dem Laden von selbst im Log mit. */
    private static final boolean TESTMODUS = false;
    private static final int ANFRAGE_CODE = 42;
    private static final String AKTION_ERINNERUNG = "de.schubwaechter.app.ERINNERUNG";

    private WebView webView;
    private SpeechRecognizer sprecher;
    private boolean sprecherLaeuft = false;
    private MediaRecorder audioRecorder;
    private File audioCacheDatei;
    private long audioStartZeit = 0L;
    private ErinnerungEmpfaenger empfaenger;
    /* Wird an, wenn die App mit --es brueckentest 1 oder --es uitest <datei.js> gestartet wird. */
    private boolean brueckenTestAn = false;
    private String testAssetName = "qa-bruecke.js";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            StrictMode.setVmPolicy(new StrictMode.VmPolicy.Builder().build());
            webView = new WebView(this);
            WebSettings einstellungen = webView.getSettings();
            einstellungen.setJavaScriptEnabled(true);
            einstellungen.setDomStorageEnabled(true);
            einstellungen.setAllowFileAccess(true);
            einstellungen.setDatabaseEnabled(true);
            einstellungen.setAllowContentAccess(true);
            /* Handy-Hersteller (z. B. Honor) erhoehen die System-Schrift;
               ohne diesen Wert skaliert die WebView zusaetzlich und die App
               wird zu gross und scrollt seitlich. */
            einstellungen.setTextZoom(100);
            einstellungen.setUseWideViewPort(true);
            einstellungen.setLoadWithOverviewMode(true);
            einstellungen.setSupportZoom(false);
            einstellungen.setBuiltInZoomControls(false);
            webView.setWebViewClient(new LadeBericht());
            webView.setWebChromeClient(new DialogBericht());
            webView.addJavascriptInterface(new Bruecke(), "androidBruecke");
            setContentView(webView);
            berechtigungenAnfordern();
            brueckenTestAn = false;
            if (getIntent() != null) {
                String wunsch = getIntent().getStringExtra("uitest");
                if (wunsch != null && wunsch.trim().length() > 0) {
                    testAssetName = wunsch.trim();
                    brueckenTestAn = true;
                } else if (getIntent().hasExtra("brueckentest")) {
                    testAssetName = "qa-bruecke.js";
                    brueckenTestAn = true;
                }
            }
            webView.loadUrl("file:///android_asset/index.html");
        } catch (Exception fehler) {
            Log.e(TAG, "onCreate: Aufbau der WebView fehlgeschlagen", fehler);
        }
    }

    /* Laeuft nur bei Start mit --es brueckentest 1 oder --es uitest <datei.js>. */
    private void brueckenTestStarten() {
        final String text = leseKleinenAssetText(testAssetName);
        if (text.length() == 0) {
            Log.e(TAG, "Testlauf: " + testAssetName + " nicht gefunden");
            return;
        }
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                try {
                    webView.evaluateJavascript(text, new android.webkit.ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String wert) {
                            Log.i(TAG, "BRUECKENTEST " + wert);
                        }
                    });
                } catch (Exception fehler) {
                    Log.e(TAG, "Brueckentest fehlgeschlagen", fehler);
                }
            }
        }, 3000L);
    }

    private String leseKleinenAssetText(String pfad) {
        try {
            java.io.InputStream quelle = getAssets().open(pfad);
            java.io.ByteArrayOutputStream sammlung = new java.io.ByteArrayOutputStream();
            byte[] puffer = new byte[4096];
            int anzahl;
            while ((anzahl = quelle.read(puffer)) > 0) {
                sammlung.write(puffer, 0, anzahl);
            }
            quelle.close();
            return new String(sammlung.toByteArray(), "UTF-8");
        } catch (Exception fehler) {
            Log.e(TAG, "Asset " + pfad + " konnte nicht gelesen werden", fehler);
            return "";
        }
    }

    private class LadeBericht extends WebViewClient {
        @Override
        public void onReceivedError(WebView view, WebResourceRequest anfrage,
                                    WebResourceError fehler) {
            try {
                String url = "";
                if (anfrage != null && anfrage.getUrl() != null) {
                    url = anfrage.getUrl().toString();
                }
                String meldung = "";
                if (fehler != null) {
                    meldung = String.valueOf(fehler.getDescription());
                }
                Log.e(TAG, "Ladefehler in " + url + ": " + meldung);
            } catch (Exception sekundar) {
                Log.e(TAG, "onReceivedError: Meldung fehlgeschlagen", sekundar);
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!TESTMODUS) {
                Log.i(TAG, "Seite geladen: " + url);
                if (brueckenTestAn) {
                    brueckenTestStarten();
                }
                return;
            }
            try {
                view.evaluateJavascript(
                        "(function(){try{var s=[];var alle=document.querySelectorAll('section');for(var i=0;i<alle.length;i++){var el=alle[i];"
                                + "if(el.offsetWidth>0&&el.offsetHeight>0){s.push(el.id)}};"
                                + "var ls=[];for(var k=0;k<localStorage.length;k++){ls.push(localStorage.key(k))};"
                                + "return 'T='+(document.title||'-')+' APP='+(typeof App)+' VERSION='+(window.App&&App.version?App.version:'-')"
                                + "+'+SICHTBAR='+(s.join(',')||'keine')+'+LS='+(ls.join(',')||'leer')"
                                + "+'+TEXT='+(document.body?document.body.innerText.replace(/\\s+/g,' ').substring(0,160):'-')"
                                + "+'+FEHLER='+(window.__jsFehler||'keins')}catch(e){return 'FANG '+e}})()",
                        new android.webkit.ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String wert) {
                                Log.i(TAG, "SEITE " + url + " -> " + wert);
                            }
                        });
            } catch (Exception fehl) {
                Log.e(TAG, "onPageFinished: Frage an die Seite fehlgeschlagen", fehl);
            }
            webView.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        webView.evaluateJavascript(
                                "(function(){try{var out='';"
                                        + "function test(obj){if(!obj||typeof obj._selbsttest!=='function'){return 'keinTest'}var a=obj._selbsttest();var f=0;for(var i=0;i<a.length;i++){if(!a[i].ok){f++;}}return a.length+'/'+f;}"
                                        + "out+='KERN='+test(window.Kern)+' PRUEFLOGIK='+test(window.Prueflogik);"
                                        + "var knoepfe=document.querySelectorAll('#navigation button');var spuren=[];"
                                        + "for(var j=0;j<knoepfe.length;j++){knoepfe[j].click();var abschnitte=document.querySelectorAll('section');for(var k=0;k<abschnitte.length;k++){if(abschnitte[k].offsetWidth>0&&abschnitte[k].offsetHeight>0){spuren.push(abschnitte[k].id);}}}"
                                        + "out+=' NAVI='+spuren.join('>');out+=' KNOEPFE='+document.querySelectorAll('button').length;"
                                        + "var r=document.querySelector('#navigation').getBoundingClientRect();var b=knoepfe[1].getBoundingClientRect();"
                                        + "out+=' NAVRECHT='+Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width)+','+Math.round(r.height)+' KN2='+Math.round(b.left+b.width/2)+','+Math.round(b.top+b.height/2);"
                                        + "var z=(window.Kern&&Kern.zustand)?Kern.zustand():null;out+=' EINTRAGE='+(z&&z.eintraege?Object.keys(z.eintraege).length:'?')+' NOTIZEN='+(z&&z.notizen?z.notizen.length:'?')+' MEDIS='+(z&&z.medikamente?z.medikamente.length:'?');"
                                        + "out+=' FEHLER='+(window.__jsFehler||'keins');return out;}catch(e){return 'FANG '+e;}})()",
                                new android.webkit.ValueCallback<String>() {
                                    @Override
                                    public void onReceiveValue(String wert) {
                                        Log.i(TAG, "KONSOLE " + wert);
                                    }
                                });
                        webView.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    webView.evaluateJavascript(
                                            "(function(){try{var out='NACH_TAP=';var abschnitte=document.querySelectorAll('section');"
                                                    + "for(var k=0;k<abschnitte.length;k++){if(abschnitte[k].offsetWidth>0&&abschnitte[k].offsetHeight>0){out+=abschnitte[k].id;}}"
                                                    + "out+=' LS='+(localStorage.length===0?'leer':localStorage.length+' Schluessel');"
                                                    + "out+=' TEXT='+(document.body?document.body.innerText.replace(/\\s+/g,' ').substring(0,140):'-');"
                                                    + "out+=' FEHLER='+(window.__jsFehler||'keins');return out;}catch(e){return 'FANG '+e;}})()",
                                            new android.webkit.ValueCallback<String>() {
                                                @Override
                                                public void onReceiveValue(String wert) {
                                                    Log.i(TAG, "TASTEN " + wert);
                                                }
                                            });
                                    webView.postDelayed(new Runnable() {
                                        @Override
                                        public void run() {
                                            try {
                                                webView.evaluateJavascript(
                                                        "(function(){try{var out='SPICHERN=';var knoepfe=document.querySelectorAll('button');var getroffen='keinen';var q=null;"
                                                                + "for(var i=0;i<knoepfe.length;i++){var t=(knoepfe[i].textContent||'').trim();if((t.indexOf('Fertig')>=0||t.indexOf('Speichern')>=0)&&knoepfe[i].offsetHeight>0){getroffen=t;q=knoepfe[i].getBoundingClientRect();knoepfe[i].click();break;}}"
                                                                + "return out+getroffen+' POS='+(q?(Math.round((q.left+q.width/2)*1.8735)+'|'+Math.round((q.top+q.height/2)*1.8735)):'-')+' FEHLER='+(window.__jsFehler||'keins');}catch(e){return 'FANG '+e;}})()",
                                                        new android.webkit.ValueCallback<String>() {
                                                            @Override
                                                            public void onReceiveValue(String wert) {
                                                                Log.i(TAG, "SPEICHER " + wert);
                                                            }
                                                        });
                                                webView.postDelayed(new Runnable() {
                                                    @Override
                                                    public void run() {
                                                        try {
                                                            webView.evaluateJavascript(
                                                                    "(function(){try{var out='DATEN=';var n=0;for(var k=0;k<localStorage.length;k++){var t=localStorage.getItem(localStorage.key(k))||'';n+=t.length;}"
                                                                            + "out+='Schluessel='+localStorage.length+' Zeic=len:'+n+' Speichervoll='+(window.Kern&&Kern.speicherVoll?Kern.speicherVoll():'?');"
                                                                            + "out+=' Eintraege='+(window.Kern&&Kern.zustand&&Kern.zustand()?Object.keys(Kern.zustand().eintraege||{}).length:'?');"
                                                                             + "try{if(window.Kern&&Kern.sparenJetzt){Kern.sparenJetzt();out+=' SPAREN=ja';}}catch(f1){out+=' SPAREN='+f1;}"
                                                                             + "try{localStorage.setItem('sw-test','1');out+=' SETZEN='+(localStorage.getItem('sw-test')==='1'?'ok':'fehtt');localStorage.removeItem('sw-test');}catch(f2){out+=' SETZEN='+f2;}"                                                                            + "return out+' FEHLER='+(window.__jsFehler||'keins');}catch(e){return 'FANG '+e;}})()",
                                                                    new android.webkit.ValueCallback<String>() {
                                                                        @Override
                                                                        public void onReceiveValue(String wert) {
                                                                            Log.i(TAG, "DAUER " + wert);
                                                                        }
                                                                    });
                                                        } catch (Exception vierter) {
                                                            Log.e(TAG, "Speicher-Pruefung fehlgeschlagen", vierter);
                                                        }
                                                    }
                                                }, 3000L);
                                            } catch (Exception dritter) {
                                                Log.e(TAG, "Klick-Pruefung fehlgeschlagen", dritter);
                                            }
                                        }
                                    }, 3000L);
                                } catch (Exception dritter) {
                                    Log.e(TAG, "Tastatur-Pruefung fehlgeschlagen", dritter);
                                }
                            }
                        }, 6000L);
                    } catch (Exception zweiter) {
                        Log.e(TAG, "Verzoegerte Pruefung fehlgeschlagen", zweiter);
                    }
                }
            }, 2500L);
        }

    }

    private class DialogBericht extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(android.webkit.ConsoleMessage nachricht) {
            try {
                Log.i(TAG, "JS " + nachricht.messageLevel() + ": " + nachricht.message()
                        + " (" + nachricht.sourceId() + ":" + nachricht.lineNumber() + ")");
            } catch (Exception fehler) {
                Log.e(TAG, "onConsoleMessage fehlgeschlagen", fehler);
            }
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String nachricht,
                                 final JsResult ergebnis) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("MS-Notizhilfe")
                        .setMessage(nachricht)
                        .setPositiveButton("OK", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                ergebnis.confirm();
                            }
                        })
                        .show();
                return true;
            } catch (Exception fehler) {
                Log.e(TAG, "onJsAlert: Dialog fehlgeschlagen", fehler);
                return false;
            }
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String nachricht,
                                   final JsResult ergebnis) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("MS-Notizhilfe")
                        .setMessage(nachricht)
                        .setPositiveButton("OK", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                ergebnis.confirm();
                            }
                        })
                        .setNegativeButton("Abbrechen", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                ergebnis.cancel();
                            }
                        })
                        .show();
                return true;
            } catch (Exception fehler) {
                Log.e(TAG, "onJsConfirm: Dialog fehlgeschlagen", fehler);
                return false;
            }
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String frage,
                                  String vorlage, final JsPromptResult ergebnis) {
            try {
                final EditText eingabe = new EditText(MainActivity.this);
                eingabe.setText(vorlage == null ? "" : vorlage);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("MS-Notizhilfe")
                        .setMessage(frage)
                        .setView(eingabe)
                        .setPositiveButton("OK", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                ergebnis.confirm(eingabe.getText().toString());
                            }
                        })
                        .setNegativeButton("Abbrechen", new DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(DialogInterface dialog, int which) {
                                ergebnis.cancel();
                            }
                        })
                        .show();
                return true;
            } catch (Exception fehler) {
                Log.e(TAG, "onJsPrompt: Dialog fehlgeschlagen", fehler);
                return false;
            }
        }
    }

    private boolean hatBerechtigung(String erlaubnis) {
        try {
            return checkSelfPermission(erlaubnis) == PackageManager.PERMISSION_GRANTED;
        } catch (Exception fehler) {
            Log.e(TAG, "hatBerechtigung: Pruefung fehlgeschlagen", fehler);
            return true;
        }
    }

    private void berechtigungenAnfordern() {
        try {
            List<String> offen = new ArrayList<String>();
            if (!hatBerechtigung(Manifest.permission.RECORD_AUDIO)) {
                offen.add(Manifest.permission.RECORD_AUDIO);
            }
            if (Build.VERSION.SDK_INT >= 33) {
                if (!hatBerechtigung(Manifest.permission.POST_NOTIFICATIONS)) {
                    offen.add(Manifest.permission.POST_NOTIFICATIONS);
                }
            }
            if (!offen.isEmpty()) {
                requestPermissions(offen.toArray(new String[0]), ANFRAGE_CODE);
            }
        } catch (Exception fehler) {
            Log.e(TAG, "berechtigungenAnfordern fehlgeschlagen", fehler);
        }
    }

    @Override
    public void onRequestPermissionsResult(int anfrageCode, String[] erlaubnisse,
                                           int[] ergebnisse) {
        try {
            super.onRequestPermissionsResult(anfrageCode, erlaubnisse, ergebnisse);
            if (anfrageCode == ANFRAGE_CODE) {
                Log.e(TAG, "Berechtigungsantwort erhalten, Anzahl: "
                        + (erlaubnisse == null ? 0 : erlaubnisse.length));
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onRequestPermissionsResult fehlgeschlagen", fehler);
        }
    }

    private void jsAusfuehren(final String javascript) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    if (webView != null) {
                        webView.evaluateJavascript(javascript, null);
                    }
                } catch (Exception fehler) {
                    Log.e(TAG, "evaluateJavascript fehlgeschlagen: " + javascript, fehler);
                }
            }
        });
    }

    private void jsAufruf(String methode, Object... argumente) {
        try {
            StringBuilder code = new StringBuilder("window.brueckeEmpfang&&window.brueckeEmpfang.");
            code.append(methode);
            code.append("&&window.brueckeEmpfang.");
            code.append(methode);
            code.append("(");
            for (int i = 0; i < argumente.length; i++) {
                if (i > 0) {
                    code.append(",");
                }
                Object wert = argumente[i];
                if (wert instanceof String) {
                    code.append(JSONObject.quote((String) wert));
                } else if (wert == null) {
                    code.append("\"\"");
                } else {
                    code.append(String.valueOf(wert));
                }
            }
            code.append(")");
            jsAusfuehren(code.toString());
        } catch (Exception fehler) {
            Log.e(TAG, "jsAufruf fehlgeschlagen: " + methode, fehler);
        }
    }

    @Override
    public void onBackPressed() {
        try {
            if (webView != null) {
                webView.evaluateJavascript("window.history.length",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String wert) {
                                try {
                                    int anzahl = 1;
                                    if (wert != null && wert.matches("-?[0-9]+")) {
                                        anzahl = Integer.parseInt(wert);
                                    }
                                    if (anzahl > 1) {
                                        webView.goBack();
                                    } else {
                                        finish();
                                    }
                                } catch (Exception fehler) {
                                    Log.e(TAG, "onBackPressed: Auswertung fehlgeschlagen",
                                            fehler);
                                    finish();
                                }
                            }
                        });
                return;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onBackPressed fehlgeschlagen", fehler);
        }
        super.onBackPressed();
    }

    @Override
    protected void onPause() {
        try {
            if (webView != null) {
                // Give the page a chance to flush localStorage right away.
                // pauseTimers must never run before this call.
                webView.evaluateJavascript(
                        "window.App && window.App.nachAenderung ? "
                                + "window.App.nachAenderung('ende') : ''", null);
                webView.pauseTimers();
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onPause: JS-Abschluss fehlgeschlagen", fehler);
        }
        try {
            sprecherBeendenIntern();
        } catch (Exception fehler) {
            Log.e(TAG, "onPause: Sprecherbeenden fehlgeschlagen", fehler);
        }
        try {
            if (empfaenger != null) {
                unregisterReceiver(empfaenger);
                empfaenger = null;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onPause: Empfaenger-Abmeldung fehlgeschlagen", fehler);
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (webView != null) {
                webView.resumeTimers();
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onResume: resumeTimers fehlgeschlagen", fehler);
        }
        try {
            empfaenger = new ErinnerungEmpfaenger();
            IntentFilter filter = new IntentFilter(AKTION_ERINNERUNG);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(empfaenger, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(empfaenger, filter);
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onResume: Empfaenger-Anmeldung fehlgeschlagen", fehler);
            empfaenger = null;
        }
    }

    @Override
    protected void onDestroy() {
        try {
            if (audioRecorder != null) {
                try {
                    audioRecorder.stop();
                } catch (Exception egal) {
                    Log.e(TAG, "onDestroy: Recorder-Stopp ignoriert", egal);
                }
                try {
                    audioRecorder.release();
                } catch (Exception egal) {
                    Log.e(TAG, "onDestroy: Recorder-Release ignoriert", egal);
                }
                audioRecorder = null;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onDestroy: Recorder fehlgeschlagen", fehler);
        }
        try {
            if (sprecher != null) {
                sprecher.destroy();
                sprecher = null;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onDestroy: Sprecher fehlgeschlagen", fehler);
        }
        try {
            if (webView != null) {
                webView.destroy();
                webView = null;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "onDestroy: WebView fehlgeschlagen", fehler);
        }
        super.onDestroy();
    }

    private boolean sprecherStarten() {
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                Log.e(TAG, "spracheStarten: keine Spracherkennung verfuegbar");
                jsAufruf("sprachErgebnis", "");
                return false;
            }
            if (!hatBerechtigung(Manifest.permission.RECORD_AUDIO)) {
                berechtigungenAnfordern();
                jsAufruf("sprachErgebnis", "");
                return false;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (sprecher == null) {
                            sprecher = SpeechRecognizer.createSpeechRecognizer(
                                    MainActivity.this);
                            sprecher.setRecognitionListener(new Spracherkennung());
                        }
                        Intent absicht = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                        absicht.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                        absicht.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "de-DE");
                        absicht.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "de-DE");
                        absicht.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                        sprecherLaeuft = true;
                        sprecher.startListening(absicht);
                    } catch (Exception fehler) {
                        sprecherLaeuft = false;
                        Log.e(TAG, "spracheStarten: Start fehlgeschlagen", fehler);
                        jsAufruf("sprachErgebnis", "");
                    }
                }
            });
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "spracheStarten fehlgeschlagen", fehler);
            return false;
        }
    }

    private void sprecherBeendenIntern() {
        try {
            if (sprecher != null && sprecherLaeuft) {
                sprecher.stopListening();
                sprecherLaeuft = false;
            }
        } catch (Exception fehler) {
            Log.e(TAG, "sprecherBeendenIntern fehlgeschlagen", fehler);
        }
    }

    private boolean sprecherBeenden() {
        try {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    sprecherBeendenIntern();
                }
            });
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "spracheBeenden fehlgeschlagen", fehler);
            return false;
        }
    }

    private class Spracherkennung implements RecognitionListener {
        @Override public void onReadyForSpeech(Bundle hinweis) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] puffer) { }

        @Override
        public void onEndOfSpeech() {
            sprecherLaeuft = false;
        }

        @Override
        public void onError(int fehlerCode) {
            Log.e(TAG, "Spracherkennungsfehler Code " + fehlerCode);
            sprecherLaeuft = false;
        }

        @Override
        public void onResults(Bundle daten) {
            try {
                String text = "";
                if (daten != null) {
                    ArrayList<String> treffer =
                            daten.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (treffer != null && !treffer.isEmpty()) {
                        text = treffer.get(0);
                    }
                }
                jsAufruf("sprachErgebnis", text);
            } catch (Exception fehler) {
                Log.e(TAG, "onResults fehlgeschlagen", fehler);
                jsAufruf("sprachErgebnis", "");
            }
        }

        @Override public void onPartialResults(Bundle teilDaten) { }
        @Override public void onEvent(int eventType, Bundle params) { }
    }

    /* Laeuft nur, wenn das Geraet die Biometrie-Klassen wirklich hat (sonst PIN-Weiche in der Web-App). */
    /* Prueft, ob Biometrie ueberhaupt bereitsteht, damit die App
       saubere Hinweistexte zeigen kann statt still zu scheitern. */
    private String biometrieStatus(String art) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                return "zu_alt";
            }
            Class.forName("android.hardware.biometrics.BiometricManager");
            BiometricManager manager = getSystemService(BiometricManager.class);
            if (manager == null) {
                return "kein_sensor";
            }
            int code = manager.canAuthenticate();
            if (code == BiometricManager.BIOMETRIC_SUCCESS) {
                return "bereit";
            }
            if (code == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
                return "nicht_hinterlegt";
            }
            if (code == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) {
                return "kein_sensor";
            }
            return "nicht_verfuegbar";
        } catch (Throwable alles) {
            Log.i(TAG, "biometrieStatus: keine Biometrie auf diesem Geraet (" + alles.getClass().getSimpleName() + ")");
            return "kein_sensor";
        }
    }

    private boolean fingerabdruckPruefen() {        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                Log.i(TAG, "fingerabdruckPruefen: Android zu alt, PIN-Weiche nutzt die App");
                jsAufruf("fingerabdruckErgebnis", false);
                return false;
            }
            Class.forName("android.hardware.biometrics.BiometricManager");
            return fingerabdruckHelfer();
        } catch (Throwable alles) {
            Log.i(TAG, "fingerabdruckPruefen: kein Fingerabdruck auf diesem Geraet (" + alles.getClass().getSimpleName() + ")");
            jsAufruf("fingerabdruckErgebnis", false);
            return false;
        }
    }

    private boolean fingerabdruckHelfer() {
        try {
            final BiometricManager manager = getSystemService(BiometricManager.class);
            if (manager == null) {
                Log.e(TAG, "fingerabdruckPruefen: kein Sensor vorhanden");
                jsAufruf("fingerabdruckErgebnis", false);
                return false;
            }
            if (manager.canAuthenticate()
                    != BiometricManager.BIOMETRIC_SUCCESS) {
                Log.e(TAG, "fingerabdruckPruefen: kein Sensor oder nichts hinterlegt");
                jsAufruf("fingerabdruckErgebnis", false);
                return false;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        BiometricPrompt prompt = new BiometricPrompt.Builder(
                                MainActivity.this)
                                .setTitle("MS-Notizhilfe")
                                .setDescription("Fingerabdruck zur Bestaetigung")
                                .setNegativeButton("Abbrechen", getMainExecutor(),
                                        new DialogInterface.OnClickListener() {
                                            @Override
                                            public void onClick(DialogInterface dialog,
                                                    int which) {
                                                dialog.cancel();
                                            }
                                        })
                                .build();
                        prompt.authenticate(null, getMainExecutor(),
                                new BiometricPrompt.AuthenticationCallback() {
                                    @Override
                                    public void onAuthenticationSucceeded(
                                            BiometricPrompt.AuthenticationResult erfolg) {
                                        jsAufruf("fingerabdruckErgebnis", true);
                                    }

                                    @Override
                                    public void onAuthenticationError(int code,
                                            CharSequence meldung) {
                                        Log.e(TAG, "Fingerabdruck-Fehler " + code);
                                        jsAufruf("fingerabdruckErgebnis", false);
                                    }

                                    @Override
                                    public void onAuthenticationFailed() {
                                        jsAufruf("fingerabdruckErgebnis", false);
                                    }
                                });
                } catch (Throwable fehler) {
                        Log.e(TAG, "Fingerabdruckdialog fehlgeschlagen", fehler);
                        jsAufruf("fingerabdruckErgebnis", false);
                    }
                }
            });
            return true;
        } catch (Throwable fehler) {
            Log.e(TAG, "fingerabdruckPruefen fehlgeschlagen", fehler);
            jsAufruf("fingerabdruckErgebnis", false);
            return false;
        }
    }

    /* Gesichtserkennung: gleicher Weg wie der Fingerabdruck, anderer Dialogtext. */
    private boolean gesichtPruefen() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                Log.i(TAG, "gesichtPruefen: Android zu alt, PIN-Weiche nutzt die App");
                jsAufruf("gesichtErgebnis", false);
                return false;
            }
            Class.forName("android.hardware.biometrics.BiometricManager");
            return gesichtHelfer();
        } catch (Throwable alles) {
            Log.i(TAG, "gesichtPruefen: keine Gesichtserkennung auf diesem Geraet (" + alles.getClass().getSimpleName() + ")");
            jsAufruf("gesichtErgebnis", false);
            return false;
        }
    }

    private boolean gesichtHelfer() {
        try {
            final BiometricManager manager = getSystemService(BiometricManager.class);
            if (manager == null) {
                Log.e(TAG, "gesichtPruefen: kein Sensor vorhanden");
                jsAufruf("gesichtErgebnis", false);
                return false;
            }
            if (manager.canAuthenticate()
                    != BiometricManager.BIOMETRIC_SUCCESS) {
                Log.e(TAG, "gesichtPruefen: kein Sensor oder nichts hinterlegt");
                jsAufruf("gesichtErgebnis", false);
                return false;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        BiometricPrompt prompt = new BiometricPrompt.Builder(
                                MainActivity.this)
                                .setTitle("MS-Notizhilfe")
                                .setDescription("Gesicht zur Bestaetigung")
                                .setNegativeButton("Abbrechen", getMainExecutor(),
                                        new DialogInterface.OnClickListener() {
                                            @Override
                                            public void onClick(DialogInterface dialog,
                                                    int which) {
                                                dialog.cancel();
                                            }
                                        })
                                .build();
                        prompt.authenticate(null, getMainExecutor(),
                                new BiometricPrompt.AuthenticationCallback() {
                                    @Override
                                    public void onAuthenticationSucceeded(
                                            BiometricPrompt.AuthenticationResult erfolg) {
                                        jsAufruf("gesichtErgebnis", true);
                                    }

                                    @Override
                                    public void onAuthenticationError(int code,
                                            CharSequence meldung) {
                                        Log.e(TAG, "Gesicht-Fehler " + code);
                                        jsAufruf("gesichtErgebnis", false);
                                    }

                                    @Override
                                    public void onAuthenticationFailed() {
                                        jsAufruf("gesichtErgebnis", false);
                                    }
                                });
                } catch (Throwable fehler) {
                        Log.e(TAG, "Gesicht dialog fehlgeschlagen", fehler);
                        jsAufruf("gesichtErgebnis", false);
                    }
                }
            });
            return true;
        } catch (Throwable fehler) {
            Log.e(TAG, "gesichtPruefen fehlgeschlagen", fehler);
            jsAufruf("gesichtErgebnis", false);
            return false;
        }
    }

    /* Druckt den fertigen Bericht: HTML in eine eigene WebView, dann der normale Android-Druckdialog. */
    private boolean berichtDrucken(final String html) {
        try {
            if (html == null || html.isEmpty()) {
                return false;
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.KITKAT) {
                Log.i(TAG, "berichtDrucken: Drucken ist hier nicht moeglich");
                jsAufruf("druckErgebnis", false);
                return false;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        final WebView druck = new WebView(MainActivity.this);
                        druck.setVisibility(View.GONE);
                        WebSettings einstellungen = druck.getSettings();
                        einstellungen.setJavaScriptEnabled(false);
                        einstellungen.setDomStorageEnabled(false);
                        druck.setWebViewClient(new WebViewClient() {
                            @Override
                            public void onPageFinished(WebView ansicht, String url) {
                                try {
                                    PrintManager manager = (PrintManager) MainActivity.this
                                            .getSystemService(Context.PRINT_SERVICE);
                                    if (manager == null) {
                                        Log.e(TAG, "berichtDrucken: kein Druckdienst vorhanden");
                                        jsAufruf("druckErgebnis", false);
                                        return;
                                    }
                                    PrintDocumentAdapter adapter = ansicht
                                            .createPrintDocumentAdapter("MS-Notizhilfe Bericht");
                                    PrintAttributes masse = new PrintAttributes.Builder()
                                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                            .setResolution(new PrintAttributes.Resolution(
                                                    "druck", Context.ACTIVITY_SERVICE, 300, 300))
                                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                            .build();
                                    manager.print("MS-Notizhilfe Bericht", adapter, masse);
                                    jsAufruf("druckErgebnis", true);
                                } catch (Throwable fehler) {
                                    Log.e(TAG, "berichtDrucken: Druckdialog fehlgeschlagen", fehler);
                                    jsAufruf("druckErgebnis", false);
                                }
                            }
                        });
                        druck.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                    } catch (Throwable fehler) {
                        Log.e(TAG, "berichtDrucken: Ansicht fehlgeschlagen", fehler);
                        jsAufruf("druckErgebnis", false);
                    }
                }
            });
            return true;
        } catch (Throwable fehler) {
            Log.e(TAG, "berichtDrucken fehlgeschlagen", fehler);
            jsAufruf("druckErgebnis", false);
            return false;
        }
    }

    private boolean dateiSpeichern(String name, String base64, String mimeTyp) {
        try {
            if (name == null || name.isEmpty() || base64 == null) {
                return false;
            }
            String sauber = name.replaceAll("[^A-Za-z0-9._-]", "_");
            File ordner = getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
            if (ordner == null) {
                ordner = getFilesDir();
            }
            if (!ordner.exists()) {
                ordner.mkdirs();
            }
            File ziel = new File(ordner, sauber);
            byte[] daten = Base64.decode(base64, Base64.DEFAULT);
            try (FileOutputStream aus = new FileOutputStream(ziel)) {
                aus.write(daten);
                aus.flush();
            }
            jsAufruf("dateiErgebnis", ziel.getName(), true);
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "dateiSpeichern fehlgeschlagen", fehler);
            jsAufruf("dateiErgebnis", name == null ? "" : name, false);
            return false;
        }
    }

    private boolean teilen(String titel, String text, String dateipfad) {
        try {
            String inhalt = text == null ? "" : text;
            if (titel != null && !titel.isEmpty()) {
                inhalt = inhalt.isEmpty() ? titel : inhalt + "\n\n" + titel;
            }
            Intent absicht = new Intent(Intent.ACTION_SEND);
            absicht.setType("text/plain");
            absicht.putExtra(Intent.EXTRA_TEXT, inhalt);
            if (dateipfad != null && !dateipfad.isEmpty()) {
                File datei = new File(dateipfad);
                if (datei.exists()) {
                    Uri uri = Uri.fromFile(datei);
                    absicht.putExtra(Intent.EXTRA_STREAM, uri);
                    absicht.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    grantReadToReceivers(absicht, uri);
                }
            }
            Intent chooser = Intent.createChooser(absicht,
                    titel == null || titel.isEmpty() ? "Teilen" : titel);
            startActivity(chooser);
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "teilen fehlgeschlagen", fehler);
            return false;
        }
    }

    private void grantReadToReceivers(Intent absicht, Uri uri) {
        try {
            List<ResolveInfo> ziels = getPackageManager().queryIntentActivities(absicht, 0);
            for (ResolveInfo ziel : ziels) {
                grantUriPermission(ziel.activityInfo.packageName, uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
        } catch (Exception fehler) {
            Log.e(TAG, "grantReadToReceivers fehlgeschlagen", fehler);
        }
    }

    private boolean erinnerungSetzen(String id, String zeitString, String text, boolean an) {
        try {
            AlarmManager alarm = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (alarm == null) {
                return false;
            }
            Intent sendung = new Intent(this, ErinnerungEmpfaenger.class);
            sendung.setAction(AKTION_ERINNERUNG);
            sendung.putExtra("id", id == null ? "" : id);
            sendung.putExtra("text", text == null ? "" : text);
            int schluessel = id == null ? 0 : id.hashCode();
            PendingIntent sendungIntent = PendingIntent.getBroadcast(this, schluessel,
                    sendung, PendingIntent.FLAG_UPDATE_CURRENT
                            | PendingIntent.FLAG_IMMUTABLE);
            if (!an) {
                alarm.cancel(sendungIntent);
                return true;
            }
            int stunde = 20;
            int minute = 0;
            if (zeitString != null && zeitString.matches("([01]?[0-9]|2[0-3]):[0-5][0-9]")) {
                int trenner = zeitString.indexOf(':');
                stunde = Integer.parseInt(zeitString.substring(0, trenner));
                minute = Integer.parseInt(zeitString.substring(trenner + 1));
            }
            Calendar ziel = Calendar.getInstance();
            ziel.set(Calendar.HOUR_OF_DAY, stunde);
            ziel.set(Calendar.MINUTE, minute);
            ziel.set(Calendar.SECOND, 0);
            ziel.set(Calendar.MILLISECOND, 0);
            if (!ziel.after(Calendar.getInstance())) {
                ziel.add(Calendar.DAY_OF_YEAR, 1);
            }
            alarm.setRepeating(AlarmManager.RTC_WAKEUP, ziel.getTimeInMillis(),
                    AlarmManager.INTERVAL_DAY, sendungIntent);
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "erinnerungSetzen fehlgeschlagen", fehler);
            return false;
        }
    }

    private static void benachrichtigungAnzeigen(Context kontext, int schluessel,
                                                 String titel, String text) {
        try {
            NotificationManager manager = (NotificationManager)
                    kontext.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                return;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel kanal = new NotificationChannel("schubwaechter",
                        "MS-Notizhilfe", NotificationManager.IMPORTANCE_DEFAULT);
                manager.createNotificationChannel(kanal);
            }
            Intent oeffnen = new Intent(kontext, MainActivity.class);
            oeffnen.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent aktion = PendingIntent.getActivity(kontext, schluessel, oeffnen,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder bau;
            if (Build.VERSION.SDK_INT >= 26) {
                bau = new Notification.Builder(kontext, "schubwaechter");
            } else {
                bau = new Notification.Builder(kontext);
            }
            bau.setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(titel == null || titel.isEmpty()
                            ? "MS-Notizhilfe" : titel)
                    .setContentText(text == null ? "" : text)
                    .setAutoCancel(true)
                    .setContentIntent(aktion);
            manager.notify(schluessel, bau.build());
        } catch (Exception fehler) {
            Log.e("SchubWaechter", "Benachrichtigung fehlgeschlagen", fehler);
        }
    }

    public static class ErinnerungEmpfaenger extends BroadcastReceiver {
        @Override
        public void onReceive(Context kontext, Intent intent) {
            try {
                String text = intent == null ? "" : intent.getStringExtra("text");
                String id = intent == null ? "" : intent.getStringExtra("id");
                int schluessel = id == null ? 0 : id.hashCode();
                benachrichtigungAnzeigen(kontext, schluessel, "MS-Notizhilfe", text);
            } catch (Exception fehler) {
                Log.e("SchubWaechter", "ErinnerungEmpfaenger fehlgeschlagen", fehler);
            }
        }
    }

    private boolean audioStarten() {
        try {
            if (!hatBerechtigung(Manifest.permission.RECORD_AUDIO)) {
                berechtigungenAnfordern();
                return false;
            }
            if (audioRecorder != null) {
                return true;
            }
            final CountDownLatch schloss = new CountDownLatch(1);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        MediaRecorder rekorder = new MediaRecorder();
                        rekorder.setAudioSource(MediaRecorder.AudioSource.MIC);
                        audioCacheDatei = new File(getCacheDir(),
                                "aufnahme_" + System.currentTimeMillis() + ".m4a");
                        try {
                            rekorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                            rekorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                            rekorder.setAudioEncodingBitRate(48000);
                            rekorder.setAudioSamplingRate(44100);
                            rekorder.setOutputFile(audioCacheDatei.getAbsolutePath());
                            rekorder.prepare();
                            rekorder.start();
                        } catch (Exception aacFehler) {
                            Log.e(TAG, "AAC-Aufnahme fehlgeschlagen, AMR als Ersatz",
                                    aacFehler);
                            rekorder.reset();
                            audioCacheDatei = new File(getCacheDir(),
                                    "aufnahme_" + System.currentTimeMillis() + ".amr");
                            rekorder.setOutputFormat(MediaRecorder.OutputFormat.AMR_NB);
                            rekorder.setAudioEncoder(MediaRecorder.AudioEncoder.AMR_NB);
                            rekorder.setOutputFile(audioCacheDatei.getAbsolutePath());
                            rekorder.prepare();
                            rekorder.start();
                        }
                        audioRecorder = rekorder;
                        audioStartZeit = System.currentTimeMillis();
                    } catch (Exception fehler) {
                        Log.e(TAG, "audioStarten: Aufnahme konnte nicht starten", fehler);
                        audioRecorder = null;
                    }
                    schloss.countDown();
                }
            });
            schloss.await(3, TimeUnit.SECONDS);
            return audioRecorder != null;
        } catch (Exception fehler) {
            Log.e(TAG, "audioStarten fehlgeschlagen", fehler);
            return false;
        }
    }

    private byte[] dateiLesen(File datei) throws Exception {
        try (FileInputStream ein = new FileInputStream(datei)) {
            ByteArrayOutputStream puffer = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            int gelesen;
            while ((gelesen = ein.read(block)) > 0) {
                puffer.write(block, 0, gelesen);
            }
            return puffer.toByteArray();
        }
    }

    private boolean audioStoppen() {
        try {
            if (audioRecorder == null) {
                return false;
            }
            final CountDownLatch schloss = new CountDownLatch(1);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        final MediaRecorder rekorder = audioRecorder;
                        audioRecorder = null;
                        long dauer = Math.max(0L,
                                (System.currentTimeMillis() - audioStartZeit) / 1000L);
                        try {
                            rekorder.stop();
                        } catch (Exception egal) {
                            Log.e(TAG, "audioStoppen: Stopp fehlgeschlagen", egal);
                        }
                        try {
                            rekorder.release();
                        } catch (Exception egal) {
                            Log.e(TAG, "audioStoppen: Release fehlgeschlagen", egal);
                        }
                        String base64 = "";
                        if (audioCacheDatei != null && audioCacheDatei.exists()) {
                            base64 = Base64.encodeToString(dateiLesen(audioCacheDatei),
                                    Base64.DEFAULT);
                            audioCacheDatei.delete();
                        }
                        jsAufruf("audioErgebnis", base64, dauer);
                    } catch (Exception fehler) {
                        Log.e(TAG, "audioStoppen: Auswertung fehlgeschlagen", fehler);
                        jsAufruf("audioErgebnis", "", 0);
                    }
                    schloss.countDown();
                }
            });
            schloss.await(5, TimeUnit.SECONDS);
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "audioStoppen fehlgeschlagen", fehler);
            return false;
        }
    }
    /* Link ausserhalb der App oeffnen: Browser oder anderer Dienst. */
    private boolean oeffneUrl(String url) {
        if (url == null) return false;
        String ziel = url.trim();
        if (ziel.length() == 0) return false;
        if (!ziel.startsWith("http://") && !ziel.startsWith("https://") && !ziel.startsWith("mailto:")) {
            Log.e(TAG, "oeffneUrl: unerlaubtes Ziel");
            return false;
        }
        try {
            Intent anfrage = new Intent(Intent.ACTION_VIEW, Uri.parse(ziel));
            anfrage.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(anfrage);
            return true;
        } catch (Exception fehler) {
            Log.e(TAG, "oeffneUrl fehlgeschlagen", fehler);
            return false;
        }
    }
    private class Bruecke {
        @JavascriptInterface
        public String umgebung() {
            return "android";
        }
        @JavascriptInterface
        public boolean spracheStarten() {
            try { return sprecherStarten(); } catch (Throwable f) {
                Log.e(TAG, "spracheStarten fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean spracheBeenden() {
            try { return sprecherBeenden(); } catch (Throwable f) {
                Log.e(TAG, "spracheBeenden fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean fingerabdruckPruefen() {
            try { return MainActivity.this.fingerabdruckPruefen(); } catch (Throwable f) {
                Log.e(TAG, "fingerabdruckPruefen fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean gesichtPruefen() {
            try { return MainActivity.this.gesichtPruefen(); } catch (Throwable f) {
                Log.e(TAG, "gesichtPruefen fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public String biometrieStatus(String art) {
            try { return MainActivity.this.biometrieStatus(art); } catch (Throwable f) {
                Log.e(TAG, "biometrieStatus fehlgeschlagen", f); return "nicht_verfuegbar"; }
        }
        @JavascriptInterface
        public boolean berichtDrucken(String html) {
            try { return MainActivity.this.berichtDrucken(html); } catch (Throwable f) {
                Log.e(TAG, "berichtDrucken fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean dateiSpeichern(String name, String base64, String mimeTyp) {
            try { return MainActivity.this.dateiSpeichern(name, base64, mimeTyp); } catch (Throwable f) {
                Log.e(TAG, "dateiSpeichern fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean teilen(String titel, String text, String dateipfad) {
            try { return MainActivity.this.teilen(titel, text, dateipfad); } catch (Throwable f) {
                Log.e(TAG, "teilen fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean oeffneUrl(String url) {
            try { return MainActivity.this.oeffneUrl(url); } catch (Throwable f) {
                Log.e(TAG, "oeffneUrl fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean erinnerungSetzen(String id, String zeitString, String text, boolean an) {
            try { return MainActivity.this.erinnerungSetzen(id, zeitString, text, an); } catch (Throwable f) {
                Log.e(TAG, "erinnerungSetzen fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean audioStarten() {
            try { return MainActivity.this.audioStarten(); } catch (Throwable f) {
                Log.e(TAG, "audioStarten fehlgeschlagen", f); return false; }
        }
        @JavascriptInterface
        public boolean audioStoppen() {
            try { return MainActivity.this.audioStoppen(); } catch (Throwable f) {
                Log.e(TAG, "audioStoppen fehlgeschlagen", f); return false; }
        }
    }
}
