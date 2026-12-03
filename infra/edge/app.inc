# App routes, included in the server block of every edge template (ADR 0009). Mounted at /etc/nginx/app.inc.
# This file is not an envsubst template, so the resolver, $gateway_upstream and the forwarded headers are set in each
# template, in the order that the TLS render had before this file existed. Security headers and the @login_failed
# location also stay in each template: add_header in a location replaces the inherited set (HSTS only with TLS).

location ~ ^/api/auth/(login|callback)$ {
    limit_req zone=login burst=5 nodelay;
    error_page 429 = @login_failed;
    proxy_pass $gateway_upstream;
}

location = /api/live-updates {
    # Unbuffered so each signal reaches the browser at once. Sets no headers, so the server block's forwarded headers apply (ADR 0009).
    proxy_pass $gateway_upstream;
    proxy_buffering off;
    proxy_http_version 1.1;
}

location / {
    proxy_pass $gateway_upstream;
}
