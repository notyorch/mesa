FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY app ./app
COPY diseno ./diseno
COPY marca ./marca
ENV NODE_ENV=production SEMBRAR_PRUEBA=0 HOST=0.0.0.0 PORT=3000
RUN mkdir -p /datos && chown node:node /datos
EXPOSE 3000
USER node
CMD ["node", "src/servidor.ts"]
