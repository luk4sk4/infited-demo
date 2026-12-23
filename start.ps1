param([switch]$Install, [switch]$Prepare)  # -Install: entornos y modelos. -Prepare: sin abrirlo despues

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

        if (-not (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
            'Sin grafica NVIDIA: las notas saldran con subtitulos, sin voces.'
        } else {
        # Las voces: su propio entorno, con CUDA. Si ya esta, no se toca.
        $voices = Join-Path $HOME '.voces-tts\qwen\.venv'
        $voicePython = Join-Path $voices 'Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $voicePython)) {
            uv --system-certs venv --python 3.12 $voices
            uv --system-certs pip install --python $voicePython torch==2.8.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu128
            uv --system-certs pip install --python $voicePython qwen-tts soundfile huggingface_hub
            if ($LASTEXITCODE) { throw 'No se han podido instalar las voces.' }
        }
        if (-not (Test-Path -LiteralPath (Join-Path $env:APPDATA 'uv\tools\whisperx\Scripts\python.exe'))) {
            uv --system-certs tool install whisperx  # escucha las tomas; sin el, no se comprueban
        }
        }
    }

    if (-not (Test-Path -LiteralPath $python)) {
        throw 'Ejecuta antes .\start.ps1 -Install'
    }
    if (-not $Prepare) { & $python infited.py }
} finally {
    Pop-Location
}
