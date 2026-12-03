# Shared commands for developers and CI (CLAUDE.md). Run from the repository root.
COMPOSE := docker compose -f infra/compose.yaml
COMPOSE_DEV := $(COMPOSE) -f infra/compose.dev.yaml
# Pi edge template rendered without Compose, so no network with the pinned subnet is created next to a running stack.
# Keep the address and mounts in sync with infra/compose.pi.yaml.
EDGE_PI_RUN := docker run --rm -e GATEWAY_URL=http://gateway:8080 -e TRUSTED_PROXY_ADDRESS=10.231.0.1 \
	-v "$(CURDIR)/infra/edge/nginx.conf:/etc/nginx/nginx.conf:ro" \
	-v "$(CURDIR)/infra/edge/host-proxy.conf.template:/etc/nginx/templates/default.conf.template:ro" \
	-v "$(CURDIR)/infra/edge/app.inc:/etc/nginx/app.inc:ro" nginx:1.31.2-alpine
# Optional: make dev SERVICE=calendar starts one service with its dependencies.
SERVICE ?=

.PHONY: config dev-certs dev nginx-test smoke

# Validates the Compose files and their interpolation against the placeholder values.
config:
	$(COMPOSE) --env-file infra/.env.example config --quiet
	$(COMPOSE) -f infra/compose.dev.yaml --env-file infra/.env.example config --quiet
	$(COMPOSE) -f infra/compose.bootstrap.yaml --env-file infra/.env.example config --quiet
	$(COMPOSE) -f infra/compose.pi.yaml --env-file infra/.env.example config --quiet

# Self-signed certificate for localhost, used only in development and in the smoke test. Laid out as
# /etc/letsencrypt/live/openlobby in the container. The key is readable by root in the edge container, which has no
# CAP_DAC_OVERRIDE (ADR 0009, item 3).
infra/dev-certs/live/openlobby/fullchain.pem:
	mkdir -p infra/dev-certs/live/openlobby
	MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=localhost" \
		-keyout infra/dev-certs/live/openlobby/privkey.pem -out infra/dev-certs/live/openlobby/fullchain.pem
	chmod 0644 infra/dev-certs/live/openlobby/privkey.pem

dev-certs: infra/dev-certs/live/openlobby/fullchain.pem

dev: dev-certs
	$(COMPOSE_DEV) up --build --wait $(SERVICE)

# Syntax check of the Nginx configurations. The frontend file is tested without its built files.
nginx-test: dev-certs
	$(COMPOSE_DEV) run --rm --no-deps edge nginx -t
	$(EDGE_PI_RUN) nginx -t
	docker run --rm -v "$(CURDIR)/infra/frontend/nginx.conf:/etc/nginx/nginx.conf:ro" nginx:1.31.2-alpine nginx -t
	# Trust boundary (ADR 0009 amendment): the real client address is read only in the Pi render; both renders forward the protocol.
	pi=$$($(EDGE_PI_RUN) nginx -T) && echo "$$pi" | grep -q '^ *set_real_ip_from 10.231.0.1;' && echo "$$pi" | grep -q 'proxy_set_header X-Forwarded-Proto https;' && live=$$(echo "$$pi" | sed -n '/location = \/api\/live-updates/,/^ *}/p') && echo "$$live" | grep -q 'proxy_buffering off;' && ! echo "$$live" | grep -q 'proxy_set_header'
	default=$$($(COMPOSE_DEV) run -T --rm --no-deps edge nginx -T) && ! echo "$$default" | grep -q 'set_real_ip_from' && echo "$$default" | grep -q 'proxy_set_header X-Forwarded-Proto https;' && live=$$(echo "$$default" | sed -n '/location = \/api\/live-updates/,/^ *}/p') && echo "$$live" | grep -q 'proxy_buffering off;' && ! echo "$$live" | grep -q 'proxy_set_header'

smoke: dev-certs
	bash infra/smoke-test.sh
