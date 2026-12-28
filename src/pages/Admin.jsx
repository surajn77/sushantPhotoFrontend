import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, day, rupees, url, useApi, whatsapp } from '../api.js';
import Brand from '../components/Brand.jsx';
import CopyLink from '../components/CopyLink.jsx';
import Loading from '../components/Loading.jsx';
import Grade from './Grade.jsx';

const Notify = createContext(() => {});
const today = () => new Date().toLocaleDateString('en-CA');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const SORT = ['sort', 'Position (0 is first)', 'number'];
const ACTIVE = ['active', 'Show on website', 'check', true];
const TYPES = {
  galleries: {
    tab: 'Client galleries', one: 'gallery', name: (x) => x.title, photos: true, layout: 'cards',
    help: 'Send each client a private link. Photos stay locked until you confirm the payment.',
    fields: [['title', 'Gallery name'], ['client_name', 'Client name (shown in the watermark)'], ['amount_due', 'Amount to pay (₹)', 'number']],
    empty: 'No client galleries yet. Add one, upload the photos, then send the client its link.',
  },
  shoots: {
    tab: 'Shoots', one: 'shoot', name: (x) => x.title, photos: true, layout: 'cards',
    help: 'The first photo is the cover. The first five wide covers also appear at the top of the home page.',
    fields: [['title', 'Shoot name'], ['category', 'Category'], ['location', 'Location'], ['story', 'Short story', 'area'], SORT, ACTIVE],
    empty: 'No shoots yet. A shoot appears on the website once it has a photo.',
  },
  packages: {
    tab: 'Packages', one: 'package', name: (x) => x.name, layout: 'cards small',
    help: 'Copy a package link into your ad. It opens the enquiry form with that package selected.',
    fields: [['name', 'Package name'], ['price', 'Price (₹)', 'number'], ['unit', 'Price note, such as per day'], ['summary', 'Summary'], ['includes', 'What is included, one per line', 'area'], SORT, ['featured', 'Highlight', 'check'], ACTIVE],
    empty: 'No packages yet.',
  },
  ads: {
    tab: 'Offers and ads', one: 'offer', name: (x) => x.title, layout: 'cards small',
    help: 'Offers appear below the top photo on the home page, between their start and last dates.',
    fields: [['title', 'Headline'], ['body', 'Text'], ['button_text', 'Link text'], ['link', 'Link (https://, / or #)'], ['starts_on', 'Start date (optional)', 'date'], ['ends_on', 'Last date (optional)', 'date'], SORT, ACTIVE],
    empty: 'No offers yet.',
  },
  users: {
    tab: 'Team', one: 'login', name: (x) => x.name, layout: 'cards small', ownerOnly: true,
    help: 'Everyone who can open this admin. Staff can do everything except change studio details and logins.',
    fields: [['name', 'Name'], ['phone', 'Mobile number', 'tel'], ['email', 'Email', 'email'], ['username', 'Username (optional)'], ['role', 'Access', 'select', 'staff', { staff: 'Staff', owner: 'Owner' }], ['password', 'Password', 'password'], ['active', 'Can log in', 'check', true]],
  },
};
const REQUIRED = ['title', 'name', 'client_name', 'category', 'studio_name'];

function Password({ label, ...input }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input id={id} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} {...input} />
        <button type="button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
      </div>
    </div>
  );
}

function Fields({ fields, item }) {
  return fields.map(([name, label, kind, initial, options]) => {
    const value = item?.[name] ?? initial ?? '';
    if (kind === 'password') return <Password key={name} name={name} label={item ? 'New password (empty keeps the old one)' : 'Password (8 or more characters)'} minLength={8} autoComplete="new-password" required={!item} />;
    if (kind === 'select') return <label key={name}>{label}<select name={name} defaultValue={value}>{Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;
    if (kind === 'check') return <label key={name} className="check"><input type="checkbox" name={name} defaultChecked={Boolean(value)} />{label}</label>;
    if (kind === 'area') return <label key={name} className="wide">{label}<textarea name={name} rows={4} defaultValue={value} /></label>;
    return <label key={name}>{label}<input name={name} type={kind || 'text'} min={kind === 'number' ? 0 : undefined} defaultValue={kind === 'number' ? value || 0 : value} required={REQUIRED.includes(name)} /></label>;
  });
}
function readForm(form, fields) {
  const data = new FormData(form);
  return Object.fromEntries(fields.map(([n, , kind]) => [n, kind === 'check' ? data.has(n) : kind === 'number' ? Number(data.get(n)) : data.get(n)]));
}

function EditDialog({ type, item, onDone, onClose }) {
  const { fields, one, name } = TYPES[type];
  const [error, setError] = useState('');
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  async function submit(e) {
    e.preventDefault();
    try {
      onDone(await api(`/admin/${type}${item ? `/${item.id}` : ''}`, { method: item ? 'PATCH' : 'POST', body: readForm(e.currentTarget, fields) }));
    } catch (err) { setError(err.message); }
  }
  return (
    <dialog ref={dialog} className="edit" aria-labelledby="edit-title" onClose={onClose}>
      <h2 id="edit-title">{item ? `Edit ${name(item)}` : `Add ${one}`}</h2>
      <form className="form" onSubmit={submit}>
        <Fields fields={fields} item={item} />
        {error && <p className="error wide" role="alert">{error}</p>}
        <div className="wide actions"><button className="button small">Save {one}</button><button type="button" className="text-button" onClick={() => dialog.current.close()}>Cancel</button></div>
      </form>
    </dialog>
  );
}

function Photos({ type, item, onChange }) {
  const [state, setState] = useState({});
  const notify = useContext(Notify);
  async function add(e) {
    const input = e.target;
    const files = [...input.files];
    const failed = [];
    for (const [i, file] of files.entries()) {
      setState({ done: i, total: files.length });
      const body = new FormData();
      body.append('photo', file);
      try { onChange(await api(`/admin/${type}/${item.id}/photos`, { method: 'POST', body })); } catch (err) { failed.push(`${file.name}: ${err.message}`); }
    }
    input.value = '';
    setState({ failed });
    if (files.length > failed.length) notify(`${plural(files.length - failed.length, 'photo')} added`);
  }
  async function remove(p) {
    if (!window.confirm('Delete this photo? This cannot be undone.')) return;
    try { onChange(await api(`/admin/${type}/${item.id}/photos/${p.id}`, { method: 'DELETE' })); notify('Photo deleted'); } catch (err) { setState({ failed: [err.message] }); }
  }
  return (
    <details className="manage" open={!item.photos.length || undefined}>
      <summary>{item.photos.length ? `Manage ${plural(item.photos.length, 'photo')}` : 'Add photos'}</summary>
      <label className="add-photos">
        {state.total ? <>Uploading {state.done + 1} of {state.total}<progress value={state.done} max={state.total} /></> : 'Drop photos here, or click to choose'}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/tiff" multiple disabled={Boolean(state.total)} onChange={add} />
      </label>
      {state.failed?.map((f) => <p key={f} className="error" role="alert">{f}</p>)}
      <div className="admin-photos">
        {item.photos.map((p, i) => (
          <div key={p.id}><img src={url(p.url)} alt={`Photo ${i + 1}`} loading="lazy" /><button type="button" onClick={() => remove(p)} aria-label={`Delete photo ${i + 1}`}>Delete</button></div>
        ))}
      </div>
    </details>
  );
}

function GalleryBody({ item, onChange }) {
  const [error, setError] = useState('');
  const notify = useContext(Notify);
  const patch = async (body, message) => {
    try { onChange(await api(`/admin/galleries/${item.id}`, { method: 'PATCH', body })); setError(''); notify(message); } catch (err) { setError(err.message); }
  };
  const link = `${window.location.origin}/g/${item.token}`;
  return (
    <>
      {!item.paid && item.payment_ref && <p className="callout">Client sent UPI reference <strong>{item.payment_ref}</strong>. Check your bank, then unlock.</p>}
      <div className="actions">
        {item.paid
          ? <button type="button" className="button small quiet" onClick={() => patch({ paid: false, download_enabled: false }, 'Gallery locked')}>Mark unpaid and lock</button>
          : <button type="button" className="button small" onClick={() => patch({ paid: true, download_enabled: true }, 'Gallery unlocked')}>Mark paid and unlock</button>}
        <label className="check"><input type="checkbox" checked={item.download_enabled} onChange={(e) => patch({ download_enabled: e.target.checked }, e.target.checked ? 'Download is on' : 'Download is off')} />Allow download</label>
      </div>
      <div className="actions">
        <CopyLink path={`/g/${item.token}`} label="Copy client link" />
        <a href={`https://wa.me/?text=${encodeURIComponent(`Your photos are ready: ${link}`)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
        <Link to={`/g/${item.token}`} target="_blank">Open</Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

function adStatus(ad) {
  if (!ad.active) return ['Hidden', ''];
  if (ad.starts_on && ad.starts_on > today()) return [`Starts ${day(ad.starts_on)}`, 'wait'];
  if (ad.ends_on && ad.ends_on < today()) return ['Ended', ''];
  return ['Live', 'good'];
}
function status(type, item) {
  if (type === 'galleries') return item.paid ? ['Paid', 'good'] : [`${rupees(item.amount_due)} pending`, 'wait'];
  if (type === 'ads') return adStatus(item);
  if (type === 'users') return item.active ? ['Can log in', 'good'] : ['Turned off', ''];
  if (type === 'shoots' && !item.photos.length) return ['Needs a photo', 'wait'];
  return item.active ? ['On website', 'good'] : ['Hidden', ''];
}

function Card({ type, item, own, onChange, onEdit, onDelete }) {
  const t = TYPES[type];
  const [label, tone] = status(type, item);
  return (
    <article className="card">
      {t.photos && (item.photos[0] ? <div className="card-photo"><img className="card-cover" src={url(item.photos[0].url)} alt="" loading="lazy" /></div> : <div className="card-cover blank">No photos yet</div>)}
      <div className="card-body">
        <div className="card-head"><h2>{t.name(item)}</h2><span className={`tag ${tone}`}>{label}</span></div>
        {type === 'galleries' && <><p className="soft">{item.client_name}, {day(item.created_at)}</p><GalleryBody item={item} onChange={onChange} /></>}
        {type === 'shoots' && <p className="soft">{[item.category, item.location].filter(Boolean).join(', ')}</p>}
        {type === 'packages' && <><p className="price">{rupees(item.price)} <span>{item.unit}</span></p><p>{item.summary}</p>{item.featured && <p className="soft">Highlighted</p>}</>}
        {type === 'ads' && <><p>{item.body}</p>{item.ends_on && <p className="soft">Last date {day(item.ends_on)}</p>}</>}
        {type === 'users' && <><p>{[item.phone, item.email, item.username].filter(Boolean).join(', ')}</p><p className="soft">{item.role === 'owner' ? 'Owner' : 'Staff'}, {item.last_login_at ? `last login ${day(item.last_login_at)}` : 'has not logged in yet'}</p></>}
        {own ? <p className="soft">This is you. Change it under My login.</p> : <div className="actions end">
          <button type="button" className="text-button" onClick={onEdit}>Edit</button>
          {type === 'packages' && <CopyLink path={`/?package=${item.slug}#enquiry`} label="Copy package link" />}
          {type === 'shoots' && item.active && item.photos.length > 0 && <Link to={`/shoots/${item.slug}`} target="_blank">Open</Link>}
          <button type="button" className="text-button danger" onClick={onDelete}>Delete</button>
        </div>}
        {t.photos && <Photos type={type} item={item} onChange={onChange} />}
      </div>
    </article>
  );
}

function Collection({ type, me, refresh }) {
  const t = TYPES[type];
  const { data, error, reload } = useApi(`/admin/${type}`);
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const notify = useContext(Notify);
  useEffect(() => { if (data) setItems(data); }, [data]);
  const replace = (saved) => { setItems((list) => list.map((x) => (x.id === saved.id ? saved : x))); if (type === 'galleries') refresh(); };
  async function remove(item) {
    if (!window.confirm(`Delete "${t.name(item)}"${t.photos ? ' and all its photos' : ''}? This cannot be undone.`)) return;
    try { await api(`/admin/${type}/${item.id}`, { method: 'DELETE' }); notify(`Deleted ${t.name(item)}`); reload(); refresh(); } catch (err) { notify(err.message); }
  }
  if (error) return <p className="error" role="alert">{error.message}</p>;
  if (!items) return <Loading />;
  return (
    <>
      <div className="admin-head"><div><h1>{t.tab}</h1><p>{t.help}</p></div><button className="button" onClick={() => setEditing('new')}>Add {t.one}</button></div>
      {editing && (
        <EditDialog
          type={type} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); notify('Saved'); reload(); refresh(); }}
        />
      )}
      {!items.length && <p className="empty">{t.empty}</p>}
      <div className={t.layout}>
        {items.map((item) => <Card key={item.id} type={type} item={item} own={type === 'users' && item.id === me.id} onChange={replace} onEdit={() => setEditing(item)} onDelete={() => remove(item)} />)}
      </div>
    </>
  );
}

const STATUSES = { new: 'New', contacted: 'Contacted', booked: 'Booked', closed: 'Closed' };
function Enquiries({ refresh }) {
  const { data, error, reload } = useApi('/admin/enquiries');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const notify = useContext(Notify);
  const run = async (fn, message) => { try { await fn(); notify(message); reload(); refresh(); } catch (err) { notify(err.message); } };
  if (error) return <p className="error" role="alert">{error.message}</p>;
  if (!data) return <Loading />;
  const count = (s) => data.filter((x) => s === 'all' || x.status === s).length;
  const words = search.trim().toLowerCase();
  const shown = data.filter((x) => (filter === 'all' || x.status === filter) && (!words || [x.name, x.phone, x.city, x.event_type, x.package].join(' ').toLowerCase().includes(words)));
  return (
    <>
      <div className="admin-head"><div><h1>Enquiries</h1><p>Everyone who filled in the form on your website.</p></div></div>
      {!data.length ? <p className="empty">No enquiries yet. They appear here when someone fills in the form on the website.</p> : (
        <>
          <div className="toolbar">
            <div className="filters" role="group" aria-label="Filter by status">
              {[['all', 'All'], ...Object.entries(STATUSES)].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} {count(k)}</button>)}
            </div>
            <input type="search" placeholder="Search name, phone or city" aria-label="Search enquiries" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {!shown.length && <p className="empty">Nothing matches. Try another status or search.</p>}
          <div className="enquiries">
            {shown.map((x) => (
              <article key={x.id} className={`card enquiry-card is-${x.status}`}>
                <div className="card-body">
                  <div className="card-head"><h2>{x.name}</h2><span className="soft">{day(x.created_at)}</span></div>
                  <p>{[x.event_type, x.event_date && day(x.event_date), x.city, x.package && `${x.package} package`].filter(Boolean).join(', ') || 'No event details given'}</p>
                  {x.message && <p className="message">{x.message}</p>}
                  {x.source && <p className="soft">Came from {x.source}</p>}
                  <div className="actions">
                    <a className="button small" href={whatsapp(x.phone, `Hello ${x.name}, thank you for your enquiry.`)} target="_blank" rel="noreferrer">WhatsApp</a>
                    <a className="button small quiet" href={`tel:${x.phone.replace(/[^\d+]/g, '')}`}>Call {x.phone}</a>
                    {x.email && <a href={`mailto:${x.email}`}>{x.email}</a>}
                  </div>
                  <div className="actions end">
                    <label className="inline">Status <select value={x.status} onChange={(e) => run(() => api(`/admin/enquiries/${x.id}`, { method: 'PATCH', body: { status: e.target.value } }), `${x.name} is now ${STATUSES[e.target.value].toLowerCase()}`)}>
                      {Object.entries(STATUSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select></label>
                    <button type="button" className="text-button danger" onClick={() => window.confirm(`Delete the enquiry from ${x.name}?`) && run(() => api(`/admin/enquiries/${x.id}`, { method: 'DELETE' }), 'Enquiry deleted')}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Today({ me, enquiries, galleries, settings, open }) {
  const fresh = enquiries.filter((x) => x.status === 'new');
  const booked = enquiries.filter((x) => x.status === 'booked' && x.event_date && x.event_date >= today()).sort((a, b) => a.event_date.localeCompare(b.event_date));
  const real = galleries.filter((g) => !g.is_demo);
  const unpaid = real.filter((g) => !g.paid && g.amount_due > 0);
  const toCheck = unpaid.filter((g) => g.payment_ref);
  const owed = unpaid.reduce((sum, g) => sum + g.amount_due, 0);
  const missing = [!settings.phone && 'phone number', !settings.whatsapp && 'WhatsApp number', !settings.upi_id && 'UPI ID'].filter(Boolean);
  const hour = new Date().getHours();
  return (
    <>
      <section className="today">
        <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}.</h1>
        <p>
          {fresh.length ? <><button type="button" onClick={() => open('enquiries')}>{plural(fresh.length, 'new enquiry', 'new enquiries')}</button> to answer</> : 'No new enquiries'}
          {unpaid.length ? <>, and <button type="button" onClick={() => open('galleries')}>{rupees(owed)}</button> still to come from {plural(unpaid.length, 'client')}.</> : ', and no client payments pending.'}
        </p>
      </section>
      {me.temporary_password && <p className="callout">You are using a temporary password. <button type="button" className="text-button" onClick={() => open('me')}>Choose your own password</button></p>}
      {me.role === 'owner' && missing.length > 0 && <p className="callout">Add your {missing.join(', ').replace(/, ([^,]*)$/, ' and $1')} so clients can reach and pay you. <button type="button" className="text-button" onClick={() => open('settings')}>Open studio details</button></p>}
      <div className="today-lists">
        <section><h2>Payments to check</h2>
          {toCheck.length ? <ul>{toCheck.map((g) => <li key={g.id}><strong>{g.client_name}</strong><span>{rupees(g.amount_due)}, UPI reference {g.payment_ref}</span></li>)}</ul> : <p className="soft">When a client sends a UPI reference, it shows here.</p>}
        </section>
        <section><h2>New enquiries</h2>
          {fresh.length ? <ul>{fresh.slice(0, 6).map((x) => <li key={x.id}><strong>{x.name}</strong><span>{[x.event_type, x.event_date && day(x.event_date), x.phone].filter(Boolean).join(', ')}</span></li>)}</ul> : <p className="soft">You have answered everyone.</p>}
        </section>
        <section><h2>Upcoming shoots</h2>
          {booked.length ? <ul>{booked.slice(0, 6).map((x) => <li key={x.id}><strong>{day(x.event_date)}</strong><span>{[x.name, x.event_type, x.city].filter(Boolean).join(', ')}</span></li>)}</ul> : <p className="soft">Mark an enquiry as booked to see its date here.</p>}
        </section>
      </div>
    </>
  );
}

const SETTINGS = [['studio_name', 'Studio name'], ['city', 'City'], ['phone', 'Phone', 'tel'], ['whatsapp', 'WhatsApp number', 'tel'], ['email', 'Email', 'email'], ['about', 'About the studio (shown on the home page)', 'area'], ['instagram', 'Instagram link', 'url'], ['instagram_baby', 'Baby photography Instagram link', 'url'], ['upi_id', 'UPI ID, such as name@bank'], ['upi_name', 'Name on the UPI account']];
function Logo({ settings, refresh }) {
  const [state, setState] = useState({});
  const notify = useContext(Notify);
  async function run(options, message) {
    setState({ busy: true });
    try { await api('/admin/logo', options); setState({}); notify(message); refresh(); } catch (err) { setState({ error: err.message }); }
  }
  function add(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('logo', file);
    run({ method: 'POST', body }, 'Logo saved');
  }
  return (
    <section className="panel logo-panel" aria-labelledby="logo-title">
      <div>
        <h2 id="logo-title">Logo</h2>
        <p className="soft">{settings.logo ? 'Shown in the website menu, client galleries, this admin and the login page.' : 'Without a logo, your studio name is shown.'} A PNG with a see-through background looks best.</p>
        {settings.logo && <button type="button" className="text-button danger" disabled={state.busy} onClick={() => window.confirm('Remove the logo and show the studio name again?') && run({ method: 'DELETE' }, 'Logo removed')}>Remove logo</button>}
        {state.error && <p className="error" role="alert">{state.error}</p>}
      </div>
      <label className="add-photos">
        {settings.logo && <Brand name={settings.studio_name} logo={settings.logo} plate={settings.logo_plate} />}
        {state.busy ? 'Saving the logo' : settings.logo ? 'Drop a new logo here, or click to replace it' : 'Drop your logo here, or click to choose'}
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={state.busy} onChange={add} />
      </label>
    </section>
  );
}

function Settings({ settings, refresh }) {
  const [error, setError] = useState('');
  const notify = useContext(Notify);
  async function submit(e) {
    e.preventDefault();
    try { await api('/admin/settings', { method: 'PUT', body: readForm(e.currentTarget, SETTINGS) }); setError(''); notify('Details saved'); refresh(); } catch (err) { setError(err.message); }
  }
  return (
    <>
      <div className="admin-head"><div><h1>Studio details</h1><p>Empty contact details stay hidden on the website. Client payments go to the UPI ID you enter here.</p></div></div>
      <Logo settings={settings} refresh={refresh} />
      <form className="form panel" onSubmit={submit}>
        <Fields fields={SETTINGS} item={settings} />
        {error && <p className="error wide" role="alert">{error}</p>}
        <div className="wide"><button className="button">Save details</button></div>
      </form>
    </>
  );
}

const MY_LOGIN = [['name', 'Name'], ['phone', 'Mobile number', 'tel'], ['email', 'Email', 'email'], ['username', 'Username']];
function MyLogin({ me, refresh }) {
  const [errors, setErrors] = useState({});
  const notify = useContext(Notify);
  const submit = (part, send, message) => async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    try { await send(form); setErrors({}); notify(message); refresh(); } catch (err) { setErrors({ [part]: err.message }); }
  };
  return (
    <>
      <div className="admin-head"><div><h1>My login</h1><p>You can log in with your mobile number, email or username. Fill in the ones you want to use.</p></div></div>
      <form className="form panel" onSubmit={submit('details', (form) => api('/admin/me', { method: 'PATCH', body: readForm(form, MY_LOGIN) }), 'Login details saved')}>
        <Fields fields={MY_LOGIN} item={me} />
        {errors.details && <p className="error wide" role="alert">{errors.details}</p>}
        <div className="wide"><button className="button">Save details</button></div>
      </form>
      <form className="form panel" onSubmit={submit('password', async (form) => { await api('/admin/me/password', { method: 'POST', body: Object.fromEntries(new FormData(form)) }); form.reset(); }, 'Password changed. Your other devices are logged out.')}>
        <h2 className="wide">Change password</h2>
        <Password label="Current password" name="current" autoComplete="current-password" required />
        <Password label="New password (8 or more characters)" name="password" autoComplete="new-password" minLength={8} required />
        {errors.password && <p className="error wide" role="alert">{errors.password}</p>}
        <div className="wide"><button className="button">Change password</button></div>
      </form>
    </>
  );
}

function Login({ onLogin }) {
  const { data } = useApi('/site');
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    try { await api('/admin/login', { method: 'POST', body: Object.fromEntries(new FormData(e.currentTarget)) }); onLogin(); } catch (err) { setError(err.message); }
  }
  const photo = data?.shoots[0]?.cover;
  return (
    <main className="login">
      <div className="login-photo">{photo && <img src={url(photo.url)} alt="" />}</div>
      <div className="login-form">
        {data?.settings.logo && <div><Brand name={data.settings.studio_name} logo={data.settings.logo} plate={data.settings.logo_plate} /></div>}
        <h1>Studio login</h1>
        <form className="form single" onSubmit={submit}>
          <label>Mobile number, email or username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
          <Password label="Password" name="password" autoComplete="current-password" required />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button">Log in</button>
        </form>
        <p className="soft">Forgot your password? A studio owner can set a new one under Team.</p>
        <Link to="/">Back to website</Link>
      </div>
    </main>
  );
}

function Panel({ me, reloadMe }) {
  const [tab, setTab] = useState('today');
  const [toast, setToast] = useState('');
  const settings = useApi('/admin/settings');
  const enquiries = useApi('/admin/enquiries');
  const galleries = useApi('/admin/galleries');
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);
  const refresh = () => { enquiries.reload(); galleries.reload(); settings.reload(); reloadMe(); };
  const open = (k) => { setTab(k); refresh(); window.scrollTo(0, 0); };
  const badges = {
    enquiries: enquiries.data?.filter((x) => x.status === 'new').length,
    galleries: galleries.data?.filter((g) => !g.paid && g.payment_ref).length,
  };
  const owner = me.role === 'owner';
  const tabs = [['today', 'Today'], ['enquiries', 'Enquiries'], ...Object.entries(TYPES).filter(([, t]) => owner || !t.ownerOnly).flatMap(([k, t]) => (k === 'packages' ? [['grade', 'Photo colours'], [k, t.tab]] : [[k, t.tab]])), ...(owner ? [['settings', 'Studio details']] : []), ['me', 'My login']];
  const failed = enquiries.error || galleries.error || settings.error;
  return (
    <Notify.Provider value={setToast}>
      <div className="admin">
        <nav aria-label="Admin">
          <p className="admin-brand">{settings.data && <Brand name={settings.data.studio_name} logo={settings.data.logo} plate={settings.data.logo_plate} />}</p>
          {tabs.map(([k, label]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => open(k)}>
              {label}{badges[k] > 0 && <span className="badge" aria-label={`${badges[k]} need attention`}>{badges[k]}</span>}
            </button>
          ))}
          <div className="admin-nav-end">
            <Link to="/">View website</Link>
            <button type="button" onClick={() => api('/admin/logout', { method: 'POST' }).then(() => window.location.reload(), (e) => setToast(e.message))}>Log out</button>
          </div>
        </nav>
        <main>
          <div key={tab} className="tab-in">
          {tab === 'today' && (failed ? <p className="error" role="alert">{failed.message}</p>
            : enquiries.data && galleries.data && settings.data ? <Today me={me} enquiries={enquiries.data} galleries={galleries.data} settings={settings.data} open={open} /> : <Loading />)}
          {tab === 'enquiries' && <Enquiries refresh={refresh} />}
          {tab === 'grade' && <Grade notify={setToast} />}
          {tab === 'settings' && settings.data && <Settings settings={settings.data} refresh={refresh} />}
          {tab === 'me' && <MyLogin me={me} refresh={refresh} />}
          {TYPES[tab] && <Collection key={tab} type={tab} me={me} refresh={refresh} />}
          </div>
        </main>
        <p className={`toast ${toast ? 'on' : ''}`} role="status">{toast}</p>
      </div>
    </Notify.Provider>
  );
}

export default function Admin() {
  const { data, error, reload } = useApi('/admin/me');
  useEffect(() => { document.title = 'Studio admin'; }, []);
  if (error?.status === 401) return <Login onLogin={reload} />;
  if (error) return <div className="notice"><p role="alert">{error.message}</p><button className="button" onClick={reload}>Try again</button></div>;
  if (!data) return <Loading page />;
  return <Panel me={data} reloadMe={reload} />;
}
