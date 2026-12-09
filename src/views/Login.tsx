import React, { useState } from 'react';
import { getInitials } from '../utils';

export default function Login({ setUser, darkMode, theme, vendors, setVendors, setClients, setVisits, apiMode = false, setupNeeded = false, onApiLogin = null, onApiSetup = null }) {
  const [busy, setBusy] = useState(false);

  // Con servidor, la contraseña la revisa la API (nunca viaja ni se guarda en el teléfono)
  const loginWith = async (profile) => {
    if (!apiMode) {
      if (verifyPassword(passwordInput, profile.password)) {
        setUser({ name: profile.fullName, role: profile.role, id: profile.id, initials: profile.initials });
      } else {
        setErrorMsg('Contraseña incorrecta');
      }
      return;
    }
    setBusy(true);
    try { await onApiLogin(profile.id, passwordInput); }
    catch (err) { setErrorMsg(err.status === 0 ? 'Sin conexión con el servidor' : (err.message || 'Contraseña incorrecta')); }
    finally { setBusy(false); }
  };
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  
  const [showImportArea, setShowImportArea] = useState(false);
  const [importText, setImportText] = useState('');
  
  const [isSettingUp, setIsSettingUp] = useState(false);
  const [setupForm, setSetupForm] = useState({ name: '', lastName: '', phone: '', initials: '', role: 'Administrador', password: '' });

  // Escudo protector contra bloqueos de localStorage en Iframes (StackBlitz)
  let deviceOwnerId = null;
  try {
    deviceOwnerId = localStorage.getItem('app_device_owner');
  } catch (e) {
    console.warn("Memoria local bloqueada por el navegador de vista previa.");
  }
  const deviceOwner = vendors.find(v => v.id.toString() === deviceOwnerId);

  // CORRECCIÓN: Separamos el Try/Catch para evitar falsos negativos por el reload de StackBlitz
  const handleImportData = (e) => {
    e.preventDefault();
    let parsedData = null;
    
    try {
      const decodedText = decodeURIComponent(atob(importText));
      parsedData = JSON.parse(decodedText);
    } catch (err) {
      return alert("❌ El código no es válido o está corrupto.");
    }

    if (parsedData) {
      if (parsedData.vendedores) setVendors(parsedData.vendedores);
      if (parsedData.clientes) setClients(parsedData.clientes);
      if (parsedData.visitas) setVisits(parsedData.visitas);
      alert("✅ Sistema sincronizado correctamente.");
      
      // Intentamos recargar, si el Iframe lo bloquea, no rompe la app.
      setTimeout(() => {
        try { window.location.reload(); } catch(e) { /* Ignorar bloqueo de Iframe */ }
      }, 500);
    }
  };

  const verifyPassword = (inputPass, savedPass) => {
    const secureInput = btoa(encodeURIComponent(inputPass));
    return secureInput === savedPass || inputPass === savedPass;
  };

  const handleInitialSetup = async (e) => {
    e.preventDefault();
    if (!setupForm.name.trim() || !setupForm.lastName.trim() || !setupForm.password.trim()) {
      return alert("Por favor, llena los campos obligatorios.");
    }

    if (apiMode) {
      setBusy(true);
      try {
        await onApiSetup({
          name: setupForm.name.trim(), lastName: setupForm.lastName.trim(), phone: setupForm.phone.trim(),
          initials: setupForm.initials.trim().toUpperCase(), password: setupForm.password,
        });
      } catch (err) { alert("❌ " + (err.message || "No se pudo crear la cuenta")); }
      finally { setBusy(false); }
      return;
    }

    const fullName = `${setupForm.name.trim()} ${setupForm.lastName.trim()}`;
    const newAdmin = {
      id: Date.now(),
      name: setupForm.name.trim(),
      lastName: setupForm.lastName.trim(),
      fullName: fullName,
      initials: setupForm.initials.trim().toUpperCase() || getInitials(fullName),
      phone: setupForm.phone.trim(),
      role: 'Administrador',
      password: btoa(encodeURIComponent(setupForm.password)),
      isActive: true
    };

    setVendors([newAdmin]);
    // CORRECCIÓN: Ahora guardamos las iniciales en la sesión activa
    setUser({ name: newAdmin.fullName, role: newAdmin.role, id: newAdmin.id, initials: newAdmin.initials });
  };

  if (apiMode ? setupNeeded : vendors.length === 0) {
    return (
      <div className={`min-h-[100dvh] flex flex-col justify-center p-6 transition-colors duration-700 ${darkMode ? "bg-[#02050A]" : "bg-gray-100"}`}>
        <div className={`w-full max-w-lg mx-auto p-8 md:p-10 rounded-[2.5rem] shadow-2xl animate-slide-enter ${theme.cardBg} ${theme.border} border-t-4 border-t-[#367B8A]`}>
          <div className="flex flex-col items-center mb-8">
            <div className="w-20 h-20 rounded-3xl flex items-center justify-center font-black text-4xl text-white shadow-xl mb-6 bg-[#367B8A] transform -rotate-3 hover:rotate-0 transition-transform">K</div>
            <h1 className={`text-3xl font-bold tracking-tight ${theme.textPrimary}`}>Kliniken CRM</h1>
            <p className={`text-sm mt-2 font-medium ${theme.textSecondary}`}>Gestión de Tecnología Médica</p>
          </div>

          {isSettingUp ? (
            <form onSubmit={handleInitialSetup} className="space-y-5 animate-fade-in">
              <h3 className="text-center font-black text-lg mb-6 text-[#367B8A]">Configuración del Administrador</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Nombre(s) *</label><input required type="text" value={setupForm.name} onChange={e => setSetupForm({...setupForm, name: e.target.value})} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Apellidos *</label><input required type="text" value={setupForm.lastName} onChange={e => setSetupForm({...setupForm, lastName: e.target.value})} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Teléfono Móvil</label><input type="tel" value={setupForm.phone} onChange={e => setSetupForm({...setupForm, phone: e.target.value})} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
                <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>Siglas (Max 2)</label><input type="text" maxLength="2" placeholder="Ej. AF" value={setupForm.initials} onChange={e => setSetupForm({...setupForm, initials: e.target.value})} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
              </div>
              <div><label className={`block text-xs font-bold mb-2 ${theme.textSecondary}`}>{apiMode ? 'Contraseña (mínimo 6) *' : 'Contraseña Maestra (Se encriptará) *'}</label><input required type="password" value={setupForm.password} onChange={e => setSetupForm({...setupForm, password: e.target.value})} className={`w-full p-4 rounded-xl outline-none focus:ring-2 focus:ring-[#367B8A] ${theme.inputBg}`} /></div>
              <button type="submit" className="w-full py-4 mt-4 bg-[#367B8A] text-white font-black rounded-2xl shadow-lg active:scale-95 transition-transform">Crear Cuenta y Entrar</button>
              <button type="button" onClick={() => setIsSettingUp(false)} className="w-full text-xs font-bold text-gray-400 py-2">Cancelar</button>
            </form>
          ) : showImportArea ? (
            <form onSubmit={handleImportData} className="space-y-4 animate-fade-in">
              <textarea required value={importText} onChange={e => setImportText(e.target.value)} placeholder='Pega aquí el código encriptado...' className={`w-full h-48 p-5 text-[10px] font-mono break-all rounded-2xl border-none outline-none focus:ring-2 focus:ring-[#367B8A] shadow-inner ${theme.inputBg}`} />
              <button type="submit" className="w-full py-4 bg-green-600 text-white font-bold rounded-2xl shadow-lg">Cargar Base de Datos</button>
              <button type="button" onClick={() => setShowImportArea(false)} className="w-full text-xs text-gray-500 font-bold py-2">Volver</button>
            </form>
          ) : (
            <div className="space-y-4 animate-fade-in">
              <button onClick={() => setIsSettingUp(true)} className="w-full py-4 bg-[#367B8A] text-white font-bold rounded-2xl shadow-lg hover:brightness-110 transition-all active:scale-95">Configuración Inicial</button>
              {!apiMode && <>
              <div className="relative flex items-center py-4">
                <div className="flex-grow border-t border-gray-300 dark:border-gray-700"></div>
                <span className="flex-shrink mx-4 text-gray-400 text-[10px] font-bold uppercase tracking-widest">O Sincronizar</span>
                <div className="flex-grow border-t border-gray-300 dark:border-gray-700"></div>
              </div>
              <button onClick={() => setShowImportArea(true)} className={`w-full py-4 border-2 border-[#367B8A] text-[#367B8A] font-bold rounded-2xl hover:bg-[#367B8A]/5 transition-all`}>Pegar Código del Equipo</button>
              </>}
              {apiMode && <p className={`text-xs text-center pt-2 ${theme.textSecondary}`}>Después de entrar podrás subir los datos que ya tienes en tus teléfonos desde Ajustes.</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleLogin = (e) => {
    e.preventDefault();
    loginWith(selectedProfile);
  };

  return (
    <div className={`min-h-[100dvh] flex flex-col justify-center p-6 ${darkMode ? "bg-[#02050A]" : "bg-gray-100"}`}>
      <div className={`w-full max-w-md mx-auto p-10 rounded-[2.5rem] shadow-2xl relative overflow-hidden ${theme.cardBg} ${theme.border}`}>
        <div className="absolute top-0 left-0 w-full h-1 bg-[#367B8A]"></div>
        
        {/* DUEÑO DEL DISPOSITIVO */}
        {deviceOwner && !selectedProfile && (
          <div className="animate-fade-in flex flex-col items-center">
             <div className="w-16 h-16 rounded-2xl flex items-center justify-center font-black text-3xl text-white shadow-lg mb-8 bg-[#367B8A]">K</div>
            <div className="w-24 h-24 rounded-full flex items-center justify-center font-bold text-3xl text-white shadow-2xl bg-[#367B8A] mb-6 p-1 border-4 border-white dark:border-gray-800">
              {getInitials(deviceOwner.fullName, deviceOwner.initials || '')}
            </div>
            <h2 className={`text-2xl font-bold mb-1 text-center ${theme.textPrimary}`}>{deviceOwner.fullName}</h2>
            <p className={`text-sm mb-10 font-medium ${theme.textSecondary}`}>Sesión Guardada</p>
            
            <form onSubmit={(e) => { e.preventDefault(); loginWith(deviceOwner); }} className="w-full space-y-5">
               <input type="password" placeholder="Contraseña" value={passwordInput} onChange={e => {setPasswordInput(e.target.value); setErrorMsg('');}} className={`w-full p-5 text-center text-2xl rounded-2xl outline-none focus:ring-2 focus:ring-[#367B8A] shadow-sm ${theme.inputBg}`} />
               {errorMsg && <p className="text-red-500 text-xs text-center font-bold">{errorMsg}</p>}
               <button type="submit" disabled={busy} className="w-full py-4 bg-[#367B8A] text-white font-bold rounded-2xl shadow-lg active:scale-95 transition-all disabled:opacity-60">{busy ? 'Entrando…' : 'Entrar'}</button>
            </form>
            <button onClick={() => setSelectedProfile('admin_mode')} className="mt-12 text-[11px] font-bold uppercase tracking-widest text-gray-400 hover:text-[#367B8A] transition-colors">Cambiar de usuario</button>
          </div>
        )}

        {/* LISTA DE USUARIOS */}
        {((!deviceOwner && !selectedProfile) || selectedProfile === 'admin_mode') && (
          <div className="animate-fade-in">
             <div className="flex justify-center mb-8">
               <div className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-2xl text-white shadow-lg bg-[#367B8A]">K</div>
             </div>
            <h2 className={`text-xs font-black uppercase tracking-[0.2em] mb-6 text-center ${theme.textSecondary}`}>Seleccionar Perfil</h2>
            <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-2 scrollbar-hide">
              {apiMode && vendors.length === 0 && (
                <div className={`text-center text-sm p-4 rounded-2xl ${darkMode ? "bg-gray-800" : "bg-gray-50"} ${theme.textSecondary}`}>
                  No se pudo conectar con el servidor. Revisa tu conexión a internet.
                  <button onClick={() => window.location.reload()} className="block mx-auto mt-3 px-4 py-2 rounded-xl font-bold text-white bg-[#367B8A]">Reintentar</button>
                </div>
              )}
              {vendors.filter(v => v.isActive !== false).map(v => {
                const isAdmin = v.role === 'Administrador';
                const roleColor = isAdmin ? "text-[#367B8A]" : v.role === 'Jefe de Equipo' ? "text-purple-500" : "text-gray-400";
                return (
                  <button key={v.id} onClick={() => { setSelectedProfile(v); setPasswordInput(''); setErrorMsg(''); }} className={`w-full flex items-center gap-5 p-5 rounded-2xl border-2 transition-all hover:border-[#367B8A] hover:shadow-md ${darkMode ? "bg-gray-800 border-gray-700" : "bg-gray-50 border-gray-200"}`}>
                    <div className={`w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center font-bold text-lg text-white shadow-sm bg-[#367B8A]`}>
                      {getInitials(v.fullName, v.initials || '')}
                    </div>
                    <div className="text-left">
                      <span className="block font-bold text-lg leading-tight">{v.fullName}</span>
                      <span className={`text-[10px] font-bold uppercase ${roleColor}`}>{v.role}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {selectedProfile === 'admin_mode' && <button onClick={() => setSelectedProfile(null)} className="w-full mt-6 text-xs font-bold text-[#367B8A]">Volver</button>}
          </div>
        )}

        {/* CAMPO DE CONTRASEÑA */}
        {selectedProfile && selectedProfile !== 'admin_mode' && (
           <div className="animate-slide-enter">
              <button onClick={() => setSelectedProfile(null)} className="mb-6 text-xs font-bold text-[#367B8A] flex items-center gap-1">← Regresar</button>
              <div className="flex flex-col items-center mb-10">
                <div className="w-20 h-20 rounded-full flex items-center justify-center font-bold text-2xl text-white bg-[#367B8A] mb-4 shadow-xl">
                  {getInitials(selectedProfile.fullName, selectedProfile.initials || '')}
                </div>
                <h3 className="text-xl font-bold text-center">{selectedProfile.fullName}</h3>
                <p className="text-xs text-gray-400 mt-1 font-bold uppercase tracking-wider">{selectedProfile.role}</p>
              </div>
              <form onSubmit={handleLogin} className="space-y-6">
                 <input type="password" autoFocus value={passwordInput} onChange={e => {setPasswordInput(e.target.value); setErrorMsg('');}} placeholder="Contraseña" className={`w-full p-5 text-center text-2xl rounded-2xl outline-none focus:ring-2 focus:ring-[#367B8A] shadow-sm ${theme.inputBg}`} />
                 {errorMsg && <p className="text-red-500 text-xs text-center font-bold">{errorMsg}</p>}
                 <button type="submit" disabled={busy} className="w-full py-4 bg-[#367B8A] text-white font-bold rounded-2xl shadow-lg active:scale-95 transition-all disabled:opacity-60">{busy ? 'Entrando…' : 'Iniciar Sesión'}</button>
              </form>
           </div>
        )}
      </div>
    </div>
  );
}