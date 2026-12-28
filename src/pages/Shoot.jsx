import Loading from '../components/Loading.jsx';
import Words from '../components/Words.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { url, useApi } from '../api.js';
import CopyLink from '../components/CopyLink.jsx';
import { Lightbox, PhotoRows } from '../components/Photos.jsx';

export default function Shoot() {
  const { slug } = useParams();
  const { data, error } = useApi(`/shoots/${slug}`);
  const [index, setIndex] = useState(null);
  useEffect(() => { if (data) document.title = data.title; }, [data]);
  if (error) return <div className="notice"><p role="alert">{error.message}</p><Link to="/">See all shoots</Link></div>;
  if (!data) return <Loading page />;
  const photos = data.photos.map((p) => ({ ...p, src: url(p.url) }));
  return (
    <main>
      <header className="cover">
        {photos[0] && <img src={photos[0].src} alt="" />}
        <Link to="/#shoots">All shoots</Link>
        <div><h1><Words text={data.title} /></h1><p>{data.story}</p><p>{[data.category, data.location].filter(Boolean).join(', ')}</p></div>
      </header>
      <div className="section page">
      <PhotoRows photos={photos} onOpen={setIndex} />
      <div className="page-actions"><Link className="button" to="/#enquiry">Ask for a shoot like this</Link><CopyLink path={`/shoots/${slug}`} label="Copy shoot link" /></div>
      </div>
      <Lightbox photos={photos} index={index} setIndex={setIndex} />
    </main>
  );
}
