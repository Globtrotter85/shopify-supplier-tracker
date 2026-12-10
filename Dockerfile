FROM node:22-slim

WORKDIR /app

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npx prisma generate && npm run build

EXPOSE 3001
ENV NODE_ENV=production
ENV PORT=3001

CMD ["sh", "-c", "npx prisma db push && npm start"]
