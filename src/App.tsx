import React, { useState, useEffect } from 'react';
import { IconHome, IconUsers, IconSettings, IconChart, IconPlus } from './Icons';
import { getInitials } from './utils';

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
    localStorage.removeItem(key);
    return fallback;
  }
};

const loadVendors = () => {
  const saved = safeGetLocal('app_vendors', []);
  if (saved.length === 0) return []; 
  return saved.map(v => ({ 
    ...v, 
    password: v.password || '123', 
    isActive: v.isActive !== false 
  }));
};

export default function App() {
  const [user, setUser] = useState(() => safeGetLocal('app_user', null));
  const [clients, setClients] = useState(() => safeGetLocal('app_clients', []));
  const [visits, setVisits] = useState(() => safeGetLocal('app_visits', []));
  const [darkMode, setDarkMode] = useState(() => safeGetLocal('app_theme', false));
  const [vendors, setVendors] = useState(loadVendors);
  
  // ---> NUEVO: ESTADO PARA EL ESCALADO DE TEXTO <---
  const [textScale, setTextScale] = useState(() => safeGetLocal('app_text_scale', 1));

  useEffect(() => { localStorage.setItem('app_visits', JSON.stringify(visits || [])); }, [visits]);
  useEffect(() => { localStorage.setItem('app_clients', JSON.stringify(clients || [])); }, [clients]);
  useEffect(() => { localStorage.setItem('app_theme', JSON.stringify(darkMode)); }, [darkMode]);
  useEffect(() => { localStorage.setItem('app_vendors', JSON.stringify(vendors || [])); }, [vendors]);
  useEffect(() => { localStorage.setItem('app_text_scale', JSON.stringify(textScale)); }, [textScale]);
  
  useEffect(() => { 
    if (user) localStorage.setItem('app_user', JSON.stringify(user)); 
    else localStorage.removeItem('app_user'); 
  }, [user]);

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

  if (!user) return (
    <Login setUser={setUser} darkMode={darkMode} theme={theme} vendors={vendors} setVendors={setVendors} setClients={setClients} setVisits={setVisits} />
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
               {['home', 'visit-detail'].includes(activeTab) && (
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
             <div onClick={() => navigateTo('settings')} className={`w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center font-bold text-lg md:text-xl text-white shadow-xl cursor-pointer transition-transform hover:scale-105 bg-[#367B8A] border-2 border-white dark:border-gray-800`} title={`${user?.name} - Ajustes`}>
               {user?.initials || getInitials(user?.name)}
             </div>
          </div>

          <div className="md:hidden absolute bottom-24 right-6 z-40">
             {['home', 'visit-detail'].includes(activeTab) && (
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

          {['home', 'visit-detail', 'new-visit'].includes(activeTab) && <Agenda user={user} visits={visits || []} setVisits={setVisits} clients={clients || []} setClients={setClients} vendors={vendors || []} theme={theme} darkMode={darkMode} activeTab={activeTab} navigateTo={navigateTo} navParams={navParams} />}
          {['clients', 'client-detail', 'new-client'].includes(activeTab) && <Clients user={user} clients={clients || []} setClients={setClients} vendors={vendors || []} theme={theme} darkMode={darkMode} activeTab={activeTab} navigateTo={navigateTo} navParams={navParams} />}
          {activeTab === 'metrics' && <Metrics visits={visits || []} clients={clients || []} user={user} theme={theme} darkMode={darkMode} vendors={vendors || []} />}
          
          {/* PASAMOS textScale y setTextScale A LOS AJUSTES */}
          {activeTab === 'settings' && <Settings user={user} setUser={setUser} darkMode={darkMode} setDarkMode={setDarkMode} textScale={textScale} setTextScale={setTextScale} clients={clients || []} setClients={setClients} visits={visits || []} setVisits={setVisits} vendors={vendors || []} setVendors={setVendors} theme={theme} />}
        </main>
      </div>
      <style dangerouslySetInnerHTML={{__html: `.animate-fade-in { animation: fadeIn 0.4s ease-out; } @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } } .animate-slide-enter { animation: slideEnter 0.4s ease-out; } @keyframes slideEnter { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } } .scrollbar-hide::-webkit-scrollbar { display: none; }`}} />
    </div>
  );
}