import React, { useState, useEffect } from 'react';
import { IconPlus, IconPhone, IconChevronRight, IconEdit, IconWhatsApp, IconMail, IconMapPin, IconLock } from '../Icons';
import { buildMapQuery, getWaUrl, sanitizeInput, getInitials } from '../utils';

export default function Clients(props) {
  // NUEVO: Recibimos navParams de la App
  const { user, clients, setClients, vendors, theme, darkMode, activeTab, navigateTo, navParams } = props;
  const safeClients = Array.isArray(clients) ? clients : [];

  const [selectedClient, setSelectedClient] = useState(null);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [isEditingClient, setIsEditingClient] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  
  const [editClientForm, setEditClientForm] = useState({});
  const [newClientForm, setNewClientForm] = useState({ 
    name: '', phones: [''], email: '', addressStreetName: '', addressExtNum: '', addressIntNum: '', addressNeighborhood: '', addressZipCode: '', addressCity: '', notes: '', lat: null, lng: null 
  });

  const currentUserName = user?.fullName || user?.name || "Usuario";
  const currentUserId = user?.id;
  
  const isOwnerOrAdmin = selectedClient ? (
    ['Administrador', 'Jefe de Equipo'].includes(user?.role) || 
    selectedClient.vendorId === currentUserId
  ) : false;

  // ---> NUEVO: EFECTO DE NAVEGACIÓN (INTERCOMUNICACIÓN) <---
  useEffect(() => {
    // Si la Agenda nos manda a crear cliente con un nombre ya escrito
    if (activeTab === 'new-client' && navParams?.initialName) {
      setNewClientForm(prev => ({ ...prev, name: navParams.initialName }));
    }
    // Si la Agenda nos manda a ver un perfil específico
    if (activeTab === 'client-detail' && navParams?.client) {
      setSelectedClient(navParams.client);
      setEditClientForm({ 
        ...navParams.client, 
        phones: navParams.client.phones && navParams.client.phones.length > 0 ? navParams.client.phones : [''],
        vendorId: navParams.client.vendorId 
      });
      setIsEditingClient(false);
      setShowHistory(false);
    }
  }, [activeTab, navParams]);

  const openClientDetail = (client) => {
    setSelectedClient(client); 
    setEditClientForm({ 
      ...client, 
      phones: client.phones && client.phones.length > 0 ? client.phones : [''],
      vendorId: client.vendorId 
    }); 
    setIsEditingClient(false);
    setShowHistory(false);
    navigateTo('client-detail');
  };

  const handleRequestTransfer = () => {
    if (!selectedClient) return;
    const updatedClients = safeClients.map(c => c.id === selectedClient.id ? { ...c, transferStatusId: currentUserId, transferStatusName: currentUserName } : c);
    setClients(updatedClients);
    setSelectedClient({ ...selectedClient, transferStatusId: currentUserId, transferStatusName: currentUserName });
  };

  const handleApproveTransfer = () => {
    const updatedClients = safeClients.map(c => c.id === selectedClient.id ? { ...c, vendorId: c.transferStatusId, transferStatusId: null, transferStatusName: null } : c);
    setClients(updatedClients); 
    setSelectedClient(null); 
    navigateTo('clients');
    alert("✅ Cliente transferido exitosamente.");
  };

  const handleRejectTransfer = () => {
    const updatedClients = safeClients.map(c => c.id === selectedClient.id ? { ...c, transferStatusId: null, transferStatusName: null } : c);
    setClients(updatedClients); 
    setSelectedClient({ ...selectedClient, transferStatusId: null, transferStatusName: null });
  };

  const saveClientEdit = () => {
    const cleanPhones = (editClientForm.phones || []).map(p => sanitizeInput(p)).filter(p => p.trim() !== '');
    
    const sanitizedData = { 
      ...selectedClient, 
      ...editClientForm, 
      name: sanitizeInput(editClientForm.name), 
      phones: cleanPhones.length > 0 ? cleanPhones : [''],
      email: sanitizeInput(editClientForm.email) || '',
      vendorId: Number(editClientForm.vendorId),
      addressStreetName: sanitizeInput(editClientForm.addressStreetName || ''),
      addressExtNum: sanitizeInput(editClientForm.addressExtNum || ''),
      addressIntNum: sanitizeInput(editClientForm.addressIntNum || ''),
      addressNeighborhood: sanitizeInput(editClientForm.addressNeighborhood || ''),
      addressZipCode: sanitizeInput(editClientForm.addressZipCode || ''),
      addressCity: sanitizeInput(editClientForm.addressCity || ''),
      notes: sanitizeInput(editClientForm.notes || '')
    };

    const changesMade = [];
    const trackChange = (label, oldVal, newVal) => {
      const oldStr = Array.isArray(oldVal) ? oldVal.join(', ') : (String(oldVal) || 'Vacío');
      const newStr = Array.isArray(newVal) ? newVal.join(', ') : (String(newVal) || 'Vacío');
      if (oldStr !== newStr) {
        changesMade.push(`${label}: de "${oldStr}" a "${newStr}"`);
      }
    };

    trackChange('Nombre', selectedClient.name, sanitizedData.name);
    trackChange('Teléfonos', selectedClient.phones, sanitizedData.phones);
    trackChange('Email', selectedClient.email, sanitizedData.email);
    trackChange('ID Responsable', selectedClient.vendorId, sanitizedData.vendorId);
    trackChange('Calle', selectedClient.addressStreetName, sanitizedData.addressStreetName);
    trackChange('Ciudad', selectedClient.addressCity, sanitizedData.addressCity);

    const existingHistory = selectedClient.editHistory || [];
    if (changesMade.length > 0) {
      const editLog = {
        date: new Date().toISOString(),
        editorId: currentUserId,
        editorName: currentUserName,
        details: changesMade
      };
      sanitizedData.editHistory = [editLog, ...existingHistory];
    } else {
      sanitizedData.editHistory = existingHistory;
    }

    setClients(safeClients.map(c => c.id === selectedClient.id ? sanitizedData : c));
    setSelectedClient(sanitizedData); 
    setIsEditingClient(false);
  };

  const handleCreateNewClient = (e) => {
    e.preventDefault();
    const cleanPhones = newClientForm.phones.map(p => sanitizeInput(p)).filter(p => p.trim() !== '');
    const sanitizedData = { 
      ...newClientForm, 
      id: Date.now(), 
      vendorId: currentUserId, 
      name: sanitizeInput(newClientForm.name), 
      phones: cleanPhones.length > 0 ? cleanPhones : [''],
      email: sanitizeInput(newClientForm.email) || '',
      addressStreetName: sanitizeInput(newClientForm.addressStreetName) || '',
      addressExtNum: sanitizeInput(newClientForm.addressExtNum) || '',
      addressIntNum: sanitizeInput(newClientForm.addressIntNum) || '',
      addressNeighborhood: sanitizeInput(newClientForm.addressNeighborhood) || '',
      addressZipCode: sanitizeInput(newClientForm.addressZipCode) || '',
      addressCity: sanitizeInput(newClientForm.addressCity) || '',
      createdAt: new Date().toISOString(),
      editHistory: []
    };
    
    setClients([...safeClients, sanitizedData]); 
    setNewClientForm({ name: '', phones: [''], email: '', addressStreetName: '', addressExtNum: '', addressIntNum: '', addressNeighborhood: '', addressZipCode: '', addressCity: '', notes: '', lat: null, lng: null });
    
    // ---> NUEVO: RETORNO INTELIGENTE A LA AGENDA <---
    if (navParams?.returnTo === 'new-visit') {
       navigateTo('new-visit', { selectedClientName: sanitizedData.name, restoreDraft: navParams.draftVisit });
    } else {
       navigateTo('clients'); 
    }
  };

  const handleAutoLocate = (isEditing = false) => {
    setIsLocating(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          try {
            const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
            const data = await response.json();
            const locationData = {
              lat: lat, lng: lng,
              addressStreetName: data.address?.road || '',
              addressExtNum: data.address?.house_number || '',
              addressNeighborhood: data.address?.neighbourhood || data.address?.suburb || '',
              addressZipCode: data.address?.postcode || '',
              addressCity: data.address?.city || data.address?.town || 'Aguascalientes'
            };
            if (isEditing) setEditClientForm(prev => ({ ...prev, ...locationData }));
            else setNewClientForm(prev => ({ ...prev, ...locationData }));
          } catch (error) {
            if(isEditing) setEditClientForm(prev => ({ ...prev, lat, lng }));
            else setNewClientForm(prev => ({ ...prev, lat, lng }));
          }
          setIsLocating(false);
        },
        () => { alert("⚠️ Revisa permisos de GPS."); setIsLocating(false); },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    } else {
      alert("Tu navegador no soporta geolocalización."); setIsLocating(false);
    }
  };

  const getGoogleMapsUrl = (client) => {
    const query = `${client.addressStreetName || ''} ${client.addressExtNum || ''} ${client.addressNeighborhood || ''} ${client.addressCity || ''}`.trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  };

  const getGoogleMapsEmbedUrl = (client) => {
    const query = `${client.addressStreetName || ''} ${client.addressExtNum || ''} ${client.addressNeighborhood || ''} ${client.addressCity || ''}`.trim();
    return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
  };

  if (activeTab === 'client-detail' && selectedClient) {
    const ownerObj = vendors.find(v => v.id === selectedClient.vendorId);
    const ownerName = ownerObj ? ownerObj.fullName : 'Usuario Eliminado/Desconocido';

    return (
      <div className={`flex flex-col flex-1 w-full h-full text-left ${theme.bg}`}>
          <div className={`p-4 md:p-6 border-b flex items-center justify-between sticky top-0 z-20 ${theme.border} ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
            <div className="flex items-center gap-3">
              {/* ---> NUEVO: BOTÓN DE REGRESO INTELIGENTE <--- */}
              <button onClick={() => {
                if (navParams?.returnTo === 'visit-detail') {
                   navigateTo('visit-detail', { restoreVisit: navParams.visit });
                } else {
                   navigateTo('clients');
                }
              }} className={`p-2 rounded-full ${darkMode ? "hover:bg-gray-800" : "hover:bg-gray-200"}`}>
                <div style={{transform: 'rotate(180deg)'}}><IconChevronRight /></div>
              </button>
              <h2 className={`text-xl font-bold ${theme.textPrimary}`}>Perfil</h2>
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 md:p-8 pb-32 relative">
            <div className="max-w-2xl mx-auto space-y-6">
               
               {isOwnerOrAdmin && selectedClient.transferStatusId && (
                  <div className={`p-5 rounded-2xl border flex flex-col md:flex-row items-center justify-between gap-4 ${darkMode ? "bg-orange-900/20 border-orange-900/50" : "bg-orange-50 border-orange-200"}`}>
                    <div>
                      <h4 className="font-bold text-orange-600">🔔 Solicitud de Traspaso</h4>
                      <p className={`text-sm mt-1 ${theme.textSecondary}`}><b className={theme.textPrimary}>{selectedClient.transferStatusName}</b> ha solicitado esta cuenta.</p>
                    </div>
                    <div className="flex gap-2 w-full md:w-auto">
                      <button onClick={handleRejectTransfer} className="flex-1 md:flex-none px-4 py-2 rounded-lg font-bold text-red-500 bg-red-100">Rechazar</button>
                      <button onClick={handleApproveTransfer} className="flex-1 md:flex-none px-4 py-2 rounded-lg font-bold text-white bg-green-500">Aprobar</button>
                    </div>
                  </div>
               )}

               {!isOwnerOrAdmin ? (
                 <div className={`p-8 rounded-[3rem] shadow-sm border flex flex-col items-center justify-center text-center py-20 ${theme.cardBg} ${theme.border}`}>
                     <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 text-4xl ${darkMode ? "bg-red-900/20 text-red-500" : "bg-gray-100 text-gray-400"}`}>
                       <IconLock />
                     </div>
                     <h3 className={`text-2xl font-bold ${theme.textPrimary}`}>Cuenta Protegida</h3>
                     <p className={`text-sm mt-3 ${theme.textSecondary}`}>Este cliente es propiedad de: <br/><b className="text-[#367B8A] text-lg">{ownerName}</b></p>
                     <div className="mt-10 w-full max-w-sm">
                       {selectedClient.transferStatusId === currentUserId ? (
                         <div className="p-4 rounded-xl bg-orange-100 text-orange-700 font-bold border border-orange-200">⏳ Tu solicitud está en revisión...</div>
                       ) : selectedClient.transferStatusId ? (
                         <div className="p-4 rounded-xl bg-gray-100 text-gray-500 font-bold border border-gray-200">⚠️ Otro asesor ya solicitó este cliente.</div>
                       ) : (
                         <button onClick={handleRequestTransfer} className="w-full py-4 rounded-2xl font-black text-white shadow-xl bg-[#367B8A] active:scale-95 transition-all">Solicitar Cesión</button>
                       )}
                     </div>
                 </div>
               ) : isEditingClient ? (
                 <div className={`p-6 md:p-8 rounded-[2.5rem] border space-y-6 ${theme.cardBg} ${theme.border} shadow-xl`}>
                   <h3 className="font-black text-lg border-b pb-4">Editar Información Completa</h3>
                   
                   <div className="space-y-4 text-left">
                      {['Administrador', 'Jefe de Equipo'].includes(user?.role) && (
                        <div className="p-4 rounded-xl bg-orange-50 dark:bg-orange-900/10 border border-orange-100 dark:border-orange-900/30 mb-4">
                          <label className="block text-[10px] font-black uppercase text-orange-600 mb-2 tracking-widest">Reasignar Responsable</label>
                          <select value={editClientForm.vendorId || ''} onChange={(e)=>setEditClientForm({...editClientForm, vendorId: Number(e.target.value)})} className={`w-full p-4 rounded-xl outline-none font-bold ${theme.inputBg}`}>
                            {vendors.filter(v => v.isActive !== false).map(v => (
                              <option key={v.id} value={v.id}>{v.fullName}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2 mt-4">1. Datos Generales</h3>
                      <input value={editClientForm.name || ''} onChange={e => setEditClientForm({...editClientForm, name: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} placeholder="Nombre Comercial" />
                      <input type="email" value={editClientForm.email || ''} onChange={e => setEditClientForm({...editClientForm, email: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} placeholder="Correo Electrónico" />

                      <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2 mt-4">2. Teléfonos</h3>
                      {(editClientForm.phones || []).map((phone, idx) => (
                        <div key={idx} className="flex gap-2 mb-2 items-center">
                          <input value={phone} onChange={e => {
                            const nPh = [...editClientForm.phones];
                            nPh[idx] = e.target.value;
                            setEditClientForm({...editClientForm, phones: nPh});
                          }} className={`flex-1 p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} placeholder="Número de teléfono..." />
                          {idx > 0 && (
                            <button type="button" onClick={() => {
                              const nPh = editClientForm.phones.filter((_, i) => i !== idx);
                              setEditClientForm({...editClientForm, phones: nPh});
                            }} className="w-12 h-12 flex items-center justify-center rounded-xl text-red-500 bg-red-50 hover:bg-red-100 font-bold active:scale-95 transition-all">✖</button>
                          )}
                        </div>
                      ))}
                      <button onClick={() => setEditClientForm({...editClientForm, phones: [...(editClientForm.phones || []), '']})} className="text-[10px] font-black text-[#367B8A] uppercase">+ Agregar otro número</button>

                      <div className="flex justify-between items-end border-b border-[#367B8A]/20 pb-2 mt-4">
                        <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest">3. Dirección Completa</h3>
                        <button type="button" onClick={() => handleAutoLocate(true)} disabled={isLocating} className="text-[10px] bg-blue-100 text-blue-600 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 active:scale-95 transition-transform">
                          {isLocating ? '⏳ Capturando...' : '📍 Autocapturar GPS'}
                        </button>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                          <input placeholder="Calle" value={editClientForm.addressStreetName || ''} onChange={e=>setEditClientForm({...editClientForm, addressStreetName: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        </div>
                        <input placeholder="Num. Exterior" value={editClientForm.addressExtNum || ''} onChange={e=>setEditClientForm({...editClientForm, addressExtNum: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        <input placeholder="Num. Interior" value={editClientForm.addressIntNum || ''} onChange={e=>setEditClientForm({...editClientForm, addressIntNum: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        <input placeholder="Colonia" value={editClientForm.addressNeighborhood || ''} onChange={e=>setEditClientForm({...editClientForm, addressNeighborhood: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        <input placeholder="Código Postal" value={editClientForm.addressZipCode || ''} onChange={e=>setEditClientForm({...editClientForm, addressZipCode: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        <div className="md:col-span-2">
                          <input placeholder="Ciudad / Municipio" value={editClientForm.addressCity || ''} onChange={e=>setEditClientForm({...editClientForm, addressCity: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                        </div>
                      </div>

                      <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2 mt-4">4. Notas Adicionales</h3>
                      <textarea value={editClientForm.notes || ''} onChange={e => setEditClientForm({...editClientForm, notes: e.target.value})} rows="4" className={`w-full p-4 rounded-xl resize-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} placeholder="Observaciones..."></textarea>
                   </div>
                   <div className="flex gap-4 pt-4 border-t"><button onClick={() => setIsEditingClient(false)} className="flex-1 font-bold text-gray-400">Cancelar</button><button onClick={saveClientEdit} className="flex-1 py-4 bg-[#367B8A] text-white font-black rounded-2xl shadow-lg active:scale-95 transition-all">Guardar Cambios</button></div>
                 </div>
               ) : (
                 <>
                   <div className={`p-8 rounded-[3rem] border text-center shadow-sm ${theme.cardBg} ${theme.border}`}>
                     <div className="w-24 h-24 bg-[#367B8A] text-white rounded-[2rem] flex items-center justify-center mx-auto mb-6 text-4xl font-black shadow-2xl">{getInitials(selectedClient.name)}</div>
                     <h2 className={`text-3xl font-black ${theme.textPrimary}`}>{selectedClient.name}</h2>
                     <p className="text-sm font-bold text-[#367B8A] mt-2 uppercase tracking-widest">{ownerName}</p>
                   </div>
                   
                   <div className={`p-6 md:p-8 rounded-[2.5rem] border space-y-8 ${theme.cardBg} ${theme.border}`}>
                      <div>
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-4">Contacto</p>
                        {(!selectedClient.phones || selectedClient.phones.length === 0 || (selectedClient.phones.length === 1 && selectedClient.phones[0] === '')) ? (
                          <div className={`flex items-center justify-between py-3 border-b border-gray-100 dark:border-gray-800`}>
                            <p className={`text-sm font-bold ${theme.textSecondary}`}>Sin teléfono registrado</p>
                            <div className="p-3 bg-gray-100 text-gray-400 rounded-2xl dark:bg-gray-800"><IconWhatsApp /></div>
                          </div>
                        ) : (
                          selectedClient.phones.map((p, i) => (
                            p.trim() !== '' && (
                              <div key={i} className="flex items-center justify-between py-3 border-b last:border-0 border-gray-100 dark:border-gray-800">
                                <p className={`text-lg font-bold ${theme.textPrimary}`}>{p}</p>
                                <a href={getWaUrl(p)} target="_blank" rel="noreferrer" className="p-3 bg-green-100 text-green-600 rounded-2xl active:scale-95 transition-transform"><IconWhatsApp /></a>
                              </div>
                            )
                          ))
                        )}
                        <div className="flex items-center justify-between py-3">
                          <p className={`text-sm truncate pr-4 ${selectedClient.email ? theme.textPrimary + ' font-bold' : theme.textSecondary}`}>
                            {selectedClient.email || 'Sin correo electrónico'}
                          </p>
                          {selectedClient.email ? (
                            <a href={`mailto:${selectedClient.email}`} className="p-3 bg-blue-100 text-blue-600 rounded-2xl active:scale-95 transition-transform"><IconMail /></a>
                          ) : (
                            <div className="p-3 bg-gray-100 text-gray-400 rounded-2xl dark:bg-gray-800"><IconMail /></div>
                          )}
                        </div>
                      </div>
                      
                      <div>
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-4">Localización</p>
                        {selectedClient.addressStreetName ? (
                          <div className="w-full h-40 rounded-3xl overflow-hidden border mb-4 shadow-inner">
                            <iframe width="100%" height="100%" frameBorder="0" src={getGoogleMapsEmbedUrl(selectedClient)} />
                          </div>
                        ) : (
                          <div className={`w-full h-24 rounded-3xl border border-dashed mb-4 flex items-center justify-center text-gray-400 ${darkMode ? 'bg-gray-800/30' : 'bg-gray-50'}`}>
                            <span className="text-xs font-bold uppercase tracking-widest">Sin mapa disponible</span>
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-4">
                          <p className={`text-sm leading-relaxed ${selectedClient.addressStreetName ? theme.textPrimary : theme.textSecondary}`}>
                            {selectedClient.addressStreetName ? `${selectedClient.addressStreetName} ${selectedClient.addressExtNum || ''}, ${selectedClient.addressNeighborhood || ''}, ${selectedClient.addressCity || ''}` : 'Sin dirección registrada.'}
                          </p>
                          {selectedClient.addressStreetName ? (
                            <a href={getGoogleMapsUrl(selectedClient)} target="_blank" rel="noreferrer" className="p-3 bg-blue-100 text-blue-600 rounded-2xl flex-shrink-0 active:scale-95 transition-transform"><IconMapPin /></a>
                          ) : (
                            <div className="p-3 bg-gray-100 text-gray-400 rounded-2xl flex-shrink-0 dark:bg-gray-800"><IconMapPin /></div>
                          )}
                        </div>
                      </div>
                      
                      <div className="pt-6 border-t border-gray-100 dark:border-gray-800">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Notas</p>
                        <p className={`mt-2 text-sm leading-relaxed ${theme.textPrimary}`}>{selectedClient.notes || 'Sin observaciones.'}</p>
                      </div>

                      {user?.role === 'Administrador' && selectedClient.editHistory && selectedClient.editHistory.length > 0 && (
                        <div className="pt-6 border-t border-dashed border-gray-200 dark:border-gray-700">
                           <button onClick={() => setShowHistory(!showHistory)} className="w-full flex items-center justify-between outline-none">
                             <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Historial de Cambios ({selectedClient.editHistory.length})</p>
                             <div className={`text-gray-400 transition-transform ${showHistory ? 'rotate-90' : ''}`}><IconChevronRight /></div>
                           </button>

                           {showHistory && (
                             <div className="space-y-4 mt-4 animate-fade-in">
                               {selectedClient.editHistory.map((log, idx) => (
                                 <div key={idx} className={`p-4 rounded-xl border ${darkMode ? 'bg-gray-800/50 border-gray-700' : 'bg-gray-50 border-gray-200'}`}>
                                   <div className="flex justify-between items-start border-b border-gray-200 dark:border-gray-700 pb-2 mb-2">
                                     <p className={`text-xs font-bold ${theme.textPrimary}`}>Editado por: <span className="text-[#367B8A]">{log.editorName || log.editor}</span></p>
                                     <p className="text-[10px] text-gray-400 font-bold">{new Date(log.date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</p>
                                   </div>
                                   <ul className="list-disc pl-4 space-y-1 text-xs text-gray-500 dark:text-gray-400">
                                     {log.details?.map((detail, i) => (
                                       <li key={i}>{detail}</li>
                                     ))}
                                   </ul>
                                 </div>
                               ))}
                             </div>
                           )}
                        </div>
                      )}

                   </div>
                 </>
               )}
            </div>

            {!isEditingClient && isOwnerOrAdmin && (
              <button onClick={() => setIsEditingClient(true)} className="fixed bottom-24 right-24 w-14 h-14 bg-[#E08D3A] text-white rounded-full flex items-center justify-center shadow-xl z-40 active:scale-95 transition-all" title="Editar Cliente">
                <IconEdit />
              </button>
            )}

          </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full relative overflow-hidden text-left">
      <div className={`p-6 md:p-10 border-b ${theme.border} ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <h1 className={`text-4xl font-black tracking-tighter mb-8 ${theme.textPrimary}`}>Directorio</h1>
        <div className="relative max-w-xl">
          <div className="absolute left-4 top-4 opacity-50">🔍</div>
          <input type="text" placeholder="Buscar cliente..." value={clientSearchTerm} onChange={(e) => setClientSearchTerm(e.target.value)} className={`w-full p-4 pl-12 rounded-[1.5rem] border-none outline-none shadow-sm focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 content-start pb-40">
        {safeClients.filter(c => (c.name || '').toLowerCase().includes(clientSearchTerm.toLowerCase())).map((client) => (
          <div key={client.id} onClick={() => openClientDetail(client)} className={`p-6 rounded-[2rem] border flex items-center gap-4 cursor-pointer transition-all hover:shadow-lg active:scale-95 ${theme.cardBg} ${theme.border}`}>
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center font-black text-xl bg-[#367B8A]/10 text-[#367B8A]">{getInitials(client.name)}</div>
            <div className="flex-1 min-w-0">
              <h3 className={`font-black truncate text-lg ${theme.textPrimary}`}>{client.name}</h3>
            </div>
            <IconChevronRight />
          </div>
        ))}
      </div>

      {activeTab === 'new-client' && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in text-left">
          <div className={`w-full max-w-2xl rounded-[3rem] p-6 md:p-10 shadow-2xl ${theme.cardBg} border ${theme.border} max-h-[95vh] flex flex-col`}>
            <h2 className={`text-2xl font-black mb-6 ${theme.textPrimary} flex-shrink-0`}>Registro de Cliente</h2>
            
            <form onSubmit={handleCreateNewClient} className="space-y-6 overflow-y-auto pr-2 pb-4 flex-1 scrollbar-hide">
              <div className="space-y-4">
                <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2">1. Datos Generales</h3>
                <input required placeholder="Nombre Comercial o Institución *" value={newClientForm.name} onChange={e=>setNewClientForm({...newClientForm, name: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                <input type="email" placeholder="Correo Electrónico" value={newClientForm.email} onChange={e=>setNewClientForm({...newClientForm, email: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
              </div>

              <div className="space-y-4">
                <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2">2. Teléfonos de Contacto</h3>
                {newClientForm.phones.map((phone, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input placeholder={idx === 0 ? "WhatsApp Principal *" : "Teléfono Adicional"} required={idx === 0} value={phone} onChange={e => {
                        const n = [...newClientForm.phones]; n[idx] = e.target.value;
                        setNewClientForm({...newClientForm, phones: n});
                      }} className={`flex-1 p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                    {idx > 0 && (
                      <button type="button" onClick={() => {
                        const n = newClientForm.phones.filter((_, i) => i !== idx);
                        setNewClientForm({...newClientForm, phones: n});
                      }} className="w-12 h-12 flex items-center justify-center rounded-xl text-red-500 bg-red-50 hover:bg-red-100 font-bold active:scale-95 transition-all">✖</button>
                    )}
                  </div>
                ))}
                <button type="button" onClick={() => setNewClientForm({...newClientForm, phones: [...newClientForm.phones, '']})} className="text-[10px] font-black text-[#367B8A] uppercase p-2">+ Agregar otro teléfono</button>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between items-end border-b border-[#367B8A]/20 pb-2">
                  <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest">3. Georreferencia</h3>
                  <button type="button" onClick={() => handleAutoLocate(false)} disabled={isLocating} className="text-[10px] bg-blue-100 text-blue-600 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 active:scale-95 transition-transform">
                    {isLocating ? '⏳ Capturando...' : '📍 Autocapturar GPS'}
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <input placeholder="Calle" value={newClientForm.addressStreetName} onChange={e=>setNewClientForm({...newClientForm, addressStreetName: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  </div>
                  <input placeholder="Num. Exterior" value={newClientForm.addressExtNum} onChange={e=>setNewClientForm({...newClientForm, addressExtNum: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  <input placeholder="Num. Interior" value={newClientForm.addressIntNum} onChange={e=>setNewClientForm({...newClientForm, addressIntNum: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  <input placeholder="Colonia" value={newClientForm.addressNeighborhood} onChange={e=>setNewClientForm({...newClientForm, addressNeighborhood: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  <input placeholder="Código Postal" value={newClientForm.addressZipCode} onChange={e=>setNewClientForm({...newClientForm, addressZipCode: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  <div className="md:col-span-2">
                    <input placeholder="Ciudad / Municipio" value={newClientForm.addressCity} onChange={e=>setNewClientForm({...newClientForm, addressCity: e.target.value})} className={`w-full p-4 rounded-xl ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-[10px] font-black uppercase text-[#367B8A] tracking-widest border-b border-[#367B8A]/20 pb-2">4. Detalles Adicionales</h3>
                <textarea placeholder="Notas, observaciones..." value={newClientForm.notes} onChange={e=>setNewClientForm({...newClientForm, notes: e.target.value})} className={`w-full p-4 h-24 rounded-xl resize-none ${theme.inputBg} outline-none focus:ring-2 focus:ring-[#367B8A]`} />
              </div>

              <div className="flex gap-4 pt-6 border-t border-gray-100 flex-shrink-0">
                {/* ---> NUEVO: BOTÓN DE CANCELAR INTELIGENTE <--- */}
                <button type="button" onClick={() => {
                   if (navParams?.returnTo === 'new-visit') {
                      navigateTo('new-visit', { restoreDraft: navParams.draftVisit });
                   } else {
                      navigateTo('clients');
                   }
                }} className="flex-1 font-bold text-gray-400">Cancelar</button>
                
                <button type="submit" className="flex-[2] py-4 bg-[#367B8A] text-white font-black rounded-3xl shadow-xl active:scale-95 transition-all">Guardar Cliente</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}