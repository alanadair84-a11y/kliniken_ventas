// Protección contra copias viejas: un teléfono o navegador que no se ha puesto al día
// puede mandar una actividad completa con datos de antes. Aquí se junta lo que ya está
// guardado con lo que llega, para que nunca se pierdan notas ni se "desatienda" un evento.
import { q } from './db.js';

const SEP = '\n\n---\n';
const AUTO_MISSED = 'Actividad marcada como PERDIDA automáticamente';

const keyOf = (e) => (e?.id && e?.kind !== 'legacy' && !String(e.id).startsWith('legacy-') ? `id:${e.id}` : `t:${e?.at || ''}|${e?.kind || ''}|${e?.text || ''}`);

export function mergeLogs(current, incoming) {
  const a = Array.isArray(current) ? current : [];
  const b = Array.isArray(incoming) ? incoming : [];
  const seen = new Set();
  const out = [];
  for (const e of [...a, ...b]) {
    if (!e || typeof e !== 'object') continue;
    const k = keyOf(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  // Orden por hora; las que no traen hora (bitácora vieja) se quedan al inicio en su orden
  return out
    .map((e, i) => ({ e, i, t: e.at ? Date.parse(e.at) : NaN }))
    .sort((x, y) => {
      const xa = Number.isNaN(x.t), ya = Number.isNaN(y.t);
      if (xa && ya) return x.i - y.i;
      if (xa) return -1;
      if (ya) return 1;
      return x.t - y.t || x.i - y.i;
    })
    .map((x) => x.e);
}

export function mergeNotes(current, incoming) {
  if (!current) return incoming ?? null;
  if (!incoming) return current;
  const have = current.split(SEP);
  const extra = incoming.split(SEP).filter((s) => s.trim() && !have.includes(s));
  return extra.length ? [current, ...extra].join(SEP) : current;
}

const dropAutoMissed = (log) => log.filter((e) => !(e?.kind === 'system' && String(e?.text || '').includes(AUTO_MISSED)));
const dropAutoMissedText = (notes) => (notes ? notes.split(SEP).filter((s) => !s.includes(AUTO_MISSED)).join(SEP) : notes);

// cols = columnas que mandó la app (visitColumns); cur = fila guardada en la base
export function mergeVisit(cur, cols) {
  const out = { ...cols };
  // Un evento atendido nunca vuelve a "perdido" ni a "programado"
  const stale = cur.status === 'completed' && cols.status !== 'completed';
  if (stale) out.status = 'completed';

  const curDetails = cur.details || {};
  const newDetails = cols.details || {};
  let log = mergeLogs(curDetails.log, newDetails.log);
  if (out.status === 'completed') log = dropAutoMissed(log);
  // Si llega una copia vieja, lo guardado gana en los demás campos de details
  out.details = stale ? { ...newDetails, ...curDetails } : { ...curDetails, ...newDetails };
  if (Array.isArray(curDetails.log) || Array.isArray(newDetails.log)) out.details.log = log;

  let notes = mergeNotes(cur.notes, cols.notes);
  if (out.status === 'completed') notes = dropAutoMissedText(notes);
  out.notes = notes;

  // La hora de cierre es la del primer cierre; no se mueve con cada cambio
  if (out.status === 'scheduled') out.closed_at = null;
  else out.closed_at = cur.closed_at && cur.status === out.status ? cur.closed_at : new Date();

  // Datos de cierre que la copia vieja no trae
  for (const k of ['closing_lat', 'closing_lng', 'check_in_at']) {
    if ((out[k] === null || out[k] === undefined) && cur[k] !== null && cur[k] !== undefined) out[k] = cur[k];
  }
  if (stale) {
    for (const k of ['closing_lat', 'closing_lng', 'check_in_at', 'date', 'time']) if (cur[k] !== undefined) out[k] = cur[k];
  }
  return out;
}

// Marca como perdidas las actividades programadas de días pasados (hora de México).
// Antes lo hacía cada teléfono al abrir la app, y uno con datos viejos podía pisar eventos ya atendidos.
export async function markOverdueMissed() {
  const at = new Date().toISOString();
  const entry = { id: `auto-missed-${Date.now()}`, at, by: null, name: 'Sistema', kind: 'system', text: `✖ ${AUTO_MISSED} por vencimiento de fecha.` };
  const { rowCount } = await q(
    `UPDATE activities
        SET status = 'missed', closed_at = now(), updated_at = now(),
            details = CASE WHEN jsonb_typeof(details->'log') = 'array'
                           THEN jsonb_set(details, '{log}', (details->'log') || jsonb_build_array(jsonb_set($1::jsonb, '{id}', to_jsonb('auto-missed-' || id))))
                           ELSE details END,
            notes = CASE WHEN notes IS NULL OR notes = '' THEN $2 ELSE notes || $3 || $2 END
      WHERE status = 'scheduled' AND date < (now() AT TIME ZONE 'America/Mexico_City')::date`,
    [JSON.stringify(entry), `[Sistema]: ✖ ${AUTO_MISSED} por vencimiento de fecha.`, SEP],
  );
  return rowCount;
}

export function startMaintenance(log) {
  const tick = async () => {
    try { const n = await markOverdueMissed(); if (n) log?.info(`Actividades vencidas marcadas como perdidas: ${n}`); }
    catch (e) { log?.error(e); }
  };
  setTimeout(tick, 3000);
  return setInterval(tick, 10 * 60000);
}
