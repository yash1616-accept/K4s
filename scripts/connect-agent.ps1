param(
    [Parameter(Mandatory = $true)]
    [string]$EnrollmentToken,
    [string]$ControlPlaneUrl = "http://127.0.0.1:8000",
    [string]$Namespace = "workloads",
    [string]$KubeContext = "kind-kubedeploy",
    [switch]$InCluster,
    [switch]$InsecureTls
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot
$AgentDir = Join-Path $RootDir "agent"
$PythonExe = Join-Path $RootDir "backend\.venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    $PythonExe = "python"
}

$env:CONTROL_PLANE_URL = $ControlPlaneUrl
$env:ENROLLMENT_TOKEN = $EnrollmentToken
$env:CLUSTER_NAMESPACE = $Namespace
$env:K8S_CONTEXT = $KubeContext
$env:K8S_IN_CLUSTER = if ($InCluster) { "true" } else { "false" }
$env:VERIFY_TLS = if ($InsecureTls) { "false" } else { "true" }

Write-Host "Connecting KubeDeploy Agent to $ControlPlaneUrl (namespace: $Namespace)..." -ForegroundColor Cyan
Set-Location $AgentDir
& $PythonExe -m kubedeploy_agent.runner
