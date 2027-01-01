#!/bin/sh
socat TCP-LISTEN:7341,bind=127.0.0.1,fork,reuseaddr TCP:ksep-egress:7341 &
exec kanna --host 0.0.0.0 --port 3210 --no-open --strict-port
