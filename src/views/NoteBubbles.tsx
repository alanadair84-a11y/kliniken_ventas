import React, { useState } from 'react';
import { getLog, parseLegacy, canSeeLocations, hhmm, ymd } from '../notes';
import { mapsLink } from '../utils';

const PAGE = 5;
const KIND_LABEL = { close: 'Cierre', plan: 'Objetivo', system: 'Sistema', legacy: '' };

// Separa las notas propias del evento de las que vienen de actividades anteriores.
// Formato viejo: la bitácora del evento anterior venía copiada después de "[Origen de esta actividad]".
function splitOwn(visit) {
  const log = getLog(visit);
  const o = log.findIndex((e) => e.kind === 'origin');
  if (o < 0) return { own: log, inherited: [] };
  // Lo agregado después (con fecha y hora) es de este evento; y si se cerró con la versión vieja,
  // su cierre es la última nota antes de eso
  let end = log.length;
  while (end > o + 1 && log[end - 1].at) end--;
  const tail = log.slice(end);
  if (visit.status !== 'scheduled' && !tail.some((e) => e.kind === 'close') && end - 1 > o && log[end - 1].kind === 'close') { end--; tail.unshift(log[end]); }
  const origin = log[o];
  const first = origin.text ? (parseLegacy(origin.text)[0] || { text: origin.text, kind: 'legacy' }) : null;
  const inherited = [...(first ? [{ ...first, id: origin.id }] : []), ...log.slice(o + 1, end)];
  return { own: [...log.slice(0, o), ...tail], inherited };
}

// Notas de actividades anteriores (por parentId), de la más vieja a la más reciente
function previousNotes(visit, allVisits) {
  const chain = [];
  const seen = new Set();
  let p = visit;
  while (p?.parentId && !seen.has(String(p.parentId)) && chain.length < 20) {
    seen.add(String(p.parentId));
    p = (allVisits || []).find((v) => String(v.id) === String(p.parentId) || String(v._localId) === String(p.parentId));
    if (p) chain.unshift(p);
  }
  const out = [];
  for (const v of chain) {
    const { own, inherited } = splitOwn(v);
    if (out.length === 0) out.push(...inherited);
    out.push(...own.filter((e) => e.kind !== 'system').map((e) => ({ ...e, id: `${v.id}-${e.id}` })));
  }
  return out;
}

// Notas como burbujas de chat: todas las del evento; de las actividades anteriores solo la que originó
// este evento, y "Ver notas anteriores" abre las demás de 5 en 5
export default function NoteBubbles({ visit, user, settings, darkMode, onOpenParent, allVisits = [] }) {
  const [shown, setShown] = useState(1);
  const { own, inherited } = splitOwn(visit);
  const previous = visit.parentId ? previousNotes(visit, allVisits) : inherited;
  if (!own.length && !previous.length) return null;
  const seeLoc = canSeeLocations(user, settings);
  const start = Math.max(0, previous.length - shown);
  const prevVisible = previous.slice(start);
  const hidden = start;
  const visible = [...prevVisible.map((e) => ({ ...e, prev: true })), ...own];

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
                  
                  {e.text}
                </div>
              </div>
            );
          }
          return (
            <React.Fragment key={e.id}>
            {!e.prev && visible[visible.indexOf(e) - 1]?.prev && (
              <div className="flex items-center gap-2 my-1"><div className="flex-1 h-px bg-gray-300"></div><span className="text-[10px] font-bold text-gray-500 uppercase">Este evento</span><div className="flex-1 h-px bg-gray-300"></div></div>
            )}
            <div className={`flex ${mine ? 'justify-end' : 'justify-start'} ${e.prev ? 'opacity-75' : ''}`}>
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
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
