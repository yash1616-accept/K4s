param(
    [switch]$Lan,
    [string]$AdminUsername = "yash0007",
    [string]$AdminEmail = "admin@kubedeploy.local",
    [string]$AdminPassword = ""
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$EnvFile = Join-Path $RootDir ".env"
$EnvExample = Join-Path $RootDir ".env.example"
$PidFile = Join-Path $RootDir ".kubedeploy-dev.pids.json"

function New-RandomHex([int]$Bytes = 32) {
    $buf = New-Object byte[] $Bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    return ($buf | ForEach-Object { $_.ToString("x2") }) -join ""
}

# 1. Auto-create .env if missing
if (-not (Test-Path $EnvFile)) {
    Write-Host "[1/5] Creating .env from .env.example..." -ForegroundColor Cyan
    $pgPass = New-RandomHex 16
    $jwtKey = New-RandomHex 32
    $content = Get-Content $EnvExample -Raw
    $content = $content.Replace("change_me_local_dev_password", $pgPass)
    $content = $content.Replace("replace_with_a_long_random_hex_secret", $jwtKey)
    Set-Content -Path $EnvFile -Value $content -NoNewline
}

# 2. Start Kind + PostgreSQL
Write-Host "[2/5] Starting PostgreSQL and Kind cluster..." -ForegroundColor Cyan
Set-Location $RootDir
docker compose up -d postgres | Out-Null
$kindContainers = docker ps -a --format "{{.Names}}" | Where-Object { $_ -in @("kubedeploy-control-plane", "kubedeploy-worker") }
if ($kindContainers.Count -gt 0) {
    docker start kubedeploy-control-plane kubedeploy-worker | Out-Null
    kubectl config use-context kind-kubedeploy | Out-Null
}

# Wait briefly for Postgres health
for ($i = 0; $i -lt 20; $i++) {
    $health = docker inspect kubedeploy-postgres --format "{{.State.Health.Status}}" 2>$null
    if ($health -eq "healthy") { break }
    Start-Sleep -Seconds 1
}

# 3. Run Alembic migrations
Write-Host "[3/5] Applying database migrations..." -ForegroundColor Cyan
Set-Location $BackendDir
& "$BackendDir\.venv\Scripts\alembic.exe" upgrade head | Out-Null

# 4. Ensure at least one admin user exists
$userCount = & "$BackendDir\.venv\Scripts\python.exe" -c "from sqlalchemy import func, select; from app.db.session import SessionLocal; from app.models.user import User; db = SessionLocal(); print(db.scalar(select(func.count()).select_from(User)) or 0); db.close()"
if ([int]$userCount -eq 0) {
    if (-not $AdminPassword) {
        $AdminPassword = "KubeDeploy_" + (New-RandomHex 6)
        Write-Host "[4/5] No users found. Created initial admin account:" -ForegroundColor Yellow
        Write-Host "      Username: $AdminUsername" -ForegroundColor Yellow
        Write-Host "      Password: $AdminPassword" -ForegroundColor Yellow
    } else {
        Write-Host "[4/5] Creating initial admin '$AdminUsername'..." -ForegroundColor Cyan
    }
    & "$BackendDir\.venv\Scripts\python.exe" (Join-Path $PSScriptRoot "create_admin.py") --username $AdminUsername --email $AdminEmail --password $AdminPassword
} else {
    Write-Host "[4/5] Database user check OK ($userCount user(s) found)." -ForegroundColor Cyan
}

# 5. Start Backend & Frontend
Write-Host "[5/5] Starting Backend (:8000) and Frontend (:5173)..." -ForegroundColor Cyan
$bindHost = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }

$beProc = Start-Process -FilePath "$BackendDir\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "app.main:app --host $bindHost --port 8000" `
    -WorkingDirectory $BackendDir `
    -PassThru -WindowStyle Minimized

$feArgs = if ($Lan) { "run dev -- --host 0.0.0.0" } else { "run dev" }
$feProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList $feArgs `
    -WorkingDirectory $FrontendDir `
    -PassThru -WindowStyle Minimized

@{ backendPid = $beProc.Id; frontendPid = $feProc.Id } | ConvertTo-Json | Set-Content $PidFile

Write-Host "`nKubeDeploy is ready!" -ForegroundColor Green
Write-Host "  Dashboard: http://localhost:5173"
Write-Host "  API Docs:  http://127.0.0.1:8000/docs"
if ($Lan) {
    $lanIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1 -ExpandProperty IPAddress)
    if ($lanIp) { Write-Host "  LAN URL:   http://${lanIp}:5173" }
}
Write-Host "  Stop all:  powershell -ExecutionPolicy Bypass -File $PSScriptRoot\down.ps1"
