import pg from 'pg';

// Tipos de PostgreSQL -> JavaScript, para devolver lo mismo que la app guardaba en localStorage
pg.types.setTypeParser(20, (v) => Number(v));        // BIGINT -> número (los ids caben de sobra)
pg.types.setTypeParser(1700, (v) => Number(v));      // NUMERIC (lat/lng) -> número
pg.types.setTypeParser(1082, (v) => v);              // DATE -> 'YYYY-MM-DD' tal cual

export const pool = new pg.Pool({
  host: process.env.PGHOST || '127.0.0.1',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'kliniken_crm',
  user: process.env.PGUSER || 'crm_api',
  password: process.env.PGPASSWORD,
  max: 5, // el VPS comparte PostgreSQL con Odoo: pocas conexiones
});

export const q = (text, params) => pool.query(text, params);

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
