$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "Starting Kind node containers..." -ForegroundColor Cyan
docker start kubedeploy-control-plane kubedeploy-worker | Out-Null
kubectl config use-context kind-kubedeploy | Out-Null

Write-Host "Starting local PostgreSQL via Docker Compose..." -ForegroundColor Cyan
docker compose up -d postgres

Write-Host "Waiting for Kind nodes..." -ForegroundColor Cyan
kubectl get nodes

Write-Host "`nLocal infrastructure is ready." -ForegroundColor Green
Write-Host "Start backend:  cd $RootDir\backend; .\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload"
Write-Host "Start frontend: cd $RootDir\frontend; npm run dev -- --host 0.0.0.0"
