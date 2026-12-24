---
target: c3-246
scope: block
base: c3-246#n16081@v1:sha256:af8dbb17ed5261c1e163be7ee06099b9192ee62785757c2c37f8f5f94fe5f72b
---
Publish every durable fact the server records on one in-process service bus, so that the inbox, notifications and the remote MCP event feed read a single stream instead of each tapping the EventStore and the registries separately.
