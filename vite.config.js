import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// A host setting such as "example.com" (no https://) can never work as an API address
// and would override .env.production, so it is ignored. Empty means "same address as the website".
const fromHost = process.env.VITE_API_URL;
if (fromHost && !/^https?:\/\//.test(fromHost)) {
  console.warn(`Ignoring VITE_API_URL "${fromHost}": it must start with https://. Using .env.production instead.`);
  delete process.env.VITE_API_URL;
}

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), '').BACKEND_URL || 'http://localhost:5000';
  return { plugins: [react()], server: { port: 5173, proxy: { '/api': target, '/media': target } } };
});
