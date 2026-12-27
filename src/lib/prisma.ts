import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Ensures Supabase Pooler URLs on serverless runtimes use the Transaction Pooler
 * (port 6543 with pgbouncer=true) rather than the low-capacity Session Pooler (port 5432)
 * which triggers MaxClientsInSessionMode HTTP 500 spikes under concurrent Vercel requests.
 */
function resolveRuntimeDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (
      u.hostname.endsWith(".pooler.supabase.com") &&
      (u.port === "5432" || u.port === "")
    ) {
      u.port = "6543";
      u.searchParams.set("pgbouncer", "true");
      if (!u.searchParams.has("connection_limit")) {
        u.searchParams.set("connection_limit", "1");
      }
      if (!u.searchParams.has("pool_timeout")) {
        u.searchParams.set("pool_timeout", "20");
      }
      return u.toString();
    }
    return raw;
  } catch {
    return raw;
  }
}

const runtimeUrl = resolveRuntimeDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeUrl ? { datasources: { db: { url: runtimeUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

globalForPrisma.prisma = prisma;
