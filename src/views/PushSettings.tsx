import React, { useEffect, useState } from 'react';
import { pushSupported, pushStatus, enablePush, disablePush, testPush } from '../push';

// Tarjeta de Ajustes: avisos en el teléfono antes de cada evento de la agenda
export default function PushSettings({ user, theme }) {
  const [st, setSt] = useState(null);
  const [scope, setScope] = useState('mine');
  const [lead, setLead] = useState(15);
  const [busy, setBusy] = useState(false);
  const canTeam = user?.role === 'Administrador' || user?.role === 'Jefe de Equipo';

  const load = async () => {
    try {
      const s = await pushStatus();
      setSt(s);
      if (s.scope) setScope(s.scope);
      if (s.leadMinutes) setLead(s.leadMinutes);
    } catch { setSt({ supported: pushSupported(), error: true }); }
  };
  useEffect(() => { load(); }, []);

  const act = async (fn) => {
    setBusy(true);
    try { await fn(); await load(); }
    catch (e) { alert('⚠️ ' + (e?.message || e)); }
    finally { setBusy(false); }
  };
  const save = (sc, ld) => { setScope(sc); setLead(ld); if (st?.subscribed) act(() => enablePush(sc, ld)); };

  const field = `p-3 rounded-xl outline-none text-sm font-bold w-full ${theme.inputBg}`;
  return (
    <div className={`p-6 rounded-2xl shadow-sm border flex flex-col gap-3 ${theme.cardBg} ${theme.border}`}>
      <p className={`text-sm font-bold ${theme.textSecondary}`}>🔔 Avisos en este teléfono</p>
      {!st && <p className="text-xs text-gray-400">Revisando…</p>}
      {st && !st.supported && <p className="text-xs text-amber-600">Este navegador no admite avisos. En Android usa Chrome con la app instalada; en iPhone, instala la app en la pantalla de inicio (iOS 16.4 o más).</p>}
      {st?.supported && st.serverEnabled === false && <p className="text-xs text-amber-600">El servidor todavía no tiene los avisos activados.</p>}
      {st?.supported && st.permission === 'denied' && <p className="text-xs text-amber-600">Bloqueaste las notificaciones para esta app. Actívalas en los ajustes del teléfono (Apps → esta app → Notificaciones).</p>}
      {st?.supported && (
        <>
          {canTeam && (
            <select value={scope} onChange={(e) => save(e.target.value, lead)} className={field} disabled={busy}>
              <option value="mine">Solo mis eventos</option>
              <option value="team">{user?.role === 'Administrador' ? 'Todos los eventos' : 'Los de mi equipo'}</option>
            </select>
          )}
          <select value={lead} onChange={(e) => save(scope, Number(e.target.value))} className={field} disabled={busy}>
            {[5, 10, 15, 30, 60, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos antes` : `${m / 60} hora${m > 60 ? 's' : ''} antes`}</option>)}
          </select>
          {st.subscribed ? (
            <div className="flex gap-2">
              <button onClick={() => act(testPush)} disabled={busy} className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-[#367B8A]">Probar</button>
              <button onClick={() => act(disablePush)} disabled={busy} className="flex-1 py-3 rounded-xl text-sm font-bold border border-gray-300 text-gray-500">Desactivar</button>
            </div>
          ) : (
            <button onClick={() => act(() => enablePush(scope, lead))} disabled={busy || st.serverEnabled === false} className="py-3 rounded-xl text-sm font-bold text-white bg-[#367B8A] disabled:opacity-50">
              {busy ? 'Activando…' : 'Activar avisos'}
            </button>
          )}
          {st.subscribed && <p className="text-[11px] text-green-600 font-bold">✓ Activados en este teléfono</p>}
        </>
      )}
    </div>
  );
}
