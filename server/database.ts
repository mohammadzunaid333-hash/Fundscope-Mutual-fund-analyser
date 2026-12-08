import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DB_DIR = path.resolve(process.cwd(), 'data', 'db');
const DB_PATH = path.join(DB_DIR, 'bluestock_mf.db');
const SCHEMA_PATH = path.resolve(process.cwd(), 'sql', 'schema.sql');

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  return DB_PATH;
}

export function getDb(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(DB_DIR, { recursive: true });
  fs.mkdirSync(path.resolve(process.cwd(), 'data', 'raw'), { recursive: true });
  fs.mkdirSync(path.resolve(process.cwd(), 'data', 'processed'), { recursive: true });

  const db = new Database(DB_PATH);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  if (fs.existsSync(SCHEMA_PATH)) {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    db.exec(schemaSql);
  } else {
    throw new Error(`SQL schema file not found at ${SCHEMA_PATH}`);
  }

  // Seed default configuration settings if absent
  const upsertSetting = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)
  `);
  upsertSetting.run('risk_free_rate', '0.065');
  upsertSetting.run('etl_schedule_cron', '0 20 * * 1-5');
  upsertSetting.run('etl_schedule_label', 'Weekdays at 8:00 PM IST');
  upsertSetting.run('benchmark_scheme_code', '120716');
  upsertSetting.run('annualization_convention', 'Calendar days / 365.25 for CAGR; 252 trading days for volatility & ratios');

  dbInstance = db;
  return db;
}

export function getSetting(key: string, fallback: string): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

export function getRiskFreeRate(): number {
  const raw = Number(getSetting('risk_free_rate', '0.065'));
  if (!Number.isFinite(raw) || raw < 0 || raw > 0.25) {
    return 0.065;
  }
  return raw;
}

export function getBenchmarkSchemeCode(): number {
  const raw = Number(getSetting('benchmark_scheme_code', '120716'));
  return Number.isInteger(raw) && raw > 0 ? raw : 120716;
}
