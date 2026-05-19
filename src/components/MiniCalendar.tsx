import React, { useState } from 'react';
import { IconChevronRight } from '../Icons';

export default function MiniCalendar({
  currentDate,
  setCurrentDate,
  visits,
  onClose,
  theme,
  darkMode,
}) {
  const [viewDate, setViewDate] = useState(new Date(currentDate));

  const changeMonth = (offset) => {
    const newD = new Date(viewDate);
    newD.setMonth(newD.getMonth() + offset);
    setViewDate(newD);
  };

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();

  const days = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(new Date(year, month, i));

  const monthNames = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-sm rounded-[2.5rem] shadow-2xl p-6 ${theme.cardBg} ${theme.border}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-6 px-2">
          <button
            onClick={() => changeMonth(-1)}
            className={`p-2 rounded-full active:scale-90 transition-transform ${
              darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'
            }`}
          >
            <div style={{ transform: 'rotate(180deg)' }}>
              <IconChevronRight />
            </div>
          </button>
          <h3
            className={`font-black text-lg uppercase tracking-widest ${theme.textPrimary}`}
          >
            {monthNames[month]} {year}
          </h3>
          <button
            onClick={() => changeMonth(1)}
            className={`p-2 rounded-full active:scale-90 transition-transform ${
              darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'
            }`}
          >
            <IconChevronRight />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'].map((d) => (
            <div
              key={d}
              className="text-[10px] font-black text-gray-400 uppercase tracking-tighter"
            >
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d, i) => {
            if (!d) return <div key={i} className="h-12"></div>;
            const dStr =
              d.getFullYear() +
              '-' +
              String(d.getMonth() + 1).padStart(2, '0') +
              '-' +
              String(d.getDate()).padStart(2, '0');
            const isSelected =
              dStr ===
              currentDate.getFullYear() +
                '-' +
                String(currentDate.getMonth() + 1).padStart(2, '0') +
                '-' +
                String(currentDate.getDate()).padStart(2, '0');
            const isToday =
              dStr ===
              new Date().getFullYear() +
                '-' +
                String(new Date().getMonth() + 1).padStart(2, '0') +
                '-' +
                String(new Date().getDate()).padStart(2, '0');
            const dayVisits = visits.filter((v) => v.date === dStr);
            return (
              <button
                key={i}
                onClick={() => {
                  setCurrentDate(d);
                  onClose();
                }}
                className={`h-12 flex flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${
                  isSelected
                    ? 'bg-[#367B8A] text-white shadow-md'
                    : darkMode
                    ? 'hover:bg-gray-800 text-gray-300'
                    : 'hover:bg-gray-100 text-gray-700'
                } ${isToday && !isSelected ? 'border border-[#367B8A]' : ''}`}
              >
                <span
                  className={`text-sm ${
                    isSelected ? 'font-black' : 'font-bold'
                  }`}
                >
                  {d.getDate()}
                </span>
                <div className="flex gap-0.5 mt-1 h-1.5">
                  {dayVisits.some((v) => v.type === 'visit') && (
                    <div
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-white' : 'bg-[#367B8A]'
                      }`}
                    ></div>
                  )}
                  {dayVisits.some((v) => v.type === 'call') && (
                    <div
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-orange-200' : 'bg-orange-500'
                      }`}
                    ></div>
                  )}
                  {dayVisits.some((v) => v.type === 'task') && (
                    <div
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected ? 'bg-purple-200' : 'bg-purple-500'
                      }`}
                    ></div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
