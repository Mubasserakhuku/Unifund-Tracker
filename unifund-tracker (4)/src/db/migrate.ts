import dotenv from 'dotenv';
dotenv.config({ override: true });
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { createAdminPool, isPostgresConfigured } from './index.ts';

async function runMigrations() {
  if (!isPostgresConfigured()) {
    throw new Error(
      'Supabase PostgreSQL credentials (SUPABASE_DB_URL / DATABASE_URL or SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) must be configured before running migrations.'
    );
  }

  const adminPool = createAdminPool();
  try {
    const adminDb = drizzle(adminPool);
    const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
    console.log(`Applying Supabase PostgreSQL migrations from ${migrationsFolder}...`);
    await migrate(adminDb, { migrationsFolder });
    console.log('Supabase PostgreSQL migrations applied successfully.');
  } finally {
    await adminPool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
