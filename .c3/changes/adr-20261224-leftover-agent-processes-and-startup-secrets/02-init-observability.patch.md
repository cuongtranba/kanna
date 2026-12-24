---
target: c3-234
scope: block
base: c3-234#n15288@v1:sha256:5f83fa6f1462d489eaf4f0ac670a592dba1dd32b6751673794fc0acbc7b1db88
---
| initObservability({dataDir, telemetry, machineName, onVitals}) | IN | Starts trace+metric export, the memory log line, and the SIGUSR2 heap snapshot. onVitals receives every vitals sample, with export on or off. NEVER throws — a broken collector must not take the server down | c3-202 | src/server/otel.adapter.ts |
