




import React, { useState, useEffect } from 'react';
import { IconPlus, IconChevronRight, IconCalendar, IconMapPin, IconPhone } from '../Icons';
import { TASK_TEMPLATES, sanitizeInput, getRelativeDateStr } from '../utils';

export default function Agenda({ user, visits, setVisits, clients, theme, darkMode, activeTab, navigateTo }) {
  
  // ==========================================
  // ESTADOS PRINCIPALES
  // ==========================================
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activityFilter, setActivityFilter] = useState('all'); // all, visit, call
  const [showOnlyMine, setShowOnlyMine] = useState(user.role === 'Vendedor');
  const [isCapturingGPS, setIsCapturingGPS] = useState(false);

  // Estados para nueva visita
  const [selectedClientId, setSelectedClientId] = useState('');
  const [newVisitType, setNewVisitType] = useState('visit');
  const [newVisitObjective, setNewVisitObjective] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [clientSearch, setClientSearch] = useState('');

  // ==========================================
  // LÓGICA DE FILTRADO
  // ==========================================
  const getFilteredVisits = () => {
    let filtered = [...visits];
    
    // Filtro por Dueño (Privacidad)
    if (showOnlyMine) {
      filtered = filtered.filter(v => v.vendor === user.fullName);
    }

    // Filtro por Tipo (Visita/Llamada)
    if (activityFilter !== 'all') {
      filtered = filtered.filter(v => v.type === activityFilter);
    }

    // Filtro por Fecha (Hoy)
    const dateStr = currentDate.toISOString().split('T')[0];
    return filtered.filter(v => v.date === dateStr);
  };

  const homeVisits = getFilteredVisits();

  // ==========================================
  // FUNCIONES DE GPS Y GUARDADO
  // ==========================================
  
  const handleStartVisit = (e) => {
    e.preventDefault();
    
    // VALIDACIÓN: El cliente debe existir
    const clientExists = clients.find(c => c.id.toString() === selectedClientId);
    if (!clientExists) {
      alert("❌ Error: Debes seleccionar un cliente válido de la base de datos.");
      return;
    }

    const newVisit = {
      id: Date.now(),
      clientId: clientExists.id,
      clientName: clientExists.name,
      date: currentDate.toISOString().split('T')[0],
      type: newVisitType,
      objective: newVisitObjective, // Nota de entrada
      result: '', // Vacío hasta la salida
      vendor: user.fullName,
      status: 'Programada',
      checkInTime: new Date().toLocaleTimeString(),
      locationStart: null,
      locationEnd: null
    };

    setVisits([newVisit, ...visits]);
    resetForm();
    navigateTo('home');
  };

  const handleFinishVisit = (visitId, resultNotes) => {
    setIsCapturingGPS(true);

    if (!navigator.geolocation) {
      alert("GPS no soportado. Se cerrará sin ubicación.");
      completeClosing(visitId, resultNotes, null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          link: `https://www.google.com/maps?q=${pos.coords.latitude},${pos.coords.longitude}`
        };
        completeClosing(visitId, resultNotes, coords);
      },
      () => {
        alert("No se pudo obtener GPS. Cerrando visita sin coordenadas.");
        completeClosing(visitId, resultNotes, null);
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const completeClosing = (visitId, resultNotes, coords) => {
    const updated = visits.map(v => {
      if (v.id === visitId) {
        return { 
          ...v, 
          status: 'Finalizada', 
          result: resultNotes, 
          locationEnd: coords,
          checkOutTime: new Date().toLocaleTimeString() 
        };
      }
      return v;
    });
    setVisits(updated);
    setIsCapturingGPS(false);
  };

  const resetForm = () => {
    setSelectedClientId('');
    setNewVisitObjective('');
    setClientSearch('');
  };

  // ==========================================
  // DISEÑO VISUAL (RENDER)
  // ==========================================
  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden relative">
      
      {/* HEADER Y FILTROS */}
      <div className={`p-4 md:p-8 border-b flex-shrink-0 ${theme.border}`}>
        <div className="flex justify-between items-end mb-6">
          <div>
            <p className={`text-sm font-bold uppercase tracking-widest ${theme.textSecondary}`}>
              {currentDate.toLocaleDateString('es-MX', { weekday: 'long' })}
            </p>
            <h1 className={`text-3xl font-black ${theme.textPrimary}`}>Mi Agenda</h1>
          </div>
          
          {/* BOTÓN: FILTRO DE PRIVACIDAD (SOLO ADMIN/JEFE) */}
          {['Administrador', 'Jefe de Equipo'].includes(user.role) && (
            <button 
              onClick={() => setShowOnlyMine(!showOnlyMine)}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-tighter transition-all ${
                showOnlyMine ? 'bg-[#367B8A] text-white shadow-lg' : `border-2 border-[#367B8A] text-[#367B8A]`
              }`}
            >
              {showOnlyMine ? '👤 Solo Yo' : '🌎 Ver Todo'}
            </button>
          )}
        </div>

        {/* FILTROS DE TIPO DE ACTIVIDAD */}
        <div className="flex gap-2">
          {['all', 'visit', 'call'].map(f => (
            <button key={f} onClick={() => setActivityFilter(f)} className={`px-4 py-2 rounded-lg text-xs font-bold capitalize ${activityFilter === f ? 'bg-[#367B8A] text-white' : `${theme.inputBg} ${theme.textSecondary}`}`}>
              {f === 'all' ? 'Todo' : f === 'visit' ? '📍 Visitas' : '📞 Llamadas'}
            </button>
          ))}
        </div>
      </div>

      {/* LISTA DE ACTIVIDADES */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-32">
        <div className="max-w-3xl mx-auto space-y-4">
          {homeVisits.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400"><IconCalendar /></div>
              <p className={theme.textSecondary}>No hay actividades para este día.</p>
            </div>
          ) : (
            homeVisits.map(visit => (
              <div key={visit.id} className={`p-6 rounded-3xl border shadow-sm ${theme.cardBg} ${theme.border}`}>
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <span className={`text-[10px] font-black uppercase px-2 py-1 rounded-md ${visit.status === 'Finalizada' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                      {visit.status}
                    </span>
                    <h3 className={`text-xl font-bold mt-2 ${theme.textPrimary}`}>{visit.clientName}</h3>
                  </div>
                  <p className="text-xs font-bold text-gray-400">{visit.checkInTime}</p>
                </div>

                {/* CUADRO 1: OBJETIVO (BLOQUEADO) */}
                <div className={`p-4 rounded-2xl mb-4 text-sm border-l-4 border-[#367B8A] ${darkMode ? 'bg-gray-800/50' : 'bg-blue-50/50'}`}>
                  <p className="text-[10px] font-black text-[#367B8A] uppercase mb-1">🎯 Objetivo de Entrada</p>
                  <p className={theme.textPrimary}>{visit.objective}</p>
                </div>

                {/* CUADRO 2: RESULTADO (EDITABLE SOLO SI ESTÁ PENDIENTE) */}
                {visit.status === 'Programada' ? (
                  <div className="space-y-3">
                    <textarea 
                      id={`result-${visit.id}`}
                      placeholder="¿Qué se discutió? ¿Hubo compromisos?..."
                      className={`w-full p-4 rounded-2xl text-sm border-none outline-none focus:ring-2 focus:ring-green-500 ${theme.inputBg}`}
                    />
                    <button 
                      disabled={isCapturingGPS}
                      onClick={() => {
                        const val = document.getElementById(`result-${visit.id}`).value;
                        if(!val) return alert("Escribe el resultado antes de cerrar.");
                        handleFinishVisit(visit.id, val);
                      }}
                      className="w-full py-3 bg-green-600 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-2"
                    >
                      {isCapturingGPS ? '🛰️ Capturando GPS...' : '🏁 Finalizar y Registrar GPS'}
                    </button>
                  </div>
                ) : (
                  <div className={`p-4 rounded-2xl text-sm border-l-4 border-green-500 ${darkMode ? 'bg-gray-800/50' : 'bg-green-50/50'}`}>
                    <p className="text-[10px] font-black text-green-600 uppercase mb-1">✅ Resultado de Salida</p>
                    <p className={theme.textPrimary}>{visit.result}</p>
                    {visit.locationEnd && (
                      <a href={visit.locationEnd.link} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-[10px] font-bold text-blue-500 uppercase">
                        📍 Ubicación de Cierre Verificada
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* MODAL: PROGRAMAR NUEVA VISITA (VALIDADO) */}
      {activeTab === 'new-visit' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col ${theme.cardBg}`}>
            <div className="p-8 border-b flex justify-between items-center">
              <h3 className={`text-2xl font-black ${theme.textPrimary}`}>Programar Actividad</h3>
              <button onClick={() => navigateTo('home')} className="text-gray-400">✖</button>
            </div>
            
            <form onSubmit={handleStartVisit} className="p-8 space-y-6 overflow-y-auto">
              {/* BUSCADOR DE CLIENTES REALES */}
              <div className="relative">
                <label className="block text-xs font-black uppercase mb-2 text-gray-400 tracking-widest">Seleccionar Cliente de Base de Datos *</label>
                <input 
                  type="text"
                  placeholder="Buscar cliente por nombre..."
                  value={clientSearch}
                  onChange={(e) => {setClientSearch(e.target.value); setShowClientDropdown(true);}}
                  className={`w-full p-4 rounded-2xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`}
                />
                {showClientDropdown && clientSearch && (
                  <div className={`absolute z-10 w-full mt-2 rounded-2xl shadow-xl border max-h-48 overflow-y-auto ${theme.cardBg} ${theme.border}`}>
                    {clients.filter(c => c.name.toLowerCase().includes(clientSearch.toLowerCase())).map(c => (
                      <div key={c.id} onClick={() => { setSelectedClientId(c.id.toString()); setClientSearch(c.name); setShowClientDropdown(false); }} className={`p-4 cursor-pointer hover:bg-[#367B8A]/10 border-b ${theme.border}`}>
                        <p className="font-bold text-sm">{c.name}</p>
                        <p className="text-[10px] text-gray-400">{c.address || 'Sin dirección'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-black uppercase mb-2 text-gray-400 tracking-widest">Tipo de Acción</label>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setNewVisitType('visit')} className={`flex-1 py-4 rounded-2xl font-bold border-2 transition-all ${newVisitType === 'visit' ? 'border-[#367B8A] bg-[#367B8A]/10 text-[#367B8A]' : 'border-transparent bg-gray-100'}`}>📍 Visita</button>
                  <button type="button" onClick={() => setNewVisitType('call')} className={`flex-1 py-4 rounded-2xl font-bold border-2 transition-all ${newVisitType === 'call' ? 'border-[#367B8A] bg-[#367B8A]/10 text-[#367B8A]' : 'border-transparent bg-gray-100'}`}>📞 Llamada</button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-black uppercase mb-2 text-gray-400 tracking-widest">Objetivo de la Visita (Inmutable al cerrar) *</label>
                <textarea 
                  required
                  value={newVisitObjective}
                  onChange={(e) => setNewVisitObjective(e.target.value)}
                  placeholder="Ej: Entrega de muestras y revisión de presupuesto..."
                  className={`w-full p-4 h-32 rounded-2xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`}
                />
              </div>

              <button 
                type="submit" 
                disabled={!selectedClientId}
                className={`w-full py-5 rounded-2xl font-black text-white shadow-xl transition-all ${selectedClientId ? 'bg-[#367B8A] active:scale-95' : 'bg-gray-300 cursor-not-allowed'}`}
              >
                Registrar Programación
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}