FROM node:20-slim

WORKDIR /app

COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/
COPY assessment-client/package*.json ./assessment-client/

RUN npm --prefix server ci --omit=dev \
  && npm --prefix client ci --include=dev \
  && npm --prefix assessment-client ci --include=dev

COPY scripts ./scripts
COPY server ./server
COPY client ./client
COPY assessment-client ./assessment-client

ARG VITE_API_URL=""
ARG VITE_API_BASE_URL=""
ARG VITE_ASSESSMENT_API_KEY=""
ARG VITE_ASSESSMENT_PORTAL_URL=""
ENV VITE_API_URL=$VITE_API_URL \
    VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_ASSESSMENT_API_KEY=$VITE_ASSESSMENT_API_KEY \
    VITE_ASSESSMENT_PORTAL_URL=$VITE_ASSESSMENT_PORTAL_URL

RUN npm --prefix client run build \
  && npm --prefix assessment-client run build \
  && rm -rf client/node_modules assessment-client/node_modules

RUN mkdir -p server/uploads/leaves server/uploads/avatars server/uploads/chat \
  && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV TRUST_PROXY=true
ENV PORT=5173

EXPOSE 5173

CMD ["node", "scripts/start-dev.js"]
