import React, { useState } from 'react';
import { IconUsers } from '../Icons';
import { getRelativeDateStr } from '../utils';
import Reports from './Reports';

export default function Metrics({
  visits,
  clients,
  user,
  theme,
  darkMode,
  vendors,
  settings = {},
}) {
  const [metricVendor, setMetricVendor] = useState(
    user.role === 'Administrador' ? 'all' : user.name
  );
  const [metricDateRange, setMetricDateRange] = useState('today');
  const [metricCustomStart, setMetricCustomStart] = useState('');
  const [metricCustomEnd, setMetricCustomEnd] = useState('');

  const todayStr = getRelativeDateStr(0);

  const getFilteredMetrics = () => {
    // Protección contra arrays nulos
    const safeVisits = Array.isArray(visits) ? visits : [];
    let filtered = safeVisits;

    if (metricVendor !== 'all')
      filtered = filtered.filter((v) => v.vendor === metricVendor);

    if (metricDateRange === 'today')
      filtered = filtered.filter((v) => v.date === todayStr);
    else if (metricDateRange === 'week')
      filtered = filtered.filter(
        (v) => v.date >= getRelativeDateStr(-7) && v.date <= todayStr
      );
    else if (metricDateRange === 'month')
      filtered = filtered.filter(
        (v) => v.date >= getRelativeDateStr(-30) && v.date <= todayStr
      );
    else if (metricDateRange === 'quarter')
      filtered = filtered.filter(
        (v) => v.date >= getRelativeDateStr(-90) && v.date <= todayStr
      );
    else if (
      metricDateRange === 'custom' &&
      metricCustomStart &&
      metricCustomEnd
    )
      filtered = filtered.filter(
        (v) => v.date >= metricCustomStart && v.date <= metricCustomEnd
      );

    const completed = filtered.filter((v) => v.status === 'completed').length;
    const missed = filtered.filter((v) => v.status === 'missed').length;
    const scheduled = filtered.filter((v) => v.status === 'scheduled').length;
    const total = filtered.length;
    const visitCount = filtered.filter((v) => v.type === 'visit').length;
    const callCount = filtered.filter((v) => v.type === 'call').length;
    const successRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      completed,
      missed,
      scheduled,
      total,
      visitCount,
      callCount,
      successRate,
    };
  };

  const currentMetrics = getFilteredMetrics();

  const safeClients = Array.isArray(clients) ? clients : [];
  const visibleClients =
    user.role === 'Administrador'
      ? safeClients
      : safeClients.filter((c) => c.vendor === user.name);

  // Protección para renderizar los vendedores correctamente
  const safeVendors = Array.isArray(vendors) ? vendors : [];

  return (
    <div
      className={`flex-1 w-full h-full overflow-y-auto text-left relative ${
        darkMode ? 'bg-[#02050A]' : 'bg-gray-50'
      }`}
    >
      <div
        className={`p-6 md:p-8 border-b sticky top-0 z-20 shadow-sm pr-20 md:pr-64 ${
          theme.border
        } ${darkMode ? 'bg-[#0A0F1D]' : 'bg-white'}`}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1
              className={`text-3xl font-bold tracking-tight truncate ${theme.textPrimary}`}
            >
              {user.role === 'Administrador'
                ? 'Dashboard Comercial'
                : 'Mi Rendimiento'}
            </h1>
            <p className={`text-sm mt-2 ${theme.textSecondary}`}>
              {user.role === 'Administrador'
                ? 'Métricas globales en tiempo real.'
                : 'Tus resultados personales.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            {user.role === 'Administrador' ? (
              <div className="relative">
                <label
                  className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${theme.textSecondary}`}
                >
                  Vendedor
                </label>
                <select
                  value={metricVendor}
                  onChange={(e) => setMetricVendor(e.target.value)}
                  className={`w-full sm:w-48 p-3 rounded-lg border-none outline-none text-sm font-medium shadow-sm appearance-none ${theme.inputBg}`}
                >
                  <option value="all">Todos los vendedores</option>
                  {/* AQUÍ ESTABA EL ERROR: Ahora leemos v.fullName en lugar de v directo */}
                  {safeVendors
                    .filter((v) => v.isActive !== false)
                    .map((v) => (
                      <option key={v.id || v.fullName} value={v.fullName}>
                        {v.fullName}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div className="relative">
                <label
                  className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${theme.textSecondary}`}
                >
                  Modo Vendedor
                </label>
                <div
                  className={`w-full sm:w-48 p-3 rounded-lg border-none outline-none text-sm font-bold shadow-sm opacity-80 cursor-not-allowed ${theme.inputBg}`}
                >
                  {user.name.split(' ')[0]} (Tus datos)
                </div>
              </div>
            )}

            <div className="relative">
              <label
                className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${theme.textSecondary}`}
              >
                Fecha
              </label>
              <select
                value={metricDateRange}
                onChange={(e) => setMetricDateRange(e.target.value)}
                className={`w-full sm:w-48 p-3 rounded-lg border-none outline-none text-sm font-medium shadow-sm appearance-none ${theme.inputBg}`}
              >
                <option value="today">Solo Hoy</option>
                <option value="week">Últimos 7 días</option>
                <option value="month">Último mes</option>
                <option value="quarter">Último trimestre</option>
                <option value="custom">Personalizado...</option>
              </select>
            </div>
          </div>
        </div>

        {metricDateRange === 'custom' && (
          <div className="flex items-center gap-3 mt-4 pt-4 border-t animate-fade-in">
            <div>
              <label
                className={`block text-[10px] font-bold uppercase mb-1 ${theme.textSecondary}`}
              >
                Desde
              </label>
              <input
                type="date"
                value={metricCustomStart}
                onChange={(e) => setMetricCustomStart(e.target.value)}
                className={`p-2 rounded-lg text-sm border-none outline-none ${theme.inputBg}`}
              />
            </div>
            <div>
              <label
                className={`block text-[10px] font-bold uppercase mb-1 ${theme.textSecondary}`}
              >
                Hasta
              </label>
              <input
                type="date"
                value={metricCustomEnd}
                onChange={(e) => setMetricCustomEnd(e.target.value)}
                className={`p-2 rounded-lg text-sm border-none outline-none ${theme.inputBg}`}
              />
            </div>
          </div>
        )}
      </div>

      <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 pb-32 animate-slide-enter">
        <Reports user={user} visits={visits} clients={clients} vendors={vendors} settings={settings} theme={theme} darkMode={darkMode} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
          <div
            className={`p-5 md:p-6 rounded-2xl border shadow-sm flex flex-col justify-center items-center text-center hover:scale-105 transition-transform ${theme.cardBg} ${theme.border}`}
          >
            <p
              className={`text-xs font-bold uppercase tracking-wider mb-2 ${theme.textSecondary}`}
            >
              Éxito
            </p>
            <h2
              className={`text-4xl font-black ${
                currentMetrics.successRate >= 50
                  ? 'text-green-500'
                  : 'text-orange-500'
              }`}
            >
              {currentMetrics.successRate}%
            </h2>
          </div>
          <div
            className={`p-5 md:p-6 rounded-2xl border shadow-sm flex flex-col justify-center items-center text-center hover:scale-105 transition-transform ${theme.cardBg} ${theme.border}`}
          >
            <p
              className={`text-xs font-bold uppercase tracking-wider mb-2 ${theme.textSecondary}`}
            >
              Asignadas
            </p>
            <h2 className={`text-4xl font-black text-[${theme.primaryColor}]`}>
              {currentMetrics.total}
            </h2>
          </div>
          <div
            className={`p-5 md:p-6 rounded-2xl border shadow-sm flex flex-col justify-center items-center text-center hover:scale-105 transition-transform ${theme.cardBg} ${theme.border}`}
          >
            <p
              className={`text-xs font-bold uppercase tracking-wider mb-2 ${theme.textSecondary}`}
            >
              Completadas
            </p>
            <h2 className="text-4xl font-black text-green-500">
              {currentMetrics.completed}
            </h2>
          </div>
          <div
            className={`p-5 md:p-6 rounded-2xl border shadow-sm flex flex-col justify-center items-center text-center hover:scale-105 transition-transform ${theme.cardBg} ${theme.border}`}
          >
            <p
              className={`text-xs font-bold uppercase tracking-wider mb-2 ${theme.textSecondary}`}
            >
              Perdidas
            </p>
            <h2 className="text-4xl font-black text-red-500">
              {currentMetrics.missed}
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
          <div
            className={`p-6 md:p-8 rounded-3xl border shadow-sm ${theme.cardBg} ${theme.border}`}
          >
            <h3 className={`text-lg font-bold mb-6 ${theme.textPrimary}`}>
              Avance del Periodo
            </h3>
            <div
              className={`w-full h-4 rounded-full overflow-hidden flex ${
                darkMode ? 'bg-gray-800' : 'bg-gray-200'
              }`}
            >
              {currentMetrics.total > 0 && (
                <>
                  <div
                    style={{
                      width: `${
                        (currentMetrics.completed / currentMetrics.total) * 100
                      }%`,
                    }}
                    className="h-full bg-green-500 transition-all duration-1000"
                  ></div>
                  <div
                    style={{
                      width: `${
                        (currentMetrics.missed / currentMetrics.total) * 100
                      }%`,
                    }}
                    className="h-full bg-red-500 transition-all duration-1000"
                  ></div>
                </>
              )}
            </div>
            <div className="flex justify-between mt-4 text-sm font-bold">
              <span className="text-green-500">
                {currentMetrics.completed} Éxitos
              </span>
              <span className={theme.textSecondary}>
                {currentMetrics.scheduled} Pend.
              </span>
              <span className="text-red-500">
                {currentMetrics.missed} Fallos
              </span>
            </div>
          </div>

          <div
            className={`p-6 md:p-8 rounded-3xl border shadow-sm ${theme.cardBg} ${theme.border}`}
          >
            <h3 className={`text-lg font-bold mb-6 ${theme.textPrimary}`}>
              Desglose por Tipo
            </h3>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between mb-1 text-sm font-bold">
                  <span className={`text-[${theme.primaryColor}]`}>
                    📍 Visitas Físicas
                  </span>
                  <span className={theme.textPrimary}>
                    {currentMetrics.visitCount}
                  </span>
                </div>
                <div
                  className={`w-full h-2 rounded-full overflow-hidden ${
                    darkMode ? 'bg-gray-800' : 'bg-gray-200'
                  }`}
                >
                  <div
                    style={{
                      width:
                        currentMetrics.total > 0
                          ? `${
                              (currentMetrics.visitCount /
                                currentMetrics.total) *
                              100
                            }%`
                          : '0%',
                    }}
                    className={`h-full transition-all duration-1000 bg-[${theme.primaryColor}]`}
                  ></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-1 text-sm font-bold">
                  <span className="text-orange-500">📞 Llamadas</span>
                  <span className={theme.textPrimary}>
                    {currentMetrics.callCount}
                  </span>
                </div>
                <div
                  className={`w-full h-2 rounded-full overflow-hidden ${
                    darkMode ? 'bg-gray-800' : 'bg-gray-200'
                  }`}
                >
                  <div
                    style={{
                      width:
                        currentMetrics.total > 0
                          ? `${
                              (currentMetrics.callCount /
                                currentMetrics.total) *
                              100
                            }%`
                          : '0%',
                    }}
                    className="h-full bg-orange-500 transition-all duration-1000"
                  ></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div
          className={`p-6 md:p-8 rounded-3xl border shadow-sm flex flex-col md:flex-row items-center justify-between gap-6 ${theme.cardBg} ${theme.border}`}
        >
          <div>
            <h3 className={`text-lg font-bold ${theme.textPrimary}`}>
              {user.role === 'Administrador'
                ? 'Tamaño de Cartera Global'
                : 'Mi Cartera de Clientes'}
            </h3>
            <p className={`text-sm mt-1 ${theme.textSecondary}`}>
              {user.role === 'Administrador'
                ? 'Total de clientes registrados en el directorio del sistema.'
                : 'Total de clientes asignados a tu cuenta.'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center ${
                darkMode
                  ? 'bg-blue-900/30 text-blue-400'
                  : 'bg-blue-100 text-blue-600'
              }`}
            >
              <IconUsers color="currentColor" />
            </div>
            <span className={`text-5xl font-black ${theme.textPrimary}`}>
              {visibleClients.length}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
