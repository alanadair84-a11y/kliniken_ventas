import React, { useState, useEffect, useRef } from 'react';
import { IconPlus, IconChevronRight, IconCalendar, IconMapPin, IconPhone, IconWhatsApp } from '../Icons';
import { sanitizeInput, getRelativeDateStr, getWaUrl, getCurrentLocation, watchLocation, clientMapsUrl, buildMapQuery } from '../utils';
import { getLog, newEntry, withEntries, loadDraft, saveDraft, clearDraft } from '../notes';
import NoteBubbles from './NoteBubbles';
import { apiMode } from '../api';

const IconTask = ({ size = 24 }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
    <path d="M12 11h4"></path>
    <path d="M12 16h4"></path>
    <path d="M8 11h.01"></path>
    <path d="M8 16h.01"></path>
  </svg>
);

const MiniCalendar = ({ currentDate, setCurrentDate, visits, onClose, theme, darkMode }) => {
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

  const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in" onClick={onClose}>
      <div className={`w-full max-w-sm rounded-[2.5rem] shadow-2xl p-6 ${theme.cardBg} ${theme.border}`} onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-6 px-2">
          <button onClick={() => changeMonth(-1)} className={`p-2 rounded-full active:scale-90 transition-transform ${darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'}`}>
            <div style={{transform:'rotate(180deg)'}}><IconChevronRight /></div>
          </button>
          <h3 className={`font-black text-lg uppercase tracking-widest ${theme.textPrimary}`}>{monthNames[month]} {year}</h3>
          <button onClick={() => changeMonth(1)} className={`p-2 rounded-full active:scale-90 transition-transform ${darkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'}`}>
            <IconChevronRight />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {['Do','Lu','Ma','Mi','Ju','Vi','Sa'].map(d => (
            <div key={d} className="text-[10px] font-black text-gray-400 uppercase tracking-tighter">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d, i) => {
            if (!d) return <div key={i} className="h-12"></div>;
            const dStr = d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,'0') + "-" + String(d.getDate()).padStart(2,'0');
            const isSelected = dStr === (currentDate.getFullYear() + "-" + String(currentDate.getMonth()+1).padStart(2,'0') + "-" + String(currentDate.getDate()).padStart(2,'0'));
            const isToday = dStr === (new Date().getFullYear() + "-" + String(new Date().getMonth()+1).padStart(2,'0') + "-" + String(new Date().getDate()).padStart(2,'0'));
            const dayVisits = visits.filter(v => v.date === dStr);
            const hasVisit = dayVisits.some(v => v.type === 'visit');
            const hasCall = dayVisits.some(v => v.type === 'call');
            const hasTask = dayVisits.some(v => v.type === 'task');
            return (
              <button key={i} onClick={() => { setCurrentDate(d); onClose(); }} className={`h-12 flex flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${isSelected ? 'bg-[#367B8A] text-white shadow-md shadow-[#367B8A]/30' : darkMode ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-700'} ${isToday && !isSelected ? 'border border-[#367B8A]' : ''}`}>
                <span className={`text-sm ${isSelected ? 'font-black' : 'font-bold'}`}>{d.getDate()}</span>
                <div className="flex gap-0.5 mt-1 h-1.5">
                  {hasVisit && <div className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-[#367B8A]'}`}></div>}
                  {hasCall && <div className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-orange-200' : 'bg-orange-500'}`}></div>}
                  {hasTask && <div className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-purple-200' : 'bg-purple-500'}`}></div>}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  );
};

export default function Agenda(props) {
  const { user, visits, setVisits, clients, setClients, vendors, theme, darkMode, activeTab, navigateTo, navParams, settings } = props;
  const todayStr = getRelativeDateStr(0);

  const [currentDate, setCurrentDate] = useState(new Date());
  const [activityFilter, setActivityFilter] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [selectedVisit, setSelectedVisit] = useState(null);
  // ---> UBICACIÓN ANTICIPADA: al abrir una visita empezamos a pedir el GPS; al cerrarla ya está lista <---
  const lastFixRef = useRef(null);
  const [gpsState, setGpsState] = useState(null);
  const [showCalendarModal, setShowCalendarModal] = useState(false);

  const [editedNotes, setEditedNotes] = useState('');
  const [calledPhone, setCalledPhone] = useState('');
  const [loadingAction, setLoadingAction] = useState(null);

  const [nextStepType, setNextStepType] = useState('call');
  const [nextStepDate, setNextStepDate] = useState('');
  const [nextStepTime, setNextStepTime] = useState('10:00');
  const [nextStepNotes, setNextStepNotes] = useState('');
  const [assigneeId, setAssigneeId] = useState(null);       // quién atiende el seguimiento
  const [openedAt, setOpenedAt] = useState(0);              // cuándo se abrió el evento (para saber si ya guardó notas)
  const [draftReady, setDraftReady] = useState(false);

  const [newVisitType, setNewVisitType] = useState('visit');
  const [newVisitDate, setNewVisitDate] = useState(todayStr);
  const [newVisitTime, setNewVisitTime] = useState('09:00');
  const [newVisitNotes, setNewVisitNotes] = useState('');
  const [visitClientSearch, setVisitClientSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  
  const currentUserId = user?.id;
  const currentUserName = user?.fullName || user?.name || "Usuario";
  const isAdmin = ['Administrador', 'Jefe de Equipo'].includes(user?.role);
  const [newVisitVendorId, setNewVisitVendorId] = useState(currentUserId);
  const safeVisits = Array.isArray(visits) ? visits : [];

  const assignableVendors = (vendors || []).filter(v => 
    v.isActive !== false && 
    (user?.role === 'Administrador' || v.id === currentUserId || v.managerId?.toString() === currentUserId.toString())
  );
  const teamIds = assignableVendors.map(v => v.id);

  const assignedVendorObj = vendors?.find(v => v.id === newVisitVendorId) || user;
  const assigneeClients = (clients || []).filter(c => {
     if (assignedVendorObj?.role === 'Administrador') return true;
     if (assignedVendorObj?.role === 'Jefe de Equipo') {
        const teamIdsForAssignee = vendors.filter(v => v.id === assignedVendorObj.id || v.managerId === assignedVendorObj.id.toString() || v.managerId === assignedVendorObj.id).map(v => v.id);
        return teamIdsForAssignee.includes(c.vendorId);
     }
     return c.vendorId === assignedVendorObj?.id;
  });

  const renderVendorOptions = () => {
    const options = [];
    const me = vendors.find(v => v.id === currentUserId);
    if (me) options.push(<option key={me.id} value={me.id}>Yo</option>);
    if (user?.role === 'Administrador') {
       const jefes = vendors.filter(v => v.role === 'Jefe de Equipo' && v.id !== currentUserId && v.isActive !== false).sort((a,b) => (a.fullName||'').localeCompare(b.fullName||''));
       jefes.forEach(jefe => {
          options.push(<option key={jefe.id} value={jefe.id}>- {jefe.fullName}</option>);
          const subs = vendors.filter(v => (v.managerId === jefe.id || v.managerId === jefe.id.toString()) && v.isActive !== false && v.id !== currentUserId).sort((a,b) => (a.fullName||'').localeCompare(b.fullName||''));
          subs.forEach(sub => { options.push(<option key={sub.id} value={sub.id}>{"\u00A0\u00A0\u00A0- "} {sub.fullName}</option>); });
       });
       const others = vendors.filter(v => v.id !== currentUserId && v.isActive !== false && v.role !== 'Jefe de Equipo' && !vendors.some(j => (v.managerId === j.id || v.managerId === j.id.toString()) && j.role === 'Jefe de Equipo')).sort((a,b) => (a.fullName||'').localeCompare(b.fullName||''));
       others.forEach(other => { options.push(<option key={other.id} value={other.id}>- {other.fullName}</option>); });
    } else if (user?.role === 'Jefe de Equipo') {
       const subs = vendors.filter(v => (v.managerId === currentUserId || v.managerId === currentUserId.toString()) && v.isActive !== false).sort((a,b) => (a.fullName||'').localeCompare(b.fullName||''));
       subs.forEach(sub => { options.push(<option key={sub.id} value={sub.id}>{"\u00A0\u00A0\u00A0- "} {sub.fullName}</option>); });
    }
    return options;
  };

  useEffect(() => { setVisitClientSearch(''); }, [newVisitVendorId]);

  useEffect(() => {
    if (activeTab === 'new-visit') {
       setNewVisitVendorId(currentUserId); 
       // La fecha por defecto es el día que se está viendo en la agenda (si ya pasó, hoy)
       setNewVisitDate(dateStringForFilter < todayStr ? todayStr : dateStringForFilter);
       if (navParams?.restoreDraft) {
          setNewVisitType(navParams.restoreDraft.newVisitType);
          setNewVisitDate(navParams.restoreDraft.newVisitDate);
          setNewVisitTime(navParams.restoreDraft.newVisitTime);
          setNewVisitNotes(navParams.restoreDraft.newVisitNotes);
       }
       if (navParams?.selectedClientName) { setVisitClientSearch(navParams.selectedClientName); }
    }
    if (activeTab === 'visit-detail' && navParams?.restoreVisit) {
       setSelectedVisit(navParams.restoreVisit);
    }
  }, [activeTab, navParams, currentUserId]);

  useEffect(() => {
    // Con servidor, las vencidas las marca la API: un teléfono con datos viejos no debe tocar eventos ya atendidos
    if (apiMode) return;
    const today = new Date();
    const todayFormatted = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, '0') + "-" + String(today.getDate()).padStart(2, '0');
    let needsUpdate = false;
    const autoUpdatedVisits = safeVisits.map(v => {
      if (v.status === 'scheduled' && v.date < todayFormatted) {
        needsUpdate = true;
        return { ...withEntries(v, [newEntry(null, 'system', '✖ Actividad marcada como PERDIDA automáticamente por vencimiento de fecha.')]), status: 'missed' };
      }
      return v;
    });
    if (needsUpdate) setVisits(autoUpdatedVisits);
  }, [visits, activeTab, setVisits]);

  const watchingVisit = activeTab === 'visit-detail' && selectedVisit?.type === 'visit' && selectedVisit?.status === 'scheduled';
  useEffect(() => {
    if (!watchingVisit) return;
    lastFixRef.current = null; setGpsState('buscando');
    const stop = watchLocation((fix) => {
      if (fix.error) { if (!lastFixRef.current?.lat) { lastFixRef.current = fix; setGpsState('error'); } return; }
      // Nos quedamos con la más precisa de las recientes
      const prev = lastFixRef.current;
      if (!prev?.lat || fix.accuracy <= prev.accuracy || Date.now() - prev.at > 60000) lastFixRef.current = fix;
      setGpsState(`±${lastFixRef.current.accuracy} m`);
    });
    return stop;
  }, [watchingVisit, selectedVisit?.id]);

  const changeDate = (days) => {
    const newDate = new Date(currentDate); 
    newDate.setDate(newDate.getDate() + days);
    setCurrentDate(newDate); 
    setSelectedVisit(null); 
  };

  let vendorFilteredVisits = safeVisits;
  if (user?.role === 'Administrador') {
    if (vendorFilter !== 'all') vendorFilteredVisits = safeVisits.filter(v => v.vendorId === Number(vendorFilter));
  } else if (user?.role === 'Jefe de Equipo') {
    if (vendorFilter !== 'all') vendorFilteredVisits = safeVisits.filter(v => v.vendorId === Number(vendorFilter));
    else vendorFilteredVisits = safeVisits.filter(v => teamIds.includes(v.vendorId));
  } else {
    vendorFilteredVisits = safeVisits.filter(v => v.vendorId === currentUserId);
  }

  const dateStringForFilter = currentDate.getFullYear() + "-" + String(currentDate.getMonth()+1).padStart(2, '0') + "-" + String(currentDate.getDate()).padStart(2, '0');
  const homeVisits = vendorFilteredVisits.filter(visit => visit.date === dateStringForFilter);
  const filteredVisits = homeVisits.filter(visit => activityFilter === 'all' || visit.type === activityFilter);

  const getDisplayDateLabel = () => {
    const realToday = new Date(); realToday.setHours(0, 0, 0, 0);
    const compareDate = new Date(currentDate); compareDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((compareDate.getTime() - realToday.getTime()) / (1000 * 3600 * 24));
    if (diffDays === 0) return 'Hoy'; if (diffDays === -1) return 'Ayer'; if (diffDays === 1) return 'Mañana';
    return currentDate.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  };

  const getStatusStyle = (status) => {
    if (status === 'completed') return { strip: 'bg-green-500', badge: 'bg-green-100 text-green-700', text: 'Realizada' };
    if (status === 'scheduled') return { strip: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', text: 'Programada' };
    if (status === 'missed') return { strip: 'bg-[#DC2626]', badge: 'bg-red-100 text-[#DC2626]', text: 'Perdida' };
    return { strip: 'bg-gray-200', badge: '', text: '' };
  };

  // Responsable por defecto del seguimiento: el vendedor del cliente (si está en mi equipo); si no, yo
  const defaultAssignee = (visit) => {
    const clientObj = (clients || []).find(c => c.id === visit?.clientId);
    const candidate = clientObj?.vendorId ?? visit?.vendorId;
    return teamIds.includes(candidate) ? candidate : currentUserId;
  };

  const loadVisitForm = (visit) => {
    const clientObj = (clients || []).find(c => c.id === visit.clientId);
    const d = loadDraft(visit) || {};
    setEditedNotes(d.editedNotes || ''); setNextStepDate(d.nextStepDate || ''); setNextStepTime(d.nextStepTime || '10:00');
    setNextStepNotes(d.nextStepNotes || ''); setNextStepType(d.nextStepType || 'call');
    setAssigneeId(d.assigneeId && teamIds.includes(d.assigneeId) ? d.assigneeId : defaultAssignee(visit));
    setCalledPhone(d.calledPhone ?? (visit.type === 'call' && clientObj?.phones?.[0] ? clientObj.phones[0] : ''));
    setOpenedAt(Date.now());
    setDraftReady(true);
  };

  const openVisitDetail = (visit) => { 
    setDraftReady(false);
    setSelectedVisit(visit);
    loadVisitForm(visit);
    navigateTo('visit-detail');
  };

  // Preguardado: lo que se escribe en el evento se guarda en el teléfono al momento
  useEffect(() => {
    if (activeTab !== 'visit-detail' || !selectedVisit || !draftReady) return;
    saveDraft(selectedVisit, { editedNotes, nextStepType, nextStepDate, nextStepTime, nextStepNotes, assigneeId, calledPhone });
  }, [activeTab, selectedVisit?.id, draftReady, editedNotes, nextStepType, nextStepDate, nextStepTime, nextStepNotes, assigneeId, calledPhone]);

  // Al volver a un evento (desde el perfil del cliente, por ejemplo) recuperamos el borrador
  useEffect(() => {
    if (activeTab === 'visit-detail' && navParams?.restoreVisit) { setDraftReady(false); loadVisitForm(navParams.restoreVisit); }
  }, [activeTab, navParams]);

  const sameVisit = (v, target) => !!target && (v.id === target.id || v._localId === target.id || (target._localId && v.id === target._localId));
  const updateVisit = (target, fn) => setVisits((current) => (current || []).map(v => sameVisit(v, target) ? fn(v) : v));

  // Ubicación para la nota (solo en visitas; la ve la administración)
  const noteLocation = async () => {
    if (selectedVisit?.type !== 'visit') return null;
    const fresh = lastFixRef.current?.lat && Date.now() - lastFixRef.current.at < 120000 ? lastFixRef.current : null;
    const loc = fresh || await getCurrentLocation();
    return loc.error ? { error: loc.error } : { lat: Number(loc.lat.toFixed(6)), lng: Number(loc.lng.toFixed(6)), acc: loc.accuracy };
  };

  const vendorName = (id) => vendors?.find(v => v.id === id)?.fullName || (id === currentUserId ? currentUserName : '');
  const typeName = { visit: 'Visita', call: 'Llamada', task: 'Tarea' };

  // Actividad de seguimiento, ligada a la original por parentId
  const buildFollowUp = (origin) => {
    const who = assigneeId || currentUserId;
    const plan = newEntry(user, 'plan', sanitizeInput(nextStepNotes));
    return {
      id: Date.now() + 1, vendorId: who, clientId: origin.clientId, vendor: vendorName(who),
      type: nextStepType, date: nextStepDate, time: nextStepTime, parentId: origin.id,
      notes: `[Planificado por ${currentUserName}]: ${sanitizeInput(nextStepNotes)}`,
      details: { log: [plan] }, status: 'scheduled', location: null
    };
  };
  const followUpNote = (f) => newEntry(user, 'system', `➜ Seguimiento agendado: ${typeName[f.type]} el ${f.date} a las ${f.time} · ${f.vendor || 'sin responsable'}`);

  const finalizeUpdate = (newStatus, finalNotes, loc = null) => {
    const todayFormatted = todayStr;
    const target = selectedVisit;
    const closeEntry = newEntry(user, 'close', finalNotes, loc);
    const wantsFollowUp = newStatus === 'completed' && nextStepDate && nextStepNotes.trim() !== '';
    const follow = wantsFollowUp ? buildFollowUp(target) : null;

    // Con la lista más reciente (la ubicación puede tardar varios segundos y mientras tanto pudo actualizarse)
    setVisits((current) => {
      let updatedVisits = (current || []).map(v => {
        if (!sameVisit(v, target)) return v;
        const entries = [closeEntry, ...(follow ? [followUpNote(follow)] : [])];
        const closingLocation = loc && loc.lat !== undefined ? { lat: loc.lat, lng: loc.lng } : v.closingLocation;
        return { ...withEntries(v, entries), status: newStatus, date: todayFormatted, closingLocation };
      });
      if (follow) updatedVisits = [{ ...follow, parentId: (updatedVisits.find(v => sameVisit(v, target)) || target).id }, ...updatedVisits];
      return updatedVisits;
    });
    clearDraft(target);
    setLoadingAction(null); navigateTo('home'); 
  };

  const handleUpdateVisitStatus = (newStatus) => {
    if (loadingAction) return;
    let finalNotes = sanitizeInput(editedNotes);
    const savedNotes = getLog(liveVisit()).some(e => e.kind === 'note' && e.by === currentUserId && e.at && Date.parse(e.at) >= openedAt);
    if (newStatus === 'completed' && finalNotes.trim() === '' && !savedNotes) {
      alert('Escribe la conclusión en Comentarios antes de cerrar.');
      return;
    }
    setLoadingAction(newStatus);
    if (newStatus === 'missed' && finalNotes.trim() === '') finalNotes = 'Actividad reportada como no atendida/perdida.';
    if (newStatus === 'completed' && finalNotes.trim() === '') finalNotes = '✔ Completada';
    if (selectedVisit.type === 'call' && calledPhone.trim() !== '') {
       finalNotes = `[Llamada al: ${sanitizeInput(calledPhone)}] - ${finalNotes}`;
       if (setClients) {
          const clientObj = clients.find(c => c.id === selectedVisit.clientId);
          const cleanedPhone = sanitizeInput(calledPhone);
          if (clientObj && cleanedPhone && !(clientObj.phones || []).includes(cleanedPhone)) {
             setClients(clients.map(c => c.id === clientObj.id ? { ...c, phones: [...(c.phones||[]), cleanedPhone] } : c));
          }
       }
    }
    if ((newStatus === 'completed' || newStatus === 'missed') && selectedVisit.type === 'visit') {
      noteLocation().then((loc) => finalizeUpdate(newStatus, finalNotes, loc));
    } else { finalizeUpdate(newStatus, finalNotes); }
  };

  // Guardar un comentario como nota aparte, sin cerrar el evento
  const handleSaveNote = async () => {
    const text = sanitizeInput(editedNotes).trim();
    if (!text || loadingAction) return;
    setLoadingAction('note');
    const loc = await noteLocation();
    const target = selectedVisit;
    updateVisit(target, (v) => withEntries(v, [newEntry(user, 'note', text, loc)]));
    setEditedNotes('');
    setLoadingAction(null);
  };

  // Seguimiento desde un evento ya cerrado (también sirve si se cerró por error)
  const handleCreateFollowUp = () => {
    if (!nextStepDate || nextStepNotes.trim() === '') return alert('Pon la fecha y el detalle del seguimiento.');
    const target = liveVisit();
    const follow = buildFollowUp(target);
    setVisits((current) => {
      const list = (current || []).map(v => sameVisit(v, target) ? withEntries(v, [followUpNote(follow)]) : v);
      return [{ ...follow, parentId: (list.find(v => sameVisit(v, target)) || target).id }, ...list];
    });
    setNextStepNotes(''); setNextStepDate('');
    alert(`Seguimiento agendado para ${follow.vendor || 'el responsable'} el ${follow.date} a las ${follow.time}.`);
  };

  const liveVisit = () => safeVisits.find(v => sameVisit(v, selectedVisit)) || selectedVisit;

  const handleCreateNewVisit = (e) => {
    e.preventDefault();
    const selectedClientObj = assigneeClients.find(c => c.name.toLowerCase() === visitClientSearch.trim().toLowerCase());
    if (!selectedClientObj) return alert("⚠️ Selecciona un cliente válido de la lista del responsable.");
    const assignedVendorObj = vendors.find(v => v.id === newVisitVendorId) || user;
    const newActivity = { 
      id: Date.now(), vendorId: assignedVendorObj.id, clientId: selectedClientObj.id, vendor: assignedVendorObj.fullName, 
      type: newVisitType, date: newVisitDate, time: newVisitTime, 
      notes: `[Planificado por ${currentUserName}]: ${sanitizeInput(newVisitNotes)}`,
      details: sanitizeInput(newVisitNotes).trim() ? { log: [newEntry(user, 'plan', sanitizeInput(newVisitNotes))] } : {},
      status: 'scheduled', location: null 
    };
    setVisits([newActivity, ...safeVisits]); 
    setVisitClientSearch(''); setNewVisitNotes(''); setNewVisitDate(todayStr); setNewVisitTime('09:00'); navigateTo('home');
  };

  // VISTA: NUEVA ACTIVIDAD
  if (activeTab === 'new-visit') {
    const filteredSearchClients = assigneeClients.filter(c => (c.name||'').toLowerCase().includes(visitClientSearch.toLowerCase()));
    return (
      <div className="flex-1 flex flex-col w-full h-full overflow-hidden text-left">
         <div className={"p-4 md:p-8 border-b flex items-center justify-between flex-shrink-0 " + theme.border}>
            <div className="flex items-center gap-4">
              <button onClick={() => navigateTo('home')} className={"p-2 -ml-2 rounded-full " + (darkMode ? "hover:bg-gray-800" : "hover:bg-gray-200")}><div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div></button>
              <h1 className={"text-2xl md:text-3xl font-bold pr-20 " + theme.textPrimary}>Registrar Actividad</h1>
            </div>
         </div>
         <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 pb-40">
            <div className="max-w-4xl mx-auto w-full">
              <form className={"space-y-6 p-6 md:p-10 rounded-2xl shadow-sm border " + theme.cardBg + " " + theme.border} onSubmit={handleCreateNewVisit}>
                  {isAdmin && (
                    <div className="mb-6 p-4 rounded-xl border border-dashed border-[#367B8A]/30 bg-[#367B8A]/5">
                      <label className={"block text-xs font-bold uppercase tracking-widest mb-2 text-[#367B8A]"}>Responsable (Asignar a)</label>
                      <select value={newVisitVendorId} onChange={(e) => setNewVisitVendorId(Number(e.target.value))} className={"w-full p-3 rounded-xl outline-none font-bold focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg}>{renderVendorOptions()}</select>
                    </div>
                  )}
                  {/* CORRECCIÓN: Botones "Líquidos" con flex-wrap para evitar que rompan la pantalla si la letra es grande */}
                  <div className="flex flex-wrap gap-2 md:gap-4 mb-8">
                    <label className={"flex-1 min-w-[100px] flex items-center justify-center gap-3 p-3 md:p-4 rounded-xl border-2 cursor-pointer transition-all " + (newVisitType === 'visit' ? "border-[#367B8A] bg-[#367B8A]/10 text-[#367B8A]" : "border-transparent " + (darkMode ? "bg-gray-800 text-gray-500" : "bg-gray-100 text-gray-500"))}>
                      <input type="radio" name="type" value="visit" checked={newVisitType==='visit'} onChange={()=>setNewVisitType('visit')} className="hidden" />
                      <IconMapPin /> <span className="font-bold text-sm md:text-base">Visita</span>
                    </label>
                    <label className={"flex-1 min-w-[100px] flex items-center justify-center gap-3 p-3 md:p-4 rounded-xl border-2 cursor-pointer transition-all " + (newVisitType === 'call' ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-transparent " + (darkMode ? "bg-gray-800 text-gray-500" : "bg-gray-100 text-gray-500"))}>
                      <input type="radio" name="type" value="call" checked={newVisitType==='call'} onChange={()=>setNewVisitType('call')} className="hidden" />
                      <IconPhone /> <span className="font-bold text-sm md:text-base">Llamada</span>
                    </label>
                    <label className={`flex-1 min-w-[100px] flex items-center justify-center gap-3 p-3 md:p-4 rounded-xl border-2 cursor-pointer transition-all ${newVisitType === 'task' ? "border-purple-500 bg-purple-500/10 text-purple-500" : "border-transparent " + (darkMode ? "bg-gray-800 text-gray-500" : "bg-gray-100 text-gray-500")}`}>
                      <input type="radio" name="type" value="task" checked={newVisitType==='task'} onChange={()=>setNewVisitType('task')} className="hidden" />
                      <IconTask /> <span className="font-bold text-sm md:text-base">Tarea</span>
                    </label>
                  </div>
                  <div className="relative">
                    <label className={"block text-sm font-bold mb-2 " + theme.textPrimary}>Cliente Objetivo *</label>
                    <input type="text" value={visitClientSearch} onChange={(e) => { setVisitClientSearch(e.target.value); setShowClientDropdown(true); }} onFocus={() => setShowClientDropdown(true)} placeholder={`Buscar cliente de ${assignedVendorObj.name}...`} className={"w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg} />
                    {showClientDropdown && visitClientSearch.trim() !== '' && (
                      <div className={"absolute z-30 w-full mt-2 rounded-xl shadow-xl border max-h-60 overflow-y-auto " + theme.cardBg + " " + theme.border}>
                        {filteredSearchClients.length > 0 ? filteredSearchClients.map(c => (
                            <div key={c.id} onClick={() => { setVisitClientSearch(c.name); setShowClientDropdown(false); }} className={"p-4 cursor-pointer border-b " + theme.border + " " + theme.textPrimary}>{c.name}</div>
                          )) : (
                          <div onClick={() => navigateTo('new-client', { returnTo: 'new-visit', initialName: visitClientSearch, draftVisit: { newVisitType, newVisitDate, newVisitTime, newVisitNotes } })} className="p-4 cursor-pointer text-[#367B8A] bg-[#367B8A]/10 font-bold flex items-center gap-2"><IconPlus /> Crear nuevo cliente: "{visitClientSearch}"</div>
                        )}
                      </div>
                    )}
                  </div>
                  {/* CORRECCIÓN: Input de fechas colapsables en móviles grandes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label className={"block text-sm font-bold mb-2 " + theme.textPrimary}>Fecha</label><input type="date" value={newVisitDate} onChange={(e) => setNewVisitDate(e.target.value)} className={"w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg} /></div>
                    <div><label className={"block text-sm font-bold mb-2 " + theme.textPrimary}>Hora</label><input type="time" value={newVisitTime} onChange={(e) => setNewVisitTime(e.target.value)} className={"w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg} /></div>
                  </div>
                  <div><label className={"block text-sm font-bold mb-1 " + theme.textPrimary}>Objetivo</label><textarea value={newVisitNotes} onChange={(e) => setNewVisitNotes(e.target.value)} rows="4" className={"w-full p-4 rounded-xl border-none outline-none resize-none focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg}></textarea></div>
                  <button type="submit" className={"w-full py-4 text-white font-bold rounded-xl mt-8 shadow-md " + (newVisitType === 'call' ? 'bg-orange-500' : newVisitType === 'task' ? 'bg-purple-500' : 'bg-[#367B8A]')}>Agendar Actividad</button>
              </form>
            </div>
         </div>
       </div>
    );
  }

  // VISTA: DETALLE DE LA VISITA
  if (activeTab === 'visit-detail' && selectedVisit) {
    const visitNow = liveVisit();
    const statusData = getStatusStyle(visitNow.status);
    const canClose = visitNow.status === 'scheduled' && (selectedVisit.vendorId === currentUserId || isAdmin);
    const parentVisit = visitNow.parentId ? safeVisits.find(v => v.id === visitNow.parentId || v._localId === visitNow.parentId) : null;
    const children = safeVisits.filter(v => v.parentId !== undefined && v.parentId !== null && (v.parentId === visitNow.id || (visitNow._localId && v.parentId === visitNow._localId)));
    const inputCls = `w-full p-3 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.cardBg} border ${theme.border}`;
    const nextStepBlock = (
      <>
        <div className="flex flex-wrap gap-2 mb-4">
          <button onClick={() => setNextStepType('call')} className={`flex-1 min-w-[90px] py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'call' ? 'border-[#367B8A] bg-[#367B8A]/10 text-[#367B8A]' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconPhone size={14}/> Llamada</button>
          <button onClick={() => setNextStepType('visit')} className={`flex-1 min-w-[90px] py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'visit' ? 'bg-[#367B8A]/10 border-[#367B8A] text-[#367B8A]' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconMapPin size={14}/> Visita</button>
          <button onClick={() => setNextStepType('task')} className={`flex-1 min-w-[90px] py-3 rounded-xl text-xs font-bold transition-all border-2 flex items-center justify-center gap-1 ${nextStepType === 'task' ? 'bg-purple-100 border-purple-500 text-purple-600' : 'border-transparent bg-white text-gray-500 dark:bg-gray-700'}`}><IconTask size={14}/> Tarea</button>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div><label className="text-[10px] font-black uppercase text-gray-500 tracking-widest mb-1 block">Fecha</label><input type="date" min={todayStr} value={nextStepDate} onChange={e => setNextStepDate(e.target.value)} className={inputCls} /></div>
          <div><label className="text-[10px] font-black uppercase text-gray-500 tracking-widest mb-1 block">Hora</label><input type="time" value={nextStepTime} onChange={e => setNextStepTime(e.target.value)} className={inputCls} /></div>
        </div>
        {isAdmin && (
          <div className="mb-4">
            <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest mb-1 block">Responsable del seguimiento</label>
            <select value={assigneeId ?? currentUserId} onChange={(e) => setAssigneeId(Number(e.target.value))} className={inputCls + " font-bold"}>{renderVendorOptions()}</select>
          </div>
        )}
        <label className="text-[10px] font-black uppercase text-gray-500 tracking-widest mb-1 block">Detalle del seguimiento</label>
        <textarea rows="3" value={nextStepNotes} onChange={e => setNextStepNotes(e.target.value)} placeholder="Detalla el próximo paso..." className={inputCls + " resize-none"}></textarea>
      </>
    );
    const isOwner = selectedVisit.vendorId === currentUserId;
    const ownerObj = vendors?.find(v => v.id === selectedVisit.vendorId);
    const ownerName = ownerObj ? ownerObj.fullName : selectedVisit.vendor; 
    const clientObj = clients?.find(c => c.id === selectedVisit.clientId);
    return (
      <div className={"flex flex-col flex-1 min-w-0 w-full h-full text-left " + theme.bg}>
          <div className={"p-4 md:p-6 border-b flex-shrink-0 flex items-center gap-3 " + theme.border}>
            <button onClick={() => {setSelectedVisit(null); navigateTo('home');}} className={"p-2 -ml-2 rounded-full " + (darkMode ? "hover:bg-gray-800" : "hover:bg-gray-200")}><div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div></button>
            <h2 className={"text-xl md:text-2xl font-bold truncate " + theme.textPrimary}>Detalle de Cita</h2>
            {canClose && (
              <button onClick={() => handleUpdateVisitStatus('completed')} disabled={loadingAction !== null} title="Cerrar como completada" aria-label="Cerrar como completada"
                className={`ml-auto mr-14 md:mr-20 w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center text-white text-2xl font-black shadow-lg active:scale-90 transition-transform ${loadingAction ? 'bg-green-400' : 'bg-green-600'}`}>
                {loadingAction === 'completed' ? '…' : '✓'}
              </button>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 pb-40">
            <div className="max-w-3xl mx-auto space-y-6">
                <div className={`p-6 rounded-3xl shadow-sm border flex items-stretch overflow-hidden ${theme.cardBg} ${theme.border}`}>
                   <div className="flex-1 pr-4">
                     <div className="flex items-center gap-2 mb-3 flex-wrap">
                       <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-md tracking-widest ${statusData.badge}`}>{statusData.text}</span>
                       <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-md tracking-widest flex items-center gap-1 ${selectedVisit.type === 'call' ? 'text-orange-600 bg-orange-100' : selectedVisit.type === 'task' ? 'text-purple-600 bg-purple-100' : 'text-[#367B8A] bg-[#367B8A]/10'}`}>{selectedVisit.type.toUpperCase()}</span>
                     </div>
                     <div className="flex items-center justify-between mt-1">
                       <h3 className={`text-2xl md:text-3xl font-black truncate pr-2 ${theme.textPrimary}`}>{clientObj ? clientObj.name : 'Cliente Eliminado'}</h3>
                       <button onClick={() => { if (clientObj) navigateTo('client-detail', { client: clientObj, returnTo: 'visit-detail', visit: selectedVisit }); else alert("Cliente no existe."); }} className="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center bg-gray-100 text-gray-500 hover:bg-[#367B8A] hover:text-white transition-colors dark:bg-gray-800"><IconChevronRight /></button>
                     </div>
                     <p className={"text-sm font-bold text-gray-400 mt-2 uppercase tracking-widest"}>🗓️ {visitNow.date} {visitNow.time ? `⏰ ${visitNow.time}` : ''} · 👤 {ownerName}</p>
                     {clientObj && (
                        <div className="flex flex-wrap gap-3 mt-5 pt-5 border-t border-gray-100 dark:border-gray-800">
                          {clientObj.phones?.[0] && (
                            <><a href={`tel:${clientObj.phones[0]}`} className="p-3 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-100 transition-colors shadow-sm"><IconPhone size={20}/></a><a href={getWaUrl(clientObj.phones[0])} target="_blank" rel="noreferrer" className="p-3 bg-green-50 text-green-600 rounded-xl hover:bg-green-100 transition-colors shadow-sm"><IconWhatsApp size={20}/></a></>
                          )}
                          {buildMapQuery(clientObj) && (
                            <a href={clientMapsUrl(clientObj)} target="_blank" rel="noreferrer" className="p-3 bg-orange-50 text-orange-600 rounded-xl hover:bg-orange-100 transition-colors shadow-sm"><IconMapPin size={20}/></a>
                          )}
                        </div>
                     )}
                   </div>
                   <div className={`w-[30px] -my-6 -mr-6 flex-shrink-0 ${statusData.strip}`}></div>
                </div>
                <NoteBubbles key={visitNow.id} allVisits={safeVisits} visit={visitNow} user={user} settings={settings} darkMode={darkMode} onOpenParent={parentVisit ? () => openVisitDetail(parentVisit) : null} />
                {children.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {children.map(c => (
                      <button key={c.id} onClick={() => openVisitDetail(c)} className={`text-xs font-bold px-3 py-2 rounded-full border ${theme.border} ${theme.cardBg} text-[#367B8A]`}>
                        ➜ {typeName[c.type]} {c.date} {c.time || ''} · {vendorName(c.vendorId) || c.vendor} · {getStatusStyle(c.status).text}
                      </button>
                    ))}
                  </div>
                )}
                {canClose && (
                  <div className={"p-6 md:p-8 rounded-[2.5rem] shadow-xl border " + theme.cardBg + " " + theme.border}>
                    <h3 className="text-xl font-black border-b pb-4 mb-6">Reportar Resultado</h3>
                    {selectedVisit.type === 'call' && (
                      <div className="mb-6">
                         <label className="text-[10px] font-black uppercase text-orange-500 block mb-2">Teléfono Marcado</label>
                         <input value={calledPhone} onChange={(e) => setCalledPhone(e.target.value)} className={`w-full p-4 rounded-xl border border-orange-100 outline-none focus:ring-2 focus:ring-orange-500 font-bold text-orange-600 bg-orange-50 dark:bg-orange-900/10`} />
                      </div>
                    )}
                    <label className={"text-[10px] font-black uppercase text-[#367B8A] tracking-widest mb-2 block"}>Comentarios</label>
                    <textarea value={editedNotes} onChange={(e) => setEditedNotes(e.target.value)} placeholder="Lo que vas escribiendo se guarda solo en el teléfono" className={"w-full p-5 rounded-xl border-none outline-none resize-none text-lg focus:ring-2 focus:ring-[#367B8A] " + theme.inputBg} rows="4"></textarea>
                    <div className="flex justify-end mt-2">
                      <button onClick={handleSaveNote} disabled={!editedNotes.trim() || loadingAction !== null} className={`px-4 py-2 rounded-full text-sm font-bold text-white bg-[#367B8A] shadow active:scale-95 transition-transform ${!editedNotes.trim() ? 'opacity-40' : ''}`}>
                        {loadingAction === 'note' ? 'Guardando…' : '💬 Guardar nota'}
                      </button>
                    </div>
                    
                    <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700 bg-[#F0F5F6] dark:bg-gray-800/50 -mx-6 md:-mx-8 px-6 md:px-8 pb-6 rounded-b-[2.5rem]">
                      <h4 className="text-[11px] font-black uppercase text-[#367B8A] tracking-widest mb-4">▶ Programar Próximo Paso</h4>
                      {nextStepBlock}
                    </div>
                    {watchingVisit && (
                      <p className={`mt-6 text-xs font-bold ${gpsState === 'error' ? 'text-amber-600' : theme.textSecondary}`}>
                        {gpsState === 'buscando' && '📍 Buscando tu ubicación…'}
                        {gpsState === 'error' && `📍 Sin ubicación todavía: ${lastFixRef.current?.error || ''}`}
                        {gpsState && gpsState.startsWith('±') && `📍 Ubicación lista (${gpsState})`}
                      </p>
                    )}
                    <div className="flex flex-col md:flex-row gap-4 mt-8">
                      <button disabled={loadingAction !== null} onClick={() => handleUpdateVisitStatus('completed')} className={`flex-1 text-white font-bold py-4 rounded-xl shadow-md transition-all active:scale-95 ${loadingAction === 'completed' ? 'bg-green-400 cursor-not-allowed' : 'bg-green-600 hover:bg-green-500'}`}>✔ Completar Éxito</button>
                      <button disabled={loadingAction !== null} onClick={() => handleUpdateVisitStatus('missed')} className={`flex-1 font-bold py-4 rounded-xl transition-all active:scale-95 ${darkMode ? "text-red-400 bg-red-900/20 border border-red-900/50" : "text-[#DC2626] bg-red-50 border border-red-100"} ${loadingAction === 'missed' ? 'opacity-50 cursor-not-allowed' : 'hover:bg-red-100'}`}>✖ No Atendida / Perdida</button>
                    </div>
                  </div>
                )}
                {!canClose && visitNow.status !== 'scheduled' && (
                  <div className={"p-6 md:p-8 rounded-[2.5rem] shadow-sm border " + theme.cardBg + " " + theme.border}>
                    <h3 className="text-[11px] font-black uppercase text-[#367B8A] tracking-widest mb-4">➕ Crear seguimiento relacionado</h3>
                    {nextStepBlock}
                    <button onClick={handleCreateFollowUp} className="w-full mt-5 py-4 rounded-xl text-white font-bold bg-[#367B8A] shadow-md active:scale-95 transition-transform">Agendar seguimiento</button>
                  </div>
                )}
            </div>
          </div>
      </div>
    );
  }

  // VISTA: LISTA PRINCIPAL
  return (
    <div className="flex w-full h-full relative overflow-hidden">
      <div className={"flex flex-col h-full flex-shrink-0 flex-1 w-full"}>
         <div className={"p-6 pb-2 border-b bg-opacity-50 text-left " + theme.border}>
            <div className="flex justify-between items-center mb-6 pr-16 md:pr-48"><h1 className={"text-3xl font-bold tracking-tight truncate " + theme.textPrimary}>{isAdmin ? 'Agenda Global' : 'Mi Agenda'}</h1></div>
            <div className={"flex items-center justify-between w-full p-2 rounded-xl border mb-2 " + (darkMode ? "bg-[#111827] border-gray-800" : "bg-gray-100 border-gray-200")}>
               <button onClick={() => changeDate(-1)} className={"p-3 rounded-lg " + (darkMode ? "hover:bg-gray-700" : "hover:bg-gray-200")}><div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div></button>
               <button onClick={() => setShowCalendarModal(true)} className={`flex items-center gap-2 font-black text-sm uppercase tracking-wider px-4 py-2 rounded-lg transition-colors active:scale-95 ${darkMode ? "hover:bg-white/5" : "hover:bg-black/5"}`}><IconCalendar /><span>{getDisplayDateLabel()}</span></button>
               <button onClick={() => changeDate(1)} className={"p-3 rounded-lg " + (darkMode ? "hover:bg-gray-700" : "hover:bg-gray-200")}><IconChevronRight /></button>
            </div>
            <div className="flex items-center gap-3 py-2 px-1 w-full overflow-x-auto scrollbar-hide">
               {isAdmin && (
                 <select value={vendorFilter} onChange={e => setVendorFilter(e.target.value)} className={`flex-1 md:flex-none md:w-64 min-w-[140px] h-10 px-4 rounded-full outline-none font-bold text-xs truncate focus:ring-2 focus:ring-[#367B8A] transition-all ${darkMode ? 'bg-gray-800 text-white border-gray-700' : 'bg-white text-gray-700 border-gray-200'} border shadow-sm`}>
                   <option value="all">Todo el equipo</option>
                   {renderVendorOptions().filter(opt => opt.key !== "me")}
                 </select>
               )}
               <div className="flex gap-2 items-center flex-shrink-0 ml-auto">
                 <button onClick={()=>setActivityFilter('all')} className={`px-5 h-10 rounded-full text-xs font-bold transition-all flex-shrink-0 ${activityFilter === 'all' ? "bg-[#367B8A] text-white shadow-md" : (darkMode ? "bg-gray-800 text-gray-400" : "bg-white text-gray-500 border border-gray-200")}`}>Todo</button>
                 <button onClick={()=>setActivityFilter('visit')} className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center transition-all ${activityFilter === 'visit' ? "bg-[#367B8A] text-white shadow-md scale-110" : (darkMode ? "bg-[#1F2937] text-[#367B8A]" : "bg-[#F0F5F6] text-[#367B8A]")}`}><IconMapPin size={20}/></button>
                 <button onClick={()=>setActivityFilter('call')} className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center transition-all ${activityFilter === 'call' ? "bg-orange-500 text-white shadow-md scale-110" : (darkMode ? "bg-orange-900/30 text-orange-400" : "bg-orange-50 text-orange-500")}`}><IconPhone size={20}/></button>
                 <button onClick={()=>setActivityFilter('task')} className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center transition-all ${activityFilter === 'task' ? "bg-purple-500 text-white shadow-md scale-110" : (darkMode ? "bg-purple-900/30 text-purple-400" : "bg-purple-50 text-purple-500")}`}><IconTask size={20}/></button>
               </div>
            </div>
         </div>
         <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 content-start pb-40">
            {filteredVisits.length === 0 ? (<div className={"col-span-full text-center py-20 " + theme.textSecondary}><p className="text-lg font-bold">Sin tareas programadas.</p></div>) : (
               filteredVisits.sort((a,b) => (a.time || "").localeCompare(b.time || "")).map((visit) => {
                 const statusData = getStatusStyle(visit.status);
                 const ownerObj = vendors?.find(v => v.id === visit.vendorId);
                 const clientObj = (clients || []).find(c => c.id === visit.clientId);
                 return (
                  <div key={visit.id} className={`p-0 rounded-2xl shadow-sm border flex items-stretch overflow-hidden text-left h-auto min-h-[140px] flex-shrink-0 ${theme.cardBg} ${theme.border} ${visit.status === 'missed' ? 'opacity-70' : ''}`}>
                    <div className={`w-14 flex-shrink-0 flex items-center justify-center ${visit.type === 'call' ? (darkMode ? 'bg-orange-900/30 text-orange-400' : 'bg-orange-100 text-orange-500') : visit.type === 'task' ? (darkMode ? 'bg-purple-900/30 text-purple-400' : 'bg-purple-100 text-purple-500') : (darkMode ? 'bg-[#1F2937] text-white' : 'bg-[#F0F5F6] text-[#367B8A]')}`}>{visit.type === 'call' ? <IconPhone /> : visit.type === 'task' ? <IconTask /> : <IconMapPin />}</div>
                    <div className="flex-1 min-w-0 p-4 flex flex-col justify-between">
                      <div onClick={() => openVisitDetail(visit)} className="cursor-pointer">
                        <div className="flex justify-between items-start"><h3 className={`font-bold text-lg leading-tight truncate pr-2 ${theme.textPrimary}`}>{clientObj ? clientObj.name : 'Cliente'}</h3>{visit.time && <span className="text-[10px] font-black text-[#367B8A] bg-[#367B8A]/10 px-2 py-1 rounded-md flex-shrink-0">⏰ {visit.time}</span>}</div>
                        <p className={`text-xs mt-1 truncate ${theme.textSecondary}`}>👤 {ownerObj ? ownerObj.fullName : visit.vendor}</p>
                      </div>
                      <div className="flex gap-3 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex-shrink-0">
                        {clientObj?.phones?.[0] && (<><a href={`tel:${clientObj.phones[0]}`} className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors"><IconPhone size={16}/></a><a href={getWaUrl(clientObj.phones[0])} target="_blank" rel="noreferrer" className="p-2 bg-green-50 text-green-600 rounded-lg hover:bg-green-100 transition-colors"><IconWhatsApp size={16}/></a></>)}
                        {buildMapQuery(clientObj) && (<a href={clientMapsUrl(clientObj)} target="_blank" rel="noreferrer" className="p-2 bg-orange-50 text-orange-600 rounded-lg hover:bg-orange-100 transition-colors"><IconMapPin size={16}/></a>)}
                      </div>
                    </div>
                    <div className={`w-[30px] flex-shrink-0 ${statusData.strip}`}></div>
                  </div>
                 );
               })
            )}
         </div>
         {showCalendarModal && (<MiniCalendar currentDate={currentDate} setCurrentDate={setCurrentDate} visits={vendorFilteredVisits} onClose={() => setShowCalendarModal(false)} theme={theme} darkMode={darkMode} />)}
      </div>
    </div>
  );
}