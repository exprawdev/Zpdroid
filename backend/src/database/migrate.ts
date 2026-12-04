
import { database } from "../config/database.js";
import { initialSchema } from "./migrations/001_initial_schema.js";

interface Migration {
  id: string;
  up: string;
  down: string;
}

const migrations: Migration[] = [
  initialSchema
];

export async function runMigrations(): Promise<void> {
  const client = await database.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(150) PRIMARY KEY,
        executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const migration of migrations) {
      const existing = await client.query(
        "SELECT id FROM schema_migrations WHERE id = $1",
        [migration.id]
      );

      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      await client.query("BEGIN");

      try {
        await client.query(migration.up);

        await client.query(
          "INSERT INTO schema_migrations (id) VALUES ($1)",
          [migration.id]
        );

        await client.query("COMMIT");

        console.info(`Migration completed: ${migration.id}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    client.release();
  }
}

export async function rollbackLastMigration(): Promise<void> {
  const client = await database.connect();

  try {
    const result = await client.query<{
      id: string;
    }>(
      `SELECT id
       FROM schema_migrations
       ORDER BY executed_at DESC
       LIMIT 1`
    );

    const lastMigration = migrations.find(
      (migration) => migration.id === result.rows[0]?.id
    );

    if (!lastMigration) {
      console.info("No migration available to rollback");
      return;
    }

    await client.query("BEGIN");

    try {
      await client.query(lastMigration.down);

      await client.query(
        "DELETE FROM schema_migrations WHERE id = $1",
        [lastMigration.id]
      );

      await client.query("COMMIT");

      console.info(`Migration rolled back: ${lastMigration.id}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}
