import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, types } from 'pg';

const transactionContext = new AsyncLocalStorage();
types.setTypeParser(20, value => Number(value));

export function getDatabasePath() {
  return path.resolve(process.env.MEHRANA_DB_PATH || 'server/data/mehrana.sqlite');
}

function parameterize(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createPostgresDatabase(pool) {
  async function query(sql, values = []) {
    const connection = transactionContext.getStore() || pool;
    const statement = parameterize(sql);
    return values.length ? connection.query(statement, values) : connection.query(statement);
  }

  return {
    dialect: 'postgres',
    prepare(sql) {
      return {
        get: async (...values) => (await query(sql, values)).rows[0],
        all: async (...values) => (await query(sql, values)).rows,
        run: async (...values) => {
          const statement = sql.trim().replace(/;+\s*$/, '');
          const insert = /^INSERT\b/i.test(statement);
          const result = await query(insert && !/\bRETURNING\b/i.test(statement) ? `${statement} RETURNING *` : statement, values);
          return { lastInsertRowid: result.rows[0]?.id, changes: result.rowCount || 0 };
        },
      };
    },
    exec: sql => query(sql),
    async transaction(callback) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await transactionContext.run(client, () => callback(this));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

function createSqliteDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  return {
    dialect: 'sqlite',
    prepare(sql) {
      const statement = database.prepare(sql);
      return {
        get: async (...values) => statement.get(...values),
        all: async (...values) => statement.all(...values),
        run: async (...values) => {
          const result = statement.run(...values);
          return { lastInsertRowid: result.lastInsertRowid, changes: result.changes };
        },
      };
    },
    exec: async sql => database.exec(sql),
    async transaction(callback) {
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = await callback(this);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
}

export async function openDatabase() {
  const connectionString = process.env.DATABASE_URL;
  const postgresConfigured = Boolean(connectionString || process.env.PGHOST || process.env.MEHRANA_DATABASE === 'postgres');
  if (postgresConfigured) {
    const missing = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD']
      .filter(name => !process.env[name]);
    if (!connectionString && missing.length) {
      throw new Error(`PostgreSQL configuration is missing: ${missing.join(', ')}. Set DATABASE_URL or all PG* variables.`);
    }
    const pool = new Pool({
      ...(connectionString ? { connectionString } : {
        host: process.env.PGHOST,
        port: Number(process.env.PGPORT || 5432),
        database: process.env.PGDATABASE,
        user: process.env.PGUSER,
        password: process.env.PGPASSWORD,
      }),
      max: Number(process.env.PG_POOL_MAX || 10),
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      ssl: process.env.PGSSL === 'disable' ? false : process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : undefined,
    });
    try {
      await pool.query('SELECT 1');
    } catch (error) {
      await pool.end();
      throw new Error(`Could not connect to PostgreSQL: ${error.message}`);
    }
    return createPostgresDatabase(pool);
  }

  if (process.env.NODE_ENV === 'production' || process.env.MEHRANA_DATABASE === 'postgres') {
    throw new Error('PostgreSQL is required here. Configure DATABASE_URL before starting Mehrana.');
  }

  return createSqliteDatabase(getDatabasePath());
}
