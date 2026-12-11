// Notificaciones en el teléfono (Web Push) antes de cada visita, llamada o tarea.
//
// Cada teléfono que activa los avisos guarda aquí su "suscripción". Cada minuto revisamos
// las actividades que empiezan pronto y mandamos el aviso una sola vez por persona.
// Las llaves VAPID (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) las genera el instalador en .env.
import webpush from 'web-push';
import { q } from './db.js';

const TZ = process.env.APP_TZ || 'America/Mexico_City';
const TYPE_NAME = { visit: 'Visita', call: 'Llamada', task: 'Tarea' };
export const pushEnabled = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

export async function ensurePushTables() {
  await q(`CREATE TABLE IF NOT EXISTS push_subscriptions (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint     TEXT NOT NULL UNIQUE,
    keys         JSONB NOT NULL,
    scope        TEXT NOT NULL DEFAULT 'mine',      -- 'mine' (mis eventos) o 'team' (los de mi equipo)
    lead_minutes SMALLINT NOT NULL DEFAULT 15,      -- cuántos minutos antes avisar
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await q(`CREATE TABLE IF NOT EXISTS push_sent (
    activity_id BIGINT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    starts_at   TIMESTAMPTZ NOT NULL,               -- si se reprograma, se vuelve a avisar
    sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (activity_id, user_id, starts_at))`);
}

let configured = false;
function configure() {
  if (configured || !pushEnabled()) return pushEnabled();
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:soporte@kliniken.com.mx', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  configured = true;
  return true;
}

export async function sendTo(sub, payload) {
  if (!configure()) return false;
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
    return true;
  } catch (e) {
    // 404/410: el teléfono ya no acepta avisos (desinstaló la app o quitó el permiso)
    if (e.statusCode === 404 || e.statusCode === 410) await q('DELETE FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
    else console.error('Aviso no enviado:', e.statusCode || '', e.body || e.message);
    return false;
  }
}

export function pushRoutes(app, auth) {
  app.get('/push/key', async () => ({ enabled: pushEnabled(), publicKey: process.env.VAPID_PUBLIC_KEY || null }));

  app.get('/push/subscription', { preHandler: auth }, async (req) => {
    const endpoint = String(req.query?.endpoint || '');
    const { rows } = await q('SELECT scope, lead_minutes AS "leadMinutes" FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [endpoint, req.me.id]);
    return rows[0] || null;
  });

  app.post('/push/subscribe', { preHandler: auth }, async (req, reply) => {
    const { subscription, scope, leadMinutes } = req.body || {};
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return reply.code(400).send({ error: 'Suscripción inválida' });
    const sc = scope === 'team' && req.me.role !== 'Vendedor' ? 'team' : 'mine';
    const lead = [5, 10, 15, 30, 60, 120].includes(Number(leadMinutes)) ? Number(leadMinutes) : 15;
    await q(`INSERT INTO push_subscriptions (user_id, endpoint, keys, scope, lead_minutes) VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys = EXCLUDED.keys, scope = EXCLUDED.scope,
               lead_minutes = EXCLUDED.lead_minutes, updated_at = now()`,
      [req.me.id, subscription.endpoint, JSON.stringify(subscription.keys), sc, lead]);
    return { ok: true, scope: sc, leadMinutes: lead };
  });

  app.post('/push/unsubscribe', { preHandler: auth }, async (req) => {
    await q('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [String(req.body?.endpoint || ''), req.me.id]);
    return { ok: true };
  });

  app.post('/push/test', { preHandler: auth }, async (req, reply) => {
    const { rows } = await q('SELECT endpoint, keys FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [String(req.body?.endpoint || ''), req.me.id]);
    if (!rows[0]) return reply.code(404).send({ error: 'Este teléfono no tiene avisos activados' });
    const ok = await sendTo(rows[0], { title: '🔔 Avisos activados', body: 'Así te llegarán los recordatorios de tu agenda.', url: '/', tag: 'prueba' });
    return { ok };
  });
}

// Actividades que empiezan dentro del margen de cada suscripción y que aún no se avisaron
export async function dueNotifications() {
  const { rows } = await q(`
    WITH acts AS (
      SELECT a.id, a.type, a.user_id, a.partner_id, c.name AS client, u.full_name AS vendor, u.manager_id,
             ((a.date + COALESCE(a.time, TIME '09:00')) AT TIME ZONE $1) AS starts_at,
             to_char(COALESCE(a.time, TIME '09:00'), 'HH24:MI') AS hhmm
      FROM activities a
      JOIN clients c ON c.id = a.partner_id
      LEFT JOIN users u ON u.id = a.user_id
      WHERE a.status = 'scheduled' AND a.date BETWEEN (now() AT TIME ZONE $1)::date - 1 AND (now() AT TIME ZONE $1)::date + 1
    )
    SELECT s.endpoint, s.keys, s.user_id AS "subUser", a.id, a.type, a.client, a.vendor, a.hhmm, a.starts_at, a.user_id AS owner
    FROM push_subscriptions s
    JOIN users me ON me.id = s.user_id AND me.is_active
    JOIN acts a ON a.starts_at > now() - interval '2 minutes' AND a.starts_at <= now() + make_interval(mins => s.lead_minutes::int)
    WHERE (a.user_id = s.user_id
           OR (s.scope = 'team' AND me.role = 'Administrador')
           OR (s.scope = 'team' AND me.role = 'Jefe de Equipo' AND a.manager_id = s.user_id))
      AND NOT EXISTS (SELECT 1 FROM push_sent p WHERE p.activity_id = a.id AND p.user_id = s.user_id AND p.starts_at = a.starts_at)`, [TZ]);
  return rows;
}

export async function runPushTick() {
  if (!pushEnabled()) return 0;
  const due = await dueNotifications();
  const marked = new Set();
  let sent = 0;
  for (const d of due) {
    const key = `${d.id}:${d.subUser}`;
    const mine = String(d.owner) === String(d.subUser);
    const ok = await sendTo(d, {
      title: `${TYPE_NAME[d.type] || 'Actividad'} a las ${d.hhmm}`,
      body: `${d.client}${mine ? '' : ` · ${d.vendor || ''}`}`,
      url: `/?visit=${d.id}`, tag: `act-${d.id}`,
    });
    if (ok) sent++;
    if (!marked.has(key)) {
      marked.add(key);
      await q('INSERT INTO push_sent (activity_id, user_id, starts_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [d.id, d.subUser, d.starts_at]);
    }
  }
  return sent;
}

export function startPushScheduler(log) {
  if (!pushEnabled()) { log?.warn('Avisos push desactivados: faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY en .env'); return null; }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { const n = await runPushTick(); if (n) log?.info(`Avisos enviados: ${n}`); }
    catch (e) { log?.error(e); }
    finally { running = false; }
  };
  setTimeout(tick, 5000);
  return setInterval(tick, 60000);
}
