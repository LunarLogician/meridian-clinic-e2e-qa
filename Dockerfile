# Production image for Meridian Clinic (used by docker-compose.yml).
FROM node:22-alpine

WORKDIR /app

# Install dependencies first so Docker can cache this layer.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the source and build the React front end into dist/.
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# Apply database migrations, then start the server.
CMD ["sh", "-c", "npm run db:migrate && npm start"]
