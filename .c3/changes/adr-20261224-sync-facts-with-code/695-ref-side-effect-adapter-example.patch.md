---
target: ref-side-effect-adapter
scope: block
base: ref-side-effect-adapter#n16901@v1:sha256:5c1ebd85a611bf308a10a7c9c6ff51f2172d87706fa9f3baad0845df54ed8189
---

ts
// src/server/http-api-routes.ts
import { getServerFile, statFile, type ServerStats } from "#server/server-io.adapter.ts"

info = await statFile(filePath)
const file = getServerFile(filePath)

// src/server/server.ts
import { serveHttp } from "#server/server-io.adapter.ts"

server = serveHttp<SocketState>({
  port: actualPort,
  hostname,
  development,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  fetch: fetchHandler,
  websocket: buildBeaconAwareWebsocket(router, beacon.connection),
})
