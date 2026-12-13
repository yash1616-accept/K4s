param(
    [switch]$StopCluster
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "Stopping Docker Compose containers (preserving volumes)..." -ForegroundColor Cyan
docker compose --profile fullstack stop

if ($StopCluster) {
    Write-Host "Stopping Kind node containers..." -ForegroundColor Cyan
    docker stop kubedeploy-worker kubedeploy-control-plane | Out-Null
}

Write-Host "Shutdown complete." -ForegroundColor Green
