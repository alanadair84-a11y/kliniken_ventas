import React, { useState, useEffect } from 'react';
import { IconPlus, IconChevronRight, IconCalendar, IconMapPin, IconPhone, IconLock } from '../Icons';
import { TASK_TEMPLATES, sanitizeInput, getRelativeDateStr } from '../utils';

/**
 * ICONO TASK SVG - DISEÑO VECTORIAL PRO
 * Se define localmente para asegurar consistencia visual y evitar errores de importación.
 */
const IconTask = ({ size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 5H7C5.89543 5 5 5.89543 5 7V19C5 20.1046 5.89543 21 7 21H17C18.1046 21 19 20.1046 19 19V7C19 5.89543 18.1046 5 17 5H15" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M9 5C9 3.89543 9.89543 3 11 3H13C14.1046 3 15 3.89543 15 5V5C15 6.10457 14.1046 7 13 7H11C9.89543 7 9 6.10457 9 5V5Z" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M9 12L11 14L15 10" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export default function Agenda(props) {
  const { user, visits, setVisits, clients, theme, darkMode, activeTab, navigateTo } = props;
  const todayStr = getRelativeDateStr(0);

  // ==========================================
  // ESTADOS DE CONTROL DE LA AGENDA
  // ==========================================
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activityFilter, setActivityFilter] = useState('all');
  const [selectedVisit, setSelectedVisit] = useState(null);

  // ESTADOS PARA EL FORMULARIO DE CIERRE
  const [editedNotes, setEditedNotes] = useState('');
  const [calledPhone, setCalledPhone] = useState('');
  const [loadingAction, setLoadingAction] = useState(null);

  // ESTADOS PARA EL "PRÓXIMO PASO"
  const [nextStepType, setNextStepType] = useState('call');
  const [nextStepDate, setNextStepDate] = useState('');
  const [nextStepNotes, setNextStepNotes] = useState('');

  // ESTADOS PARA NUEVOS REGISTROS
  const [newVisitType, setNewVisitType] = useState('visit');
  const [newVisitDate, setNewVisitDate] = useState(todayStr);
  const [newVisitNotes, setNewVisitNotes] = useState('');
  const [visitClientSearch, setVisitClientSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  const safeVisits = Array.isArray(visits) ? visits : [];
  const currentUserName = user?.fullName || user?.name || "Usuario";
  const isAdmin = ['Administrador', 'Jefe de Equipo'].includes(user?.role);

  // ==========================================
  // VALIDADOR AUTOMÁTICO DE ACTIVIDADES VENCIDAS
  // ==========================================
  useEffect(() => {
    const today = new Date();
    const todayFormatted = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, '0') + "-" + String(today.getDate()).padStart(2, '0');
    
    let needsUpdate = false;
    const autoUpdatedVisits = safeVisits.map(v => {
      // Si la actividad es de ayer o antes y sigue "programada", se marca como perdida
      if (v.status === 'scheduled' && v.date < todayFormatted) {
        needsUpdate = true;
        const autoNote = "\n\n---\n[SISTEMA]: Actividad marcada como PERDIDA automáticamente por falta de reporte en la fecha establecida.";
        return { ...v, status: 'missed', notes: (v.notes || '') + autoNote };
      }
      return v;
    });

    if (needsUpdate) {
      setVisits(autoUpdatedVisits);
    }
  }, [activeTab]); // Se dispara al cambiar de pestaña para mantener la data fresca

  // ==========================================
  // FUNCIONES DE NAVEGACIÓN POR FECHAS
  // ==========================================
  const changeDate = (days) => {
    const newDate = new Date(currentDate); 
    newDate.setDate(newDate.getDate() + days);
    setCurrentDate(newDate); 
    setSelectedVisit(null); 
  };

  const dateStringForFilter = currentDate.getFullYear() + "-" + String(currentDate.getMonth()+1).padStart(2, '0') + "-" + String(currentDate.getDate()).padStart(2, '0');
  
  let homeVisits = safeVisits.filter(visit => visit.date === dateStringForFilter);
  if (!isAdmin) { 
    homeVisits = homeVisits.filter(visit => visit.vendor === currentUserName); 
  }
  const filteredVisits = homeVisits.filter(visit => activityFilter === 'all' || visit.type === activityFilter);

  const getDisplayDateLabel = () => {
    const realToday = new Date(); realToday.setHours(0, 0, 0, 0);
    const compareDate = new Date(currentDate); compareDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((compareDate.getTime() - realToday.getTime()) / (1000 * 3600 * 24));
    if (diffDays === 0) return 'Hoy'; if (diffDays === -1) return 'Ayer'; if (diffDays === 1) return 'Mañana';
    return currentDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  };

  // ==========================================
  // CONFIGURACIÓN DE COLORES (FRANJA 30PX SÓLIDA)
  // ==========================================
  const getStatusStyle = (status) => {
    // Definimos stripColor para el DIV lateral y badge para las etiquetas
    if (status === 'completed') return { strip: 'bg-green-500', badge: 'bg-green-100 text-green-700', text: 'Realizada', cardBg: darkMode ? 'bg-green-950/5' : 'bg-green-50/10' };
    if (status === 'scheduled') return { strip: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', text: 'Programada', cardBg: theme.cardBg };
    if (status === 'missed') return { strip: 'bg-[#DC2626]', badge: 'bg-red-100 text-[#DC2626]', text: 'Perdida', cardBg: darkMode ? 'bg-red-950/5' : 'bg-red-50/10' };
    return { strip: 'bg-gray-200', badge: '', text: '', cardBg: theme.cardBg };
  };

  const openVisitDetail = (visit) => { 
    setSelectedVisit(visit); 
    setEditedNotes(''); 
    setNextStepDate('');
    setNextStepNotes('');
    setNextStepType('call');

    if (visit.type === 'call') {
      const safeClients = Array.isArray(clients) ? clients : [];
      const clientObj = safeClients.find(c => c.name === visit.client);
      if (clientObj && clientObj.phones && clientObj.phones[0]) setCalledPhone(clientObj.phones[0]);
      else setCalledPhone('');
    }
    navigateTo('visit-detail');
  };

  // ==========================================
  // MOTOR DE GUARDADO CON ACTUALIZACIÓN DE FECHA
  // ==========================================
  const finalizeUpdate = (newStatus, finalNotes, locationData = null) => {
    const timeNow = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    const compiledNotes = `[Cierre: ${timeNow}] ${finalNotes}`;
    const newHistoryNotes = selectedVisit.notes ? `${selectedVisit.notes}\n\n---\n${compiledNotes}` : compiledNotes;
    
    const today = new Date();
    const todayFormatted = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, '0') + "-" + String(today.getDate()).padStart(2, '0');

    let updatedVisits = safeVisits.map(v => 
      v.id === selectedVisit.id ? { 
        ...v, 
        status: newStatus, 
        notes: newHistoryNotes,
        date: todayFormatted, // La actividad se mueve automáticamente al día real de reporte
        closingLocation: locationData || v.closingLocation 
      } : v
    );

    // Lógica para encadenar el Próximo Paso
    if (newStatus === 'completed' && nextStepDate && nextStepNotes.trim() !== '') {
      const nextActivity = {
        id: Date.now() + 1, 
        vendor: currentUserName,
        type: nextStepType,
        client: selectedVisit.client,
        date: nextStepDate,
        notes: `[Próximo Paso]: ${sanitizeInput(nextStepNotes)}`,
        status: 'scheduled',
        location: null
      };
      updatedVisits = [nextActivity, ...updatedVisits];
    }
    
    setVisits(updatedVisits); 
    setLoadingAction(null); 
    navigateTo('home'); 
  };

  // REPARACIÓN GPS: Asegura captura para TODOS (Admin incluido) en éxito y pérdida
  const handleUpdateVisitStatus = (newStatus) => {
    setLoadingAction(newStatus);
    
    let finalNotes = sanitizeInput(editedNotes);
    if (newStatus === 'missed' && finalNotes.trim() === '') finalNotes = 'Visita reportada como no atendida/fallida.';
    if (selectedVisit.type === 'call' && calledPhone.trim() !== '') finalNotes = `[Llamada al: ${sanitizeInput(calledPhone)}] - ${finalNotes}`;

    // Si es visita física, capturamos GPS obligatoriamente para todos
    if (selectedVisit.type === 'visit') {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            finalizeUpdate(newStatus, finalNotes, { lat: pos.coords.latitude, lng: pos.coords.longitude });
          },
          () => {
            finalizeUpdate(newStatus, finalNotes + "\n⚠️ (Ubicación no disponible al reportar)");
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      } else {
        finalizeUpdate(newStatus, finalNotes + "\n⚠️ (Navegador sin acceso a GPS)");
      }
    } else {
      finalizeUpdate(newStatus, finalNotes);
    }
  };

  const handleCreateNewVisit = (e) => {
    e.preventDefault();
    if (!visitClientSearch.trim()) return alert("Selecciona un cliente de la lista.");
    
    const newActivity = { 
      id: Date.now(), 
      vendor: currentUserName, 
      type: newVisitType, 
      client: sanitizeInput(visitClientSearch), 
      date: newVisitDate, 
      notes: `[Planificado]: ${sanitizeInput(newVisitNotes)}`, 
      status: 'scheduled', 
      location: null 
    };
    
    setVisits([newActivity, ...safeVisits]);
    setVisitClientSearch(''); 
    setNewVisitNotes(''); 
    setNewVisitDate(todayStr); 
    navigateTo('home');
  };

  // ==========================================
  // VISTA: REGISTRO DE NUEVA ACTIVIDAD
  // ==========================================
  if (activeTab === 'new-visit') {
    return (
      <div className={`flex flex-col flex-1 w-full h-full text-left ${theme.bg}`}>
         <div className={`p-4 md:p-6 border-b flex items-center gap-3 sticky top-0 z-20 ${theme.border} ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
            <button onClick={() => navigateTo('home')} className={`p-2 -ml-2 rounded-full ${darkMode ? "hover:bg-gray-800" : "hover:bg-gray-200"}`}>
              <div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div>
            </button>
            <h2 className={`text-xl font-bold ${theme.textPrimary}`}>Programar Nueva Actividad</h2>
         </div>
         
         <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-32">
            <div className="max-w-2xl mx-auto space-y-6">
              <form className={`space-y-6 p-6 md:p-8 rounded-[2.5rem] border shadow-xl ${theme.cardBg} ${theme.border}`} onSubmit={handleCreateNewVisit}>
                  <div className="flex gap-2 md:gap-4 mb-6">
                    <label className={`flex-1 flex flex-col items-center justify-center gap-2 p-4 md:p-6 rounded-2xl border-2 cursor-pointer transition-all ${newVisitType === 'visit' ? "border-[#367B8A] bg-[#367B8A]/10 text-[#367B8A]" : "border-transparent bg-gray-50 text-gray-400 dark:bg-gray-800/50"}`}>
                      <input type="radio" name="type" value="visit" checked={newVisitType==='visit'} onChange={()=>setNewVisitType('visit')} className="hidden" />
                      <IconMapPin /> <span className="font-bold text-[10px] md:text-xs uppercase text-center">Visita</span>
                    </label>
                    <label className={`flex-1 flex flex-col items-center justify-center gap-2 p-4 md:p-6 rounded-2xl border-2 cursor-pointer transition-all ${newVisitType === 'call' ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-transparent bg-gray-50 text-gray-400 dark:bg-gray-800/50"}`}>
                      <input type="radio" name="type" value="call" checked={newVisitType==='call'} onChange={()=>setNewVisitType('call')} className="hidden" />
                      <IconPhone /> <span className="font-bold text-[10px] md:text-xs uppercase text-center">Llamada</span>
                    </label>
                    <label className={`flex-1 flex flex-col items-center justify-center gap-2 p-4 md:p-6 rounded-2xl border-2 cursor-pointer transition-all ${newVisitType === 'task' ? "border-purple-500 bg-purple-500/10 text-purple-500" : "border-transparent bg-gray-50 text-gray-400 dark:bg-gray-800/50"}`}>
                      <input type="radio" name="type" value="task" checked={newVisitType==='task'} onChange={()=>setNewVisitType('task')} className="hidden" />
                      <IconTask /> <span className="font-bold text-[10px] md:text-xs uppercase text-center">Tarea</span>
                    </label>
                  </div>

                  <div className="space-y-4">
                    <div className="relative">
                      <label className="text-[10px] font-black uppercase text-gray-400 block mb-2">Cliente *</label>
                      <input type="text" placeholder="Buscar..." value={visitClientSearch} onChange={(e) => { setVisitClientSearch(e.target.value); setShowClientDropdown(true); }} onFocus={() => setShowClientDropdown(true)} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} />
                      {showClientDropdown && visitClientSearch && (
                        <div className={`absolute z-30 w-full mt-2 rounded-xl shadow-2xl border max-h-60 overflow-y-auto ${theme.cardBg} ${theme.border}`}>
                          {(clients||[]).filter(c => (c.name||'').toLowerCase().includes(visitClientSearch.toLowerCase())).map(c => (
                            <div key={c.id} onClick={() => { setVisitClientSearch(c.name); setShowClientDropdown(false); }} className={`p-4 cursor-pointer border-b hover:bg-[#367B8A]/5 ${theme.border} ${theme.textPrimary}`}>
                              <p className="font-bold">{c.name}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div><label className="text-[10px] font-black uppercase text-gray-400 block mb-2">Fecha</label><input type="date" value={newVisitDate} onChange={(e) => setNewVisitDate(e.target.value)} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                    <div><label className="text-[10px] font-black uppercase text-gray-400 block mb-2">Objetivo</label><textarea placeholder="¿Qué se discutirá?" value={newVisitNotes} onChange={(e) => setNewVisitNotes(e.target.value)} rows="3" className={`w-full p-4 rounded-xl resize-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`}></textarea></div>
                  </div>
                  <button type="submit" className={`w-full py-4 text-white font-black rounded-2xl mt-8 shadow-xl active:scale-95 transition-transform ${newVisitType === 'call' ? 'bg-orange-500' : newVisitType === 'task' ? 'bg-purple-500' : "bg-[#367B8A]"}`}>Agendar</button>
              </form>
            </div>
         </div>
       </div>
    );
  }

  // ==========================================
  // VISTA: DETALLE DE CIERRE DE ACTIVIDAD
  // ==========================================
  if (activeTab === 'visit-detail' && selectedVisit) {
    const statusData = getStatusStyle(selectedVisit.status);
    const isOwner = selectedVisit.vendor === currentUserName;
    
    return (
      <div className={`flex flex-col flex-1 w-full h-full text-left ${theme.bg}`}>
          <div className={`p-4 md:p-6 border-b flex items-center justify-between sticky top-0 z-20 ${theme.border} ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
            <div className="flex items-center gap-3">
              <button onClick={() => {setSelectedVisit(null); navigateTo('home');}} className={`p-2 -ml-2 rounded-full ${darkMode ? "hover:bg-gray-800" : "hover:bg-gray-200"}`}>
                <div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div>
              </button>
              <h2 className={`text-xl font-bold ${theme.textPrimary}`}>Gestión de Cierre</h2>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-32">
            <div className="max-w-2xl mx-auto space-y-6">
                
                <div className={`p-6 rounded-[2rem] shadow-sm border ${theme.cardBg} ${theme.border} ${statusData.border}`}>
                   <div className="flex justify-between items-start mb-4">
                     <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-md tracking-widest ${statusData.badge}`}>{statusData.text}</span>
                     <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${selectedVisit.type === 'call' ? 'bg-orange-100 text-orange-500' : selectedVisit.type === 'task' ? 'bg-purple-100 text-purple-500' : 'bg-[#367B8A]/10 text-[#367B8A]'}`}>
                       {selectedVisit.type === 'call' ? <IconPhone /> : selectedVisit.type === 'task' ? <IconTask /> : <IconMapPin />}
                     </div>
                   </div>
                   <h3 className={`text-2xl font-black ${theme.textPrimary}`}>{selectedVisit.client}</h3>
                   <p className="text-xs font-bold text-gray-400 mt-2 uppercase tracking-widest">🗓️ {selectedVisit.date} · 👤 {selectedVisit.vendor}</p>
                </div>

                {selectedVisit.notes && (
                  <div className={`p-6 md:p-8 rounded-2xl border bg-gray-50 dark:bg-gray-800/30 flex flex-col items-start ${theme.border}`}>
                    <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest mb-4">Historial y Bitácora</p>
                    {/* TEXTO DE BITÁCORA MÁS GRANDE */}
                    <p className={`text-base md:text-lg whitespace-pre-wrap leading-relaxed font-medium ${theme.textPrimary}`}>{selectedVisit.notes}</p>
                    
                    {selectedVisit.closingLocation && isAdmin && (
                      <a 
                        href={`https://www.google.com/maps/search/?api=1&query=$${selectedVisit.closingLocation.lat},${selectedVisit.closingLocation.lng}`} 
                        target="_blank" rel="noreferrer" 
                        className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 bg-blue-100 text-blue-700 font-bold text-[10px] uppercase tracking-widest rounded-xl hover:bg-blue-200 transition-colors"
                      >
                        📍 Ver Ubicación de Reporte
                      </a>
                    )}
                  </div>
                )}

                {selectedVisit.status === 'scheduled' && (isOwner || isAdmin) && (
                  <div className={`p-6 md:p-8 rounded-[2.5rem] shadow-xl border ${theme.cardBg} ${theme.border}`}>
                    <h3 className="text-xl font-black border-b pb-4 mb-6">Reportar Conclusiones</h3>
                    
                    {selectedVisit.type === 'call' && (
                      <div className="mb-6">
                         <label className="text-[10px] font-black uppercase text-orange-500 block mb-2">Teléfono Marcado</label>
                         <input value={calledPhone} onChange={(e) => setCalledPhone(e.target.value)} className={`w-full p-4 rounded-xl border border-orange-100 outline-none font-bold text-orange-600 bg-orange-50 dark:bg-orange-900/10`} />
                      </div>
                    )}

                    <label className="text-[10px] font-black uppercase text-[#367B8A] block mb-2 tracking-widest">Compromisos y Notas *</label>
                    <textarea value={editedNotes} onChange={(e) => setEditedNotes(e.target.value)} placeholder="¿En qué quedó la actividad hoy?" className={`w-full p-4 h-40 rounded-xl resize-none outline-none focus:ring-2 focus:ring-[#367B8A] text-lg ${theme.inputBg}`}></textarea>
                    
                    {/* SECCIÓN PRÓXIMO PASO */}
                    <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700 bg-[#F0F5F6] dark:bg-gray-800/50 -mx-6 md:-mx-8 px-6 md:px-8 pb-6 rounded-b-[2.5rem]">
                      <h4 className="text-[11px] font-black uppercase text-[#367B8A] tracking-widest mb-4">▶ Programar Próximo Paso</h4>
                      <div className="flex gap-2 mb-4">
                        <button onClick={() => setNextStepType('call')} className={`flex-1 py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'call' ? 'bg-orange-100 border-orange-500 text-orange-600' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconPhone size={14}/> Llamada</button>
                        <button onClick={() => setNextStepType('visit')} className={`flex-1 py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'visit' ? 'bg-[#367B8A]/10 border-[#367B8A] text-[#367B8A]' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconMapPin size={14}/> Visita</button>
                        <button onClick={() => setNextStepType('task')} className={`flex-1 py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'task' ? 'bg-purple-100 border-purple-500 text-purple-600' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconTask size={14}/> Tarea</button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input type="date" value={nextStepDate} onChange={e => setNextStepDate(e.target.value)} className={`w-full p-3 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.cardBg} border ${theme.border}`} />
                        <input type="text" value={nextStepNotes} onChange={e => setNextStepNotes(e.target.value)} placeholder="¿Qué sigue?" className={`w-full p-3 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.cardBg} border ${theme.border}`} />
                      </div>
                    </div>

                    <div className="flex gap-4 mt-6">
                      <button 
                        disabled={loadingAction !== null || editedNotes.trim() === ''}
                        onClick={() => handleUpdateVisitStatus('completed')} 
                        className={`flex-1 flex items-center justify-center font-black text-white py-4 rounded-2xl shadow-xl transition-all active:scale-95 bg-green-600 hover:bg-green-500 ${editedNotes.trim() === '' ? 'opacity-50' : ''}`}
                      >
                        {loadingAction === 'completed' ? '⏳ GPS...' : '✔ REALIZADA'}
                      </button>
                      <button 
                        disabled={loadingAction !== null}
                        onClick={() => handleUpdateVisitStatus('missed')} 
                        className={`flex-1 flex items-center justify-center font-black py-4 rounded-2xl transition-all active:scale-95 text-[#DC2626] bg-red-50 border-2 border-red-100 hover:bg-red-100`}
                      >
                        {loadingAction === 'missed' ? '⏳ GPS...' : '✖ PERDIDA'}
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </div>
      </div>
    );
  }

  // ==========================================
  // VISTA: LISTADO PRINCIPAL DE LA AGENDA
  // ==========================================
  return (
    <div className="flex flex-col h-full w-full relative overflow-hidden text-left">
      <div className={`p-6 md:p-8 border-b ${theme.border} ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
         <h1 className={`text-3xl md:text-4xl font-black tracking-tighter truncate ${theme.textPrimary}`}>
           {isAdmin ? 'Agenda Global' : 'Mi Agenda'}
         </h1>
         <div className="flex flex-col sm:flex-row gap-4 justify-between items-center mt-6">
           <div className={`flex items-center justify-between w-full sm:w-auto p-2 rounded-2xl border ${darkMode ? "bg-gray-800/50 border-gray-700" : "bg-gray-50 border-gray-200"}`}>
              <button onClick={() => changeDate(-1)} className={`p-3 rounded-xl transition-colors ${darkMode ? "hover:bg-gray-700" : "hover:bg-gray-200"}`}>
                <div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div>
              </button>
              <div className={`flex items-center gap-2 px-4 font-black text-sm uppercase tracking-widest ${theme.textPrimary}`}>
                <IconCalendar /> <span>{getDisplayDateLabel()}</span>
              </div>
              <button onClick={() => changeDate(1)} className={`p-3 rounded-xl transition-colors ${darkMode ? "hover:bg-gray-700" : "hover:bg-gray-200"}`}>
                <IconChevronRight />
              </button>
           </div>
           <div className="flex gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0 scrollbar-hide">
              <button onClick={()=>setActivityFilter('all')} className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest ${activityFilter === 'all' ? "bg-[#367B8A] text-white shadow-md" : (darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-500 hover:bg-gray-200")}`}>Todo</button>
              <button onClick={()=>setActivityFilter('visit')} className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest ${activityFilter === 'visit' ? "bg-[#367B8A] text-white shadow-md" : (darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-500 hover:bg-gray-200")}`}>📍 Visitas</button>
              <button onClick={()=>setActivityFilter('call')} className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest ${activityFilter === 'call' ? "bg-orange-500 text-white shadow-md" : (darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-500 hover:bg-gray-200")}`}>📞 Llamadas</button>
              <button onClick={()=>setActivityFilter('task')} className={`px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest ${activityFilter === 'task' ? "bg-purple-500 text-white shadow-md" : (darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-500 hover:bg-gray-200")}`}><IconTask size={14}/> Tareas</button>
           </div>
         </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 content-start pb-40">
         {filteredVisits.length === 0 ? (
            <div className={`col-span-full flex flex-col items-center justify-center py-20 text-center opacity-30 ${theme.textSecondary}`}>
              <IconCalendar size={48} /> <p className="text-lg font-bold mt-4">Sin actividades registradas.</p>
            </div>
         ) : (
            filteredVisits.map((visit) => {
              const statusData = getStatusStyle(visit.status);
              return (
                <div key={visit.id} onClick={() => openVisitDetail(visit)} className={`p-0 rounded-[2.2rem] shadow-sm border flex items-stretch cursor-pointer overflow-hidden text-left transition-transform hover:scale-[1.02] active:scale-95 ${statusData.cardBg} ${theme.border} ${visit.status === 'missed' ? '' : ''}`}>
                  <div className={`w-16 flex-shrink-0 flex items-center justify-center ${visit.type === 'call' ? 'text-orange-500' : visit.type === 'task' ? 'text-purple-500' : 'text-[#367B8A]'}`}>
                    {visit.type === 'call' ? <IconPhone /> : visit.type === 'task' ? <IconTask /> : <IconMapPin />}
                  </div>
                  <div className="flex-1 min-w-0 p-5">
                    <h3 className={`font-black text-lg leading-tight truncate ${theme.textPrimary}`}>{visit.client}</h3>
                    <div className="flex items-center gap-2 mt-3">
                       <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${statusData.badge}`}>{statusData.text}</span>
                       <span className="text-[10px] font-bold text-gray-400 truncate uppercase tracking-widest">👤 {visit.vendor}</span>
                    </div>
                  </div>
                  <div className="w-6 flex items-center justify-center opacity-10"><IconChevronRight /></div>
                  
                  {/* FRANJA INTERNA DE 30PX PARA COLOR DE REFERENCIA */}
                  <div className={`w-[5px] flex-shrink-0 ${statusData.strip}`} />
                </div>
              );
            })
         )}
      </div>
    </div>
  );
}