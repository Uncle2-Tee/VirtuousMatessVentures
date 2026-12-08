import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis;

function pooledDatabaseUrl(databaseUrl) {
  if (!databaseUrl) return undefined;
  const url = new URL(databaseUrl);
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "5");
  if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", "20");
  return url.toString();
}

const configuredDatabaseUrl = process.env.NODE_ENV === "production"
  ? process.env.DATABASE_URL
  : process.env.DATABASE_URL || process.env.DIRECT_URL;
const databaseUrl = pooledDatabaseUrl(configuredDatabaseUrl);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(databaseUrl ? {
    datasources: {
      db: { url: databaseUrl },
    },
  } : undefined);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
