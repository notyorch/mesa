# Caddy oficial (binario estático), fijado por digest del índice multi-arquitectura de caddy:2-alpine (consultado con `docker buildx imagetools inspect caddy:2-alpine`).
FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS caddy

FROM node:24-slim
# Metadatos OCI. VERSION y REVISION los pasa el workflow de release (docker build --build-arg VERSION=0.2.0 --build-arg REVISION=<sha>).
# Sin LICENSE en el repo todavía, así que no se declara org.opencontainers.image.licenses.
ARG VERSION=dev
ARG REVISION=desconocida
LABEL org.opencontainers.image.title="Mesa" \
      org.opencontainers.image.description="Mesa: paga cada quien lo suyo con CoDi. Una cuenta por mesa. Imagen todo en uno: Mesa y Caddy." \
      org.opencontainers.image.source="https://github.com/notyorch/mesa" \
      org.opencontainers.image.url="https://github.com/notyorch/mesa" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY src ./src
COPY app ./app
COPY diseno ./diseno
COPY marca ./marca
# Verificación TLS opcional (mesa-verificar-tls); Mesa no la necesita para funcionar.
COPY scripts/verificar-tls.ts ./scripts/verificar-tls.ts
# Arranque todo en uno: Mesa y Caddy en un solo contenedor (README, "Instalar en un minuto").
COPY docker ./docker
COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
# Caddy escucha en 80 y 443 como usuario sin privilegios: cap_net_bind_service en su binario (libcap2-bin solo se usa para esto).
RUN apt-get update \
 && apt-get install -y --no-install-recommends libcap2-bin \
 && setcap cap_net_bind_service=+ep /usr/local/bin/caddy \
 && apt-get purge -y libcap2-bin \
 && apt-get autoremove -y \
 && rm -rf /var/lib/apt/lists/* \
 && for n in tokens respaldar verificar-tls; do ln -s /app/docker/mesa-$n /usr/local/bin/mesa-$n; done
# Un solo volumen /datos: base (mesa.db), secretos generados (secretos.env), certificados de Caddy (caddy/) y respaldos (respaldos/).
# Con el proxy interno (por omisión) Mesa escucha solo en 127.0.0.1 y Caddy publica 80 y 443.
# Con MESA_PROXY_INTERNO=0 Mesa escucha en 0.0.0.0:3000 y quien publica el puerto decide quién llega (docs/seguridad.md).
ENV NODE_ENV=production SEMBRAR_PRUEBA=0 HOST=0.0.0.0 PORT=3000 DB_PATH=/datos/mesa.db
RUN mkdir -p /datos && chown node:node /datos
VOLUME /datos
EXPOSE 80 443
USER node
HEALTHCHECK --interval=30s --timeout=8s --start-period=30s --retries=3 \
  CMD ["node", "docker/herramientas.ts", "salud"]
CMD ["node", "docker/arranque.ts"]
