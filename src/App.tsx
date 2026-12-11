import React, { useState, useEffect, useRef, useMemo } from 'react';
import { IconHome, IconUsers, IconSettings, IconChart, IconPlus } from './Icons';
import { getInitials } from './utils';
import { api, apiMode, getToken, setToken, sessionUser } from './api';
import { SyncEngine } from './sync';

import Login from './views/Login';
import Settings from './views/Settings';
import Metrics from './views/Metrics';
import Agenda from './views/Agenda';
import Clients from './views/Clients';

const safeGetLocal = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    if (!saved || saved === "null" || saved === "undefined") return fallback;
    const parsed = JSON.parse(saved);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed;
  } catch(e) {
    try { localStorage.removeItem(key); } catch(_) { /* sin almacenamiento */ }
    return fallback;
  }
};

// Con servidor, la copia local (para abrir sin señal) va en llaves aparte: los datos viejos
// del teléfono (app_*) se quedan intactos para poder subirlos desde Ajustes.
const K = apiMode ? 'srv_' : 'app_';

const loadVendors = () => {
  const saved = safeGetLocal(K + 'vendors', []);
  if (saved.length === 0) return []; 
  return saved.map(v => ({ 
    ...v, 
    password: apiMode ? v.password : (v.password || '123'), 
    isActive: v.isActive !== false 
  }));
};

export default function App() {
  const [user, setUserRaw] = useState(() => (apiMode && !getToken()) ? null : safeGetLocal(K + 'user', null));
  const [clients, setClientsRaw] = useState(() => safeGetLocal(K + 'clients', []));
  const [visits, setVisitsRaw] = useState(() => safeGetLocal(K + 'visits', []));
  const [darkMode, setDarkMode] = useState(() => safeGetLocal('app_theme', false));
  const [vendors, setVendorsRaw] = useState(loadVendors);
  
  // ---> NUEVO: ESTADO PARA EL ESCALADO DE TEXTO <---
  const [textScale, setTextScale] = useState(() => safeGetLocal('app_text_scale', 1));

  // ---> SERVIDOR: perfiles para la pantalla de inicio y estado de la sincronización <---
  const [profiles, setProfiles] = useState(() => safeGetLocal('srv_profiles', []));
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [syncStatus, setSyncStatus] = useState({ pending: 0, offline: false });
  // Ajustes generales que decide el administrador (p. ej. si los jefes ven las ubicaciones)
  const [settings, setSettings] = useState(() => safeGetLocal('srv_settings', {}));

  const engineRef = useRef(null);
  if (apiMode && !engineRef.current) {
    engineRef.current = new SyncEngine(
      { client: clients, visit: visits, vendor: vendors },
      { client: setClientsRaw, visit: setVisitsRaw, vendor: setVendorsRaw },
      setSyncStatus,
      () => { setToken(null); setUserRaw(null); alert("Tu sesión expiró. Vuelve a entrar."); }
    );
  }
  const engine = engineRef.current;
  if (engine) engine.onSettings = (st) => { setSettings(st); localStorage.setItem('srv_settings', JSON.stringify(st)); };
  const updateSettings = async (patch) => {
    const st = await api('PUT', '/settings', patch);
    setSettings(st); localStorage.setItem('srv_settings', JSON.stringify(st));
  };

  const { setClients, setVisits, setVendors } = useMemo(() => apiMode ? {
    setClients: (v) => engine.set('client', v),
    setVisits: (v) => engine.set('visit', v),
    setVendors: (v) => engine.set('vendor', v),
  } : { setClients: setClientsRaw, setVisits: setVisitsRaw, setVendors: setVendorsRaw }, [engine]);

  const setUser = (u) => {
    if (apiMode && !u) {
      if (engine.pending > 0 && !window.confirm(`Hay ${engine.pending} cambio(s) que todavía no llegan al servidor (falta señal). Si sales ahora se perderán. ¿Salir de todos modos?`)) return;
      engine.clearQueue();
      setToken(null);
    }
    setUserRaw(u);
  };

  useEffect(() => { localStorage.setItem(K + 'visits', JSON.stringify(visits || [])); }, [visits]);
  useEffect(() => { localStorage.setItem(K + 'clients', JSON.stringify(clients || [])); }, [clients]);
  useEffect(() => { localStorage.setItem('app_theme', JSON.stringify(darkMode)); }, [darkMode]);
  useEffect(() => { localStorage.setItem(K + 'vendors', JSON.stringify(vendors || [])); }, [vendors]);
  useEffect(() => { localStorage.setItem('app_text_scale', JSON.stringify(textScale)); }, [textScale]);
  
  useEffect(() => { 
    if (user) localStorage.setItem(K + 'user', JSON.stringify(user)); 
    else localStorage.removeItem(K + 'user'); 
  }, [user]);

  // ---> SERVIDOR: cargar perfiles (sin sesión) o los datos (con sesión), y refrescar seguido <---
  const refreshFromServer = async () => {
    try {
      const me = await engine.refresh();
      if (me) setUserRaw(sessionUser(me));
    } catch (e) { /* sin señal: seguimos con la copia local */ }
  };

  useEffect(() => {
    if (!apiMode) return;
    if (!user) {
      api('GET', '/auth/profiles').then((r) => {
        setProfiles(r.profiles); setSetupNeeded(r.setupNeeded);
        localStorage.setItem('srv_profiles', JSON.stringify(r.profiles));
      }).catch(() => { /* sin señal: usamos los perfiles guardados */ });
      return;
    }
    refreshFromServer();
    const onVisible = () => { if (document.visibilityState === 'visible') refreshFromServer(); };
    const onOnline = () => engine.run();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const timer = setInterval(refreshFromServer, 60000);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', onOnline); clearInterval(timer); };
  }, [user?.id]);

  const startSession = async (res) => {
    setToken(res.token);
    engine.clearQueue();
    await refreshFromServer();
    setUserRaw(sessionUser(res.user));
  };
  const handleApiLogin = async (userId, password) => startSession(await api('POST', '/auth/login', { userId, password }));
  const handleApiSetup = async (form) => startSession(await api('POST', '/auth/setup', form));
  const handleApiImport = async (payload) => {
    const stats = await api('POST', '/import', payload);
    await refreshFromServer();
    return stats;
  };

  // ---> NUEVO: MAGIA DE ESCALADO GLOBAL <---
  // Esto ajusta la medida 'rem' raíz, haciendo que todo Tailwind crezca o se encoja proporcionalmente
  useEffect(() => {
    document.documentElement.style.fontSize = `${textScale * 100}%`;
  }, [textScale]);

  const [activeTab, setActiveTab] = useState('home');
  const [navParams, setNavParams] = useState({});

  const theme = {
    bg: darkMode ? 'bg-[#050A15]' : 'bg-[#FAFAFA]',
    navBg: darkMode ? 'bg-[#0A0F1D] border-[#1F2937]' : 'bg-[#FFFFFF] border-gray-200',
    cardBg: darkMode ? 'bg-[#111827]' : 'bg-white',
    textPrimary: darkMode ? 'text-white' : 'text-[#111827]',
    textSecondary: darkMode ? 'text-gray-400' : 'text-gray-500',
    border: darkMode ? 'border-gray-800' : 'border-gray-100',
    inputBg: darkMode ? 'bg-[#1F2937] text-white' : 'bg-[#F9FAFB] text-[#111827]',
    primaryColor: '#367B8A'
  };

  const navigateTo = (tab, params = {}) => {
    setActiveTab(tab);
    setNavParams(params);
  };

  // ---> AVISOS: al tocar una notificación se abre ese evento (?visit=ID) <---
  const openVisitFromUrl = (url) => {
    try {
      const id = new URL(url, window.location.origin).searchParams.get('visit');
      if (!id) return false;
      const v = (visits || []).find((x) => String(x.id) === id);
      if (!v) return false;
      navigateTo('visit-detail', { restoreVisit: v });
      window.history.replaceState(window.history.state, '', '/');
      return true;
    } catch { return false; }
  };
  useEffect(() => {
    if (!user) return;
    if (window.location.search.includes('visit=')) openVisitFromUrl(window.location.href);
  }, [user?.id, visits.length]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e) => { if (e.data?.type === 'open-url') openVisitFromUrl(e.data.url); };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  });

  // ---> BOTÓN "ATRÁS" DE ANDROID: regresa a la pantalla anterior en vez de cerrar la app <---
  // Dejamos una entrada de historial "de guardia"; al usar atrás la reponemos y navegamos dentro de la app.
  const navRef = useRef({ activeTab, navParams });
  navRef.current = { activeTab, navParams };
  useEffect(() => {
    if (!user) return;
    window.history.pushState({ kliniken: true }, '');
    const onPop = () => {
      const { activeTab: tab, navParams: p } = navRef.current;
      if (tab === 'home') { window.history.back(); return; } // en la agenda, atrás sí sale de la app
      if (tab === 'client-detail' && p?.returnTo === 'visit-detail') navigateTo('visit-detail', { restoreVisit: p.visit });
      else if (tab === 'new-client' && p?.returnTo === 'new-visit') navigateTo('new-visit', { restoreDraft: p.draftVisit });
      else if (['client-detail', 'new-client'].includes(tab)) navigateTo('clients');
      else navigateTo('home');
      window.history.pushState({ kliniken: true }, '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [user?.id]);

  if (!user) return (
    apiMode
      ? <Login setUser={setUser} darkMode={darkMode} theme={theme} vendors={profiles} setVendors={() => {}} setClients={() => {}} setVisits={() => {}} apiMode setupNeeded={setupNeeded} onApiLogin={handleApiLogin} onApiSetup={handleApiSetup} />
      : <Login setUser={setUser} darkMode={darkMode} theme={theme} vendors={vendors} setVendors={setVendors} setClients={setClients} setVisits={setVisits} />
  );

  return (
    <div className={`min-h-[100dvh] flex justify-center ${theme.bg}`}>
      <div className={`flex flex-col md:flex-row w-full max-w-[1400px] h-[100dvh] overflow-hidden ${theme.textPrimary} md:border-x ${darkMode ? 'border-gray-800' : 'border-gray-200'}`}>
        
        <nav className={`fixed bottom-0 w-full z-50 flex justify-around py-3 border-t md:relative md:w-24 md:h-full md:flex-col md:justify-start md:pt-6 md:border-t-0 md:border-r ${theme.navBg}`}>
          <div className="hidden md:flex justify-center mb-10 w-full">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xl text-white shadow-md bg-[#367B8A]">K</div>
          </div>
          
          <div className="flex md:flex-col w-full justify-around md:gap-4 md:px-2">
            <button onClick={() => navigateTo('home')} className={`flex flex-col items-center justify-center gap-1 w-full rounded-xl transition-all ${['home', 'visit-detail', 'new-visit'].includes(activeTab) ? 'text-[#367B8A] md:bg-[#367B8A]/10' : 'text-gray-400'}`}>
              <IconHome color="currentColor" /><span className="text-[10px] font-bold">Agenda</span>
            </button>
            <button onClick={() => navigateTo('clients')} className={`flex flex-col items-center justify-center gap-1 w-full rounded-xl transition-all ${['clients', 'client-detail', 'new-client'].includes(activeTab) ? 'text-[#367B8A] md:bg-[#367B8A]/10' : 'text-gray-400'}`}>
              <IconUsers color="currentColor" /><span className="text-[10px] font-bold">Clientes</span>
            </button>
            <button onClick={() => navigateTo('metrics')} className={`flex flex-col items-center justify-center gap-1 w-full rounded-xl transition-all ${activeTab === 'metrics' ? 'text-[#367B8A] md:bg-[#367B8A]/10' : 'text-gray-400'}`}>
              <IconChart color="currentColor" /><span className="text-[10px] font-bold">Métricas</span>
            </button>
            <button onClick={() => navigateTo('settings')} className={`flex flex-col items-center justify-center gap-1 w-full rounded-xl transition-all ${activeTab === 'settings' ? 'text-[#367B8A] md:bg-[#367B8A]/10' : 'text-gray-400'}`}>
              <IconSettings color="currentColor" /><span className="text-[10px] font-bold">Ajustes</span>
            </button>
          </div>
        </nav>

        <main className="flex-1 flex overflow-hidden relative">
          <div className="absolute top-4 right-4 md:top-6 md:right-8 z-40 flex items-center gap-3">
             <div className="hidden md:flex">
               {activeTab === 'home' && (
                 <button onClick={() => navigateTo('new-visit')} className="flex items-center gap-2 px-5 py-2.5 rounded-full text-white font-bold shadow-lg hover:scale-105 transition-transform bg-[#367B8A]">
                   <div className="w-5 h-5 flex items-center justify-center"><IconPlus /></div> 
                   <span>Nueva Tarea</span>
                 </button>
               )}
               {['clients', 'client-detail'].includes(activeTab) && (
                 <button onClick={() => navigateTo('new-client')} className="flex items-center gap-2 px-5 py-2.5 rounded-full text-white font-bold shadow-lg hover:scale-105 transition-transform bg-[#367B8A]">
                   <div className="w-5 h-5 flex items-center justify-center"><IconPlus /></div> 
                   <span>Nuevo Cliente</span>
                 </button>
               )}
             </div>
             {apiMode && (syncStatus.pending > 0 || syncStatus.offline) && (
               <div title="Cambios guardados en el teléfono que esperan señal para llegar al servidor" className={`px-3 py-1.5 rounded-full text-[11px] font-bold shadow ${syncStatus.offline ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>
                 {syncStatus.offline ? `Sin señal · ${syncStatus.pending} por enviar` : `Enviando ${syncStatus.pending}…`}
               </div>
             )}
             <div onClick={() => navigateTo('settings')} className={`w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center font-bold text-lg md:text-xl text-white shadow-xl cursor-pointer transition-transform hover:scale-105 bg-[#367B8A] border-2 border-white dark:border-gray-800`} title={`${user?.name} - Ajustes`}>
               {user?.initials || getInitials(user?.name)}
             </div>
          </div>

          <div className="md:hidden absolute bottom-24 right-6 z-40">
             {activeTab === 'home' && (
                 <button onClick={() => navigateTo('new-visit')} className="w-14 h-14 rounded-full text-white shadow-2xl flex items-center justify-center bg-[#367B8A] active:scale-95 transition-transform">
                   <div className="w-6 h-6"><IconPlus /></div>
                 </button>
             )}
             {['clients', 'client-detail'].includes(activeTab) && (
                 <button onClick={() => navigateTo('new-client')} className="w-14 h-14 rounded-full text-white shadow-2xl flex items-center justify-center bg-[#367B8A] active:scale-95 transition-transform">
                   <div className="w-6 h-6"><IconPlus /></div>
                 </button>
             )}
          </div>

          {['home', 'visit-detail', 'new-visit'].includes(activeTab) && <Agenda user={user} visits={visits || []} setVisits={setVisits} clients={clients || []} setClients={setClients} vendors={vendors || []} theme={theme} darkMode={darkMode} activeTab={activeTab} navigateTo={navigateTo} navParams={navParams} settings={settings} />}
          {['clients', 'client-detail', 'new-client'].includes(activeTab) && <Clients user={user} clients={clients || []} setClients={setClients} vendors={vendors || []} theme={theme} darkMode={darkMode} activeTab={activeTab} navigateTo={navigateTo} navParams={navParams} />}
          {activeTab === 'metrics' && <Metrics visits={visits || []} clients={clients || []} user={user} theme={theme} darkMode={darkMode} vendors={vendors || []} settings={settings} />}
          
          {/* PASAMOS textScale y setTextScale A LOS AJUSTES */}
          {activeTab === 'settings' && <Settings user={user} setUser={setUser} darkMode={darkMode} setDarkMode={setDarkMode} textScale={textScale} setTextScale={setTextScale} clients={clients || []} setClients={setClients} visits={visits || []} setVisits={setVisits} vendors={vendors || []} setVendors={setVendors} theme={theme} onApiImport={apiMode ? handleApiImport : null} settings={settings} onUpdateSettings={apiMode ? updateSettings : null} />}
        </main>
      </div>
      <style dangerouslySetInnerHTML={{__html: `.animate-fade-in { animation: fadeIn 0.4s ease-out; } @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } } .animate-slide-enter { animation: slideEnter 0.4s ease-out; } @keyframes slideEnter { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } } .scrollbar-hide::-webkit-scrollbar { display: none; }`}} />
    </div>
  );
}