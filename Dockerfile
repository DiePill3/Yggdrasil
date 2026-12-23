# Yggdrasil als Container (P25), Anleitung: docs/NAS.md
# Läuft auf amd64 und arm64. Die Oberfläche ist auf beiden gleich, deshalb baut die erste Stufe immer auf dem
# Rechner, der baut (BUILDPLATFORM); nur die schlanke zweite Stufe gehört zum Zielgerät.

FROM --platform=$BUILDPLATFORM node:26-slim AS bau
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts index.html ./
COPY server ./server
COPY src ./src
RUN npm run build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=5178 \
    YGGDRASIL_HOST=0.0.0.0 \
    YGGDRASIL_DATA=/daten \
    YGGDRASIL_CONTAINER=1
# Der Server braucht nur sich selbst, die Regeln aus src/ (Node führt .ts direkt aus) und das Paket yaml.
# Prüffall dazu: npm run pruefen:docker
COPY LICENSE ./
COPY --from=bau /app/package.json ./package.json
COPY --from=bau /app/dist ./dist
COPY --from=bau /app/server ./server
COPY --from=bau /app/src/*.mjs /app/src/*.ts ./src/
COPY --from=bau /app/src/bibliothek ./src/bibliothek
COPY --from=bau /app/node_modules/yaml ./node_modules/yaml
RUN mkdir /daten /sicherung && chown node:node /daten /sicherung
USER node
VOLUME /daten
EXPOSE 5178
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 5178) + '/api/gesund').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# Direkt node statt „npm start“: npm reicht das Signal zum Beenden nicht zuverlässig weiter
CMD ["node", "server/index.mjs"]
