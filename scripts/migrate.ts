import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { closePool, createPool } from '../src/db/postgres.js';

const databaseUrlSchema = z.string().min(1, 'DATABASE_URL is required to run migrations.');

async function ensureMigrationsTable(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id bigserial PRIMARY KEY,
      filename text NOT NULL UNIQUE,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function run(): Promise<void> {
  const databaseUrl = databaseUrlSchema.parse(process.env.DATABASE_URL);
  const pool = createPool(databaseUrl);
  const client = await pool.connect();

  try {
    await ensureMigrationsTable(client);

    const migrationDir = path.resolve(process.cwd(), 'migrations');
    const files = (await fs.readdir(migrationDir)).filter((file) => file.endsWith('.sql')).sort();
    const appliedRows = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations ORDER BY filename');
    const applied = new Set(appliedRows.rows.map((row: { filename: string }) => row.filename));

    for (const file of files) {
      if (applied.has(file)) {
        continue;
      }

      const sql = await fs.readFile(path.join(migrationDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`Applied migration ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    client.release();
    await closePool(pool);
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
