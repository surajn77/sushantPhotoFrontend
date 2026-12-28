import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { url } from '../api.js';
import Words from './Words.jsx';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Hero({ shoots, city }) {
  const slides = [...shoots].filter((s) => s.cover.width > s.cover.height).slice(0, 5);
  const list = slides.length ? slides : shoots.slice(0, 1);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(() => !still());
  useEffect(() => {
    if (!playing || list.length < 2) return undefined;
    const t = setInterval(() => { if (!document.hidden) setAt((i) => (i + 1) % list.length); }, 6000);
    return () => clearInterval(t);
  }, [playing, list.length]);
  return (
    <section className="hero">
      <div className="hero-slides" aria-hidden="true">
        {list.map((s, i) => <img key={s.id} src={url(s.cover.url)} alt="" className={i === at ? 'on' : ''} fetchPriority={i ? 'low' : 'high'} />)}
      </div>
      <div className="hero-text">
        <h1><Words text="Your people, as loud as they were." /></h1>
        <p>Weddings, fashion, maternity and babies, photographed in {city} and wherever you take us.</p>
        <div className="hero-actions"><a href="#enquiry" className="button">Check your date</a><a href="#packages" className="button ghost">See packages</a></div>
      </div>
      {list.length > 1 && (
        <div className={`hero-reel ${playing ? 'playing' : ''}`}>
          <div className="hero-thumbs" role="group" aria-label="Choose a background photo">
            {list.map((s, i) => (
              <button key={s.id} type="button" aria-pressed={i === at} aria-label={s.title} onClick={() => { setAt(i); setPlaying(false); }}><img src={url(s.cover.url)} alt="" /></button>
            ))}
          </div>
          <p><Link to={`/shoots/${list[at].slug}`}>{list[at].title}</Link><button type="button" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button></p>
        </div>
      )}
    </section>
  );
}
