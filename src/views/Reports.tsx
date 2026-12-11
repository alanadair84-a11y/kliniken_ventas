import React, { useState } from 'react';
import { getRelativeDateStr } from '../utils';
import { canSeeLocations } from '../notes';
import { reportableVendors, dayReport, focusCard, addDays, prettyDate } from '../reports';

// Tarjeta de Reportes (en Métricas): elegir fecha y vendedor, y generar los PDF
export default function Reports({ user, visits, clients, vendors, settings, theme, darkMode }) {
  const [date, setDate] = useState(getRelativeDateStr(0));
  const options = reportableVendors(user, vendors);
  const [who, setWho] = useState(user?.role === 'Vendedor' ? String(user.id) : 'all');
  const [busy, setBusy] = useState(null);

  const chosen = who === 'all' ? options : options.filter((v) => String(v.id) === who);
  const label = who === 'all'
    ? (user?.role === 'Administrador' ? 'Todo el equipo' : user?.role === 'Jefe de Equipo' ? 'Mi equipo' : chosen[0]?.fullName || '')
    : chosen[0]?.fullName || '';
  const fileDate = date.replace(/-/g, '');
  const fileWho = (label || 'equipo').normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_');

  const run = async (kind) => {
    if (!chosen.length) return alert('No hay vendedores para este reporte.');
    setBusy(kind);
    try {
      const pdf = await import('../pdf');
      if (kind === 'day') {
        const data = dayReport({ visits, clients, vendors, date, vendorIds: chosen.map((v) => v.id) });
        const doc = await pdf.dayReportPdf(data, { title: 'Reporte del día', vendorsLabel: label, showLocations: canSeeLocations(user, settings), multiVendor: chosen.length > 1 });
        await pdf.deliver(doc, `Reporte_${fileWho}_${fileDate}.pdf`);
      } else {
        const focusDate = addDays(date, 1);
        const cards = chosen.map((v) => focusCard({ visits, clients, vendor: v, date: focusDate }));
        const doc = await pdf.focusPdf(cards);
        await pdf.deliver(doc, `Foco_${fileWho}_${focusDate.replace(/-/g, '')}.pdf`);
      }
    } catch (e) {
      console.error(e);
      alert('No se pudo generar el PDF: ' + (e?.message || e));
    } finally { setBusy(null); }
  };

  const field = `w-full p-3 rounded-xl outline-none text-sm font-bold focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`;
  return (
    <div className={`p-6 rounded-2xl shadow-sm border ${theme.cardBg} ${theme.border}`}>
      <h3 className={`text-lg font-bold mb-1 ${theme.textPrimary}`}>📄 Reportes</h3>
      <p className={`text-xs mb-4 ${theme.textSecondary}`}>Se generan en el teléfono (funciona sin señal) y se pueden compartir por WhatsApp o correo.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${theme.textSecondary}`}>Fecha</label>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={field} />
        </div>
        <div>
          <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${theme.textSecondary}`}>Vendedor</label>
          <select value={who} onChange={(e) => setWho(e.target.value)} disabled={options.length <= 1} className={field}>
            {options.length > 1 && <option value="all">{user?.role === 'Administrador' ? 'Todo el equipo' : 'Mi equipo'}</option>}
            {options.map((v) => <option key={v.id} value={String(v.id)}>{v.id === user?.id ? `Yo (${v.fullName})` : v.fullName}</option>)}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button onClick={() => run('day')} disabled={!!busy} className="py-4 rounded-xl text-white font-bold bg-[#367B8A] shadow-md active:scale-95 transition-transform disabled:opacity-60">
          {busy === 'day' ? 'Generando…' : 'Reporte del día'}
        </button>
        <button onClick={() => run('focus')} disabled={!!busy} className={`py-4 rounded-xl font-bold border-2 border-[#367B8A] text-[#367B8A] active:scale-95 transition-transform disabled:opacity-60 ${darkMode ? 'bg-transparent' : 'bg-white'}`}>
          {busy === 'focus' ? 'Generando…' : `Foco de mañana (${prettyDate(addDays(date, 1)).split(',')[0]})`}
        </button>
      </div>
    </div>
  );
}
