FROM oven/bun:1

RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy manifests first so the install layer is cached
COPY package.json bun.lock* bun.lockb* ./
RUN bun install --frozen-lockfile

COPY . .

EXPOSE 3000

CMD ["sh", "-c", "bunx prisma db push --accept-data-loss && bunx prisma generate && bun run start:dev"]