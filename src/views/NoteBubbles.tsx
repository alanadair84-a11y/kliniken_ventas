import React, { useState } from 'react';
import { getLog, canSeeLocations, hhmm, ymd } from '../notes';
import { mapsLink } from '../utils';

const PAGE = 5;
const KIND_LABEL = { close: 'Cierre', plan: 'Objetivo', system: 'Sistema', origin: 'Viene de la actividad anterior' };

// Notas de una actividad como burbujas de chat: se ve la última y "Ver notas anteriores" carga de 5 en 5
export default function NoteBubbles({ visit, user, settings, darkMode, onOpenParent }) {
  const [shown, setShown] = useState(1);
  const log = getLog(visit);
  if (!log.length) return null;
  const seeLoc = canSeeLocations(user, settings);
  const start = Math.max(0, log.length - shown);
  const visible = log.slice(start);
  const hidden = start;

  return (
    <div className={`p-4 md:p-6 rounded-3xl border ${darkMode ? 'bg-gray-800/30 border-gray-800' : 'bg-[#EFEAE2] border-gray-100'}`}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Notas</p>
        {visit.parentId && onOpenParent && (
          <button onClick={onOpenParent} className="text-[11px] font-bold text-[#367B8A] underline">Ver actividad anterior</button>
        )}
      </div>
      {hidden > 0 && (
        <div className="flex justify-center mb-3">
          <button onClick={() => setShown(shown + PAGE)} className={`text-xs font-bold px-4 py-2 rounded-full shadow-sm ${darkMode ? 'bg-gray-700 text-gray-200' : 'bg-white text-[#367B8A]'}`}>
            ▲ Ver notas anteriores ({hidden})
          </button>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {visible.map((e) => {
          const mine = e.by !== undefined && e.by !== null ? e.by === user?.id : (e.name && e.name === (user?.fullName || user?.name));
          const when = e.at ? new Date(e.at) : null;
          const time = when ? hhmm(when) : (e.time || '');
          const showDate = when && ymd(when) !== visit.date;
          if (e.kind === 'system' || e.kind === 'origin') {
            return (
              <div key={e.id} className="flex justify-center">
                <div className={`max-w-[90%] text-[11px] px-3 py-1.5 rounded-lg text-center whitespace-pre-wrap ${darkMode ? 'bg-gray-700 text-gray-300' : 'bg-[#FFF5C4] text-gray-700'}`}>
                  {e.kind === 'origin' && <b className="block">{KIND_LABEL.origin}</b>}
                  {e.text}
                </div>
              </div>
            );
          }
          return (
            <div key={e.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`relative max-w-[85%] px-3 pt-2 pb-1 rounded-2xl shadow-sm ${mine ? 'rounded-tr-sm' : 'rounded-tl-sm'} ${mine ? (darkMode ? 'bg-[#1d4f59] text-white' : 'bg-[#D9FDD3] text-gray-900') : (darkMode ? 'bg-gray-700 text-white' : 'bg-white text-gray-900')}`}>
                {(!mine || e.kind !== 'note') && (
                  <p className={`text-[11px] font-black mb-0.5 ${e.kind === 'close' ? 'text-green-700' : e.kind === 'plan' ? 'text-purple-600' : 'text-[#367B8A]'}`}>
                    {!mine && e.name ? e.name : ''}{!mine && e.name && KIND_LABEL[e.kind] ? ' · ' : ''}{KIND_LABEL[e.kind] || ''}
                  </p>
                )}
                <p className="text-[15px] leading-snug whitespace-pre-wrap break-words">{e.text}</p>
                <div className="flex items-center justify-end gap-2 mt-0.5">
                  {seeLoc && e.loc && (e.loc.lat !== undefined || e.loc.url) && (
                    <a href={e.loc.url || mapsLink(Number(e.loc.lat).toFixed(6), Number(e.loc.lng).toFixed(6))} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-orange-600 underline">
                      📍 Ubicación{e.loc.acc ? ` ±${e.loc.acc} m` : ''}
                    </a>
                  )}
                  {seeLoc && e.loc?.error && <span className="text-[10px] font-bold text-amber-600">⚠️ Sin GPS: {e.loc.error}</span>}
                  <span className="text-[10px] text-gray-500 whitespace-nowrap">{showDate ? `${when.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} ` : ''}{time}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
