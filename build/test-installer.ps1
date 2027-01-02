# Installs the setup file, uses the installed program and uninstalls it.
# Usage: pwsh build/test-installer.ps1 <setup file> <NuGet package of an ICD>
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Icd)
$ErrorActionPreference = 'Stop'

function Assert($condition, $message) {
    if (-not $condition) { throw "Failed: $message" }
    Write-Host "OK: $message"
}

$app = Join-Path $env:LOCALAPPDATA 'Programs\ProtoMonitor'
$data = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
$silent = '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Proto Monitor\Proto Monitor.lnk'

$process = Start-Process $Setup -ArgumentList $silent -Wait -PassThru
Assert ($process.ExitCode -eq 0) 'the setup finished'
Assert (Test-Path "$app\ProtoMonitor.exe") 'the program is installed for the current user'
Assert (Test-Path $shortcut) 'the Start menu has a shortcut'

# Only Windows itself stays on the PATH, as on a computer without .NET.
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
$env:DOTNET_ROOT = ''
$env:PROTO_MONITOR_DATA = $data
$url = 'http://127.0.0.1:5123'
# Another folder, because a shortcut does not start the program in its own one.
$start = @{ FilePath = "$app\ProtoMonitor.exe"; ArgumentList = '--urls', 'http://127.0.0.1:5123', '--Browser', 'false'; WorkingDirectory = $env:SystemRoot; PassThru = $true }

$server = Start-Process @start
try {
    $page = $null
    for ($i = 0; $i -lt 60 -and -not $page; $i++) {
        try { $page = Invoke-WebRequest $url -UseBasicParsing } catch { Start-Sleep 1 }
    }
    Assert ($page.Content -match '<div id="root">') 'the start page opens'
    $listening = @(Get-NetTCPConnection -State Listen -OwningProcess $server.Id | Select-Object -ExpandProperty LocalAddress -Unique)
    Assert ("$listening" -eq '127.0.0.1') 'only this computer can connect'
    & curl.exe -fsS -F "file=@$Icd" "$url/api/icd" | Out-Null
    $about = $null
    for ($i = 0; $i -lt 30 -and -not $about.icdName; $i++) {
        Start-Sleep 1
        try { $about = Invoke-RestMethod "$url/api/about" } catch { }
    }
    Assert ($about.icdName -eq 'Bakery') 'the program starts again with a loaded ICD'

    $second = Start-Process @start
    Assert ($second.WaitForExit(30000)) 'a second start only opens the running program'
}
finally {
    Stop-Process $server
    $server.WaitForExit()
}

$process = Start-Process "$app\unins000.exe" -ArgumentList $silent -Wait -PassThru
for ($i = 0; $i -lt 30 -and (Test-Path "$app\ProtoMonitor.exe"); $i++) { Start-Sleep 1 }
Assert (-not (Test-Path "$app\ProtoMonitor.exe")) 'the program is uninstalled'
Assert (Test-Path "$data\plugin\icd.nupkg") 'the data stays'
