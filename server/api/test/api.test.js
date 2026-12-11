// Prueba de punta a punta contra una base de prueba (PGDATABASE apunta a una base desechable)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp, legacyPassword } from '../src/app.js';
import { pool } from '../src/db.js';
import { dueNotifications } from '../src/push.js';

let app;
let token;
const call = async (method, url, payload, tk = token) => {
  const res = await app.inject({ method, url, payload, headers: tk ? { authorization: `Bearer ${tk}` } : {} });
  return { status: res.statusCode, body: res.json() };
};
const legacyCode = (obj) => Buffer.from(encodeURIComponent(JSON.stringify(obj)), 'latin1').toString('base64');

before(async () => {
  const db = process.env.PGDATABASE || '';
  if (!db || db === 'kliniken_crm') throw new Error('Las pruebas borran datos: usa PGDATABASE con una base desechable, nunca kliniken_crm');
  app = buildApp({ logger: false });
  await app.ready(); // crea las tablas nuevas (app_settings)
  await pool.query('TRUNCATE app_settings, push_subscriptions, push_sent, change_history, backup_reports');
  await pool.query('TRUNCATE users, clients, activities, client_phones, client_edits RESTART IDENTITY CASCADE');
});
after(async () => { await app.close(); await pool.end(); });

test('legacyPassword decodifica el formato de la app', () => {
  const enc = Buffer.from(encodeURIComponent('Contraseña1'), 'latin1').toString('base64');
  assert.equal(legacyPassword(enc), 'Contraseña1');
  assert.equal(legacyPassword(undefined), '123');
});

test('primer administrador, login y bloqueo de un segundo setup', async () => {
  let r = await call('GET', '/auth/profiles', null, null);
  assert.equal(r.body.setupNeeded, true);
  r = await call('POST', '/auth/setup', { name: 'Alan', lastName: 'Fernández', password: 'secreto1' }, null);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'Administrador');
  r = await call('POST', '/auth/setup', { name: 'Otro', password: 'secreto1' }, null);
  assert.equal(r.status, 409);
  r = await call('POST', '/auth/login', { userId: 1, password: 'mala' }, null);
  assert.equal(r.status, 401);
  r = await call('POST', '/auth/login', { userId: 1, password: 'secreto1' }, null);
  assert.equal(r.status, 200);
  token = r.body.token;
  r = await call('GET', '/bootstrap', null, null);
  assert.equal(r.status, 401);
});

test('clientes y visitas con la forma de la app', async () => {
  let r = await call('POST', '/clients', { name: 'Clínica Sol', phones: ['55 1234 5678', ''], addressStreetName: 'Reforma', addressExtNum: '10', addressNeighborhood: 'Centro', lat: 19.43, lng: -99.13 });
  assert.equal(r.status, 200);
  const client = r.body;
  assert.deepEqual(client.phones, ['55 1234 5678']);
  assert.equal(client.vendorId, 1);
  assert.equal(client.vendor, 'Alan Fernández');
  assert.equal(client.lat, 19.43);

  r = await call('PUT', `/clients/${client.id}`, { ...client, addressCity: 'CDMX', editHistory: [{ date: new Date().toISOString(), editorId: 1, editorName: 'Alan Fernández', details: ['Ciudad: de "" a "CDMX"'] }] });
  assert.equal(r.body.addressCity, 'CDMX');
  assert.equal(r.body.editHistory.length, 1);
  r = await call('PUT', `/clients/${client.id}`, r.body); // reenviar el mismo historial no lo duplica
  assert.equal(r.body.editHistory.length, 1);

  r = await call('POST', '/visits', { clientId: client.id, type: 'visit', date: '2026-12-10', time: '09:30', notes: 'Primera', objective: 'Demo' });
  assert.equal(r.status, 200);
  assert.equal(r.body.time, '09:30');
  assert.equal(r.body.date, '2026-12-10');
  assert.equal(r.body.vendor, 'Alan Fernández');
  assert.equal(r.body.details.objective, 'Demo');
  r = await call('PUT', `/visits/${r.body.id}`, { ...r.body, status: 'completed', closingLocation: { lat: 19.4, lng: -99.1 } });
  assert.equal(r.body.status, 'completed');
  assert.deepEqual(r.body.closingLocation, { lat: 19.4, lng: -99.1 });
});

test('importar el código de sincronización de la app sin duplicar', async () => {
  const pass = Buffer.from(encodeURIComponent('vende123'), 'latin1').toString('base64');
  const data = {
    vendedores: [{ id: 1700000000001, name: 'Ana', lastName: 'López', fullName: 'Ana López', role: 'Vendedor', password: pass, isActive: true, managerId: 1700000000002 },
                 { id: 1700000000002, name: 'Beto', lastName: 'Ruiz', fullName: 'Beto Ruiz', role: 'Jefe de Equipo', password: pass }],
    clientes: [{ id: 1700000000100, name: 'Hospital Norte', phones: ['8112345678'], vendorId: 1700000000001, editHistory: [] }],
    visitas: [{ id: 1700000000200, clientId: 1700000000100, vendorId: 1700000000001, vendor: 'Ana López', type: 'call', date: '2026-12-11', time: '10:00', status: 'scheduled', notes: 'x' },
              { id: 1700000000201, clientId: 999, type: 'call', date: '2026-12-11' }],
  };
  let r = await call('POST', '/import', { code: legacyCode(data) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { vendors: 2, clients: 1, visits: 1, skipped: 1 });
  r = await call('POST', '/import', { code: legacyCode(data) });
  assert.equal(r.body.vendors + r.body.clients + r.body.visits, 0);

  const b = await call('GET', '/bootstrap');
  const ana = b.body.vendors.find((v) => v.fullName === 'Ana López');
  const beto = b.body.vendors.find((v) => v.fullName === 'Beto Ruiz');
  assert.equal(ana.managerId, beto.id);
  assert.equal(b.body.clients.find((c) => c.name === 'Hospital Norte').vendorId, ana.id);
  r = await call('POST', '/auth/login', { userId: ana.id, password: 'vende123' }, null);
  assert.equal(r.status, 200, 'la contraseña vieja sigue sirviendo');
  const anaToken = r.body.token;
  r = await call('POST', '/import', { code: legacyCode(data) }, anaToken);
  assert.equal(r.status, 403, 'un vendedor no puede importar');
});

test('ajustes generales: solo el administrador los cambia y llegan en bootstrap', async () => {
  let r = await call('GET', '/bootstrap');
  assert.equal(r.body.settings.showLocationsToLeaders, false);
  r = await call('PUT', '/settings', { showLocationsToLeaders: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.showLocationsToLeaders, true);
  r = await call('PUT', '/settings', { showLocationsToLeaders: 'si' });
  assert.equal(r.status, 400);
  r = await call('PUT', '/settings', { otraCosa: true });
  assert.equal(r.status, 400);
  const ana = (await call('GET', '/bootstrap')).body.vendors.find((v) => v.fullName === 'Ana López');
  const anaToken = (await call('POST', '/auth/login', { userId: ana.id, password: 'vende123' }, null)).body.token;
  r = await call('PUT', '/settings', { showLocationsToLeaders: false }, anaToken);
  assert.equal(r.status, 403);
  r = await call('GET', '/bootstrap', null, anaToken);
  assert.equal(r.body.settings.showLocationsToLeaders, true);
});

test('notas de una visita y seguimiento ligado se guardan en details y parentId', async () => {
  const b = (await call('GET', '/bootstrap')).body;
  const client = b.clients[0];
  let r = await call('POST', '/visits', { clientId: client.id, type: 'visit', date: '2026-12-11', time: '09:00', status: 'scheduled', notes: 'Objetivo' });
  const visit = r.body;
  const log = [{ at: '2026-12-11T16:00:00.000Z', by: 1, name: 'Alan', text: 'Primera nota', loc: { lat: 21.88, lng: -102.29, acc: 12 } }];
  r = await call('PUT', `/visits/${visit.id}`, { ...visit, details: { ...visit.details, log } });
  // El objetivo que vino como texto queda como primera nota; la nota nueva, con texto y ubicación separados
  assert.deepEqual(r.body.details.log.map((e) => [e.kind, e.text]), [['legacy', 'Objetivo'], ['note', 'Primera nota']]);
  assert.deepEqual(r.body.details.log[1].loc, { lat: 21.88, lng: -102.29, acc: 12 });
  assert.equal(r.body.details.log[1].at, '2026-12-11T16:00:00.000Z');
  const { rows: [nota] } = await pool.query("SELECT body, latitude, longitude, accuracy FROM activity_notes WHERE activity_id = $1 AND kind = 'note'", [visit.id]);
  assert.deepEqual([nota.body, Number(nota.latitude), Number(nota.longitude), nota.accuracy], ['Primera nota', 21.88, -102.29, 12]);
  r = await call('POST', '/visits', { clientId: client.id, type: 'call', date: '2026-12-12', time: '10:00', status: 'scheduled', parentId: visit.id, vendorId: b.vendors.find((v) => v.fullName === 'Ana López').id });
  assert.equal(r.body.parentId, visit.id);
  assert.equal(r.body.vendor, 'Ana López');
});

test('avisos: suscripciones y qué actividades toca avisar a quién', async () => {
  const b = (await call('GET', '/bootstrap')).body;
  const ana = b.vendors.find((v) => v.fullName === 'Ana López');
  const beto = b.vendors.find((v) => v.fullName === 'Beto Ruiz');
  const login = async (id) => (await call('POST', '/auth/login', { userId: id, password: 'vende123' }, null)).body.token;
  const anaTk = await login(ana.id), betoTk = await login(beto.id);
  const sub = (n) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: 'x', auth: 'y' } });

  let r = await call('POST', '/push/subscribe', { subscription: sub('admin'), scope: 'team', leadMinutes: 15 });
  assert.equal(r.body.scope, 'team');
  r = await call('POST', '/push/subscribe', { subscription: sub('ana'), scope: 'team', leadMinutes: 30 }, anaTk);
  assert.equal(r.body.scope, 'mine', 'un vendedor solo recibe sus eventos');
  r = await call('POST', '/push/subscribe', { subscription: sub('beto'), scope: 'team', leadMinutes: 15 }, betoTk);
  r = await call('POST', '/push/subscribe', { subscription: { endpoint: 'x' } });
  assert.equal(r.status, 400);
  r = await call('GET', `/push/subscription?endpoint=${encodeURIComponent(sub('ana').endpoint)}`, null, anaTk);
  assert.deepEqual(r.body, { scope: 'mine', leadMinutes: 30 });

  // Actividad de Ana que empieza en 10 minutos (hora de México)
  const { rows: [t] } = await pool.query(`SELECT to_char(now() AT TIME ZONE 'America/Mexico_City' + interval '10 minutes', 'YYYY-MM-DD') AS d,
                                                 to_char(now() AT TIME ZONE 'America/Mexico_City' + interval '10 minutes', 'HH24:MI') AS h`);
  const client = b.clients.find((c) => c.vendorId === ana.id);
  r = await call('POST', '/visits', { clientId: client.id, vendorId: ana.id, type: 'call', date: t.d, time: t.h, status: 'scheduled' });
  const actId = r.body.id;
  let due = (await dueNotifications()).filter((d) => d.id === actId).map((d) => d.endpoint).sort();
  assert.deepEqual(due, [sub('admin').endpoint, sub('ana').endpoint, sub('beto').endpoint]);

  // Ya avisado al admin: no se repite
  await pool.query('INSERT INTO push_sent (activity_id, user_id, starts_at) SELECT $1, 1, starts_at FROM (SELECT (date + time) AT TIME ZONE $2 AS starts_at FROM activities WHERE id = $1) s', [actId, 'America/Mexico_City']);
  due = (await dueNotifications()).filter((d) => d.id === actId).map((d) => d.endpoint).sort();
  assert.deepEqual(due, [sub('ana').endpoint, sub('beto').endpoint]);

  // Beto en "solo mis eventos" ya no recibe los de Ana
  await call('POST', '/push/subscribe', { subscription: sub('beto'), scope: 'mine', leadMinutes: 15 }, betoTk);
  due = (await dueNotifications()).filter((d) => d.id === actId).map((d) => d.endpoint);
  assert.deepEqual(due, [sub('ana').endpoint]);

  r = await call('POST', '/push/unsubscribe', { endpoint: sub('ana').endpoint }, anaTk);
  due = (await dueNotifications()).filter((d) => d.id === actId);
  assert.equal(due.length, 0);
  r = await call('GET', '/push/key', null, null);
  assert.equal(r.body.enabled, false);
});

test('una copia vieja de otro teléfono no desatiende un evento ni borra sus notas', async () => {
  const { markOverdueMissed } = await import('../src/merge.js');
  const b = (await call('GET', '/bootstrap')).body;
  const client = b.clients[0];
  let r = await call('POST', '/visits', { clientId: client.id, type: 'visit', date: '2026-12-10', time: '09:00', status: 'scheduled', notes: 'Objetivo' });
  const stale = r.body; // así se queda el teléfono que no se actualizó
  const plan = { id: 'p1', at: '2026-12-09T16:00:00.000Z', by: 1, name: 'Leslie', kind: 'plan', text: 'Visitar' };
  const close = { id: 'c1', at: '2026-12-10T16:00:00.000Z', by: 1, name: 'Alan', kind: 'close', text: 'Atendido, pidió cotización', loc: { lat: 21.88, lng: -102.29, acc: 9 } };
  r = await call('PUT', `/visits/${stale.id}`, { ...stale, status: 'completed', closingLocation: { lat: 21.88, lng: -102.29 }, details: { log: [plan, close] }, notes: 'Objetivo\n\n---\n[Cierre: 10:00 por Alan]: Atendido, pidió cotización' });
  assert.equal(r.body.status, 'completed');
  const closedAt = (await pool.query('SELECT closed_at FROM activities WHERE id = $1', [stale.id])).rows[0].closed_at;

  // El teléfono viejo lo marca como perdido con sus datos de antes
  const auto = { id: 'x1', at: '2026-12-11T14:00:00.000Z', by: null, name: 'Usuario', kind: 'system', text: '✖ Actividad marcada como PERDIDA automáticamente por vencimiento de fecha.' };
  r = await call('PUT', `/visits/${stale.id}`, { ...stale, status: 'missed', details: { log: [plan, auto] }, notes: 'Objetivo\n\n---\n[Sistema]: ✖ Actividad marcada como PERDIDA automáticamente por vencimiento de fecha.' });
  assert.equal(r.body.status, 'completed');
  assert.deepEqual(r.body.details.log.map((e) => e.id), ['legacy-0', 'p1', 'c1']);
  assert.match(r.body.notes, /Atendido, pidió cotización/);
  assert.doesNotMatch(r.body.notes, /PERDIDA/);
  assert.deepEqual(r.body.closingLocation, { lat: 21.88, lng: -102.29 });
  const after2 = (await pool.query('SELECT closed_at FROM activities WHERE id = $1', [stale.id])).rows[0].closed_at;
  assert.equal(after2.getTime(), closedAt.getTime());

  // Una nota nueva desde un teléfono con copia vieja se suma sin borrar las demás
  const extra = { id: 'n2', at: '2026-12-11T15:00:00.000Z', by: 1, name: 'Ana', kind: 'note', text: 'Llamó para confirmar' };
  r = await call('PUT', `/visits/${stale.id}`, { ...stale, status: 'completed', details: { log: [plan, extra] } });
  assert.deepEqual(r.body.details.log.map((e) => e.id), ['legacy-0', 'p1', 'c1', 'n2']);

  // Las vencidas las marca el servidor, sin tocar las atendidas
  r = await call('POST', '/visits', { clientId: client.id, type: 'call', date: '2026-01-05', status: 'scheduled', details: { log: [plan] } });
  const old = r.body;
  await markOverdueMissed();
  const v = (await call('GET', '/bootstrap')).body.visits;
  const o = v.find((x) => x.id === old.id);
  assert.equal(o.status, 'missed');
  assert.equal(o.details.log.at(-1).kind, 'system');
  assert.equal(v.find((x) => x.id === stale.id).status, 'completed');
});

test('cambios por campo e historial: lo que el teléfono no tocó se queda como está', async () => {
  const b = (await call('GET', '/bootstrap')).body;
  const client = b.clients[0];
  let r = await call('POST', '/visits', { clientId: client.id, type: 'visit', date: '2026-12-15', time: '09:00', status: 'scheduled', notes: 'Objetivo', details: { log: [] } });
  const stale = r.body;
  const close = { id: 'c9', at: '2026-12-15T16:00:00.000Z', by: 1, name: 'Alan', kind: 'close', text: 'Cerrado bien' };
  r = await call('PUT', `/visits/${stale.id}`, { ...stale, status: 'completed', details: { log: [close] }, notes: 'Objetivo\n\n---\nCerrado bien', _changed: ['status', 'details', 'details.log', 'notes'] });
  assert.equal(r.body.status, 'completed');
  // Otro teléfono con la copia vieja solo cambia la hora
  r = await call('PUT', `/visits/${stale.id}`, { ...stale, time: '11:30', _changed: ['time'] });
  assert.equal(r.body.time, '11:30');
  assert.equal(r.body.status, 'completed');
  assert.match(r.body.notes, /Cerrado bien/);
  assert.deepEqual(r.body.details.log.map((e) => e.id), ['c9']);
  assert.equal(r.body.details._changed, undefined);
  assert.equal(r.body.date, stale.date);
  // Cada cambio deja la versión anterior en el historial, con quién lo hizo
  const { rows } = await pool.query("SELECT changed_by, old_row FROM change_history WHERE table_name = 'activities' AND row_id = $1 ORDER BY id", [stale.id]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].old_row.status, 'scheduled');
  assert.equal(rows[1].old_row.status, 'completed');
  assert.ok(rows[1].changed_by);
});

test('respaldos: el iMac reporta con su clave y se detecta si dejan de llegar', async () => {
  const { checkBackupsFresh } = await import('../src/backup.js');
  process.env.BACKUP_TOKEN = 'b'.repeat(64);
  assert.equal(await checkBackupsFresh(), false); // sin reportes todavía: no molesta
  let res = await app.inject({ method: 'POST', url: '/backup/report', payload: { ok: true }, headers: { authorization: 'Backup malo' } });
  assert.equal(res.statusCode, 401);
  res = await app.inject({ method: 'POST', url: '/backup/report', payload: { ok: true, detail: '' }, headers: { authorization: `Backup ${'b'.repeat(64)}` } });
  assert.equal(res.statusCode, 200);
  assert.equal(await checkBackupsFresh(), false);
  assert.equal(await checkBackupsFresh(Date.now() + 27 * 3600000), true); // 27 h sin respaldo: avisa
  assert.equal(await checkBackupsFresh(Date.now() + 28 * 3600000), false); // y no repite el mismo día
  delete process.env.BACKUP_TOKEN;
});

test('notas viejas pasan a su tabla con la liga del mapa separada en latitud y longitud', async () => {
  const { migrateAllNotes } = await import('../src/notes.js');
  const { rows: [c] } = await pool.query('SELECT id FROM clients LIMIT 1');
  const notes = 'Entrega de Toxina\nEsta de 9 a 2\n\n---\n[Cierre: 01:34 p.m. por Alan Adair Fernandez Perez] Entregado con pago en efectivo.\n📍 Ubicación de cierre (±10 m): https://maps.google.com/?q=21.151095,-101.697605';
  const { rows: [a] } = await pool.query(
    "INSERT INTO activities (partner_id, type, status, date, time, notes, details) VALUES ($1, 'visit', 'completed', '2026-12-10', '09:00', $2, '{}') RETURNING id", [c.id, notes]);
  const { rows: [b] } = await pool.query(
    "INSERT INTO activities (partner_id, type, status, date, notes, details) VALUES ($1, 'call', 'completed', '2026-12-10', 'x', $2) RETURNING id",
    [c.id, JSON.stringify({ result: 'ok', log: [{ id: 'z1', at: '2026-12-10T18:00:00.000Z', kind: 'close', name: 'Ana', text: 'Listo', loc: { lat: 21.1, lng: -101.6, acc: 5 } }] })]);
  const cli = await pool.connect();
  try { assert.ok(await migrateAllNotes(cli) >= 2); assert.equal(await migrateAllNotes(cli), 0); } finally { cli.release(); }
  const { rows } = await pool.query('SELECT activity_id, kind, body, at, latitude, longitude, accuracy FROM activity_notes WHERE activity_id = ANY($1) ORDER BY activity_id, at NULLS FIRST', [[a.id, b.id]]);
  const cierre = rows.find((r) => r.activity_id === a.id && r.kind === 'close');
  assert.equal(cierre.body, 'Entregado con pago en efectivo.'); // sin la liga
  assert.deepEqual([Number(cierre.latitude), Number(cierre.longitude), cierre.accuracy], [21.151095, -101.697605, 10]);
  assert.equal(cierre.at.toISOString(), '2026-12-10T19:34:00.000Z'); // 1:34 p.m. hora de México
  assert.equal(rows.find((r) => r.activity_id === a.id && r.kind === 'legacy').body, 'Entrega de Toxina\nEsta de 9 a 2');
  assert.equal(rows.find((r) => r.activity_id === b.id).body, 'Listo');
  const { rows: [bd] } = await pool.query('SELECT details FROM activities WHERE id = $1', [b.id]);
  assert.deepEqual(bd.details, { result: 'ok' }); // log ya no vive en details
  const v = (await call('GET', '/bootstrap')).body.visits.find((x) => x.id === a.id);
  assert.deepEqual(v.details.log.map((e) => e.kind), ['legacy', 'close']);
  assert.deepEqual(v.details.log[1].loc, { lat: 21.151095, lng: -101.697605, acc: 10 });
});
