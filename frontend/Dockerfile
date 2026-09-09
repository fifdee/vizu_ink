# Build stage
FROM node:20-alpine as build

WORKDIR /app

# Accept build-time argument for API URL
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build the app (Vite will embed VITE_API_URL during build)
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Copy package files for production deps
COPY package*.json ./

# Install production dependencies (Express, Proxy)
RUN npm ci --only=production

# Copy built files from build stage
COPY --from=build /app/dist ./dist

# Copy server script
COPY server.js backendProxy.js ./

# Expose port (Railway will override with PORT env var)
EXPOSE 3000

# Start Express server
CMD ["node", "server.js"]
