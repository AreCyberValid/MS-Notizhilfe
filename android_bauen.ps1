# Baut das APK fuer SchubWaechter ohne Gradle.
# Schritte: aapt2 compile -> aapt2 link -> javac -> d8 -> Dex in APK -> zipalign -> Signatur
param(
    [switch]$NurVorarbeiten
)

# Pfade werden automatisch gefunden (kein fest eingetragener Rechnerpfad noetig).
$projekt = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }

function Finde-SDK {
    foreach ($k in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT,
                     (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
                     'C:\Android\Sdk', 'D:\android-sdk')) {
        if ($k -and (Test-Path (Join-Path $k 'build-tools'))) { return $k }
    }
    return $null
}

function Neueste-Version($ordner, $muster) {
    if (-not (Test-Path $ordner)) { return $null }
    (Get-ChildItem $ordner -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like $muster } | Sort-Object Name -Descending |
        Select-Object -First 1).FullName
}

$sdk = Finde-SDK
if (-not $sdk) { Write-Error 'Android-SDK nicht gefunden. Bitte ANDROID_HOME setzen.'; exit 1 }

$btVersion = Neueste-Version (Join-Path $sdk 'build-tools') '*'
$plVersion = Neueste-Version (Join-Path $sdk 'platforms') 'android-*'
if (-not $btVersion -or -not $plVersion) { Write-Error 'build-tools oder Platform im SDK fehlen.'; exit 1 }

function Finde-JDK {
    foreach ($k in @($env:JAVA_HOME, (Join-Path $sdk 'jbr'),
                     'C:\Program Files\Android\Android Studio\jbr',
                     (Join-Path ${env:ProgramFiles(x86)} 'Android\Android Studio\jbr'),
                     'D:\android-sdk\jbr')) {
        if ($k -and (Test-Path (Join-Path $k 'bin\javac.exe'))) { return $k }
    }
    return $null
}

$jdkHome = Finde-JDK
if (-not $jdkHome) { Write-Error 'JDK (javac) nicht gefunden.'; exit 1 }

$bt      = $btVersion
$jar     = Join-Path $plVersion 'android.jar'
$jdk     = Join-Path $jdkHome 'bin'
$quelle  = Join-Path $projekt 'app\src\main'
$out     = Join-Path $projekt 'bau'
$metas    = Join-Path $out 'meta'
$env:JAVA_HOME = $jdkHome
$env:Path = $jdk + ';' + $env:Path

foreach ($ordner in @($out, $metas)) {
    if (-not (Test-Path $ordner)) { New-Item -ItemType Directory -Path $ordner -Force | Out-Null }
}

function Schritt($text) { Write-Host ('=== ' + $text + ' ===') }

# 1) Ressourcen übersetzen
Schritt 'aapt2 compile'
$resZip = Join-Path $out 'ressourcen.zip'
& (Join-Path $bt 'aapt2.exe') compile --dir (Join-Path $quelle 'res') -o $resZip
if ($LASTEXITCODE -ne 0) { Write-Error 'aapt2 compile fehlgeschlagen'; exit 1 }

# 2) Manifest + Ressourcen verlinken
Schritt 'aapt2 link'
$roh = Join-Path $out 'roh.apk'
& (Join-Path $bt 'aapt2.exe') link -o $roh -I $jar `
    --manifest (Join-Path $quelle 'AndroidManifest.xml') `
    --min-sdk-version 26 --target-sdk-version 34 `
    --version-code 3 --version-name 1.02 `
    --auto-add-overlay $resZip
if ($LASTEXITCODE -ne 0) { Write-Error 'aapt2 link fehlgeschlagen'; exit 1 }

# 3) Java uebersetzen
Schritt 'javac'
$klassen = Join-Path $out 'klassen'
if (Test-Path $klassen) { Remove-Item $klassen -Recurse -Force }
New-Item -ItemType Directory -Path $klassen -Force | Out-Null
$quelldateien = @()
$quelldateien += (Get-ChildItem (Join-Path $quelle 'java') -Filter *.java -Recurse -File).FullName
if (Test-Path (Join-Path $metas 'R.java')) { $quelldateien += (Join-Path $metas 'R.java') }
& (Join-Path $jdk 'javac.exe') -nowarn -encoding UTF-8 -source 17 -target 17 `
    -classpath $jar -d $klassen $quelldateien
if ($LASTEXITCODE -ne 0) { Write-Error 'javac fehlgeschlagen'; exit 1 }

if ($NurVorarbeiten) { Write-Host 'Vorarbeiten fertig (kein dex, keine Signatur).'; exit 0 }

# 4) dex
Schritt 'd8'
$dexOrdner = Join-Path $out 'dex'
if (Test-Path $dexOrdner) { Remove-Item $dexOrdner -Recurse -Force }
New-Item -ItemType Directory -Path $dexOrdner -Force | Out-Null
$classDateien = (Get-ChildItem $klassen -Filter *.class -Recurse -File).FullName
& (Join-Path $bt 'd8.bat') --release --lib $jar --min-api 26 --output $dexOrdner $classDateien
if ($LASTEXITCODE -ne 0) { Write-Error 'd8 fehlgeschlagen'; exit 1 }

# 5) dex und Assets in die APK legen
Schritt 'Dex und Assets einfuegen'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$rohKopie = Join-Path $out 'ohne-align.apk'
Copy-Item $roh $rohKopie -Force
$paket = [System.IO.Compression.ZipFile]::Open($rohKopie, 'Update')
try {
    $existing = @()
    foreach ($eintrag in $paket.Entries) { $existing += $eintrag.FullName }
    function EintragHinzufuegen($paket, $pfad, $name) {
        if (-not [string]::IsNullOrEmpty(($existing | Where-Object { $_ -eq $name }))) {
            foreach ($eintrag in @($paket.Entries)) {
                if ($eintrag.FullName -eq $name) { $eintrag.Delete() }
            }
        }
        $neu = $paket.CreateEntry($name, ([System.IO.Compression.CompressionLevel]::Optimal))
        $strom = $neu.Open()
        try {
            $bytes = [System.IO.File]::ReadAllBytes($pfad)
            $strom.Write($bytes, 0, $bytes.Length)
        } finally { $strom.Dispose() }
    }
    EintragHinzufuegen $paket (Join-Path $dexOrdner 'classes.dex') 'classes.dex'
    $assets = Join-Path $quelle 'assets'
    foreach ($datei in (Get-ChildItem $assets -Recurse -File)) {
        $relativ = $datei.FullName.Substring($assets.Length).Replace('\', '/')
        if ($relativ.StartsWith('/')) { $relativ = $relativ.Substring(1) }
        EintragHinzufuegen $paket $datei.FullName ('assets/' + $relativ)
    }
} finally { $paket.Dispose() }
$pruefung = [System.IO.Compression.ZipFile]::OpenRead($rohKopie)
$namen = @()
foreach ($e in $pruefung.Entries) { $namen += $e.FullName }
$pruefung.Dispose()
if ($namen -notcontains 'classes.dex') { Write-Error 'classes.dex fehlt in der APK'; exit 1 }
Write-Host ('Eintraege in der APK: ' + ($namen -join ', '))

# 6) zipalign
Schritt 'zipalign'
$fertig = Join-Path $out 'schubwaechter-ohne-signatur.apk'
& (Join-Path $bt 'zipalign.exe') -f -p 4 $rohKopie $fertig
if ($LASTEXITCODE -ne 0) { Write-Error 'zipalign fehlgeschlagen'; exit 1 }

# 7) Signatur
Schritt 'Signatur'
$signatur = Join-Path $projekt 'signatur'
if (-not (Test-Path $signatur)) { New-Item -ItemType Directory -Path $signatur -Force | Out-Null }
$ks = Join-Path $signatur 'schubwaechter.keystore'
$pwdDatei = Join-Path $signatur 'schluessel.txt'
$pw = $null
if (Test-Path $pwdDatei) {
    $pw = (Get-Content $pwdDatei -TotalCount 1).Trim()
}
if ([string]::IsNullOrEmpty($pw)) {
    if (-not (Test-Path $ks)) {
        $sich = Read-Host 'Passwort fuer den neuen Signaturschluessel eingeben' -AsSecureString
        $pw = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
                [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sich))
        Set-Content -Path $pwdDatei -Value $pw -NoNewline -Encoding ASCII
    } else {
        Write-Error ('Keystore vorhanden, aber Passwortdatei fehlt: ' + $pwdDatei)
        exit 1
    }
}
if (-not (Test-Path $ks)) {
    & (Join-Path $jdk 'keytool.exe') -genkeypair -v -keystore $ks -alias schubwaechter `
        -keyalg RSA -keysize 2048 -validity 10000 -storepass $pw `
        -keypass $pw -dname 'CN=SchubWaechter, O=Offline, C=DE'
    if ($LASTEXITCODE -ne 0) { Write-Error 'keytool fehlgeschlagen'; exit 1 }
}
$apk = Join-Path $projekt 'schubwaechter.apk'
& (Join-Path $bt 'apksigner.bat') sign --ks $ks --ks-key-alias schubwaechter `
    --ks-pass pass:$pw --key-pass pass:$pw --out $apk $fertig
if ($LASTEXITCODE -ne 0) { Write-Error 'apksigner fehlgeschlagen'; exit 1 }

Schritt 'Fertig'
Get-Item $apk | ForEach-Object { 'APK: ' + $_.FullName + '  ' + $_.Length + ' Bytes' }
& (Join-Path $bt 'apksigner.bat') verify --print-certs $apk 2>&1 | Select-Object -First 4
