import { useEffect, useState } from 'react';
import { API_URL } from './config.js';

export const url = (path) => API_URL + path;

export async function api(path, { method = 'GET', body } = {}) {
  const form = body instanceof FormData;
  let res;
  try {
    res = await fetch(url(`/api${path}`), {
      method,
      credentials: API_URL ? 'include' : 'same-origin',
      headers: body && !form ? { 'Content-Type': 'application/json' } : undefined,
      body: body && (form ? body : JSON.stringify(body)),
    });
  } catch {
    throw new Error('Could not reach the studio server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const err = new Error(data?.error || 'The studio server is not responding. Please try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export function useApi(path) {
  const [state, setState] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    api(path).then((data) => live && setState({ data }), (error) => live && setState({ error }));
    return () => { live = false; };
  }, [path, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
export const day = (d) => new Date(d.length === 10 ? `${d}T00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export function whatsapp(number, message) {
  const digits = number.replace(/\D/g, '');
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(message)}`;
}
