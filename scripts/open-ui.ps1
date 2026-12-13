param(
    [int]$Port = 8080,
    [switch]$LocalOnly
)

$ErrorActionPreference = "Stop"
$BindAddr = if ($LocalOnly) { "127.0.0.1" } else { "0.0.0.0" }

Write-Host "Opening KubeDeploy Dashboard on port $Port..." -ForegroundColor Cyan
Write-Host "  Local URL: http://localhost:$Port" -ForegroundColor Green
if (-not $LocalOnly) {
    $lanIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1 -ExpandProperty IPAddress)
    if ($lanIp) {
        Write-Host "  LAN URL:   http://${lanIp}:${Port}" -ForegroundColor Green
    }
}
Write-Host "Press Ctrl+C to close port-forwarding." -ForegroundColor DarkGray

kubectl port-forward --address $BindAddr -n kubedeploy svc/kubedeploy-frontend "${Port}:8080"
