param(
    [switch]$StopCluster
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$PidFile = Join-Path $RootDir ".kubedeploy-dev.pids.json"

if (Test-Path $PidFile) {
    $pids = Get-Content $PidFile -Raw | ConvertFrom-Json
    foreach ($p in @($pids.backendPid, $pids.frontendPid)) {
        if ($p) {
            Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
        }
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
}

Set-Location $RootDir
docker compose --profile fullstack stop | Out-Null

if ($StopCluster) {
    docker stop kubedeploy-worker kubedeploy-control-plane | Out-Null
}

Write-Host "KubeDeploy stopped cleanly (database volumes preserved)." -ForegroundColor Green
