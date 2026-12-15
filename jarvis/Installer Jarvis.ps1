# Installe Jarvis comme une application Windows :
#  - crée l'environnement Python (.venv) et installe les dépendances ;
#  - crée un raccourci « Jarvis » sur le Bureau et dans le menu Démarrer.
# Le raccourci ouvre Jarvis dans sa propre fenêtre, sans barre d'adresse.

$ErrorActionPreference = 'Stop'
$racine = $PSScriptRoot
Set-Location $racine
Write-Host ''
Write-Host '=== Installation de Jarvis ===' -ForegroundColor Cyan

# 1. Trouver Python 3.10 ou plus
$python = $null
foreach ($candidat in @('py -3', 'python')) {
    try {
        $version = & cmd /c "$candidat --version 2>&1"
        if ($version -match 'Python 3\.(1[0-9]|[1-9][0-9])') { $python = $candidat; break }
    } catch { }
}
if (-not $python) {
    Write-Host 'Python 3.10 ou plus est introuvable.' -ForegroundColor Red
    Write-Host 'Installez-le depuis python.org et cochez « Add python.exe to PATH ».'
    exit 1
}
Write-Host "Python trouvé : $python"

# 2. Environnement virtuel et dépendances
if (-not (Test-Path '.venv\Scripts\pythonw.exe')) {
    Write-Host 'Création de l''environnement (.venv)…'
    & cmd /c "$python -m venv .venv"
}
Write-Host 'Installation des dépendances…'
& .venv\Scripts\python.exe -m pip install --upgrade pip --quiet
& .venv\Scripts\python.exe -m pip install -r requirements.txt --quiet

# 3. Raccourcis : Bureau et menu Démarrer
$shell = New-Object -ComObject WScript.Shell
$cible = Join-Path $racine '.venv\Scripts\pythonw.exe'
$arguments = '"' + (Join-Path $racine 'jarvis_app.pyw') + '"'
$dossiers = @(
    [Environment]::GetFolderPath('Desktop'),
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')
)
foreach ($dossier in $dossiers) {
    $raccourci = $shell.CreateShortcut((Join-Path $dossier 'Jarvis.lnk'))
    $raccourci.TargetPath = $cible
    $raccourci.Arguments = $arguments
    $raccourci.WorkingDirectory = $racine
    $raccourci.Description = 'Jarvis, votre assistant de boîte mail'
    $raccourci.IconLocation = "$cible,0"
    $raccourci.Save()
    Write-Host "Raccourci créé : $(Join-Path $dossier 'Jarvis.lnk')"
}

Write-Host ''
Write-Host 'Jarvis est installé. Ouvrez-le avec le raccourci « Jarvis » du Bureau.' -ForegroundColor Green
Write-Host 'Pour le démarrer avec Windows : Win+R, tapez shell:startup, puis copiez-y le raccourci.'
