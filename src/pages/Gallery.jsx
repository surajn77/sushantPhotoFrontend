import Loading from '../components/Loading.jsx';
import Words from '../components/Words.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, rupees, url, useApi, whatsapp } from '../api.js';
import Brand from '../components/Brand.jsx';
import { Lightbox, PhotoRows } from '../components/Photos.jsx';

function Payment({ gallery, token, reload }) {
  const { payment, studio } = gallery;
  const clear = gallery.photos.filter((p) => !p.blurred).length;
  const some = clear < gallery.photos.length;
  const [state, setState] = useState({});
  async function submit(e) {
    e.preventDefault();
    const reference = new FormData(e.currentTarget).get('reference');
    setState({ busy: true });
    try {
      await api(`/gallery/${token}/payment`, { method: 'POST', body: { reference } });
      setState({ sent: true });
      reload();
    } catch (err) {
      setState({ error: err.message });
    }
  }
  if (gallery.paid) return <section className="pay"><p>Payment received, thank you. The studio will open downloads soon.</p></section>;
  return (
    <section className="pay" aria-labelledby="pay-title">
      <div>
        <h2 id="pay-title">{gallery.amount_due > 0 ? `Pay ${rupees(gallery.amount_due)} to download` : 'Downloads are off for now'}</h2>
        <p>{some ? `The first ${clear} photos are a preview. All ${gallery.photos.length} photos open without blur or watermark` : 'The watermark goes away'} and downloads open once {studio.name} confirms your payment.</p>
        {payment && <a className="button upi" href={payment.link}>Pay with a UPI app</a>}
        {!payment && gallery.amount_due > 0 && <p>{gallery.is_demo ? 'This is a demo, so there is nothing to pay. A real gallery shows a UPI button and QR code here.' : 'Contact the studio for payment details.'}</p>}
        {studio.whatsapp && <p><a href={whatsapp(studio.whatsapp, `Hello, this is about the gallery "${gallery.title}".`)} target="_blank" rel="noreferrer">Ask the studio on WhatsApp</a></p>}
      </div>
      {payment && <figure><img src={payment.qr} alt={`QR code to pay ${rupees(gallery.amount_due)} by UPI`} width="180" height="180" /><figcaption>{payment.upi_id}</figcaption></figure>}
      {payment && (gallery.payment_sent || state.sent
        ? <p role="status" className="pay-form">We have your payment reference. The studio is checking it.</p>
        : (
          <form className="pay-form" onSubmit={submit}>
            <label>Already paid? Enter the UPI reference number<input name="reference" required autoComplete="off" maxLength={40} /></label>
            {state.error && <p className="error" role="alert">{state.error}</p>}
            <button className="button dark" disabled={state.busy}>Send reference</button>
          </form>
        ))}
    </section>
  );
}

export default function Gallery() {
  const { token } = useParams();
  const { data, error, reload } = useApi(`/gallery/${token}`);
  const [index, setIndex] = useState(null);
  useEffect(() => {
    if (data) document.title = data.title;
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' });
    document.head.append(meta);
    return () => meta.remove();
  }, [data]);
  if (error) return <div className="notice"><h1>Gallery not available</h1><p role="alert">{error.message} Ask the studio for a new link.</p></div>;
  if (!data) return <Loading page />;
  const locked = !data.download_enabled;
  const base = url(`/api/gallery/${token}`);
  // The query changes with the lock, so a browser never reuses the watermarked copy.
  const photos = data.photos.map((p) => ({ ...p, src: `${base}/photos/${p.id}?v=${p.blurred ? 'blur' : locked ? 'proof' : 'clean'}` }));
  return (
    <main className={locked ? 'locked' : ''}>
      <header className={`cover ${locked ? 'guarded' : ''}`}>
        {photos[0] && <img src={photos[0].src} alt="" />}
        <span><Brand name={data.studio.name} logo={data.studio.logo} plate={data.studio.logo_plate} /></span>
        <div><h1><Words text={data.title} /></h1><p>For {data.client_name}. {photos.length} {photos.length === 1 ? 'photo' : 'photos'}.</p></div>
      </header>
      <div className="section page">
      {locked ? <Payment gallery={data} token={token} reload={reload} /> : (
        <div className="page-actions"><a className="button" href={`${base}/download`}>Download all {photos.length} photos</a><span>Full-size originals in a ZIP file</span></div>
      )}
      {photos.length ? <PhotoRows photos={photos} onOpen={setIndex} locked={locked} /> : <p>The studio has not added photos yet. Please check back soon.</p>}
      </div>
      <Lightbox photos={photos} index={index} setIndex={setIndex} locked={locked} action={locked ? null : (p) => <a href={`${base}/photos/${p.id}/download`}>Download</a>} />
    </main>
  );
}
