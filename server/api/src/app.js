import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import bcrypt from 'bcryptjs';
import { q, tx } from './db.js';
import {
  VENDOR_SQL, CLIENT_SQL, VISIT_SQL, vendorColumns, clientColumns, visitColumns,
  insertSql, updateSql, savePhones, saveNewEdits, existingUserId, getOne,
} from './repo.js';
import { ensurePushTables, pushRoutes } from './push.js';
import { mergeVisit, ensureHistory } from './merge.js';
import { ensureBackupTables, backupRoutes } from './backup.js';
import { ensureNotesTable, migrateAllNotes, moveNotesToTable, loadLog, saveEntries, pruneEntries, takeLog } from './notes.js';

const ADMIN = 'Administrador';
const LEADER = 'Jefe de Equipo';
// Ajustes generales que decide el administrador y aplican a todos los teléfonos
const SETTING_DEFAULTS = { showLocationsToLeaders: false };

export function buildApp({ logger = true } = {}) {
  const app = Fastify({ logger, bodyLimit: 20 * 1024 * 1024 }); // el import trae todos los datos de un teléfono

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET falta o es muy corto (mínimo 32 caracteres)');
  }
  const origins = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  app.register(cors, { origin: origins.length ? origins : false, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  app.register(jwt, { secret: process.env.JWT_SECRET, sign: { expiresIn: '30d' } });

  const auth = async (req) => {
    await req.jwtVerify();
    const { rows } = await q('SELECT id, role, is_active, full_name FROM users WHERE id = $1', [req.user.id]);
    if (!rows[0] || !rows[0].is_active) throw Object.assign(new Error('Usuario inactivo'), { statusCode: 401 });
    req.me = rows[0];
  };
  const onlyRoles = (...roles) => async (req) => {
    await auth(req);
    if (!roles.includes(req.me.role)) throw Object.assign(new Error('Sin permiso'), { statusCode: 403 });
  };
  const signFor = (u) => app.jwt.sign({ id: u.id, role: u.role });

  // Tablas nuevas que se agregan solas al arrancar (no hace falta correr SQL a mano en el VPS)
  app.addHook('onReady', async () => {
    await q(`CREATE TABLE IF NOT EXISTS app_settings (
      key        TEXT PRIMARY KEY,
      value      JSONB NOT NULL,
      updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await ensurePushTables();
    await ensureBackupTables();
    // Si el historial no se puede crear, la API sigue funcionando y lo avisa en el registro
    await ensureNotesTable();
    try { await ensureHistory(); } catch (e) { app.log.error(e, 'No se pudo activar el historial de cambios'); }
    // Notas viejas (details.log o bitácora de texto) a su tabla; solo hace algo la primera vez
    const moved = await tx((db) => migrateAllNotes(db));
    if (moved) app.log.info(`Notas pasadas a la tabla activity_notes: ${moved} actividades`);
  });
  pushRoutes(app, auth);
  backupRoutes(app);
  const loadSettings = async () => {
    const { rows } = await q('SELECT key, value FROM app_settings');
    return { ...SETTING_DEFAULTS, ...Object.fromEntries(rows.filter((r) => r.key in SETTING_DEFAULTS).map((r) => [r.key, r.value])) };
  };

  app.get('/health', async () => {
    await q('SELECT 1');
    return { ok: true };
  });

  // ---------- Acceso ----------
  // La pantalla de inicio muestra los perfiles para elegir (como hoy); solo datos públicos
  app.get('/auth/profiles', async () => {
    const { rows } = await q(`${VENDOR_SQL} WHERE is_active ORDER BY full_name`);
    return { setupNeeded: rows.length === 0, profiles: rows.map(({ id, fullName, initials, role }) => ({ id, fullName, initials, role })) };
  });

  // Primer administrador: solo funciona mientras la tabla de usuarios esté vacía
  app.post('/auth/setup', async (req, reply) => {
    const b = req.body || {};
    if (!b.name || !b.password || String(b.password).length < 6) return reply.code(400).send({ error: 'Nombre y contraseña (mínimo 6) son obligatorios' });
    const user = await tx(async (db) => {
      const { rows } = await db.query('SELECT count(*)::int AS n FROM users');
      if (rows[0].n > 0) return null;
      const cols = { ...vendorColumns({ ...b, role: ADMIN }), password_hash: await bcrypt.hash(String(b.password), 10) };
      const { rows: [r] } = await db.query(insertSql('users', cols));
      return getOne(db, VENDOR_SQL, r.id);
    });
    if (!user) return reply.code(409).send({ error: 'Ya existe un administrador' });
    return { token: signFor(user), user };
  });

  app.post('/auth/login', async (req, reply) => {
    const { userId, password } = req.body || {};
    const { rows } = await q('SELECT id, role, password_hash, is_active FROM users WHERE id = $1', [Number(userId) || 0]);
    const u = rows[0];
    if (!u || !u.is_active || !(await bcrypt.compare(String(password || ''), u.password_hash))) {
      return reply.code(401).send({ error: 'Usuario o contraseña incorrectos' });
    }
    return { token: signFor(u), user: await getOne({ query: q }, VENDOR_SQL, u.id) };
  });

  // ---------- Carga inicial: lo mismo que la app tenía en localStorage ----------
  app.get('/bootstrap', { preHandler: auth }, async (req) => {
    const [vendors, clients, visits, settings] = await Promise.all([
      q(`${VENDOR_SQL} ORDER BY full_name`),
      q(`${CLIENT_SQL} ORDER BY c.name`),
      q(`${VISIT_SQL} ORDER BY a.date DESC, a.time DESC NULLS LAST`),
      loadSettings(),
    ]);
    return { me: vendors.rows.find((v) => v.id === req.me.id), vendors: vendors.rows, clients: clients.rows, visits: visits.rows, settings };
  });

  // ---------- Ajustes generales (solo el administrador los cambia) ----------
  app.put('/settings', { preHandler: onlyRoles(ADMIN) }, async (req, reply) => {
    const b = req.body || {};
    const keys = Object.keys(b).filter((k) => k in SETTING_DEFAULTS);
    if (!keys.length) return reply.code(400).send({ error: 'Ajuste desconocido' });
    for (const k of keys) {
      if (typeof b[k] !== typeof SETTING_DEFAULTS[k]) return reply.code(400).send({ error: `Valor inválido para ${k}` });
      await q(`INSERT INTO app_settings (key, value, updated_by) VALUES ($1, $2, $3)
               ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [k, JSON.stringify(b[k]), req.me.id]);
    }
    return loadSettings();
  });

  // ---------- Usuarios ----------
  app.post('/vendors', { preHandler: onlyRoles(ADMIN, LEADER) }, async (req, reply) => {
    const b = req.body || {};
    if (b.role === ADMIN && req.me.role !== ADMIN) return reply.code(403).send({ error: 'Solo un administrador crea administradores' });
    if (!b.password || String(b.password).length < 4) return reply.code(400).send({ error: 'La contraseña es obligatoria (mínimo 4)' });
    const cols = { ...vendorColumns(b), password_hash: await bcrypt.hash(String(b.password), 10) };
    try {
      const { rows: [r] } = await q(insertSql('users', cols));
      return getOne({ query: q }, VENDOR_SQL, r.id);
    } catch (e) {
      if (e.code === '23505') return reply.code(409).send({ error: 'Ese usuario ya existe' });
      throw e;
    }
  });

  app.put('/vendors/:id', { preHandler: onlyRoles(ADMIN, LEADER) }, async (req, reply) => {
    const id = Number(req.params.id);
    const cols = vendorColumns(req.body || {});
    if (cols.role === ADMIN && req.me.role !== ADMIN) return reply.code(403).send({ error: 'Sin permiso' });
    const { rows } = await q(updateSql('users', id, cols));
    if (!rows[0]) return reply.code(404).send({ error: 'No existe' });
    return getOne({ query: q }, VENDOR_SQL, id);
  });

  app.put('/vendors/:id/password', { preHandler: auth }, async (req, reply) => {
    const id = Number(req.params.id);
    const isSelf = id === req.me.id;
    if (!isSelf && ![ADMIN, LEADER].includes(req.me.role)) return reply.code(403).send({ error: 'Sin permiso' });
    const pass = String(req.body?.password || '');
    if (pass.length < 4) return reply.code(400).send({ error: 'Contraseña muy corta' });
    await q('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(pass, 10), id]);
    return { ok: true };
  });

  // Reasignar todos los clientes de un vendedor a otro
  app.post('/vendors/:id/transfer-clients', { preHandler: onlyRoles(ADMIN, LEADER) }, async (req) => {
    const { rowCount } = await q('UPDATE clients SET user_id = $1 WHERE user_id = $2', [Number(req.body?.targetId), Number(req.params.id)]);
    return { moved: rowCount };
  });

  // ---------- Clientes ----------
  app.post('/clients', { preHandler: auth }, async (req) => {
    const b = req.body || {};
    return tx(async (db) => {
      const cols = clientColumns({ ...b, vendorId: b.vendorId ?? req.me.id });
      cols.user_id = await existingUserId(db, cols.user_id);
      cols.transfer_to_id = await existingUserId(db, cols.transfer_to_id);
      const { rows: [r] } = await db.query(insertSql('clients', cols));
      await savePhones(db, r.id, b.phones);
      return getOne(db, CLIENT_SQL, r.id);
    });
  });

  app.put('/clients/:id', { preHandler: auth }, async (req, reply) => {
    const id = Number(req.params.id);
    const b = req.body || {};
    return tx(async (db) => {
      await db.query("SELECT set_config('kliniken.user_id', $1, true)", [String(req.me.id)]);
      const cols = clientColumns(b);
      cols.user_id = await existingUserId(db, cols.user_id);
      cols.transfer_to_id = await existingUserId(db, cols.transfer_to_id);
      const { rows } = await db.query(updateSql('clients', id, cols));
      if (!rows[0]) return reply.code(404).send({ error: 'No existe' });
      if (b.phones) await savePhones(db, id, b.phones);
      if (b.editHistory) await saveNewEdits(db, id, b.editHistory);
      return getOne(db, CLIENT_SQL, id);
    });
  });

  // ---------- Actividades ----------
  app.post('/visits', { preHandler: auth }, async (req, reply) => {
    const cols = { ...visitColumns({ vendorId: req.me.id, ...req.body }), created_by_id: req.me.id };
    if (!cols.partner_id) return reply.code(400).send({ error: 'Falta clientId' });
    const log = takeLog(cols);
    const id = await tx(async (db) => {
      const { rows: [r] } = await db.query(insertSql('activities', cols));
      await moveNotesToTable(db, r.id, log);
      return r.id;
    });
    return getOne({ query: q }, VISIT_SQL, id);
  });

  app.put('/visits/:id', { preHandler: auth }, async (req, reply) => {
    const id = Number(req.params.id);
    const incoming = visitColumns(req.body || {});
    if (!incoming.partner_id) delete incoming.partner_id;
    // Se junta con lo guardado: una copia vieja de otro teléfono no borra notas ni desatiende eventos
    const found = await tx(async (db) => {
      await db.query("SELECT set_config('kliniken.user_id', $1, true)", [String(req.me.id)]);
      const { rows: [cur] } = await db.query(
        `SELECT partner_id, user_id, type, status, notes, details, closed_at, closing_lat, closing_lng, check_in_at,
                date::text AS date, time::text AS time, parent_id
           FROM activities WHERE id = $1 FOR UPDATE`, [id]);
      if (!cur) return false;
      cur.details = { ...(cur.details || {}), log: await loadLog(db, id) };
      const changed = Array.isArray(req.body?._changed) ? new Set(req.body._changed.map(String)) : null;
      const cols = { ...mergeVisit(cur, incoming, changed), updated_at: new Date() };
      // Las notas van a su tabla; details guarda solo los demás campos
      const log = cols.details?.log || [];
      await saveEntries(db, id, log);
      await pruneEntries(db, id, log);
      if (cols.details) delete cols.details.log;
      await db.query(updateSql('activities', id, cols));
      return true;
    });
    if (!found) return reply.code(404).send({ error: 'No existe' });
    return getOne({ query: q }, VISIT_SQL, id);
  });

  // "Limpiar base de datos de clientes" de Ajustes
  app.delete('/clients', { preHandler: onlyRoles(ADMIN) }, async () => {
    await tx(async (db) => {
      await db.query('DELETE FROM activities');
      await db.query('DELETE FROM clients');
    });
    return { ok: true };
  });

  // ---------- Importar lo que hoy vive en los teléfonos ----------
  // Acepta el mismo "código de sincronización" que genera la app (base64 de {vendedores, clientes, visitas})
  // o el JSON directo. Usa legacy_id para no duplicar si se importa dos veces.
  app.post('/import', { preHandler: onlyRoles(ADMIN) }, async (req, reply) => {
    let data = req.body || {};
    if (typeof data.code === 'string') {
      try { data = JSON.parse(decodeURIComponent(Buffer.from(data.code, 'base64').toString('latin1'))); }
      catch { return reply.code(400).send({ error: 'El código no es válido' }); }
    }
    return tx((db) => importLegacy(db, data));
  });

  app.setErrorHandler((err, req, reply) => {
    const code = err.statusCode || 500;
    if (code >= 500) req.log.error(err);
    reply.code(code).send({ error: code >= 500 ? 'Error del servidor' : err.message });
  });

  return app;
}

// La app guarda la contraseña como btoa(encodeURIComponent(pass)); la recuperamos para pasarla a bcrypt
export function legacyPassword(saved) {
  if (!saved) return '123'; // mismo valor por defecto que usa la app hoy
  try {
    const plain = decodeURIComponent(Buffer.from(saved, 'base64').toString('latin1'));
    if (Buffer.from(encodeURIComponent(plain), 'latin1').toString('base64') === saved) return plain;
  } catch { /* no era base64: era texto plano */ }
  return String(saved);
}

export async function importLegacy(db, data) {
  const stats = { vendors: 0, clients: 0, visits: 0, skipped: 0 };
  const vendorMap = new Map();
  const clientMap = new Map();
  const mapId = async (table, map, legacyId) => {
    if (legacyId === null || legacyId === undefined || legacyId === '') return null;
    if (map.has(Number(legacyId))) return map.get(Number(legacyId));
    const { rows } = await db.query(`SELECT id FROM ${table} WHERE legacy_id = $1`, [Number(legacyId)]);
    if (rows[0]) map.set(Number(legacyId), rows[0].id);
    return rows[0]?.id ?? null;
  };

  for (const v of data.vendedores || []) {
    if (await mapId('users', vendorMap, v.id)) { stats.skipped++; continue; }
    const cols = { ...vendorColumns(v), manager_id: null, legacy_id: Number(v.id) || null,
      password_hash: await bcrypt.hash(legacyPassword(v.password), 10) };
    const dup = await db.query('SELECT id FROM users WHERE lower(full_name) = lower($1)', [`${cols.name} ${cols.last_name}`.trim()]);
    if (dup.rows[0]) { vendorMap.set(Number(v.id), dup.rows[0].id); stats.skipped++; continue; }
    const { rows: [r] } = await db.query(insertSql('users', cols));
    vendorMap.set(Number(v.id), r.id);
    stats.vendors++;
  }
  for (const v of data.vendedores || []) { // jefes, una vez que todos existen
    const id = await mapId('users', vendorMap, v.id);
    const mgr = await mapId('users', vendorMap, v.managerId);
    if (id && mgr) await db.query('UPDATE users SET manager_id = $1 WHERE id = $2', [mgr, id]);
  }

  for (const c of data.clientes || []) {
    if (await mapId('clients', clientMap, c.id)) { stats.skipped++; continue; }
    const cols = { ...clientColumns(c), legacy_id: Number(c.id) || null,
      user_id: await mapId('users', vendorMap, c.vendorId),
      transfer_to_id: await mapId('users', vendorMap, c.transferStatusId) };
    if (c.createdAt && !Number.isNaN(Date.parse(c.createdAt))) cols.created_at = new Date(c.createdAt);
    const { rows: [r] } = await db.query(insertSql('clients', cols));
    clientMap.set(Number(c.id), r.id);
    await savePhones(db, r.id, c.phones);
    for (const e of c.editHistory || []) {
      if (!Array.isArray(e.details) || !e.details.length) continue;
      await db.query('INSERT INTO client_edits (partner_id, editor_id, editor_name, details, edited_at) VALUES ($1,$2,$3,$4,$5)',
        [r.id, await mapId('users', vendorMap, e.editorId), e.editorName || null, e.details.map(String), new Date(e.date || Date.now())]);
    }
    stats.clients++;
  }

  for (const v of data.visitas || []) {
    const { rows: seen } = await db.query('SELECT id FROM activities WHERE legacy_id = $1', [Number(v.id) || 0]);
    if (seen[0]) { stats.skipped++; continue; }
    const partner = await mapId('clients', clientMap, v.clientId);
    if (!partner) { stats.skipped++; continue; } // visita de un cliente que no vino en el código
    const cols = { ...visitColumns(v), partner_id: partner, user_id: await mapId('users', vendorMap, v.vendorId),
      parent_id: null, legacy_id: Number(v.id) || null };
    const log = takeLog(cols);
    const { rows: [nv] } = await db.query(insertSql('activities', cols));
    await moveNotesToTable(db, nv.id, log);
    stats.visits++;
  }
  return stats;
}
