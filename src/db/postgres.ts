import { Pool } from 'pg';

export type PostgresPool = Pool;

export function createPool(databaseUrl: string): Pool {
  return new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000
  });
}

export async function closePool(pool: Pool): Promise<void> {
  await pool.end();
}

