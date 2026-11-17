# Meal planner: React app + small Node server that talks to Mealie.
# Required environment variables at runtime: MEALIE_URL, MEALIE_API_TOKEN. Optional: PORT (default 8080).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
# The server only uses Node built-ins, so no node_modules are needed at runtime.
COPY --from=build /app/dist ./dist
COPY server ./server
COPY package.json ./
USER node
EXPOSE 8080
CMD ["node", "server/index.ts"]
