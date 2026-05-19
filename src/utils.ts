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
export const buildMapQuery = (client) => {
  if (!client) return '';
  if (client.lat && client.lng) return client.lat + "," + client.lng;
  const parts = [(client.addressStreetName || '') + " " + (client.addressExtNum || ''), client.addressNeighborhood, client.addressZipCode, client.addressCity];
  return encodeURIComponent(parts.filter(Boolean).join(', '));
};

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