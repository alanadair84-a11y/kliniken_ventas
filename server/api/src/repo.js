// Traduce entre las tablas (nombres al estilo Odoo) y los objetos que usa la app
// (vendors, clients, visits), para que el frontend cambie lo mínimo.
import { q } from './db.js';
import { LOG_SQL } from './notes.js';

const ROLES = ['Administrador', 'Jefe de Equipo', 'Vendedor'];
const TYPES = ['visit', 'call', 'task'];
const STATUSES = ['scheduled', 'completed', 'missed'];
const str = (v) => (v === undefined || v === null ? null : String(v).trim());
const num = (v) => (v === '' || v === undefined || v === null || Number.isNaN(Number(v)) ? null : Number(v));
const idOrNull = (v) => (v === '' || v === undefined || v === null ? null : Number(v));

// ---------- Usuarios ----------
export const VENDOR_SQL = `
  SELECT id, name, last_name AS "lastName", full_name AS "fullName", initials, phone, role,
         is_active AS "isActive", manager_id AS "managerId"
  FROM users`;

export function vendorColumns(v) {
  const role = ROLES.includes(v.role) ? v.role : 'Vendedor';
  return {
    name: str(v.name) || str(v.fullName) || 'Sin nombre',
    last_name: str(v.lastName) || '',
    initials: str(v.initials)?.toUpperCase().slice(0, 3) || null,
    phone: str(v.phone),
    role,
    is_active: v.isActive !== false,
    manager_id: idOrNull(v.managerId),
  };
}

// ---------- Clientes ----------
export const CLIENT_SQL = `
  SELECT c.id, c.name, c.email,
         c.street_name AS "addressStreetName", c.street_number AS "addressExtNum",
         c.street_number2 AS "addressIntNum", c.colony AS "addressNeighborhood",
         c.zip AS "addressZipCode", c.city AS "addressCity",
         c.partner_latitude AS lat, c.partner_longitude AS lng, c.notes,
         c.user_id AS "vendorId", u.full_name AS vendor,
         c.transfer_to_id AS "transferStatusId", t.full_name AS "transferStatusName",
         c.odoo_partner_id AS "odooPartnerId", c.created_at AS "createdAt",
         COALESCE((SELECT array_agg(p.phone ORDER BY p.position) FROM client_phones p WHERE p.partner_id = c.id), '{}') AS phones,
         COALESCE((SELECT json_agg(json_build_object('date', e.edited_at, 'editorId', e.editor_id,
                    'editorName', e.editor_name, 'details', e.details) ORDER BY e.edited_at DESC)
                   FROM client_edits e WHERE e.partner_id = c.id), '[]') AS "editHistory"
  FROM clients c
  LEFT JOIN users u ON u.id = c.user_id
  LEFT JOIN users t ON t.id = c.transfer_to_id`;

export function clientColumns(c) {
  return {
    name: str(c.name) || 'Sin nombre',
    email: str(c.email),
    street_name: str(c.addressStreetName),
    street_number: str(c.addressExtNum),
    street_number2: str(c.addressIntNum),
    colony: str(c.addressNeighborhood),
    zip: str(c.addressZipCode),
    city: str(c.addressCity),
    partner_latitude: num(c.lat),
    partner_longitude: num(c.lng),
    notes: str(c.notes),
    user_id: idOrNull(c.vendorId),
    transfer_to_id: idOrNull(c.transferStatusId),
  };
}

export async function savePhones(db, clientId, phones) {
  await db.query('DELETE FROM client_phones WHERE partner_id = $1', [clientId]);
  const clean = [...new Set((phones || []).map((p) => str(p)).filter(Boolean))];
  for (const [i, phone] of clean.entries()) {
    await db.query('INSERT INTO client_phones (partner_id, phone, position) VALUES ($1, $2, $3)', [clientId, phone, i]);
  }
}

// Guarda solo las entradas del historial que la base todavía no tiene
export async function saveNewEdits(db, clientId, history) {
  const { rows } = await db.query('SELECT max(edited_at) AS last FROM client_edits WHERE partner_id = $1', [clientId]);
  const last = rows[0].last ? new Date(rows[0].last).getTime() : 0;
  for (const e of history || []) {
    const at = new Date(e.date || Date.now());
    if (at.getTime() <= last || !Array.isArray(e.details) || e.details.length === 0) continue;
    await db.query(
      'INSERT INTO client_edits (partner_id, editor_id, editor_name, details, edited_at) VALUES ($1, $2, $3, $4, $5)',
      [clientId, await existingUserId(db, e.editorId), str(e.editorName), e.details.map(String), at],
    );
  }
}

// ---------- Actividades (visitas, llamadas, tareas) ----------
export const VISIT_SQL = `
  SELECT a.id, a.partner_id AS "clientId", c.name AS "clientName",
         a.user_id AS "vendorId", u.full_name AS vendor,
         a.type, a.status, a.date, to_char(a.time, 'HH24:MI') AS time, a.notes,
         (a.details - 'log') || jsonb_build_object('log', ${LOG_SQL}) AS details, a.check_in_at AS "checkInTime",
         CASE WHEN a.closing_lat IS NULL THEN NULL
              ELSE json_build_object('lat', a.closing_lat, 'lng', a.closing_lng) END AS "closingLocation",
         a.parent_id AS "parentId", a.odoo_event_id AS "odooEventId", a.created_at AS "createdAt"
  FROM activities a
  JOIN clients c ON c.id = a.partner_id
  LEFT JOIN users u ON u.id = a.user_id`;

const VISIT_KNOWN = new Set(['id', 'clientId', 'clientName', 'client', 'vendorId', 'vendor', 'type', 'status', 'date',
  'time', 'notes', 'details', 'checkInTime', 'closingLocation', 'location', 'parentId', 'odooEventId', 'createdAt', '_changed', '_localId']);

export function visitColumns(v) {
  // Campos que la app usa en versiones viejas (objective, result, locationEnd...) se guardan en details
  const extras = Object.fromEntries(Object.entries(v).filter(([k, val]) => !VISIT_KNOWN.has(k) && val !== undefined));
  const loc = v.closingLocation || null;
  return {
    partner_id: idOrNull(v.clientId),
    user_id: idOrNull(v.vendorId),
    type: TYPES.includes(v.type) ? v.type : 'task',
    status: STATUSES.includes(v.status) ? v.status : 'scheduled',
    date: str(v.date) || new Date().toISOString().slice(0, 10),
    time: str(v.time) || null,
    notes: v.notes ?? null,
    details: { ...(v.details || {}), ...extras },
    check_in_at: v.checkInTime && !Number.isNaN(Date.parse(v.checkInTime)) ? new Date(v.checkInTime) : null,
    closing_lat: num(loc?.lat),
    closing_lng: num(loc?.lng),
    parent_id: idOrNull(v.parentId),
  };
}

// ---------- utilidades SQL ----------
export function insertSql(table, cols) {
  const keys = Object.keys(cols);
  return {
    text: `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    values: keys.map((k) => cols[k]),
  };
}

export function updateSql(table, id, cols) {
  const keys = Object.keys(cols);
  return {
    text: `UPDATE ${table} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1} RETURNING id`,
    values: [...keys.map((k) => cols[k]), id],
  };
}

export async function existingUserId(db, id) {
  if (id === null || id === undefined || id === '') return null;
  const { rows } = await db.query('SELECT id FROM users WHERE id = $1', [Number(id)]);
  return rows[0]?.id ?? null;
}

export async function getOne(db, sql, id) {
  const alias = sql.includes('FROM clients c') ? 'c' : sql.includes('FROM activities a') ? 'a' : 'users';
  const { rows } = await db.query(`${sql} WHERE ${alias}.id = $1`, [id]);
  return rows[0] || null;
}
