param(
    [string]$ClusterName = "kubedeploy",
    [switch]$SkipBuild,
    [switch]$Open,
    [string]$AdminUsername = "yash0007",
    [string]$AdminEmail = "admin@kubedeploy.local",
    [string]$AdminPassword = ""
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$PlatformDir = Join-Path $RootDir "infrastructure\kubernetes\platform"
$EnvFile = Join-Path $RootDir ".env"
$EnvExample = Join-Path $RootDir ".env.example"

function New-RandomHex([int]$Bytes = 32) {
    $buf = New-Object byte[] $Bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buf)
    return ($buf | ForEach-Object { $_.ToString("x2") }) -join ""
}

if (-not (Test-Path $EnvFile)) {
    Write-Host "Creating .env from .env.example..." -ForegroundColor Cyan
    $content = Get-Content $EnvExample -Raw
    $content = $content.Replace("change_me_local_dev_password", (New-RandomHex 16))
    $content = $content.Replace("replace_with_a_long_random_hex_secret", (New-RandomHex 32))
    Set-Content -Path $EnvFile -Value $content -NoNewline
}

$EnvVars = @{}
Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $parts = $line.Split("=", 2)
        $EnvVars[$parts[0].Trim()] = $parts[1].Trim()
    }
}

$PgPass = $EnvVars["POSTGRES_PASSWORD"]
$JwtKey = $EnvVars["JWT_SECRET_KEY"]
if (-not $PgPass -or -not $JwtKey) {
    throw "POSTGRES_PASSWORD and JWT_SECRET_KEY must be set in $EnvFile."
}

if (-not $SkipBuild) {
    Write-Host "Building backend image (kubedeploy-backend:local)..." -ForegroundColor Cyan
    docker build -t kubedeploy-backend:local (Join-Path $RootDir "backend")

    Write-Host "Building frontend image (kubedeploy-frontend:local)..." -ForegroundColor Cyan
    docker build -t kubedeploy-frontend:local (Join-Path $RootDir "frontend")
}

Write-Host "Loading images into Kind cluster '$ClusterName'..." -ForegroundColor Cyan
kind load docker-image kubedeploy-backend:local --name $ClusterName
kind load docker-image kubedeploy-frontend:local --name $ClusterName

Write-Host "Applying namespaces, RBAC, and ConfigMap..." -ForegroundColor Cyan
kubectl apply -f (Join-Path $RootDir "infrastructure\kubernetes\namespaces.yaml")
kubectl apply -f (Join-Path $PlatformDir "rbac.yaml")
kubectl apply -f (Join-Path $PlatformDir "configmap.yaml")

Write-Host "Updating kubedeploy-secrets in namespace 'kubedeploy'..." -ForegroundColor Cyan
$InClusterDbUrl = "postgresql+psycopg://kubedeploy:${PgPass}@kubedeploy-postgres.kubedeploy.svc.cluster.local:5432/kubedeploy"
kubectl create secret generic kubedeploy-secrets `
    --namespace kubedeploy `
    --from-literal=POSTGRES_PASSWORD="$PgPass" `
    --from-literal=DATABASE_URL="$InClusterDbUrl" `
    --from-literal=JWT_SECRET_KEY="$JwtKey" `
    --dry-run=client -o yaml | kubectl apply -f - | Out-Null

Write-Host "Deploying PostgreSQL StatefulSet..." -ForegroundColor Cyan
kubectl apply -f (Join-Path $PlatformDir "postgres-statefulset.yaml")
kubectl rollout status statefulset/kubedeploy-postgres -n kubedeploy --timeout=180s

Write-Host "Running database migrations (alembic upgrade head)..." -ForegroundColor Cyan
kubectl delete job kubedeploy-db-migrate -n kubedeploy --ignore-not-found | Out-Null
kubectl apply -f (Join-Path $PlatformDir "db-migrate-job.yaml")
kubectl wait --for=condition=complete job/kubedeploy-db-migrate -n kubedeploy --timeout=180s

Write-Host "Deploying KubeDeploy backend and frontend..." -ForegroundColor Cyan
kubectl apply -f (Join-Path $PlatformDir "backend.yaml")
kubectl apply -f (Join-Path $PlatformDir "frontend.yaml")
kubectl rollout status deployment/kubedeploy-backend -n kubedeploy --timeout=180s
kubectl rollout status deployment/kubedeploy-frontend -n kubedeploy --timeout=180s

# Ensure an admin user exists in the in-cluster PostgreSQL database
$inClusterUsers = kubectl exec -n kubedeploy deploy/kubedeploy-backend -- python -c "from sqlalchemy import func, select; from app.db.session import SessionLocal; from app.models.user import User; db = SessionLocal(); print(db.scalar(select(func.count()).select_from(User)) or 0); db.close()"
if ([int]$inClusterUsers -eq 0) {
    $generated = $false
    if (-not $AdminPassword) {
        $AdminPassword = "KubeDeploy_" + (New-RandomHex 6)
        $generated = $true
    }
    kubectl exec -n kubedeploy deploy/kubedeploy-backend -- python -c "import sys; from app.db.session import SessionLocal; from app.models.user import User; from app.core.security import hash_password; db = SessionLocal(); db.add(User(username=sys.argv[1], email=sys.argv[2], hashed_password=hash_password(sys.argv[3]), role='admin', is_active=True)); db.commit(); db.close()" "$AdminUsername" "$AdminEmail" "$AdminPassword"
    Write-Host "`nInitialized in-cluster admin user:" -ForegroundColor Yellow
    Write-Host "  Username: $AdminUsername" -ForegroundColor Yellow
    if ($generated) {
        Write-Host "  Password: $AdminPassword" -ForegroundColor Yellow
    }
}

Write-Host "`nPlatform deployed successfully in namespace 'kubedeploy'." -ForegroundColor Green
Write-Host "Open dashboard locally & on LAN:"
Write-Host "  powershell -ExecutionPolicy Bypass -File $PSScriptRoot\open-ui.ps1"

if ($Open) {
    & "$PSScriptRoot\open-ui.ps1"
}
