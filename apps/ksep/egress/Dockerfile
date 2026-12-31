FROM alpine:3.22
RUN apk add --no-cache tinyproxy socat nginx
COPY tinyproxy.conf /etc/tinyproxy/tinyproxy.conf
COPY allow.txt /etc/tinyproxy/allow.txt
COPY reddit-mcp.conf /etc/nginx/reddit-mcp.conf
COPY entry.sh /entry.sh
RUN chmod +x /entry.sh
EXPOSE 8888 3399 7341
ENTRYPOINT ["/entry.sh"]
