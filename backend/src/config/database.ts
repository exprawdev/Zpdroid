
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

import { env } from "./env.js";

export const database = new Pool({
  host: env.DATABASE_HOST,
  port: env.DATABASE_PORT,
  database: env.DATABASE_NAME,
  user: env.DATABASE_USER,
  password: env.DATABASE_PASSWORD,

  ssl: env.DATABASE_SSL
    ? { rejectUnauthorized: true }
    : false,

  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: "zpdroid-backend"
});

database.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

export async function connectDatabase(): Promise<void> {
  const client: PoolClient = await database.connect();

  try {
    await client.query("SELECT 1");
  } finally {
    client.release();
  }
}

export async function checkDatabase(): Promise<boolean> {
  try {
    await database.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  await database.end();
}

export async function queryDatabase<
  T extends QueryResultRow = QueryResultRow
>(
  sql: string,
  parameters: unknown[] = []
): Promise<QueryResult<T>> {
  return database.query<T>(sql, parameters);
}
