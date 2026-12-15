FROM node:24-slim
# Metadatos OCI. VERSION y REVISION los pasa el workflow de release (docker build --build-arg VERSION=0.1.0 --build-arg REVISION=<sha>).
# Sin LICENSE en el repo todavía, así que no se declara org.opencontainers.image.licenses.
ARG VERSION=dev
ARG REVISION=desconocida
LABEL org.opencontainers.image.title="Mesa" \
      org.opencontainers.image.description="Mesa: paga cada quien lo suyo con CoDi. Una cuenta por mesa." \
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
# Verificación TLS opcional (docker compose run --rm verificar-tls); Mesa no la necesita para funcionar.
COPY scripts/verificar-tls.ts ./scripts/verificar-tls.ts
# La base vive en el volumen /datos (ver docker-compose.yml). Se escucha en 0.0.0.0 dentro del contenedor; quien publica el puerto decide quién llega (docs/seguridad.md).
ENV NODE_ENV=production SEMBRAR_PRUEBA=0 HOST=0.0.0.0 PORT=3000 DB_PATH=/datos/mesa.db
RUN mkdir -p /datos && chown node:node /datos
VOLUME /datos
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/servidor.ts"]
