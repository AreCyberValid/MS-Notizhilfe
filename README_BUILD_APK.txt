100% OFFLINE ANDROID-PROJEKT (MS-TAGEBUCH)
==========================================
Dieses Projekt hat KEINE Internet-Berechtigung (INTERNET-Permission fehlt absichtlich)
und blockiert im WebView jegliche Netzwerkzugriffe (blockNetworkLoads = true).

So baust du die fertige APK lokal auf deinem PC:
1. Dieses ZIP entpacken.
2. In Android Studio: 'Open' -> entpackten Ordner wählen.
   Oben im Menü: Build -> Build Bundle(s) / APK(s) -> Build APK(s).
   Die fertige Datei liegt danach unter:
   app/build/outputs/apk/debug/app-debug.apk

Alternativ per Kommandozeile (wenn Gradle & Android SDK installiert sind):
   gradle assembleDebug
