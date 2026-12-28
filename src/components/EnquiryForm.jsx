import { useState } from 'react';
import { api, whatsapp } from '../api.js';

const EVENTS = ['Wedding', 'Pre-wedding', 'Fashion', 'Maternity', 'Newborn or baby', 'Kids', 'Family', 'Birthday', 'Product', 'Something else'];

export default function EnquiryForm({ packages, selected, onSelect, settings }) {
  const [state, setState] = useState({ status: 'idle' });

  async function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setState({ status: 'sending' });
    try {
      await api('/enquiries', { method: 'POST', body: { ...values, source: sessionStorage.getItem('source') || '' } });
      setState({ status: 'sent', values });
    } catch (err) {
      setState({ status: 'idle', error: err.message });
    }
  }

  if (state.status === 'sent') {
    const v = state.values;
    const message = [`Hello, I am ${v.name}. I just sent an enquiry on your website.`, v.event_type && `Event: ${v.event_type}`,
      v.event_date && `Date: ${v.event_date}`, v.city && `City: ${v.city}`, v.package && `Package: ${v.package}`].filter(Boolean).join('\n');
    return (
      <div className="form sent" role="status">
        <h3>Enquiry sent</h3>
        <p>Thank you, {v.name}. We will contact you on {v.phone}.</p>
        {settings.whatsapp && <a className="button" href={whatsapp(settings.whatsapp, message)} target="_blank" rel="noreferrer">Also send it on WhatsApp</a>}
      </div>
    );
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>Your name<input name="name" autoComplete="name" required maxLength={100} /></label>
      <label>Phone number<input name="phone" type="tel" autoComplete="tel" required maxLength={20} /></label>
      <label>What are we shooting?
        <select name="event_type" defaultValue=""><option value="">Choose one</option>{EVENTS.map((x) => <option key={x}>{x}</option>)}</select>
      </label>
      <label>Package
        <select name="package" value={selected} onChange={(e) => onSelect(e.target.value)}>
          <option value="">Not sure yet</option>{packages.map((p) => <option key={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>Event date (optional)<input name="event_date" type="date" /></label>
      <label>City (optional)<input name="city" autoComplete="address-level2" maxLength={80} /></label>
      <label className="wide">Anything else? (optional)<textarea name="message" rows={3} maxLength={2000} /></label>
      <label className="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {state.error && <p className="error wide" role="alert">{state.error}</p>}
      <button className="button wide" disabled={state.status === 'sending'}>{state.status === 'sending' ? 'Sending' : 'Send enquiry'}</button>
    </form>
  );
}
