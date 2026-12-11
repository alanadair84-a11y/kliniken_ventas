// Notas de cada actividad en su propia tabla, al estilo de mail.message de Odoo:
// una fila por nota, con el texto separado de la ubicación (latitud, longitud y precisión).
// La app sigue recibiendo y mandando las notas en visit.details.log; aquí se guardan y se leen de la tabla.
import { q } from './db.js';

const SEP = /\n\n---\n/;
const LOC_LINE = /\n?📍 Ubicación de cierre \(±(\d+) m\): (https?:\/\/\S+)/;
const NOGPS_LINE = /\n?⚠️ \(Sin GPS: ([^)]*)\)/;
const KINDS = ['note', 'close', 'plan', 'system', 'legacy', 'origin'];

export async function ensureNotesTable() {
  await q(`CREATE TABLE IF NOT EXISTS activity_notes (
    id          BIGSERIAL PRIMARY KEY,
    activity_id BIGINT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    entry_id    TEXT NOT NULL,                  -- id que le dio la app (o legacy-N de la bitácora vieja)
    kind        TEXT NOT NULL,                  -- note, close, plan, system, legacy, origin
    author_id   BIGINT REFERENCES users(id) ON DELETE SET NULL,
    author_name TEXT,
    at          TIMESTAMPTZ,                    -- fecha y hora de la nota (las muy viejas pueden no tenerla)
    body        TEXT NOT NULL DEFAULT '',
    latitude    NUMERIC(9,6),
    longitude   NUMERIC(9,6),
    accuracy    INTEGER,                        -- metros
    loc_error   TEXT,                           -- por qué no hubo GPS
    legacy_time TEXT,                           -- hora escrita en la bitácora vieja ("01:34 p.m.")
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (activity_id, entry_id))`);
  await q('ALTER TABLE activity_notes ADD COLUMN IF NOT EXISTS legacy_time TEXT');
  await q('CREATE INDEX IF NOT EXISTS activity_notes_act_idx ON activity_notes (activity_id, id)');
}

// Lee la bitácora de texto de antes (igual que la app) y le pone fecha con el día del evento
export function parseLegacy(notes, date) {
  if (!notes || !String(notes).trim()) return [];
  // Lo que viene después de "[Origen de esta actividad]" es copia de otro evento (de otro día): sin fecha
  let afterOrigin = false;
  return String(notes).split(SEP).map((raw, i) => {
    const dateHere = afterOrigin ? null : date;
    let text = raw.trim();
    const e = { id: `legacy-${i}`, kind: 'legacy', text };
    let m;
    if ((m = text.match(/^\[Cierre: ([0-9:]+(?:\s?[ap]\.?\s?m\.?)?) por ([^\]]+)\]\s*/i))) {
      e.kind = 'close'; e.name = m[2]; e.time = m[1]; e.at = legacyAt(dateHere, m[1]); text = text.slice(m[0].length);
    } else if ((m = text.match(/^\[(?:Nota|Planificado por)(?:: ([0-9:]+))?(?: por)? ?([^\]]*)\]:?\s*/))) {
      e.kind = m[0].startsWith('[Nota') ? 'note' : 'plan'; e.name = m[2]?.trim(); if (m[1]) { e.time = m[1]; e.at = legacyAt(dateHere, m[1]); } text = text.slice(m[0].length);
    } else if ((m = text.match(/^\[Sistema\]:\s*/))) {
      e.kind = 'system'; text = text.slice(m[0].length);
    } else if (text.startsWith('[Origen de esta actividad')) {
      e.kind = 'origin'; afterOrigin = true; text = text.replace(/^\[Origen de esta actividad[^\]]*\]\s*/, '');
    }
    if ((m = text.match(LOC_LINE))) { e.loc = { acc: Number(m[1]), ...latLngFromUrl(m[2]) }; text = text.replace(LOC_LINE, ''); }
    if ((m = text.match(NOGPS_LINE))) { e.loc = { error: m[1] }; text = text.replace(NOGPS_LINE, ''); }
    e.text = text.trim();
    return e;
  }).filter((e) => e.text || e.loc);
}

// "01:34 p.m." del día 2026-12-10 -> 2026-12-10T13:34:00-06:00 (hora de México)
function legacyAt(date, hhmm) {
  if (!date) return undefined;
  const m = String(hhmm).match(/^(\d{1,2}):(\d{2})\s*([ap])?/i);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3]?.toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  const d = String(date).slice(0, 10);
  return new Date(`${d}T${String(h).padStart(2, '0')}:${m[2]}:00-06:00`).toISOString();
}

function latLngFromUrl(url) {
  const m = String(url || '').match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : { url };
}

const numOrNull = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const entryKey = (e) => (e?.id ? String(e.id) : `${e?.at || ''}|${e?.kind || ''}|${String(e?.text || '').slice(0, 80)}`);

function toRow(e) {
  let loc = e.loc || null;
  if (loc?.url && loc.lat === undefined) loc = { ...loc, ...latLngFromUrl(loc.url) };
  return {
    entry_id: entryKey(e),
    kind: KINDS.includes(e.kind) ? e.kind : 'note',
    author_id: numOrNull(e.by),
    author_name: e.name || null,
    at: e.at && !Number.isNaN(Date.parse(e.at)) ? new Date(e.at) : null,
    body: String(e.text ?? ''),
    latitude: numOrNull(loc?.lat),
    longitude: numOrNull(loc?.lng),
    accuracy: numOrNull(loc?.acc) === null ? null : Math.round(Number(loc.acc)),
    loc_error: loc?.error || null,
    legacy_time: e.at ? null : (e.time || null),
  };
}

// Guarda las notas que todavía no estén (nunca borra ni cambia las que ya existen)
export async function saveEntries(db, activityId, entries) {
  if (!Array.isArray(entries)) return 0;
  let n = 0;
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const r = toRow(e);
    // author_id solo si el usuario existe (las notas importadas pueden traer ids de otro teléfono)
    const res = await db.query(
      `INSERT INTO activity_notes (activity_id, entry_id, kind, author_id, author_name, at, body, latitude, longitude, accuracy, loc_error, legacy_time)
       VALUES ($1, $2, $3, (SELECT id FROM users WHERE id = $4), $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (activity_id, entry_id) DO NOTHING`,
      [activityId, r.entry_id, r.kind, r.author_id, r.author_name, r.at, r.body, r.latitude, r.longitude, r.accuracy, r.loc_error, r.legacy_time]);
    n += res.rowCount;
  }
  return n;
}

// Las notas de una actividad con la forma que usa la app
export const LOG_SQL = `COALESCE((
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', n.entry_id, 'at', to_char(n.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'by', n.author_id, 'name', n.author_name, 'kind', n.kind, 'text', n.body, 'time', n.legacy_time,
           'loc', CASE WHEN n.latitude IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object('lat', n.latitude, 'lng', n.longitude, 'acc', n.accuracy))
                       WHEN n.loc_error IS NOT NULL THEN jsonb_build_object('error', n.loc_error) END))
         ORDER BY n.id)
    FROM activity_notes n WHERE n.activity_id = a.id), '[]'::jsonb)`;

export async function loadLog(db, activityId) {
  const { rows: [r] } = await db.query(`SELECT ${LOG_SQL} AS log FROM activities a WHERE a.id = $1`, [activityId]);
  return r?.log || [];
}

// Quita de la tabla las notas que ya no están en la lista (solo se usa para el aviso automático de
// "perdida" cuando el evento en realidad sí se atendió)
export async function pruneEntries(db, activityId, keep) {
  const ids = (keep || []).map(entryKey);
  await db.query('DELETE FROM activity_notes WHERE activity_id = $1 AND NOT (entry_id = ANY($2::text[]))', [activityId, ids]);
}

// Pasa las notas de details.log (o de la bitácora de texto) a la tabla, y saca log de details.
// Se corre al arrancar la API y después de cada alta o cambio de actividad.
// Para altas: saca log de las columnas antes de insertar y lo guarda después
export function takeLog(cols) {
  const log = cols.details?.log;
  if (cols.details && 'log' in cols.details) { cols.details = { ...cols.details }; delete cols.details.log; }
  return Array.isArray(log) ? log : null;
}

export async function moveNotesToTable(db, activityId, given = null) {
  if (given) { await saveEntries(db, activityId, given); return; }
  const { rows: [a] } = await db.query('SELECT id, notes, details, date::text AS date FROM activities WHERE id = $1', [activityId]);
  if (!a) return;
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM activity_notes WHERE activity_id = $1', [activityId]);
  const log = Array.isArray(a.details?.log) ? a.details.log : (n === 0 ? parseLegacy(a.notes, a.date) : []);
  await saveEntries(db, activityId, log);
  if (a.details && 'log' in a.details) await db.query("UPDATE activities SET details = details - 'log' WHERE id = $1", [activityId]);
}

export async function migrateAllNotes(db) {
  const { rows } = await db.query(
    `SELECT a.id FROM activities a
      WHERE a.details ? 'log'
         OR (NOT EXISTS (SELECT 1 FROM activity_notes n WHERE n.activity_id = a.id) AND COALESCE(a.notes, '') <> '')`);
  for (const r of rows) await moveNotesToTable(db, r.id);
  return rows.length;
}
