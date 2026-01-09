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

# Install serve globally
RUN npm install -g serve

# Copy built files from build stage
COPY --from=build /app/dist ./dist

# Expose port (Railway will override with PORT env var)
EXPOSE 3000

# Use shell form to expand PORT variable; default to 3000 if not set
CMD serve dist -s -l ${PORT:-3000}
