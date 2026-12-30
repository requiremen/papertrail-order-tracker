/**
 * Loads data/orders.json into the database.
 * Run with `npm run setup` (applies migrations first) or `npm run db:seed`.
 *
 * Re-running resets the demo data: it wipes orders and their history, then
 * imports the file again. That is the only place history rows are ever
 * deleted, and it is a development tool, not an app feature.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { validateImport } from '../src/domain/importOrders';

const SEED_FILE = path.join(__dirname, '..', 'data', 'orders.json');

async function main() {
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(SEED_FILE, 'utf8'));
  } catch (error) {
    console.error(`Could not read ${SEED_FILE}: ${(error as Error).message}`);
    process.exitCode = 1;
    return;
  }

  const { orders, problems } = validateImport(json);

  if (problems.length > 0) {
    console.log(`\nSeed data report (${problems.length} problems):`);
    for (const p of problems) {
      console.log(`  [${p.severity.toUpperCase().padEnd(7)}] row ${p.row} ${p.reference ?? '(no ref)'}: ${p.message}`);
    }
  }

  const prisma = new PrismaClient();
  try {
    // $transaction([...]) runs these queries in one database transaction:
    // either the whole reset + import succeeds, or nothing changes.
    await prisma.$transaction([
      prisma.orderHistory.deleteMany(),
      prisma.order.deleteMany(),
      prisma.order.createMany({ data: orders }),
    ]);
  } finally {
    await prisma.$disconnect();
  }

  const skipped = problems.filter((p) => p.severity === 'error').map((p) => p.row);
  console.log(`\nImported ${orders.length} orders; skipped ${new Set(skipped).size} rows with errors.\n`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
