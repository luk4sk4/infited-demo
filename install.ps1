# Instala Infited en Windows, o lo pone al día. No pide permisos de administrador.
#   irm https://raw.githubusercontent.com/luk4sk4/infited-demo/main/install.ps1 | iex
# Carpeta: %USERPROFILE%\Infited, u otra con  $env:INFITED_DIR = 'D:\Infited'
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $dir = if ($env:INFITED_DIR) { $env:INFITED_DIR } else { Join-Path $env:USERPROFILE 'Infited' }
    $zip = if ($env:INFITED_ZIP) { $env:INFITED_ZIP } else { 'https://github.com/luk4sk4/infited-demo/archive/refs/heads/main.zip' }
    function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }

    if (Test-Path (Join-Path $dir '.git')) { throw "$dir es un repositorio de git: ponlo al día con «git pull»." }
    if ((Test-Path $dir) -and (Get-ChildItem $dir -Force | Select-Object -First 1) -and -not (Test-Path (Join-Path $dir 'infited.py'))) {
        throw "$dir ya existe y no es Infited. Elige otra carpeta con `$env:INFITED_DIR."
    }

    Write-Step "Descargando Infited en $dir"
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('infited-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory $tmp | Out-Null
    try {
        Invoke-WebRequest $zip -OutFile "$tmp\infited.zip" -UseBasicParsing
        Expand-Archive "$tmp\infited.zip" "$tmp\src"
        $src = (Get-ChildItem "$tmp\src" -Directory | Select-Object -First 1).FullName
        New-Item -ItemType Directory -Force $dir | Out-Null
        Copy-Item "$src\*" $dir -Recurse -Force  # data (tus notas) no viene en la descarga y no se toca

        if (-not (Get-Command uv -ErrorAction SilentlyContinue) -and -not (Test-Path "$env:USERPROFILE\.local\bin\uv.exe")) {
            Write-Step 'Instalando uv, que trae Python (astral.sh)'
            powershell -NoProfile -ExecutionPolicy Bypass -Command 'irm https://astral.sh/uv/install.ps1 | iex'
        }
        if (-not (Get-Command claude -ErrorAction SilentlyContinue) -and -not (Test-Path "$env:USERPROFILE\.local\bin\claude.exe")) {
            Write-Step 'Instalando Claude Code (claude.ai)'
            powershell -NoProfile -ExecutionPolicy Bypass -Command 'irm https://claude.ai/install.ps1 | iex'
        }
    } finally {
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
    $env:Path = "$env:USERPROFILE\.local\bin;$env:Path"

    Write-Step 'Preparando Infited (la primera vez tarda; con gráfica NVIDIA baja también las voces)'
    & powershell -NoProfile -ExecutionPolicy Bypass -File "$dir\start.ps1" -Install -Prepare
    if ($LASTEXITCODE -ne 0) { throw 'No se ha podido preparar Infited. El motivo está justo encima.' }
    Write-Host "`nInfited está en $dir. Para abrirlo, doble clic en INFITED.cmd." -ForegroundColor Green
    Write-Host 'Usa tu cuenta de Claude: si aún no has entrado, ejecuta «claude auth login» en una terminal nueva.'
    Write-Host "Para que abra la nota la primera vez que uses el PC cada día: powershell -ExecutionPolicy Bypass -File `"$dir\arranque.ps1`""
    if (-not $env:INFITED_NO_START) { Start-Process "$dir\INFITED.cmd" -WorkingDirectory $dir }
}
