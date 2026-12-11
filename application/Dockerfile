FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /project/application
COPY application/package*.json ./
COPY application/prisma ./prisma
RUN npm ci
COPY application/ ./
COPY base.css home.css ../
RUN npm run build
USER node
EXPOSE 8080
CMD ["sh", "-c", "npm run db:deploy && exec npm start"]
