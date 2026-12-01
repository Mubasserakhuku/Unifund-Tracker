import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config({ override: true });

const directUrl =
  process.env.SUPABASE_DIRECT_URL?.trim() ||
  process.env.SUPABASE_DB_URL?.trim() ||
  process.env.DATABASE_URL?.trim();

const sqlHost = process.env.SQL_HOST?.trim() || '127.0.0.1';
const sqlPort = process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432;
const sqlDbName = process.env.SQL_DB_NAME?.trim() || 'postgres';
const user = process.env.SQL_ADMIN_USER?.trim() || process.env.SQL_USER?.trim() || 'postgres';
const password = process.env.SQL_ADMIN_PASSWORD ?? process.env.SQL_PASSWORD ?? '';
const isLocal = sqlHost === '127.0.0.1' || sqlHost === 'localhost';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: directUrl
    ? {
        url: directUrl,
      }
    : {
        host: sqlHost,
        port: Number.isFinite(sqlPort) ? sqlPort : 5432,
        user,
        password,
        database: sqlDbName,
        ssl: isLocal ? false : { rejectUnauthorized: false },
      },
  verbose: true,
});
