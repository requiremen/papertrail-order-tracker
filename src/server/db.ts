import { PrismaClient } from '@prisma/client';

/**
 * One PrismaClient for the whole app. In `next dev`, modules are re-evaluated
 * on every hot reload; without caching on globalThis each reload would open a
 * new client (and new connections) until the database complains.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
