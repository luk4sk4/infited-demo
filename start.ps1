param([switch]$Install, [switch]$Prepare)  # -Install: entorno y modelo. -Prepare: sin abrirlo despues

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true  # solo PowerShell 7; en 5.1 no hace nada
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
    $env:UV_CACHE_DIR = Join-Path $PSScriptRoot '.cache/uv'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $PSScriptRoot '.cache/python'
    $tempDir = New-Item -ItemType Directory -Force .cache/temp
    $env:TEMP = $tempDir.FullName
    $env:TMP = $tempDir.FullName

    if ($Install) {
        if (-not (Test-Path -LiteralPath $python)) {
            uv --system-certs venv --python 3.12 .venv
            if ($LASTEXITCODE) { throw 'La instalacion ha fallado.' }
        }
        uv --system-certs pip install --python $python --torch-backend cpu -r requirements.txt
        if ($LASTEXITCODE) { throw 'La instalacion ha fallado.' }
        & $python -c "import os; from sentence_transformers import SentenceTransformer; SentenceTransformer(os.getenv('EMBEDDING_MODEL', 'sentence-transformers/all-MiniLM-L6-v2'), device='cpu', cache_folder='.cache/huggingface/hub')"
        if ($LASTEXITCODE) { throw 'La instalacion ha fallado.' }
    }

    if (-not (Test-Path -LiteralPath $python)) {
        throw 'Ejecuta antes .\start.ps1 -Install'
    }
    if (-not $Prepare) { & $python infited.py }
} finally {
    Pop-Location
}
