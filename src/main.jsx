import React, { Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource-variable/anek-latin/standard.css';
import './styles.css';
import './motion.css';
import Loading from './components/Loading.jsx';
import { useShield } from './components/useShield.js';
import Home from './pages/Home.jsx';
import Shoot from './pages/Shoot.jsx';
import Gallery from './pages/Gallery.jsx';

const Admin = lazy(() => import('./pages/Admin.jsx'));

/** Remember which ad or site brought the visitor, so the enquiry can say so. */
function rememberSource() {
  const q = new URLSearchParams(window.location.search);
  const tagged = [q.get('utm_source'), q.get('utm_campaign')].filter(Boolean).join(' / ');
  let referrer = '';
  try {
    const host = new URL(document.referrer).hostname;
    if (host !== window.location.hostname) referrer = host;
  } catch { /* no referrer */ }
  const source = tagged || (sessionStorage.getItem('source') ? '' : referrer);
  if (source) sessionStorage.setItem('source', source);
}
rememberSource();

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Shield() {
  useShield();
  return null;
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Shield />
    <ScrollToTop />
    <Suspense fallback={<Loading page />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/shoots/:slug" element={<Shoot />} />
        <Route path="/g/:token" element={<Gallery />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<div className="notice"><h1>Page not found</h1><Link to="/">Go to the home page</Link></div>} />
      </Routes>
    </Suspense>
  </BrowserRouter>,
);
