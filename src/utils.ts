export const TASK_TEMPLATES = {
  visita: { label: 'Próxima Visita', fields: [{id: 'fecha', label: 'Fecha', type: 'date'}, {id: 'motivo', label: 'Motivo', type: 'text'}] },
  cotizacion: { label: 'Generar Cotización', fields: [{id: 'fecha', label: 'Fecha Límite', type: 'date'}, {id: 'producto', label: 'Producto / Servicio', type: 'text'}, {id: 'cantidad', label: 'Cantidad', type: 'number'}, {id: 'notas', label: 'Notas', type: 'textarea'}] },
  llamada: { label: 'Llamada de Seguimiento', fields: [{id: 'fecha', label: 'Fecha programada', type: 'date'}, {id: 'hora', label: 'Hora sugerida', type: 'time'}, {id: 'asunto', label: 'Asunto de la llamada', type: 'text'}] }
};

export const sanitizeInput = (text) => text ? text.split('<').join('').split('>').join('') : '';
export const getWaUrl = (phone) => phone ? "https://wa.me/" + phone.split('').filter(c => c >= '0' && c <= '9').join('') : '#';
export const getRelativeDateStr = (offsetDays) => {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, '0') + "-" + String(d.getDate()).padStart(2, '0');
};
// Texto para buscar al cliente en Google Maps.
// 1) Si el cliente tiene coordenadas guardadas, se usan (es lo más exacto).
// 2) Si no, la dirección completa: calle y número, colonia, CP, ciudad y "México"
//    (sin el país, "Zaragoza" puede terminar en Zaragoza, España).
export const buildMapQuery = (client) => {
  if (!client) return '';
  const lat = Number(client.lat), lng = Number(client.lng);
  if (client.lat != null && client.lng != null && client.lat !== '' && client.lng !== ''
      && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `${lat},${lng}`;
  }
  const street = [client.addressStreetName, client.addressExtNum].map((x) => (x || '').toString().trim()).filter(Boolean).join(' ');
  const parts = [street, client.addressNeighborhood, client.addressZipCode, client.addressCity]
    .map((x) => (x || '').toString().trim()).filter(Boolean);
  if (!parts.length) return '';
  return [...parts, 'México'].join(', ');
};

// Enlace para abrir al cliente en Google Maps (en el celular abre la app de Maps).
export const clientMapsUrl = (client) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(buildMapQuery(client))}`;

// Mapa incrustado para la ficha del cliente.
export const clientMapsEmbedUrl = (client) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(buildMapQuery(client))}&output=embed`;

// HERRAMIENTA DE INICIALES (A prueba de errores)
// Reemplaza tu función getInitials en utils.ts por esta:
export const getInitials = (fullName, manualInitials) => {
  // Si el usuario ya definió sus siglas manualmente, las usamos
  if (manualInitials && manualInitials.trim() !== "") {
    return manualInitials.trim().toUpperCase().substring(0, 2);
  }

  if (!fullName) return "??";
  
  const words = fullName.trim().split(/\s+/);
  
  if (words.length === 1) {
    return words[0].substring(0, 2).toUpperCase();
  }
  
  // Lógica para México: Primera letra del nombre + Primera letra de la SEGUNDA palabra
  // Ejemplo: "Alan Adair Fernández Pérez" -> A y A (Adair) o A y F (Fernández)
  // Tomaremos la primera y la segunda palabra por defecto
  const first = words[0].charAt(0);
  const second = words[1].charAt(0);
  
  return (first + second).toUpperCase();
};
// ---------- UBICACIÓN ----------
// Intenta primero con GPS preciso (puede tardar más de 7 s dentro de un edificio) y, si no llega,
// acepta la ubicación aproximada del teléfono (wifi / antenas) que suele estar lista al instante.
// Devuelve { lat, lng, accuracy } o { error: 'motivo en español' }.
const geoErrorText = (err) => {
  if (!window.isSecureContext) return 'la página no está en https';
  if (!err) return 'este navegador no da ubicación';
  if (err.code === 1) return 'permiso de ubicación negado para este sitio';
  if (err.code === 2) return 'el teléfono no pudo obtener la ubicación (¿GPS apagado?)';
  if (err.code === 3) return 'la ubicación tardó demasiado';
  return err.message || 'error desconocido';
};

const askPosition = (options) => new Promise((resolve, reject) => {
  navigator.geolocation.getCurrentPosition(resolve, reject, options);
});

export const getCurrentLocation = async () => {
  if (!navigator.geolocation || !window.isSecureContext) return { error: geoErrorText(null) };
  let lastError = null;
  const attempts = [
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },   // GPS preciso
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }, // aproximada / última conocida
  ];
  for (const options of attempts) {
    try {
      const pos = await askPosition(options);
      return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0) };
    } catch (err) {
      lastError = err;
      if (err && err.code === 1) break; // sin permiso: no tiene caso reintentar
    }
  }
  return { error: geoErrorText(lastError) };
};

// Empieza a escuchar el GPS en cuanto se abre una visita, para que al cerrarla ya haya posición.
// Devuelve una función para detenerlo. onFix recibe { lat, lng, accuracy, at } o { error }.
export const watchLocation = (onFix) => {
  if (!navigator.geolocation || !window.isSecureContext) { onFix({ error: geoErrorText(null) }); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    (pos) => onFix({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0), at: Date.now() }),
    (err) => onFix({ error: geoErrorText(err) }),
    { enableHighAccuracy: true, maximumAge: 30000, timeout: 60000 }
  );
  return () => navigator.geolocation.clearWatch(id);
};

export const mapsLink = (lat, lng) => `https://maps.google.com/?q=${lat},${lng}`;
