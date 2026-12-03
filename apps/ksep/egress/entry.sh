#!/bin/sh
socat TCP-LISTEN:3399,fork,reuseaddr TCP:ksep-kanna:3210 &
exec tinyproxy -d -c /etc/tinyproxy/tinyproxy.conf
