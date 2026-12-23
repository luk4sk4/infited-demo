# Instala o quita Infited (funciona en Windows PowerShell 5.1).
#   .\arranque.ps1            arranca con Windows, icono en el menu Inicio, y lo enciende ya
#   .\arranque.ps1 -Quitar    quita las dos cosas y lo apaga (tus notas se quedan en data)
param([switch]$Quitar)
$ErrorActionPreference = 'Stop'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Infited.lnk'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Infited.lnk'
$python = Join-Path $PSScriptRoot '.venv\Scripts\pythonw.exe'

function Get-Infited {  # solo el residente de esta carpeta
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*infited.py*--diaria*' }
}
if ($Quitar) {
    foreach ($link in $startup, $menu) { if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link } }
    Get-Infited | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    'Infited ya no arranca con Windows y esta apagado. Tus notas siguen en data.'
    return
}
if (-not (Test-Path -LiteralPath $python)) { throw 'Falta el entorno: ejecuta antes .\start.ps1 -Install' }
$shell = New-Object -ComObject WScript.Shell
foreach ($item in @(@($startup, '--diaria', 'La nota diaria de Infited'), @($menu, '--abrir', 'Abrir Infited'))) {
    $shortcut = $shell.CreateShortcut($item[0])
    $shortcut.TargetPath = $python
    $shortcut.Arguments = 'infited.py ' + $item[1]
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.Description = $item[2]
    $shortcut.IconLocation = Join-Path $PSScriptRoot 'static\icono.ico'
    $shortcut.Save()
}
if (-not (Get-Infited)) { Start-Process -FilePath $python -ArgumentList 'infited.py', '--diaria' -WorkingDirectory $PSScriptRoot }
'Listo: arranca con Windows y tienes Infited en el menu Inicio.'
