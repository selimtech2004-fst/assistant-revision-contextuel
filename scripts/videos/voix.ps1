# Voix de synthèse de Windows (System.Speech, voix française installée avec Windows).
# Lit une liste JSON [{ "fichier": "C:/.../p000.wav", "texte": "..." }] et écrit un WAV par phrase
# (22 050 Hz, 16 bits, mono). Appelé par fabriquer.py ; utilisable seul pour écouter une phrase.
param(
  [Parameter(Mandatory = $true)] [string] $Liste,
  [string] $Voix = 'Microsoft Hortense Desktop',
  [int] $Vitesse = 0
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synthese = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synthese.SelectVoice($Voix)
$synthese.Rate = $Vitesse
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
  22050,
  [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
  [System.Speech.AudioFormat.AudioChannel]::Mono
)

$phrases = Get-Content -Raw -Encoding UTF8 $Liste | ConvertFrom-Json
foreach ($p in $phrases) {
  $synthese.SetOutputToWaveFile($p.fichier, $format)
  $synthese.Speak($p.texte)
  $synthese.SetOutputToNull()
}
$synthese.Dispose()
