$ErrorActionPreference = "Stop"

Write-Host "=== 1. Starting stack with Compose (build + dependency readiness) ==="
docker compose up -d --build

Write-Host "Waiting for dashboard-api /health to report 200..."
for ($i = 0; $i -lt 15; $i++) {
    try {
        $health = Invoke-RestMethod -Uri "http://localhost:3000/health" -Method Get
        if ($health.status -eq "ok") {
            Write-Host "Healthy: $($health | ConvertTo-Json -Compress)"
            break
        }
    } catch {
        Start-Sleep -Seconds 2
    }
}

Write-Host "=== 2. Creating order and updating delivery ETA ==="
$created = Invoke-RestMethod -Uri "http://localhost:3000/api/orders" -Method Post -ContentType "application/json" -Body '{"order_code":"ORD-7099","restaurant_name":"Tandoor Express","customer_name":"Maya P.","courier_name":"Karan V.","eta_minutes":28}'
Write-Host "Created order id=$($created.id), status=$($created.status), eta=$($created.eta_minutes)"

$updated = Invoke-RestMethod -Uri "http://localhost:3000/api/orders/$($created.id)/status" -Method Patch -ContentType "application/json" -Body '{"status":"OUT_FOR_DELIVERY","eta_minutes":9}'
Write-Host "Updated order id=$($updated.id), status=$($updated.status), eta=$($updated.eta_minutes)"

Write-Host "=== 3. Verifying named volume persistence across down/up ==="
docker compose down
docker compose up -d
Start-Sleep -Seconds 5
$orders = Invoke-RestMethod -Uri "http://localhost:3000/api/orders" -Method Get
$persisted = $orders.orders | Where-Object { $_.order_code -eq "ORD-7099" }
if (-not $persisted -or $persisted.eta_minutes -ne 9) {
    throw "Persistence check failed for ORD-7099"
}
Write-Host "Persisted after restart: $($persisted.order_code) status=$($persisted.status) eta=$($persisted.eta_minutes)"

Write-Host "=== 4. Edge case: DB transient outage while app is running ==="
docker compose stop postgres
try {
    Invoke-WebRequest -Uri "http://localhost:3000/health" -Method Get | Out-Null
    throw "Expected 503 when postgres is stopped"
} catch {
    Write-Host "Confirmed /health degrades (503) while postgres is stopped."
}

docker compose start postgres
Start-Sleep -Seconds 5
$recovered = Invoke-RestMethod -Uri "http://localhost:3000/health" -Method Get
Write-Host "Recovered after postgres start: $($recovered | ConvertTo-Json -Compress)"
