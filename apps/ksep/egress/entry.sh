#!/bin/sh
socat TCP-LISTEN:3399,fork,reuseaddr TCP:ksep-kanna:3210 &
nginx -c /etc/nginx/reddit-mcp.conf || echo "mcp-reddit forward not started" >&2
exec tinyproxy -d -c /etc/tinyproxy/tinyproxy.conf
