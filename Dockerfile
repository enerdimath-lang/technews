# For hosting it yourself. Vercel does not use this file.
#   docker build -t command-center .
#   docker run --env-file .env -p 3000:3000 command-center
# Run migrations once per release, before starting the new container:
#   docker run --env-file .env command-center npm run db:migrate
# NOTE: written for the 20-point audit and not yet built on this machine (Docker was not running).

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# postinstall runs "prisma generate", which only needs the schema.
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# The image already has an unprivileged "node" user; nothing runs as root.
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json /app/next.config.ts /app/prisma.config.ts /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/src ./src
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# "exec" form, so SIGTERM reaches Node directly and in-flight requests can finish.
CMD ["node", "node_modules/next/dist/bin/next", "start"]
