$ErrorActionPreference = "Stop"

Write-Host "=== Cluster Nodes ===" -ForegroundColor Cyan
kubectl get nodes -o wide

Write-Host "`n=== Platform Namespace (kubedeploy) ===" -ForegroundColor Cyan
kubectl get all,pvc,serviceaccount -n kubedeploy

Write-Host "`n=== Workloads Namespace (workloads) ===" -ForegroundColor Cyan
kubectl get all -n workloads

Write-Host "`n=== Backend Least-Privilege RBAC Check ===" -ForegroundColor Cyan
kubectl auth can-i list nodes --as=system:serviceaccount:kubedeploy:kubedeploy-backend
kubectl auth can-i patch deployments/scale -n workloads --as=system:serviceaccount:kubedeploy:kubedeploy-backend
kubectl auth can-i delete deployments -n kubedeploy --as=system:serviceaccount:kubedeploy:kubedeploy-backend

Write-Host "`n=== LAN Access Info ===" -ForegroundColor Cyan
$LanIps = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown"
} | Select-Object -ExpandProperty IPAddress
Write-Host "Local URL: http://localhost:8080"
foreach ($ip in $LanIps) {
    Write-Host "Org LAN URL (when port-forwarding with --address 0.0.0.0): http://${ip}:8080"
}
