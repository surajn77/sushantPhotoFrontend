import Loading from '../components/Loading.jsx';
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { rupees, day, url, useApi, whatsapp } from '../api.js';
import Brand from '../components/Brand.jsx';
import Compare from '../components/Compare.jsx';
import CopyLink from '../components/CopyLink.jsx';
import EnquiryForm from '../components/EnquiryForm.jsx';
import Hero from '../components/Hero.jsx';

const FEATURES = [
  ['One private link', 'All your photos in one place, on any phone. No app, no login.'],
  ['See before you pay', 'The first photos are open to view with a watermark. The rest open after payment.'],
  ['Pay by UPI', 'Scan or tap on the gallery page. The amount is already filled in.'],
  ['Protected until paid', 'Your name is on every preview, and on a computer the photos hide when a screen capture starts.'],
  ['Full-size originals', 'Once payment is confirmed, download one photo or the whole set.'],
];

/** Runs a change as an animation where the browser can do that. */
function animate(change) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) change();
  else document.startViewTransition(() => flushSync(change));
}

function AdLink({ to, children }) {
  return /^(\/|#)/.test(to) ? <Link to={to}>{children}</Link> : <a href={to}>{children}</a>;
}

function Instagrams({ settings, className }) {
  const links = [[settings.instagram, 'Instagram'], [settings.instagram_baby, 'Baby photography on Instagram']].filter(([to]) => to);
  return <span className="instagrams">{links.map(([to, label]) => <a key={to} className={className} href={to} target="_blank" rel="noreferrer">{label}</a>)}</span>;
}

function ProofDemo({ demos }) {
  const locked = demos.find((d) => !d.download_enabled);
  const open = demos.find((d) => d.download_enabled);
  if (!locked || !open) return null;
  const src = (d) => url(`/api/gallery/${d.token}/photos/${d.photo_id}`);
  return (
    <div>
      <Compare before={src(locked)} after={src(open)} />
      <div className="proof-links"><Link to={`/g/${locked.token}`}>Open a locked gallery</Link><Link to={`/g/${open.token}`}>Open a paid gallery</Link></div>
    </div>
  );
}

export default function Home() {
  const { data, error, reload } = useApi('/site');
  const [params] = useSearchParams();
  const { hash, key } = useLocation();
  const [category, setCategory] = useState('All');
  const [selected, setSelected] = useState('');

  useEffect(() => {
    if (!data) return;
    document.title = `${data.settings.studio_name}, ${data.settings.city}`;
    const linked = data.packages.find((p) => p.slug === params.get('package'));
    if (linked) setSelected(linked.name);
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [data, hash, key]);

  const categories = useMemo(() => ['All', ...new Set(data?.shoots.map((s) => s.category))], [data]);
  if (error) return <div className="notice"><p role="alert">{error.message}</p><button className="button" onClick={reload}>Try again</button></div>;
  if (!data) return <Loading page />;

  const { settings, ads, packages, shoots, demos } = data;
  const shown = shoots.filter((s) => category === 'All' || s.category === category);
  const wide = shoots.filter((s) => s.cover.width > s.cover.height);
  const enquiryPhoto = (wide[1] || wide[0])?.cover;

  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><Brand name={settings.studio_name} logo={settings.logo} plate={settings.logo_plate} /></Link>
        <nav aria-label="Main"><a href="#shoots">Shoots</a><a href="#features">Your gallery</a><a href="#packages">Packages</a></nav>
        <a href="#enquiry" className="button small">Enquire</a>
      </header>
      <main>
        <Hero shoots={shoots} city={settings.city} />

        {ads.length > 0 && (
          <section className="ads" aria-label="Offers">
            {ads.map((ad) => (
              <article key={ad.id}>
                <h2>{ad.title}</h2>
                {ad.body && <p>{ad.body}</p>}
                {ad.ends_on && <p>Ends {day(ad.ends_on)}</p>}
                {ad.link && <AdLink to={ad.link}>{ad.button_text || 'See the offer'}</AdLink>}
              </article>
            ))}
          </section>
        )}

        {shoots.length > 0 && (
          <section id="shoots" className="section">
            <div className="section-head">
              <h2>Shoots</h2>
              <div className="filters" role="group" aria-label="Filter shoots">
                {categories.map((c) => <button key={c} type="button" aria-pressed={c === category} onClick={() => animate(() => setCategory(c))}>{c}</button>)}
              </div>
            </div>
            <div className="rows shoots">
              {shown.map((s) => (
                <Link key={s.id} to={`/shoots/${s.slug}`} className="rows-item" style={{ '--r': s.cover.width / s.cover.height, viewTransitionName: `shoot-${s.id}` }}>
                  <span className="frame"><img src={url(s.cover.url)} alt="" width={s.cover.width} height={s.cover.height} loading="lazy" /></span>
                  <span className="shoot-name"><strong>{s.title}</strong><span>{[s.category, s.location, `${s.photo_count} ${s.photo_count === 1 ? 'photo' : 'photos'}`].filter(Boolean).join(', ')}</span></span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {settings.about && (
          <section id="about" className="section about">
            <h2>About the studio</h2>
            <div>
              {settings.about.split('\n').filter((x) => x.trim()).map((x) => <p key={x}>{x}</p>)}
              <Instagrams settings={settings} className="button quiet" />
            </div>
          </section>
        )}

        <section id="features" className="features">
          <div className="section">
            <h2>See every photo first. Download after payment.</h2>
            <div className="features-body">
              <ProofDemo demos={demos} />
              <dl>{FEATURES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
            </div>
          </div>
        </section>

        {packages.length > 0 && (
          <section id="packages" className="section">
            <h2>Packages</h2>
            <div className="packages">
              {packages.map((p) => (
                <article key={p.id} className={p.featured ? 'featured' : ''}>
                  <h3>{p.name}</h3>
                  <p className="price">{rupees(p.price)} <span>{p.unit}</span></p>
                  <p>{p.summary}</p>
                  <ul>{p.includes.map((x) => <li key={x}>{x}</li>)}</ul>
                  <div className="package-actions">
                    <Link className="button" to={`/?package=${p.slug}#enquiry`} aria-label={`Enquire about ${p.name}`} onClick={() => setSelected(p.name)}>Enquire</Link>
                    <CopyLink path={`/?package=${p.slug}#enquiry`} label="Copy package link" />
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <section id="enquiry" className="enquiry">
          {enquiryPhoto && <img className="enquiry-photo" src={url(enquiryPhoto.url)} alt="" loading="lazy" />}
          <div className="section">
            <div>
              <h2>Tell us the date</h2>
              <p>Share what you know so far. We will check the calendar and call you back.</p>
              <ul className="contacts">
                {settings.phone && <li><a href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}>Call {settings.phone}</a></li>}
                {settings.whatsapp && <li><a href={whatsapp(settings.whatsapp, 'Hello, I would like to know about a shoot.')} target="_blank" rel="noreferrer">Message on WhatsApp</a></li>}
                {settings.email && <li><a href={`mailto:${settings.email}`}>{settings.email}</a></li>}
                {(settings.instagram || settings.instagram_baby) && <li><Instagrams settings={settings} /></li>}
              </ul>
            </div>
            <EnquiryForm packages={packages} selected={selected} onSelect={setSelected} settings={settings} />
          </div>
        </section>
      </main>
      <footer className="foot">
        <p className="foot-name">{settings.studio_name}</p>
        <div><a href="#shoots">Shoots</a><a href="#packages">Packages</a><a href="#enquiry">Enquire</a><Link to="/admin">Studio login</Link></div>
      </footer>
      <div className="mobile-bar">
        {settings.whatsapp && <a className="button dark" href={whatsapp(settings.whatsapp, 'Hello, I would like to know about a shoot.')} target="_blank" rel="noreferrer">WhatsApp</a>}
        <a className="button" href="#enquiry">Check your date</a>
      </div>
    </>
  );
}
