import { useEffect, useRef, useState } from 'react';
import Loading from '../components/Loading.jsx';
import { api, url, useApi } from '../api.js';
import { LIMITS, NEUTRAL, grader, isNeutral } from '../lib/grade.js';

const GROUPS = [
  ['Light', { exposure: 'Brightness', contrast: 'Contrast', highlights: 'Bright areas', shadows: 'Dark areas' }],
  ['Colour', { temperature: 'Cool to warm', tint: 'Green to pink', saturation: 'All colours', vibrance: 'Dull colours only' }],
  ['Finish', { fade: 'Film fade', sharpen: 'Sharpen (shows after saving)' }],
];
const LOOKS = {
  'Warm wedding': { temperature: 22, exposure: 5, contrast: 14, shadows: 14, highlights: -12, vibrance: 22, tint: 4 },
  'Clean and bright': { exposure: 16, contrast: 8, shadows: 24, highlights: -18, vibrance: 12 },
  'Rich colour': { contrast: 26, vibrance: 38, saturation: 6, highlights: -14 },
  'Film fade': { fade: 55, contrast: 10, saturation: -14, temperature: 10, shadows: 10 },
  'Black and white': { saturation: -100, contrast: 24, highlights: -8 },
};
const count = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`;

/** The photo as uploaded, drawn with the current settings. */
function Preview({ photo, edit, original }) {
  const canvas = useRef(null);
  const [source, setSource] = useState({});
  useEffect(() => {
    let live = true;
    const img = new Image();
    img.crossOrigin = 'use-credentials';
    img.onload = () => {
      if (!live) return;
      const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, c.width, c.height);
      setSource({ id: photo.id, pixels: ctx.getImageData(0, 0, c.width, c.height) });
    };
    img.onerror = () => live && setSource({ id: photo.id, error: true });
    img.src = url(`${photo.clean}?original`);
    return () => { live = false; };
  }, [photo.id]);
  const { pixels } = source;
  useEffect(() => {
    if (!pixels) return undefined;
    const frame = requestAnimationFrame(() => {
      const out = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
      if (!original) grader(edit)(out.data, 4);
      Object.assign(canvas.current, { width: pixels.width, height: pixels.height });
      canvas.current.getContext('2d').putImageData(out, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [pixels, edit, original]);
  if (source.error) return <p className="grade-photo error" role="alert">This photo is missing on this server, so it cannot be edited here.</p>;
  return <div className="grade-photo" aria-busy={source.id !== photo.id}><canvas ref={canvas} role="img" aria-label={original ? 'Photo without the edit' : 'Photo with the edit'} /></div>;
}

function Editor({ type, item, notify, setBusy }) {
  const [photos, setPhotos] = useState(item.photos);
  const [current, setCurrent] = useState(item.photos[0].id);
  const [edit, setEdit] = useState({ ...NEUTRAL, ...item.photos[0].edit });
  const [changed, setChanged] = useState(false);
  const [original, setOriginal] = useState(false);
  const [match, setMatch] = useState(false);
  const [ticked, setTicked] = useState(() => new Set(item.photos.map((p) => p.id)));
  const [job, setJob] = useState(null);
  const [failed, setFailed] = useState([]);
  const stop = useRef(false);
  const photo = photos.find((p) => p.id === current);
  const number = (id) => photos.findIndex((p) => p.id === id) + 1;

  useEffect(() => {
    if (!job) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [Boolean(job)]);
  useEffect(() => () => { stop.current = true; setBusy(false); }, []);

  const change = (values) => { setEdit((e) => ({ ...e, ...values })); setChanged(true); };
  function show(p) {
    setCurrent(p.id);
    if (!changed) setEdit({ ...NEUTRAL, ...p.edit }); // an unsaved look stays, to try it on other photos
  }
  const tick = (id) => setTicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  async function save(ids, look, matchTo) {
    stop.current = false;
    setBusy(true);
    setFailed([]);
    const errors = [];
    let done = 0;
    for (const id of ids) {
      if (stop.current) break;
      setJob({ done, total: ids.length });
      try {
        const saved = await api(`/admin/${type}/${item.id}/photos/${id}/edit`, { method: 'PUT', body: { edit: look, match_to: matchTo } });
        setPhotos((list) => list.map((p) => (p.id === id ? saved : p)));
        done += 1;
      } catch (err) {
        errors.push(`Photo ${number(id)}: ${err.message}`);
        if (err.status === 401) break;
      }
    }
    setJob(null);
    setBusy(false);
    setFailed(errors);
    if (ids.includes(current) && !errors.length && done === ids.length) { setEdit({ ...NEUTRAL, ...look }); setChanged(false); }
    notify(`${count(done)} saved${done < ids.length ? `, ${ids.length - done} not saved` : ''}`);
  }
  const chosen = photos.filter((p) => ticked.has(p.id)).map((p) => p.id);
  const edited = photos.filter((p) => ticked.has(p.id) && p.edit).map((p) => p.id);
  const removeEdits = () => {
    if (window.confirm(`Bring back the uploaded version of ${count(edited.length)}?`)) save(edited, NEUTRAL);
  };

  return (
    <>
      <div className="grade">
        <div>
          <Preview photo={photo} edit={edit} original={original} />
          <div className="actions">
            <span className="soft">Photo {number(current)} of {photos.length}. {changed ? 'This look is not saved yet.' : photo.edit ? 'Edited.' : 'Not edited.'}</span>
            <button type="button" className="button small quiet" aria-pressed={original} onClick={() => setOriginal(!original)}>{original ? 'Show the edit' : 'Show without the edit'}</button>
          </div>
        </div>
        <fieldset className="panel grade-tools" disabled={Boolean(job)}>
          <legend className="hidden-label">Colour settings</legend>
          <div className="filters" role="group" aria-label="Ready-made looks">
            {Object.entries(LOOKS).map(([name, look]) => <button key={name} type="button" onClick={() => change({ ...NEUTRAL, ...look })}>{name}</button>)}
          </div>
          {GROUPS.map(([title, sliders]) => (
            <section key={title}>
              <h2>{title}</h2>
              {Object.entries(sliders).map(([k, label]) => (
                <label key={k} className="slider"><span>{label}</span><output>{edit[k]}</output>
                  <input type="range" min={LIMITS[k][0]} max={LIMITS[k][1]} value={edit[k]} onChange={(e) => change({ [k]: Number(e.target.value) })} onDoubleClick={() => change({ [k]: 0 })} />
                </label>
              ))}
            </section>
          ))}
          <button type="button" className="text-button" disabled={isNeutral(edit)} onClick={() => change({ ...NEUTRAL, match: 0 })}>Set everything to 0</button>
        </fieldset>
      </div>

      <section className="panel grade-apply" aria-label="Apply to photos">
        {job ? (
          <div role="status" className="grade-job">
            <strong>Saving photo {job.done + 1} of {job.total}. Keep this tab open.</strong>
            <progress value={job.done} max={job.total} />
            <button type="button" className="text-button" onClick={() => { stop.current = true; }}>Stop after this photo</button>
          </div>
        ) : (
          <>
            <div className="actions">
              <button type="button" className="button" disabled={!chosen.length} onClick={() => save(chosen, edit, match ? current : undefined)}>Apply to {count(chosen.length)}</button>
              <button type="button" className="button quiet" onClick={() => save([current], edit)}>Apply to this photo only</button>
              {edited.length > 0 && <button type="button" className="text-button danger" onClick={removeEdits}>Remove edit from {count(edited.length)}</button>}
            </div>
            <label className="check"><input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} />Also bring the others closer to this photo's brightness (for photos taken in the same light)</label>
          </>
        )}
        {failed.map((f) => <p key={f} className="error" role="alert">{f}</p>)}
        <div className="actions">
          <span>Tick the photos that should get this look.</span>
          <button type="button" className="text-button" onClick={() => setTicked(new Set(photos.map((p) => p.id)))}>Tick all</button>
          <button type="button" className="text-button" onClick={() => setTicked(new Set())}>Untick all</button>
        </div>
        <div className="grade-list">
          {photos.map((p, i) => (
            <div key={p.id} className={p.id === current ? 'on' : ''}>
              <button type="button" aria-label={`Open photo ${i + 1}`} aria-pressed={p.id === current} disabled={Boolean(job)} onClick={() => show(p)}>
                <img src={url(`${p.clean}?v=${p.version}`)} alt="" loading="lazy" />
              </button>
              <label className="check"><input type="checkbox" checked={ticked.has(p.id)} disabled={Boolean(job)} onChange={() => tick(p.id)} aria-label={`Apply to photo ${i + 1}`} />{i + 1}{p.edit ? ', edited' : ''}</label>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Admin tab: set the colours on one photo, then give the same look to the others. */
export default function Grade({ notify }) {
  const galleries = useApi('/admin/galleries');
  const shoots = useApi('/admin/shoots');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const error = galleries.error || shoots.error;
  if (error) return <p className="error" role="alert">{error.message}</p>;
  if (!galleries.data || !shoots.data) return <Loading />;
  const groups = [['galleries', 'Client galleries', galleries.data], ['shoots', 'Shoots on the website', shoots.data]]
    .map(([type, label, items]) => [type, label, items.filter((x) => x.photos.length)]).filter(([, , items]) => items.length);
  const first = groups[0] && `${groups[0][0]}/${groups[0][2][0].id}`;
  const value = pick || first;
  const [type, id] = value?.split('/') || [];
  const item = groups.find(([t]) => t === type)?.[2].find((x) => String(x.id) === id);
  function choose(e) {
    setPick(e.target.value);
    galleries.reload(); // so an album opened again shows the edits that were just saved
    shoots.reload();
  }
  return (
    <>
      <div className="admin-head">
        <div><h1>Photo colours</h1><p>Set the look on one photo, then apply it to all. Your uploaded photos are kept, so you can undo at any time.</p></div>
        {item && (
          <label className="inline">Album <select value={value} onChange={choose} disabled={busy}>
            {groups.map(([t, label, items]) => <optgroup key={t} label={label}>{items.map((x) => <option key={x.id} value={`${t}/${x.id}`}>{x.title} ({x.photos.length})</option>)}</optgroup>)}
          </select></label>
        )}
      </div>
      {item ? <Editor key={`${value}:${item.photos.map((p) => p.version).join()}`} type={type} item={item} notify={notify} setBusy={setBusy} /> : <p className="empty">Add photos to a client gallery or a shoot first. Then edit their colours here.</p>}
    </>
  );
}
