// Conexión con la API del servidor (https://api.kliniken.com.mx).
// Si VITE_API_URL no está definida, la app sigue funcionando como antes: todo local en el teléfono.

export const API_URL: string = (import.meta as any).env?.VITE_API_URL?.replace(/\/+$/, '') || '';
export const apiMode = API_URL !== '';

const TOKEN_KEY = 'app_token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (t: string | null) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* sin almacenamiento */ }
};

export class ApiError extends Error {
  status: number;      // 0 = sin conexión
  constructor(message: string, status: number) { super(message); this.status = status; }
  get offline() { return this.status === 0 || this.status >= 500; }
}

export async function api(method: string, path: string, body?: any) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('Sin conexión con el servidor', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error || `Error ${res.status}`, res.status);
  return data;
}

// La app guarda las contraseñas como btoa(encodeURIComponent(pass)); la API necesita el texto original
export function plainPassword(saved: any) {
  if (!saved) return '';
  try { return decodeURIComponent(atob(String(saved))); } catch { return String(saved); }
}

export const sessionUser = (v: any) => v && ({ name: v.fullName, role: v.role, id: v.id, initials: v.initials });
