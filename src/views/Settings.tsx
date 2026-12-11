import PushSettings from './PushSettings';
import React, { useState } from 'react';
import { IconExport, IconImport, IconPlus, IconUsers, IconChevronRight } from '../Icons';
import { getInitials } from '../utils';

export default function Settings({ user, setUser, darkMode, setDarkMode, textScale, setTextScale, clients, setClients, visits, setVisits, vendors, setVendors, theme, onApiImport = null, settings = {}, onUpdateSettings = null }) {
  
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserForm, setNewUserForm] = useState({ name: '', lastName: '', initials: '', phone: '', role: 'Vendedor', password: '', managerId: '' });
  
  const [editingPasswordId, setEditingPasswordId] = useState(null);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [editUserForm, setEditUserForm] = useState(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferSource, setTransferSource] = useState('');
  const [transferTarget, setTransferTarget] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [importString, setImportString] = useState('');

  const handleExportData = () => {
    try {
      const dataToExport = { vendedores: vendors, clientes: clients, visitas: visits };
      const secureText = btoa(encodeURIComponent(JSON.stringify(dataToExport)));
      
      // Crear un archivo de texto virtual y forzar la descarga
      const blob = new Blob([secureText], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Respaldo_Kliniken_${user?.initials || 'App'}_${new Date().toISOString().split('T')[0]}.txt`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      alert("✅ ¡ARCHIVO DESCARGADO!\n\nSe ha guardado un archivo .txt en tu dispositivo. Envíalo por WhatsApp o Correo para compartir tus datos.");
    } catch (e) {
      alert("❌ Hubo un error generando el archivo de respaldo.");
    }
  };

  // ---> SERVIDOR: la fusión la hace la API (no duplica aunque se suba dos veces) <---
  const [importing, setImporting] = useState(false);
  const readOldPhoneData = () => {
    try {
      const get = (k) => JSON.parse(localStorage.getItem(k) || '[]') || [];
      return { vendedores: get('app_vendors'), clientes: get('app_clients'), visitas: get('app_visits') };
    } catch (e) { return { vendedores: [], clientes: [], visitas: [] }; }
  };
  const oldPhoneData = onApiImport ? readOldPhoneData() : null;
  const hasOldPhoneData = !!oldPhoneData && (oldPhoneData.clientes.length > 0 || oldPhoneData.visitas.length > 0);

  const sendToServer = async (payload) => {
    if (user?.role !== 'Administrador') return alert("Solo un Administrador puede subir datos al servidor.");
    setImporting(true);
    try {
      const r = await onApiImport(payload);
      alert(`✅ Datos subidos al servidor:\n+ ${r.clients} Clientes nuevos\n+ ${r.visits} Actividades nuevas\n+ ${r.vendors} Usuarios nuevos\n(${r.skipped} ya existían y se ignoraron)\n\nCada usuario entra con la misma contraseña de siempre.`);
      setShowImportModal(false);
      setImportString('');
    } catch (err) {
      alert("❌ " + (err.message || "No se pudieron subir los datos"));
    } finally {
      setImporting(false);
    }
  };

  const handleSmartMerge = (e) => {
    e.preventDefault();
    if (onApiImport) return sendToServer({ code: importString.trim() });
    let parsedData = null;
    
    try {
      const decodedText = decodeURIComponent(atob(importString));
      parsedData = JSON.parse(decodedText);
    } catch (err) {
      return alert("❌ Error: El código está incompleto o no es válido.");
    }

    if (parsedData) {
      // 1. Vendedores (Evitar duplicados por ID y por Nombre Completo)
      const newVendors = (parsedData.vendedores || []).filter(incoming => {
        const existsById = vendors.some(v => v.id === incoming.id);
        const existsByName = vendors.some(v => (v.fullName || '').toLowerCase().trim() === (incoming.fullName || '').toLowerCase().trim());
        return !existsById && !existsByName;
      });
      setVendors([...vendors, ...newVendors]);

      // 2. Clientes (Evitar duplicados por ID y por Nombre Comercial)
      const newClients = (parsedData.clientes || []).filter(incoming => {
        const existsById = clients.some(c => c.id === incoming.id);
        const existsByName = clients.some(c => (c.name || '').toLowerCase().trim() === (incoming.name || '').toLowerCase().trim());
        return !existsById && !existsByName;
      });
      setClients([...clients, ...newClients]);

      // 3. Visitas (Evitar duplicados por ID)
      const newVisits = (parsedData.visitas || []).filter(incoming => {
        return !visits.some(v => v.id === incoming.id);
      });
      setVisits([...visits, ...newVisits]);

      alert(`✅ Sincronización Exitosa:\n+ ${newClients.length} Clientes nuevos\n+ ${newVisits.length} Actividades nuevas\n+ ${newVendors.length} Vendedores nuevos\n\n(Los datos duplicados fueron ignorados por seguridad)`);
      setShowImportModal(false);
      setImportString('');
    }
  };

  const handleClearDatabase = () => {
    const confirmDelete = window.confirm("⚠️ ¿Borrar TODOS los clientes y visitas? (Los usuarios se conservan).");
    if (confirmDelete) { setClients([]); setVisits([]); alert("🗑️ Base de datos de clientes limpiada."); }
  };

  const handleFactoryReset = () => {
    const confirmReset = window.confirm("🚨 ¡PELIGRO REINICIO DE FÁBRICA! 🚨\n\nEsto borrará absolutamente todo. Serás expulsado del sistema.\n\n¿Estás 100% seguro?");
    if (confirmReset) { localStorage.clear(); window.location.reload(); }
  };

  const handleSaveNewUser = (e) => {
    e.preventDefault();
    const fullName = `${newUserForm.name.trim()} ${newUserForm.lastName.trim()}`;
    if (vendors.some(v => v.fullName.toLowerCase() === fullName.toLowerCase())) return alert("Ese usuario ya existe.");
    const securePassword = btoa(encodeURIComponent(newUserForm.password.trim() || '1234'));

    const newVendor = { 
      id: Date.now(), 
      name: newUserForm.name.trim(), 
      lastName: newUserForm.lastName.trim(), 
      fullName: fullName, 
      initials: newUserForm.initials.trim(), 
      phone: newUserForm.phone.trim(), 
      role: newUserForm.role, 
      password: securePassword, 
      isActive: true,
      managerId: newUserForm.managerId
    };
    setVendors([...vendors, newVendor]);
    setShowAddUserModal(false); 
    setNewUserForm({ name: '', lastName: '', initials: '', phone: '', role: 'Vendedor', password: '', managerId: '' });
  };

  const handleUpdateUser = (e) => {
    e.preventDefault();
    const fullName = `${editUserForm.name.trim()} ${editUserForm.lastName.trim()}`;
    
    const updatedVendors = vendors.map(v =>
      v.id === editUserForm.id ? {
        ...v,
        name: editUserForm.name.trim(),
        lastName: editUserForm.lastName.trim(),
        fullName: fullName,
        initials: editUserForm.initials.trim().toUpperCase(),
        phone: editUserForm.phone.trim(),
        role: editUserForm.role,
        managerId: editUserForm.managerId
      } : v
    );
    
    setVendors(updatedVendors);
    setEditUserForm(null);
    alert("✅ Usuario actualizado correctamente.");
  };

  const handleUpdatePassword = (e) => {
    e.preventDefault();
    if (!newPasswordValue.trim()) return;
    const securePassword = btoa(encodeURIComponent(newPasswordValue.trim()));
    const updatedVendors = vendors.map(v => v.id === editingPasswordId ? { ...v, password: securePassword } : v);
    setVendors(updatedVendors); setEditingPasswordId(null); setNewPasswordValue(''); alert("✅ Contraseña actualizada y encriptada.");
  };

  const handleToggleActive = (id) => {
    setVendors(vendors.map(v => v.id === id ? { ...v, isActive: v.isActive === false ? true : false } : v));
  };

  const handleBulkTransfer = (e) => {
    e.preventDefault();
    if (!transferSource || !transferTarget) return alert("Selecciona origen y destino.");
    if (transferSource === transferTarget) return alert("Selecciona vendedores distintos.");
    
    const sourceId = Number(transferSource);
    const targetId = Number(transferTarget);
    
    const sourceVendor = vendors.find(v => v.id === sourceId);
    const targetVendor = vendors.find(v => v.id === targetId);

    const confirmTransfer = window.confirm(`¿Transferir TODOS los clientes de ${sourceVendor.fullName} hacia ${targetVendor.fullName}?`);
    if(confirmTransfer) {
      const updatedClients = clients.map(c => c.vendorId === sourceId ? { ...c, vendorId: targetId } : c);
      setClients(updatedClients); 
      setShowTransferModal(false); setTransferSource(''); setTransferTarget('');
      alert(`✅ Cartera transferida a ${targetVendor.fullName}.`);
    }
  };

  const handleLinkDevice = (vendorId) => {
    const confirmLink = window.confirm("¿Vincular este teléfono a este usuario? Al abrir la app, le pedirá su contraseña directamente.");
    if (confirmLink) { localStorage.setItem('app_device_owner', vendorId.toString()); alert("✅ Dispositivo vinculado. Al cerrar sesión verás el cambio."); }
  };

  const handleUnlinkDevice = () => {
    localStorage.removeItem('app_device_owner'); alert("🔓 Dispositivo desvinculado."); window.location.reload();
  };

  const isDeviceLinked = !!localStorage.getItem('app_device_owner');
  const potentialManagers = vendors.filter(v => v.role === 'Administrador' || v.role === 'Jefe de Equipo');

  return (
    <div className="flex-1 flex flex-col w-full h-full overflow-hidden text-left relative">
      <div className={`p-4 md:p-8 border-b flex items-center justify-between flex-shrink-0 pr-20 md:pr-64 ${theme.border}`}>
        <h1 className={`text-2xl md:text-3xl font-bold tracking-tight ${theme.textPrimary}`}>Ajustes</h1>
      </div>
      
      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 pb-32 md:pb-8 animate-slide-enter">
        <div className="max-w-5xl mx-auto w-full space-y-6">
          
          <div className={`p-8 rounded-3xl shadow-sm border flex flex-col md:flex-row items-center md:items-start justify-between gap-6 ${theme.cardBg} ${theme.border}`}>
            <div className="flex items-center gap-8">
              <div className={`w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center font-bold text-3xl md:text-4xl text-white shadow-md bg-[${theme.primaryColor}]`}>
                {user?.initials || getInitials(user?.name)}
              </div>
              <div>
                <h3 className={`font-bold text-2xl md:text-3xl leading-tight ${theme.textPrimary}`}>{user.name}</h3>
                <p className={`text-md md:text-lg mt-1 font-bold ${theme.textSecondary}`}>{user.role}</p>
              </div>
            </div>
            {isDeviceLinked && (
              <button onClick={handleUnlinkDevice} className="px-4 py-2 bg-red-100 text-red-600 font-bold rounded-xl text-sm hover:bg-red-200 transition-colors">
                🔓 Desvincular Teléfono
              </button>
            )}
          </div>

          {/* ---> NUEVO: GRID EXPANDIDO A 4 COLUMNAS PARA ACOMODAR EL SLIDER <--- */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            
            <div className={`p-6 rounded-2xl shadow-sm border flex flex-col justify-center items-center gap-4 ${theme.cardBg} ${theme.border}`}>
              <p className={`text-sm font-bold ${theme.textSecondary}`}>Modo Oscuro</p>
              <button onClick={() => setDarkMode(!darkMode)} className={`w-16 h-8 rounded-full p-1.5 transition-colors duration-200 ease-in-out ${darkMode ? `bg-[${theme.primaryColor}]` : "bg-gray-200"}`}>
                <div className={`w-5 h-5 rounded-full bg-white transform transition-transform duration-200 ease-in-out ${darkMode ? "translate-x-8" : "translate-x-0"}`}></div>
              </button>
            </div>

            {onUpdateSettings && <PushSettings user={user} theme={theme} />}

            {/* SOLO ADMINISTRADOR: si los jefes de equipo ven las ubicaciones de las notas */}
            {user.role === 'Administrador' && onUpdateSettings && (
              <div className={`p-6 rounded-2xl shadow-sm border flex flex-col justify-center items-center gap-3 text-center ${theme.cardBg} ${theme.border}`}>
                <p className={`text-sm font-bold ${theme.textSecondary}`}>📍 Jefes de equipo ven ubicaciones</p>
                <button onClick={() => onUpdateSettings({ showLocationsToLeaders: !settings?.showLocationsToLeaders }).catch(() => alert('No se pudo guardar: revisa la señal e inténtalo de nuevo.'))}
                  className={`w-16 h-8 rounded-full p-1.5 transition-colors duration-200 ease-in-out ${settings?.showLocationsToLeaders ? "bg-[#367B8A]" : "bg-gray-200"}`}>
                  <div className={`w-5 h-5 rounded-full bg-white transform transition-transform duration-200 ease-in-out ${settings?.showLocationsToLeaders ? "translate-x-8" : "translate-x-0"}`}></div>
                </button>
                <p className="text-[11px] text-gray-400">Tú siempre las ves. Los vendedores nunca.</p>
              </div>
            )}

                        {/* NUEVA TARJETA: ESCALA DE TEXTO */}
            <div className={`p-6 rounded-2xl shadow-sm border flex flex-col justify-center items-center gap-4 ${theme.cardBg} ${theme.border}`}>
              <div className="w-full flex justify-between items-center mb-1">
                <span className="text-xs font-bold text-gray-400">A</span>
                <p className={`text-sm font-bold ${theme.textSecondary}`}>Tamaño: {Math.round(textScale * 100)}%</p>
                <span className="text-lg font-black text-gray-400">A</span>
              </div>
              <input 
                type="range" 
                min="0.8" max="1.3" step="0.05" 
                value={textScale} 
                onChange={(e) => setTextScale(parseFloat(e.target.value))} 
                className="w-full accent-[#367B8A] cursor-pointer"
              />
            </div>

            <div onClick={handleExportData} className={`p-6 rounded-2xl shadow-sm border flex justify-between items-center cursor-pointer transition-colors group ${theme.cardBg} ${theme.border} hover:border-[#367B8A]`}>
              <div><p className={`text-xs uppercase font-bold mb-1 ${theme.textSecondary}`}>Respaldar</p><p className={`font-bold text-md text-[${theme.primaryColor}]`}>Exportar Código</p></div>
              <div className={`p-3 rounded-full bg-[#E5ECEE] text-[${theme.primaryColor}]`}><IconExport /></div>
            </div>

            <div onClick={() => setShowImportModal(true)} className={`p-6 rounded-2xl shadow-sm border flex justify-between items-center cursor-pointer transition-colors group ${theme.cardBg} ${theme.border} hover:border-orange-500`}>
              <div><p className={`text-xs uppercase font-bold mb-1 ${theme.textSecondary}`}>Recibir Reporte</p><p className="font-bold text-md text-orange-500">Fusionar Datos</p></div>
              <div className="p-3 rounded-full bg-orange-100 text-orange-500"><IconImport /></div>
            </div>

          </div>

          {['Administrador', 'Jefe de Equipo'].includes(user.role) && (
            <div className={`p-6 md:p-8 rounded-3xl border shadow-sm ${theme.cardBg} ${theme.border}`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6"><IconUsers color={theme.primaryColor} /></div>
                  <h3 className={`text-xl font-bold ${theme.textPrimary}`}>Gestión de Usuarios</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setShowTransferModal(true)} className={`px-4 py-2 text-sm font-bold rounded-xl border transition-colors ${darkMode ? "border-gray-700 text-gray-300 hover:bg-gray-800" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>
                    Reasignar Cartera
                  </button>
                  {user.role === 'Administrador' && (
                    <button onClick={() => setShowAddUserModal(true)} className={`px-5 py-2.5 text-sm text-white font-bold rounded-xl shadow-md transition-transform hover:scale-105 bg-[${theme.primaryColor}] flex items-center gap-2`}>
                      <IconPlus /> <span>Nuevo Usuario</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {vendors.map(v => {
                  let roleColor = "text-orange-500"; let bgBadge = "bg-orange-100";
                  if (v.role === 'Administrador') { roleColor = `text-[${theme.primaryColor}]`; bgBadge = `bg-[${theme.primaryColor}]/20`; }
                  else if (v.role === 'Jefe de Equipo') { roleColor = "text-purple-500"; bgBadge = "bg-purple-100"; }
                  const isDeactivated = v.isActive === false;
                  const bossName = v.managerId ? vendors.find(m => m.id.toString() === v.managerId.toString())?.fullName : null;

                  return (
                    <div key={v.id} className={`p-5 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border transition-opacity ${isDeactivated ? "opacity-50 grayscale" : ""} ${darkMode ? "bg-[#111827] border-gray-700" : "bg-white border-gray-200"}`}>
                      <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm ${bgBadge} ${roleColor}`}>
                          {getInitials(v.fullName, v.initials || '')}
                        </div>
                        <div>
                          <p className={`font-bold text-lg flex items-center gap-2 ${theme.textPrimary}`}>
                            {v.fullName}
                            {isDeactivated && <span className="text-[10px] bg-red-100 text-red-600 px-2 py-0.5 rounded-full uppercase tracking-wider">Inactivo</span>}
                          </p>
                          <div className="flex flex-wrap gap-2 mt-1 items-center">
                            <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${bgBadge} ${roleColor}`}>{v.role}</span>
                            {v.phone && <span className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full ${darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-600"}`}>📞 {v.phone}</span>}
                            {bossName && <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${darkMode ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-600"}`}>👔 Jefe: {bossName.split(' ')[0]}</span>}
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex flex-wrap w-full md:w-auto gap-2">
                        <button onClick={() => handleLinkDevice(v.id)} className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${darkMode ? "bg-blue-900/30 text-blue-400" : "bg-blue-50 text-blue-600"}`}>Vincular 📱</button>
                        
                        {['Administrador', 'Jefe de Equipo'].includes(user.role) && v.role !== 'Administrador' && (
                          <button onClick={() => setEditUserForm({ id: v.id, name: v.name || v.fullName.split(' ')[0], lastName: v.lastName || v.fullName.split(' ').slice(1).join(' '), initials: v.initials || '', phone: v.phone || '', role: v.role, managerId: v.managerId || '' })} className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${darkMode ? "bg-orange-900/30 text-orange-400" : "bg-orange-50 text-orange-600"}`}>
                            Editar
                          </button>
                        )}

                        {['Administrador', 'Jefe de Equipo'].includes(user.role) && v.role !== 'Administrador' && (
                          <>
                            <button onClick={() => setEditingPasswordId(v.id)} className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${darkMode ? "bg-gray-800 hover:bg-gray-700 text-gray-300" : "bg-gray-100 hover:bg-gray-200 text-gray-700"}`}>Clave</button>
                            <button onClick={() => handleToggleActive(v.id)} className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${isDeactivated ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{isDeactivated ? 'Activar' : 'Desactivar'}</button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {user.role === 'Administrador' && (
            <div className={`p-6 md:p-8 rounded-3xl border shadow-sm ${darkMode ? "bg-red-900/10 border-red-900/50" : "bg-red-50 border-red-200"}`}>
              <h3 className={`text-lg font-bold text-red-600 dark:text-red-400 mb-4`}>Zona de Pruebas y Reseteo</h3>
              <div className="flex flex-col gap-4">
                <button onClick={handleClearDatabase} className="w-full md:w-auto px-8 py-3.5 font-bold text-red-600 bg-red-100 hover:bg-red-200 rounded-xl shadow-sm transition-colors text-left md:text-center">🧹 Vaciar Clientes y Visitas</button>
                <button onClick={handleFactoryReset} className="w-full md:w-auto px-8 py-4 font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-md transition-colors text-left md:text-center">🚨 REINICIO DE FÁBRICA (Borrar TODO)</button>
              </div>
            </div>
          )}

          <button onClick={() => setUser(null)} className={`w-full py-5 mt-6 rounded-2xl border-2 border-red-500 text-red-500 text-lg font-bold transition-all hover:bg-red-50 ${darkMode ? "bg-transparent hover:bg-red-900/20" : "bg-white"}`}>Cerrar Sesión</button>
        </div>
      </div>

      {/* MODAL 1: CREAR NUEVO USUARIO */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] ${theme.cardBg} ${theme.border}`}>
            <div className={`p-6 border-b flex justify-between items-center ${theme.border}`}><h3 className={`text-2xl font-bold ${theme.textPrimary}`}>Nuevo Usuario</h3><button onClick={() => setShowAddUserModal(false)} className={`p-2 rounded-full ${darkMode ? "hover:bg-gray-800" : "hover:bg-gray-100"}`}><IconPlus className="rotate-45" /></button></div>
            <div className="p-6 overflow-y-auto flex-1">
              <form id="newUserForm" onSubmit={handleSaveNewUser} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Nombre(s) *</label><input type="text" required value={newUserForm.name} onChange={e=>setNewUserForm({...newUserForm, name: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Apellidos *</label><input type="text" required value={newUserForm.lastName} onChange={e=>setNewUserForm({...newUserForm, lastName: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Teléfono Móvil</label><input type="tel" value={newUserForm.phone} onChange={e=>setNewUserForm({...newUserForm, phone: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Siglas (Max 2)</label><input type="text" maxLength="2" value={newUserForm.initials} onChange={e=>setNewUserForm({...newUserForm, initials: e.target.value.toUpperCase()})} placeholder="Ej. AF" className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Nivel de Acceso *</label>
                    <select value={newUserForm.role} onChange={e=>setNewUserForm({...newUserForm, role: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] appearance-none ${theme.inputBg}`}>
                      <option value="Administrador">🛡️ Administrador</option>
                      <option value="Jefe de Equipo">⭐ Jefe de Equipo</option>
                      <option value="Vendedor">📍 Vendedor</option>
                    </select>
                  </div>
                  <div>
                    <label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Asignar Jefe</label>
                    <select value={newUserForm.managerId} onChange={e=>setNewUserForm({...newUserForm, managerId: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] appearance-none ${theme.inputBg}`}>
                      <option value="">-- Sin Jefe --</option>
                      {potentialManagers.map(m => <option key={m.id} value={m.id}>{m.fullName} ({m.role})</option>)}
                    </select>
                  </div>
                </div>
                <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Contraseña (Se encriptará) *</label><input type="text" required value={newUserForm.password} onChange={e=>setNewUserForm({...newUserForm, password: e.target.value})} placeholder="Ej. Ventas2026" className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
              </form>
            </div>
            <div className={`p-6 border-t flex gap-4 ${theme.border}`}><button onClick={() => setShowAddUserModal(false)} className={`flex-1 py-4 font-bold rounded-xl ${theme.textSecondary}`}>Cancelar</button><button type="submit" form="newUserForm" className={`flex-1 py-4 text-white font-bold rounded-xl shadow-md bg-[${theme.primaryColor}]`}>Crear Usuario</button></div>
          </div>
        </div>
      )}

      {/* MODAL EDITAR USUARIO */}
      {editUserForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] ${theme.cardBg} ${theme.border}`}>
            <div className={`p-6 border-b flex justify-between items-center ${theme.border}`}><h3 className={`text-2xl font-bold ${theme.textPrimary}`}>Editar Usuario</h3><button onClick={() => setEditUserForm(null)} className={`p-2 rounded-full ${darkMode ? "hover:bg-gray-800" : "hover:bg-gray-100"}`}><IconPlus className="rotate-45" /></button></div>
            <div className="p-6 overflow-y-auto flex-1">
              <form id="editUserForm" onSubmit={handleUpdateUser} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Nombre(s) *</label><input type="text" required value={editUserForm.name} onChange={e=>setEditUserForm({...editUserForm, name: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Apellidos *</label><input type="text" required value={editUserForm.lastName} onChange={e=>setEditUserForm({...editUserForm, lastName: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Teléfono Móvil</label><input type="tel" value={editUserForm.phone} onChange={e=>setEditUserForm({...editUserForm, phone: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                  <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Siglas (Max 2)</label><input type="text" maxLength="2" value={editUserForm.initials} onChange={e=>setEditUserForm({...editUserForm, initials: e.target.value.toUpperCase()})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Nivel de Acceso *</label>
                    <select value={editUserForm.role} onChange={e=>setEditUserForm({...editUserForm, role: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] appearance-none ${theme.inputBg}`}>
                      <option value="Administrador">🛡️ Administrador</option>
                      <option value="Jefe de Equipo">⭐ Jefe de Equipo</option>
                      <option value="Vendedor">📍 Vendedor</option>
                    </select>
                  </div>
                  <div>
                    <label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Asignar Jefe</label>
                    <select value={editUserForm.managerId} onChange={e=>setEditUserForm({...editUserForm, managerId: e.target.value})} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] appearance-none ${theme.inputBg}`}>
                      <option value="">-- Sin Jefe --</option>
                      {potentialManagers.filter(m => m.id !== editUserForm.id).map(m => <option key={m.id} value={m.id}>{m.fullName} ({m.role})</option>)}
                    </select>
                  </div>
                </div>
              </form>
            </div>
            <div className={`p-6 border-t flex gap-4 ${theme.border}`}><button type="button" onClick={() => setEditUserForm(null)} className={`flex-1 py-4 font-bold rounded-xl ${theme.textSecondary}`}>Cancelar</button><button type="submit" form="editUserForm" className={`flex-1 py-4 text-white font-bold rounded-xl shadow-md bg-[#E08D3A]`}>Guardar Cambios</button></div>
          </div>
        </div>
      )}

      {/* MODAL 2: CAMBIAR CONTRASEÑA */}
      {editingPasswordId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-sm rounded-3xl shadow-2xl p-6 md:p-8 ${theme.cardBg} ${theme.border}`}>
            <h3 className={`text-xl font-bold mb-2 ${theme.textPrimary}`}>Actualizar Contraseña</h3>
            <p className={`text-sm mb-6 ${theme.textSecondary}`}>Establece una nueva contraseña. Se guardará de forma encriptada.</p>
            <form onSubmit={handleUpdatePassword}>
              <input type="text" required autoFocus placeholder="Nueva contraseña..." value={newPasswordValue} onChange={e=>setNewPasswordValue(e.target.value)} className={`w-full p-4 rounded-xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] mb-6 ${theme.inputBg}`} />
              <div className="flex gap-4"><button type="button" onClick={() => setEditingPasswordId(null)} className={`flex-1 py-3 font-bold rounded-xl ${theme.textSecondary}`}>Cancelar</button><button type="submit" className={`flex-1 py-3 text-white font-bold rounded-xl shadow-md bg-[${theme.primaryColor}]`}>Actualizar</button></div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: REASIGNACIÓN MASIVA DE CLIENTES */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-md rounded-3xl shadow-2xl p-6 md:p-8 ${theme.cardBg} ${theme.border}`}>
            <h3 className={`text-xl font-bold mb-2 ${theme.textPrimary}`}>Reasignación Masiva</h3>
            <form onSubmit={handleBulkTransfer} className="space-y-4 mt-6">
              <div>
                <label className={`block text-xs font-bold uppercase mb-2 ${theme.textSecondary}`}>Origen</label>
                <select required value={transferSource} onChange={e=>setTransferSource(e.target.value)} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-red-500 appearance-none ${theme.inputBg}`}>
                  <option value="">Selecciona origen...</option>
                  {vendors.map(v => <option key={v.id} value={v.id}>{v.fullName}</option>)}
                </select>
              </div>
              <div className="flex justify-center py-1">⬇️</div>
              <div>
                <label className={`block text-xs font-bold uppercase mb-2 ${theme.textSecondary}`}>Destino</label>
                <select required value={transferTarget} onChange={e=>setTransferTarget(e.target.value)} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-green-500 appearance-none ${theme.inputBg}`}>
                  <option value="">Selecciona destino...</option>
                  {vendors.filter(v => v.isActive !== false).map(v => <option key={v.id} value={v.id}>{v.fullName}</option>)}
                </select>
              </div>
              <div className="flex gap-4 mt-8 pt-4"><button type="button" onClick={() => setShowTransferModal(false)} className={`flex-1 py-3 font-bold rounded-xl ${theme.textSecondary}`}>Cancelar</button><button type="submit" className={`flex-1 py-3 text-white font-bold rounded-xl shadow-md bg-[${theme.primaryColor}]`}>Transferir</button></div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: IMPORTAR Y FUSIONAR DATOS */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-lg rounded-3xl shadow-2xl p-8 ${theme.cardBg} ${theme.border}`}>
            <h3 className={`text-2xl font-bold mb-2 ${theme.textPrimary}`}>Sincronizar Datos</h3>
            <p className={`text-sm mb-6 ${theme.textSecondary}`}>Pega el código encriptado que te enviaron para fusionar su captura con tu base de datos global.</p>
            {hasOldPhoneData && (
              <button type="button" disabled={importing} onClick={() => sendToServer(oldPhoneData)} className="w-full mb-6 py-4 text-white font-bold rounded-xl shadow-md bg-[#367B8A] disabled:opacity-60">
                {importing ? 'Subiendo…' : `⬆️ Subir lo que tiene este teléfono (${oldPhoneData.clientes.length} clientes, ${oldPhoneData.visitas.length} actividades)`}
              </button>
            )}
            <form onSubmit={handleSmartMerge}>
              <textarea required autoFocus value={importString} onChange={e => setImportString(e.target.value)} placeholder="Pega el código aquí..." className={`w-full h-48 p-4 text-[10px] font-mono break-all rounded-xl border-none outline-none focus:ring-2 focus:ring-orange-500 ${theme.inputBg}`} />
              <div className="flex gap-4 mt-6">
                <button type="button" onClick={() => setShowImportModal(false)} className={`flex-1 py-3 font-bold rounded-xl ${theme.textSecondary}`}>Cancelar</button>
                <button type="submit" disabled={importing} className="flex-1 py-3 text-white font-bold rounded-xl shadow-md bg-orange-500 disabled:opacity-60">{importing ? 'Subiendo…' : 'Fusionar Datos'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}