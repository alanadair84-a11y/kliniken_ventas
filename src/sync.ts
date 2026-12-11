// Motor de sincronización con el servidor.
//
// Las pantallas siguen llamando setClients / setVisits / setVendors con la lista completa, como antes.
// Aquí comparamos la lista nueva con la anterior y mandamos al servidor solo lo que cambió
// (altas con POST, cambios con PUT). Los cambios esperan en una cola guardada en el teléfono:
// si no hay señal, se envían solos cuando vuelve la conexión.
//
// Las pantallas crean registros con id = Date.now(). Cuando el servidor responde con el id real,
// lo cambiamos en todas las listas y en las referencias (clientId, vendorId...).

import { api, ApiError, plainPassword } from './api';

export type Kind = 'client' | 'visit' | 'vendor';
type Op = { kind: Kind; action: 'create' | 'update' | 'password' | 'clearAll'; id?: any; data?: any; changed?: string[] };

const PATH: Record<Kind, string> = { client: '/clients', visit: '/visits', vendor: '/vendors' };
const OPS_KEY = 'srv_pending_ops';
const MAP_KEY = 'srv_id_map';
const RETRY_MS = 20000;

const load = (key: string, fallback: any) => {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; }
};
const save = (key: string, value: any) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* lleno */ } };

// Los ids del servidor son pequeños; los que crea el teléfono (Date.now()) son enormes
export const isLocalId = (id: any) => Number(id) > 1e11;
const empty = (v: any) => v === null || v === undefined || v === '';
const withoutPassword = ({ password, ...rest }: any) => rest;
const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);

// Qué campos cambió este teléfono. El servidor aplica solo esos y deja lo demás como está,
// así una copia vieja nunca pisa lo que otro capturó (notas, cierres, cambios de fecha...).
export function changedFields(p: any, n: any): string[] {
  const out: string[] = [];
  for (const k of new Set([...Object.keys(p || {}), ...Object.keys(n || {})])) {
    if (k === 'id' || k === '_localId' || same(p?.[k], n?.[k])) continue;
    out.push(k);
    if (k === 'details') {
      const a = p?.details || {}, b = n?.details || {};
      for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[d], b[d])) out.push(`details.${d}`);
    }
  }
  return out;
}

export type SyncStatus = { pending: number; offline: boolean };

export class SyncEngine {
  data: Record<Kind, any[]>;
  ops: Op[] = load(OPS_KEY, []);
  idMap: Record<Kind, Record<string, number>> = load(MAP_KEY, { client: {}, visit: {}, vendor: {} });
  private running = false;
  private retryTimer: any = null;
  private offline = false;
  onSettings: ((s: any) => void) | null = null;

  constructor(
    initial: Record<Kind, any[]>,
    private setters: Record<Kind, (list: any[]) => void>,
    private onStatus: (s: SyncStatus) => void,
    private onAuthLost: () => void,
  ) {
    this.data = { client: initial.client || [], visit: initial.visit || [], vendor: initial.vendor || [] };
  }

  get pending() { return this.ops.length; }

  private status() { this.onStatus({ pending: this.ops.length, offline: this.offline }); }

  private resolve(kind: Kind, id: any) {
    if (empty(id)) return id;
    const real = this.idMap[kind][String(id)];
    if (real === undefined) return id;
    return typeof id === 'string' ? String(real) : real; // managerId a veces viene como texto
  }

  // Cambia ids locales por los del servidor (si ya los conocemos) en un registro y sus referencias
  private normalizeOne(kind: Kind, o: any) {
    if (!o || typeof o !== 'object') return o;
    const patch: any = {};
    const fix = (field: string, k: Kind) => {
      if (!(field in o)) return;
      const r = this.resolve(k, o[field]);
      if (r !== o[field]) patch[field] = r;
    };
    fix('id', kind);
    // Recordamos el id que tenía en el teléfono: una pantalla abierta puede seguir usándolo un rato
    if (patch.id !== undefined && o._localId === undefined) patch._localId = o.id;
    if (kind === 'client') {
      fix('vendorId', 'vendor'); fix('transferStatusId', 'vendor');
      if (Array.isArray(o.editHistory) && o.editHistory.some((e: any) => this.resolve('vendor', e?.editorId) !== e?.editorId)) {
        patch.editHistory = o.editHistory.map((e: any) => ({ ...e, editorId: this.resolve('vendor', e?.editorId) }));
      }
    } else if (kind === 'visit') {
      fix('clientId', 'client'); fix('vendorId', 'vendor'); fix('parentId', 'visit');
    } else {
      fix('managerId', 'vendor');
    }
    return Object.keys(patch).length ? { ...o, ...patch } : o;
  }

  private normalize(kind: Kind, list: any[]) {
    return (list || []).map((o) => this.normalizeOne(kind, o));
  }

  private diff(kind: Kind, prev: any[], next: any[]): Op[] {
    const ops: Op[] = [];
    const before = new Map(prev.map((p) => [String(p?.id), p]));
    for (const n of next) {
      if (!n || empty(n.id)) continue;
      const p = before.get(String(n.id));
      if (!p) { ops.push({ kind, action: 'create', id: n.id, data: n }); continue; }
      if (kind === 'vendor' && n.password && n.password !== p.password) {
        ops.push({ kind, action: 'password', id: n.id, data: { password: n.password } });
      }
      const a = kind === 'vendor' ? withoutPassword(p) : p;
      const b = kind === 'vendor' ? withoutPassword(n) : n;
      if (!same(a, b)) ops.push({ kind, action: 'update', id: n.id, data: n, ...(kind === 'visit' ? { changed: changedFields(p, n) } : {}) });
    }
    // "Limpiar base de datos de clientes" de Ajustes deja la lista vacía
    if (kind === 'client' && next.length === 0 && prev.length > 0) ops.push({ kind, action: 'clearAll' });
    return ops;
  }

  // Lo que llaman las pantallas en lugar del setState de React
  set(kind: Kind, nextOrFn: any) {
    const raw = typeof nextOrFn === 'function' ? nextOrFn(this.data[kind]) : nextOrFn;
    const next = this.normalize(kind, Array.isArray(raw) ? raw : []);
    const ops = this.diff(kind, this.data[kind], next);
    this.data[kind] = next;
    this.setters[kind](next);
    if (ops.length) {
      // Un cambio que reemplaza a otro igual que todavía no sale: basta con mandar el último
      for (const op of ops) {
        if (op.action === 'update') {
          const i = this.ops.findIndex((o, idx) => idx > 0 && o.action === 'update' && o.kind === op.kind && String(o.id) === String(op.id));
          if (i > 0) {
            const prev = this.ops[i].changed;
            this.ops[i] = { ...op, changed: prev && op.changed ? [...new Set([...prev, ...op.changed])] : undefined };
            continue;
          }
        }
        this.ops.push(op);
      }
      save(OPS_KEY, this.ops);
      this.status();
      this.run();
    }
  }

  // Reemplaza todo con lo que dice el servidor (sin generar envíos)
  private replaceAll(data: Record<Kind, any[]>) {
    (['vendor', 'client', 'visit'] as Kind[]).forEach((k) => {
      this.data[k] = data[k] || [];
      this.setters[k](this.data[k]);
    });
  }

  private applyIdMap() {
    (['vendor', 'client', 'visit'] as Kind[]).forEach((k) => {
      this.data[k] = this.normalize(k, this.data[k]);
      this.setters[k](this.data[k]);
    });
  }

  // Prepara el cuerpo para la API: sin el id local y con referencias ya traducidas
  private body(kind: Kind, o: any) {
    const { id, _localId, ...rest } = this.normalizeOne(kind, o);
    return rest;
  }

  private async send(op: Op) {
    if (op.action === 'clearAll') { await api('DELETE', '/clients'); return; }
    const id = this.resolve(op.kind, op.id);
    if (op.action === 'password') {
      if (isLocalId(id)) return; // el usuario no llegó a crearse
      await api('PUT', `/vendors/${id}/password`, { password: plainPassword(op.data.password) });
      return;
    }
    const body = this.body(op.kind, op.data);
    if (op.kind === 'visit' && isLocalId(body.clientId)) {
      throw new ApiError('La actividad es de un cliente que no se pudo guardar', 400);
    }
    if (op.action === 'create') {
      if (!isLocalId(id)) return; // ya existe en el servidor
      if (op.kind === 'vendor') body.password = plainPassword(op.data.password) || '1234';
      const saved = await api('POST', PATH[op.kind], body);
      this.idMap[op.kind][String(op.id)] = saved.id;
      save(MAP_KEY, this.idMap);
      this.applyIdMap();
      return;
    }
    if (isLocalId(id)) return; // su alta falló; no hay qué actualizar
    if (op.kind === 'visit' && Array.isArray(op.changed)) body._changed = op.changed;
    await api('PUT', `${PATH[op.kind]}/${id}`, body);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    clearTimeout(this.retryTimer);
    try {
      while (this.ops.length) {
        const op = this.ops[0];
        try {
          await this.send(op);
          this.offline = false;
        } catch (e: any) {
          if (e instanceof ApiError && e.status === 401) { this.onAuthLost(); return; }
          if (!(e instanceof ApiError) || e.offline) {
            this.offline = true;
            this.retryTimer = setTimeout(() => this.run(), RETRY_MS);
            return;
          }
          // El servidor rechazó este cambio: lo quitamos para no trabar los demás
          console.warn('Cambio rechazado por el servidor', op, e);
          alert(`⚠️ El servidor no aceptó un cambio: ${e.message}`);
        }
        this.ops.shift();
        save(OPS_KEY, this.ops);
        this.status();
      }
    } finally {
      this.running = false;
      this.status();
    }
  }

  // Trae lo último del servidor (lo que capturaron los demás). Primero se envía lo pendiente.
  async refresh() {
    if (this.ops.length) { await this.run(); if (this.ops.length) return null; }
    const res = await api('GET', '/bootstrap');
    if (res.settings) this.onSettings?.(res.settings);
    if (this.ops.length) return res.me; // alguien capturó algo mientras llegaba: se actualiza la próxima vez
    this.offline = false;
    this.replaceAll({ vendor: res.vendors, client: res.clients, visit: res.visits });
    this.status();
    return res.me;
  }

  clearQueue() {
    this.ops = [];
    this.idMap = { client: {}, visit: {}, vendor: {} };
    save(OPS_KEY, this.ops);
    save(MAP_KEY, this.idMap);
    this.status();
  }
}
