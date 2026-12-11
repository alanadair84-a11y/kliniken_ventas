// Notas de una actividad (visita, llamada o tarea), una por una, como mensajes.
//
// Cada nota llega en visit.details.log: { id, at, by, name, kind, text, loc }. En el servidor vive en la
// tabla activity_notes (una fila por nota, con latitud/longitud/precisión en sus propias columnas).
//   kind: 'note' (comentario guardado), 'close' (cierre), 'plan' (objetivo al agendar),
//         'system' (mensajes automáticos), 'legacy' (texto de antes de esta versión)
//   loc:  { lat, lng, acc } o { error } — solo la ve la administración.
// También se sigue llenando visit.notes como texto (sin ubicaciones) para lo que aún lo lee.

export type NoteEntry = {
  id: string;
  at?: string;        // fecha y hora ISO (las notas viejas solo traen la hora en `time`)
  time?: string;      // 'HH:MM' de notas viejas
  by?: any;
  name?: string;
  kind: 'note' | 'close' | 'plan' | 'system' | 'legacy' | 'origin';
  text: string;
  loc?: { lat?: number; lng?: number; acc?: number; url?: string; error?: string } | null;
};

const SEP = /\n\n---\n/;
const LOC_LINE = /\n?📍 Ubicación de cierre \(±(\d+) m\): (https?:\/\/\S+)/;
const NOGPS_LINE = /\n?⚠️ \(Sin GPS: ([^)]*)\)/;

const pad = (n: number) => String(n).padStart(2, '0');
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Convierte la bitácora de texto de antes en notas separadas
export function parseLegacy(notes: string): NoteEntry[] {
  if (!notes || !notes.trim()) return [];
  return notes.split(SEP).map((raw, i) => {
    let text = raw.trim();
    const e: NoteEntry = { id: `legacy-${i}`, kind: 'legacy', text };
    let m;
    if ((m = text.match(/^\[Cierre: ([0-9:]+(?:\s?[ap]\.?\s?m\.?)?) por ([^\]]+)\]\s*/i))) {
      e.kind = 'close'; e.time = m[1]; e.name = m[2]; text = text.slice(m[0].length);
    } else if ((m = text.match(/^\[(?:Nota|Planificado por)(?:: ([0-9:]+))?(?: por)? ?([^\]]*)\]:?\s*/))) {
      e.kind = m[0].startsWith('[Nota') ? 'note' : 'plan'; e.time = m[1]; e.name = m[2]?.trim(); text = text.slice(m[0].length);
    } else if ((m = text.match(/^\[Sistema\]:\s*/))) {
      e.kind = 'system'; text = text.slice(m[0].length);
    } else if (text.startsWith('[Origen de esta actividad')) {
      e.kind = 'origin'; text = text.replace(/^\[Origen de esta actividad[^\]]*\]\s*/, '');
    }
    if ((m = text.match(LOC_LINE))) { e.loc = { acc: Number(m[1]), url: m[2] }; text = text.replace(LOC_LINE, ''); }
    if ((m = text.match(NOGPS_LINE))) { e.loc = { error: m[1] }; text = text.replace(NOGPS_LINE, ''); }
    e.text = text.trim();
    return e;
  }).filter((e) => e.text || e.loc);
}

export function getLog(visit: any): NoteEntry[] {
  const log = visit?.details?.log;
  if (Array.isArray(log)) return log;
  return parseLegacy(visit?.notes || '');
}

const label = (e: NoteEntry) => {
  const t = e.at ? hhmm(new Date(e.at)) : (e.time || '');
  if (e.kind === 'close') return `[Cierre: ${t} por ${e.name}]`;
  if (e.kind === 'plan') return `[Planificado por ${e.name}]:`;
  if (e.kind === 'system') return '[Sistema]:';
  return `[Nota: ${t} por ${e.name}]`;
};

export function newEntry(user: any, kind: NoteEntry['kind'], text: string, loc: NoteEntry['loc'] = null): NoteEntry {
  const at = new Date();
  return {
    id: `${at.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    at: at.toISOString(), by: user?.id ?? null, name: user?.fullName || user?.name || 'Usuario',
    kind, text, ...(loc ? { loc } : {}),
  };
}

// Devuelve la actividad con las notas agregadas (y el texto de compatibilidad al día)
export function withEntries(visit: any, entries: NoteEntry[]): any {
  const log = [...getLog(visit), ...entries];
  const text = entries.map((e) => `${label(e)} ${e.text}`.trim()).join('\n\n---\n');
  const notes = visit.notes ? `${visit.notes}\n\n---\n${text}` : text;
  return { ...visit, notes, details: { ...(visit.details || {}), log } };
}

// ¿Este usuario ve las ubicaciones de las notas? Administración siempre; jefes si el admin lo permite.
export function canSeeLocations(user: any, settings: any) {
  if (user?.role === 'Administrador') return true;
  if (user?.role === 'Jefe de Equipo') return !!settings?.showLocationsToLeaders;
  return false;
}

// ---------- Borradores: lo que se está escribiendo en un evento, guardado en el teléfono ----------
const DRAFT_PREFIX = 'draft_visit_';
export const draftKey = (visit: any) => DRAFT_PREFIX + (visit?._localId || visit?.id);
export function loadDraft(visit: any) {
  for (const id of [visit?.id, visit?._localId]) {
    if (id === undefined || id === null) continue;
    try { const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + id) || 'null'); if (d) return d; } catch { /* nada */ }
  }
  return null;
}
export function saveDraft(visit: any, draft: any) {
  const empty = !draft || Object.entries(draft).every(([k, v]) => (k === 'nextStepTime' || k === 'nextStepType' || k === 'assigneeId') || !String(v ?? '').trim());
  for (const id of [visit?.id, visit?._localId]) {
    if (id === undefined || id === null) continue;
    try { if (empty) localStorage.removeItem(DRAFT_PREFIX + id); } catch { /* nada */ }
  }
  if (empty) return;
  try { localStorage.setItem(draftKey(visit), JSON.stringify(draft)); } catch { /* lleno */ }
}
export function clearDraft(visit: any) {
  for (const id of [visit?.id, visit?._localId]) {
    if (id !== undefined && id !== null) { try { localStorage.removeItem(DRAFT_PREFIX + id); } catch { /* nada */ } }
  }
}
