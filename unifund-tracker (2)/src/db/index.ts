import dotenv from 'dotenv';
dotenv.config({ override: true });
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionString(): string | undefined {
  const url =
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.SUPABASE_DIRECT_URL?.trim();
  return url || undefined;
}

function getAdminConnectionString(): string | undefined {
  const url =
    process.env.SUPABASE_DIRECT_URL?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.DATABASE_URL?.trim();
  return url || undefined;
}

function resolveSslOption(target?: string): PoolConfig['ssl'] {
  const explicit = process.env.SQL_SSL?.trim().toLowerCase();
  if (explicit === 'false' || explicit === '0' || explicit === 'disable') {
    return false;
  }
  if (explicit === 'true' || explicit === '1' || explicit === 'require') {
    return { rejectUnauthorized: false };
  }
  const value = (target ?? '').toLowerCase();
  if (!value || value.includes('127.0.0.1') || value.includes('localhost')) {
    return false;
  }
  if (value.includes('sslmode=disable')) {
    return false;
  }
  // Supabase (*.supabase.co / *.pooler.supabase.com) and remote hosted PostgreSQL require TLS
  return { rejectUnauthorized: false };
}

export function isPostgresConfigured(): boolean {
  if (getConnectionString()) {
    return true;
  }
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_USER?.trim() &&
      process.env.SQL_PASSWORD !== undefined &&
      process.env.SQL_PASSWORD !== '' &&
      process.env.SQL_DB_NAME?.trim()
  );
}

function buildPoolConfig(useAdmin = false): PoolConfig {
  const connStr = useAdmin ? getAdminConnectionString() : getConnectionString();
  if (connStr) {
    return {
      connectionString: connStr,
      ssl: resolveSslOption(connStr),
      max: useAdmin ? 3 : 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
    };
  }

  const host = process.env.SQL_HOST;
  const port = process.env.SQL_PORT ? Number(process.env.SQL_PORT) : undefined;
  return {
    host,
    port: Number.isFinite(port) ? port : 5432,
    user: useAdmin ? process.env.SQL_ADMIN_USER || process.env.SQL_USER : process.env.SQL_USER,
    password: useAdmin
      ? process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD
      : process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME || 'postgres',
    ssl: resolveSslOption(host),
    max: useAdmin ? 3 : 10,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig(false));
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

type DrizzleInstance = ReturnType<typeof drizzle<typeof schema>>;
let drizzleInstance: DrizzleInstance | null = null;

export function getDb(): DrizzleInstance {
  if (!drizzleInstance) {
    drizzleInstance = drizzle(createPool(), { schema });
  }
  return drizzleInstance;
}

export const db: DrizzleInstance = new Proxy({} as DrizzleInstance, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export function createAdminPool(): Pool {
  return new Pool(buildPoolConfig(true));
}
