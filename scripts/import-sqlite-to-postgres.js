import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool, types } from 'pg';
import { getDatabasePath } from '../server/db/database.js';

types.setTypeParser(20, value => Number(value));
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('Set DATABASE_URL to the target PostgreSQL database before importing.');

const sourcePath = getDatabasePath();
if (!fs.existsSync(sourcePath)) throw new Error(`SQLite source database not found: ${sourcePath}`);
const source = new DatabaseSync(sourcePath, { readOnly: true });
const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 10_000,
  ssl: process.env.PGSSL === 'disable' ? false : undefined,
});
const quote = value => `"${String(value).replaceAll('"', '""')}"`;

function orderedTables() {
  const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row => row.name);
  const dependencies = new Map(tables.map(name => [name, source.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all().map(row => row.table).filter(dep => tables.includes(dep))]));
  const result = []; const seen = new Set(); const visiting = new Set();
  function visit(name) {
    if (seen.has(name)) return;
    if (visiting.has(name)) throw new Error(`Foreign-key cycle found while preparing ${name}.`);
    visiting.add(name);
    for (const dependency of dependencies.get(name) || []) visit(dependency);
    visiting.delete(name); seen.add(name); result.push(name);
  }
  tables.forEach(visit);
  return result;
}

let client;
try {
  client = await pool.connect();
  await client.query('SELECT 1');
  await client.query('BEGIN');
  const tables = orderedTables();
  const sourceRows = new Map();

  for (const table of tables) {
    const targetExists = await client.query('SELECT to_regclass($1) AS table_name', [`public.${table}`]);
    if (!targetExists.rows[0]?.table_name) throw new Error(`Target table ${table} is missing. Run npm run db:migrate first.`);
    const columns = source.prepare(`PRAGMA table_info(${quote(table)})`).all().map(column => column.name);
    const rows = source.prepare(`SELECT * FROM ${quote(table)}`).all();
    sourceRows.set(table, { columns, rows });
    const targetCount = Number((await client.query(`SELECT COUNT(*) AS count FROM ${quote(table)}`)).rows[0].count);
    const migrationTable = table === 'schema_migrations';
    const seedTable = table === 'subscription_plans';
    if (targetCount > 0 && !migrationTable && !seedTable && rows.length > 0) {
      throw new Error(`Target table ${table} already contains data. Import stopped without changing PostgreSQL.`);
    }
  }

  await client.query('ALTER TABLE articles DISABLE TRIGGER articles_revision_change');
  await client.query('ALTER TABLE feature_content DISABLE TRIGGER feature_content_revision_change');
  const copied = [];
  for (const table of tables) {
    const { columns, rows } = sourceRows.get(table);
    if (!rows.length) continue;
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
    const sql = `INSERT INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
    let count = 0;
    for (const row of rows) {
      const result = await client.query(sql, columns.map(column => row[column]));
      count += result.rowCount || 0;
    }
    copied.push(`${table}: ${count}`);
  }

  for (const table of tables) {
    const { columns } = sourceRows.get(table);
    if (!columns.includes('id')) continue;
    const sequence = (await client.query('SELECT pg_get_serial_sequence($1, $2) AS name', [`public.${table}`, 'id'])).rows[0]?.name;
    if (sequence) {
      const stats = (await client.query(`SELECT COALESCE(MAX(${quote('id')}), 1) AS maximum, COUNT(*) > 0 AS has_rows FROM ${quote(table)}`)).rows[0];
      await client.query('SELECT setval($1::regclass, $2, $3)', [sequence, stats.maximum, stats.has_rows]);
    }
  }

  await client.query('ALTER TABLE articles ENABLE TRIGGER articles_revision_change');
  await client.query('ALTER TABLE feature_content ENABLE TRIGGER feature_content_revision_change');
  await client.query('COMMIT');
  console.log(`SQLite data imported to PostgreSQL from ${path.basename(sourcePath)}.`);
  console.log(copied.join('\n'));
} catch (error) {
  await client?.query('ROLLBACK').catch(() => {});
  console.error('SQLite to PostgreSQL import failed; transaction was rolled back:', error.message);
  process.exitCode = 1;
} finally {
  client?.release();
  source.close();
  await pool.end();
}
