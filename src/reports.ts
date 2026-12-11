// Datos para los reportes en PDF: "Reporte del día" y "Foco de mañana".
// Todo se calcula en el teléfono con la copia local, así funciona aunque no haya señal.
import { getLog, ymd, hhmm } from './notes';

export const TYPE_NAME = { visit: 'Visita', call: 'Llamada', task: 'Tarea' };
export const STATUS_NAME = { completed: 'Realizada', scheduled: 'Pendiente', missed: 'Perdida' };
export const BLOCKS = [['09:00', '10:30'], ['11:00', '12:30'], ['14:30', '16:00'], ['16:30', '18:00']];

export const addDays = (dateStr: string, n: number) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
};
export const prettyDate = (dateStr: string) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

const sameId = (a: any, b: any) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

// Usuarios que puede elegir quien genera el reporte (misma jerarquía que la agenda)
export function reportableVendors(user: any, vendors: any[]) {
  const active = (vendors || []).filter((v) => v.isActive !== false);
  if (user?.role === 'Administrador') return active;
  if (user?.role === 'Jefe de Equipo') return active.filter((v) => sameId(v.id, user.id) || sameId(v.managerId, user.id));
  return active.filter((v) => sameId(v.id, user.id));
}

// Notas escritas ese día (o, si son de antes de esta versión, todas las de la actividad)
function notesOfDay(visit: any, date: string) {
  const log = getLog(visit).filter((e) => e.kind !== 'system' && e.kind !== 'origin');
  const dated = log.filter((e) => e.at);
  const list = dated.length ? log.filter((e) => !e.at || ymd(new Date(e.at)) === date) : log;
  return list.map((e) => ({
    time: e.at ? hhmm(new Date(e.at)) : (e.time || ''),
    kind: e.kind, name: e.name || '', text: e.text, loc: e.loc || null,
  }));
}

export function dayReport({ visits, clients, vendors, date, vendorIds }) {
  const ids = new Set(vendorIds.map(String));
  const mine = (v: any) => ids.has(String(v.vendorId));
  const clientName = (id: any) => (clients || []).find((c: any) => sameId(c.id, id))?.name || 'Cliente';
  const vendorName = (id: any) => (vendors || []).find((v: any) => sameId(v.id, id))?.fullName || '';
  const all = (visits || []);
  const day = all.filter((v) => mine(v) && v.date === date).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const children = (v: any) => all.filter((c) => c.parentId !== null && c.parentId !== undefined && (sameId(c.parentId, v.id) || sameId(c.parentId, v._localId)));

  const rows = day.map((v) => ({
    id: v.id, time: v.time || '', type: TYPE_NAME[v.type] || v.type, typeKey: v.type,
    client: clientName(v.clientId), vendor: vendorName(v.vendorId) || v.vendor || '',
    status: STATUS_NAME[v.status] || v.status, statusKey: v.status,
    notes: notesOfDay(v, date),
    closingLocation: v.closingLocation || null,
    followUps: children(v).map((c) => `${TYPE_NAME[c.type]} ${c.date} ${c.time || ''} · ${vendorName(c.vendorId) || c.vendor || ''}`),
  }));

  const tomorrow = addDays(date, 1);
  const next = all.filter((v) => mine(v) && v.date === tomorrow && v.status === 'scheduled')
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
    .map((v) => ({ time: v.time || '', type: TYPE_NAME[v.type], client: clientName(v.clientId), vendor: vendorName(v.vendorId), plan: getLog(v).find((e) => e.kind === 'plan')?.text || '' }));

  const newClients = (clients || []).filter((c: any) => ids.has(String(c.vendorId)) && c.createdAt && ymd(new Date(c.createdAt)) === date).length;
  const count = (f: (v: any) => boolean) => day.filter(f).length;
  return {
    date, tomorrow, rows, next,
    summary: {
      total: day.length,
      completed: count((v) => v.status === 'completed'),
      missed: count((v) => v.status === 'missed'),
      pending: count((v) => v.status === 'scheduled'),
      visits: count((v) => v.type === 'visit'),
      calls: count((v) => v.type === 'call'),
      tasks: count((v) => v.type === 'task'),
      followUps: rows.reduce((n, r) => n + r.followUps.length, 0),
      newClients,
    },
  };
}

// ---------- Foco de mañana: prioridades por reglas fijas ----------
const URGENT = /(urgente|cotizaci[oó]n|pedido|pago|cobr|entrega|factura|reclam|queja|devoluci)/i;

export function focusCard({ visits, clients, vendor, date }) {
  // date = día del foco (normalmente mañana respecto al reporte)
  const all = visits || [];
  const clientName = (id: any) => (clients || []).find((c: any) => sameId(c.id, id))?.name || 'Cliente';
  const mineV = (v: any) => sameId(v.vendorId, vendor.id);
  const chainDepth = (v: any) => { let d = 0; let p = v; const seen = new Set(); while (p?.parentId && !seen.has(p.parentId) && d < 10) { seen.add(p.parentId); p = all.find((x) => sameId(x.id, p.parentId)); d++; } return d; };
  const hasChild = (v: any) => all.some((c) => sameId(c.parentId, v.id));
  const text = (v: any) => getLog(v).map((e) => e.text).join(' ') + ' ' + (v.notes || '');

  const cands: any[] = [];
  const dayItems = all.filter((v) => mineV(v) && v.date === date && v.status === 'scheduled');
  for (const v of dayItems) {
    let score = 10; const why: string[] = [];
    if (v.parentId) { score += 15; why.push('seguimiento comprometido'); }
    if (chainDepth(v) >= 2) { score += 10; why.push('ya se reprogramó'); }
    if (URGENT.test(text(v))) { score += 12; why.push('urgente / cotización / pago'); }
    if (v.type === 'visit') score += 3;
    cands.push({ score, label: `${v.time || ''} ${TYPE_NAME[v.type]} · ${clientName(v.clientId)}`.trim(), why });
  }
  // Perdidas de la última semana sin seguimiento: hay que recuperarlas
  const weekAgo = addDays(date, -7);
  for (const v of all.filter((v) => mineV(v) && v.status === 'missed' && v.date >= weekAgo && v.date < date && !hasChild(v))) {
    cands.push({ score: 25, label: `Recuperar ${TYPE_NAME[v.type].toLowerCase()} perdida · ${clientName(v.clientId)}`, why: [`perdida el ${v.date}`] });
  }
  // Clientes propios sin actividad en 30 días (para completar si hacen falta)
  const monthAgo = addDays(date, -30);
  for (const c of (clients || []).filter((c: any) => sameId(c.vendorId, vendor.id))) {
    const acts = all.filter((v) => sameId(v.clientId, c.id));
    const last = acts.map((v) => v.date).sort().pop();
    const upcoming = acts.some((v) => v.status === 'scheduled' && v.date >= date);
    if (!upcoming && (!last || last < monthAgo)) cands.push({ score: 4, label: `Contactar a ${c.name}`, why: [last ? `sin actividad desde ${last}` : 'sin actividades'] });
  }
  cands.sort((a, b) => b.score - a.score);
  const top = cands.slice(0, 3);

  const blocks = BLOCKS.map(([from, to]) => ({
    from, to,
    items: dayItems.filter((v) => (v.time || '') >= from && (v.time || '') < to).map((v) => `${v.time} ${TYPE_NAME[v.type]} · ${clientName(v.clientId)}`),
  }));
  const outside = dayItems.filter((v) => !BLOCKS.some(([f, t]) => (v.time || '') >= f && (v.time || '') < t))
    .map((v) => `${v.time || 's/h'} ${TYPE_NAME[v.type]} · ${clientName(v.clientId)}`);

  const prev = addDays(date, -1);
  const prevItems = all.filter((v) => mineV(v) && v.date === prev);
  return {
    vendor: vendor.fullName, date, top, blocks, outside,
    closing: {
      prevDate: prev,
      done: prevItems.filter((v) => v.status === 'completed').length,
      total: prevItems.length,
      carried: prevItems.filter((v) => v.status !== 'completed' && !hasChild(v)).length,
    },
  };
}
