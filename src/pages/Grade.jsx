import { useEffect, useMemo, useRef, useState } from 'react';
import Loading from '../components/Loading.jsx';
import { api, url, useApi } from '../api.js';
import { autoFix } from '../lib/autoFix.js';
import { LIMITS, NEUTRAL, grader, isNeutral } from '../lib/grade.js';
import { SMALL, findSource, healSpots, needsMask, retoucher } from '../lib/retouch.js';

const GROUPS = [
  ['AI retouch', { smooth: 'Smooth skin', faces: 'Brighten faces', blur: 'Blur background' }],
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
const KEEP = 0.035; // size of the Keep sharp brush
const NOBODY = 0.01; // below this share of the photo, the model has not found a person
const CLEAR_FACE = 0.0004; // flowers, tables and products stay at 0
const ERASERS = [['Small', 0.008], ['Medium', 0.016], ['Large', 0.032]];
const count = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`;

/** The photo as uploaded, small enough to edit quickly. The last few are kept. */
const opened = new Map();
function openPhoto(photo) {
  const address = url(`${photo.clean}?original`);
  if (!opened.has(address)) {
    opened.set(address, new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'use-credentials';
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ canvas, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) });
      };
      img.onerror = () => { opened.delete(address); reject(new Error('This photo is missing on this server, so it cannot be edited here.')); };
      img.src = address;
    }));
    if (opened.size > 4) opened.delete(opened.keys().next().value);
  }
  return opened.get(address);
}
async function peopleIn(photo) {
  const source = await openPhoto(photo);
  source.people ??= import('../lib/people.js').then(async (m) => ({ ...await m.findPeople(source.canvas), keepSharp: m.keepSharp, maskPicture: m.maskPicture })).catch((err) => { source.people = undefined; throw err; });
  return source.people;
}
function smallCopy(image) {
  const scale = Math.min(1, SMALL / Math.max(image.width, image.height));
  const from = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  from.getContext('2d').putImageData(image, 0, 0);
  const to = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const ctx = to.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, 0, 0, to.width, to.height);
  return { data: ctx.getImageData(0, 0, to.width, to.height).data, ch: 4, w: to.width, h: to.height };
}

function Preview({ photo, edit, original, erase, onSpot, onKeep }) {
  const canvas = useRef(null);
  const [source, setSource] = useState({});
  const [people, setPeople] = useState({});
  const wantsPeople = needsMask(edit);
  useEffect(() => {
    let live = true;
    openPhoto(photo).then(({ pixels }) => live && setSource({ id: photo.id, pixels }), (err) => live && setSource({ id: photo.id, error: err.message }));
    return () => { live = false; };
  }, [photo.id]);
  useEffect(() => {
    if (!wantsPeople) return undefined;
    let live = true;
    peopleIn(photo).then((found) => live && setPeople({ id: photo.id, ...found }), (err) => live && setPeople({ id: photo.id, error: err.message }));
    return () => { live = false; };
  }, [photo.id, wantsPeople]);
  const { pixels } = source;
  const found = people.id === photo.id && people.mask;
  const nobody = found && people.share < NOBODY && !edit.keep?.length;
  const mask = useMemo(() => found && people.keepSharp(found, edit.keep), [found, edit.keep]);
  const last = useRef(null);
  useEffect(() => {
    if (!pixels) return undefined;
    const frame = requestAnimationFrame(() => {
      const out = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
      if (!original) {
        healSpots(out.data, 4, out.width, out.height, edit.spots);
        if (wantsPeople && mask && !nobody) retoucher(edit, mask, smallCopy(out), out.width, out.height)(out.data, 4, 0, out.height);
        grader(edit)(out.data, 4);
      }
      Object.assign(canvas.current, { width: pixels.width, height: pixels.height });
      canvas.current.getContext('2d').putImageData(out, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [pixels, mask, edit, original]);
  const place = (e) => { const box = canvas.current.getBoundingClientRect(); return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }; };
  function paint(e) {
    if (erase !== 'keep' || !(e.buttons & 1) || !pixels || original) return;
    const at = place(e);
    if (e.type === 'pointerdown') canvas.current.setPointerCapture(e.pointerId);
    else if (last.current && Math.hypot(at.x - last.current.x, ((at.y - last.current.y) * pixels.height) / pixels.width) < KEEP / 2) return;
    if (at.x < 0 || at.y < 0 || at.x > 1 || at.y > 1) return;
    last.current = at;
    onKeep({ ...at, r: KEEP });
  }
  function click(e) {
    if (!erase || erase === 'keep' || !pixels || original) return;
    const clean = new Uint8ClampedArray(pixels.data);
    healSpots(clean, 4, pixels.width, pixels.height, edit.spots);
    onSpot(findSource(clean, 4, pixels.width, pixels.height, { ...place(e), r: erase }));
  }
  if (source.error && source.id === photo.id) return <p className="grade-photo error" role="alert">{source.error}</p>;
  const note = !wantsPeople ? '' : people.id !== photo.id ? 'Finding the people. The first time takes a little longer.' : people.error || (nobody ? 'No people found in this photo, so skin, face and background tools have no effect here.' : '');
  return (
    <>
      <div className={`grade-photo ${erase && !original ? 'erasing' : ''} ${erase === 'keep' ? 'painting' : ''}`} aria-busy={source.id !== photo.id}><canvas ref={canvas} role="img" aria-label={original ? 'Photo without the edit' : 'Photo with the edit'} onClick={click} onPointerDown={paint} onPointerMove={paint} /></div>
      {note && <p className="callout" role="status">{note}</p>}
    </>
  );
}

function Editor({ type, item, notify, setBusy }) {
  const [photos, setPhotos] = useState(item.photos);
  const [current, setCurrent] = useState(item.photos[0].id);
  const [edit, setEdit] = useState({ ...NEUTRAL, ...item.photos[0].edit });
  const [changed, setChanged] = useState(false);
  const [original, setOriginal] = useState(false);
  const [erase, setErase] = useState(0);
  const [match, setMatch] = useState(false);
  const [ticked, setTicked] = useState(() => new Set(item.photos.map((p) => p.id)));
  const [job, setJob] = useState(null);
  const [failed, setFailed] = useState([]);
  const [noBlur, setNoBlur] = useState([]);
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
    // An unsaved look stays, to try it on other photos. Erased spots always belong to one photo.
    setEdit((e) => (changed ? { ...e, spots: p.edit?.spots, keep: p.edit?.keep } : { ...NEUTRAL, ...p.edit }));
  }
  const tick = (id) => setTicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  async function fixThis() {
    try { change(autoFix((await openPhoto(photo)).pixels)); } catch (err) { setFailed([err.message]); }
  }
  /** Settings for one photo: its own spots, its own automatic light, and the outline of its people. */
  async function prepare(id, look, auto, leftOut) {
    const p = photos.find((x) => x.id === id);
    const from = look === NEUTRAL ? {} : id === current ? look : p.edit || {};
    const own = { ...look, spots: from.spots, keep: from.keep };
    if (auto) Object.assign(own, autoFix((await openPhoto(p)).pixels));
    if (!needsMask(own)) return { edit: own };
    const { share, faces, mask, keepSharp, maskPicture } = await peopleIn(p);
    // Nobody has looked at this photo with the blur, so it only gets one if a face is clearly there.
    if (id !== current && own.blur && faces < CLEAR_FACE && !own.keep?.length) {
      own.blur = 0;
      leftOut.push(number(id));
      if (!needsMask(own)) return { edit: own };
    }
    return share < NOBODY && !own.keep?.length ? { edit: { ...own, blur: 0, smooth: 0, faces: 0 } } : { edit: own, mask: maskPicture(keepSharp(mask, own.keep)) };
  }

  async function save(ids, look, matchTo, auto) {
    stop.current = false;
    setBusy(true);
    setFailed([]);
    setNoBlur([]);
    const errors = [];
    const leftOut = [];
    let done = 0;
    for (const id of ids) {
      if (stop.current) break;
      setJob({ done, total: ids.length });
      try {
        const saved = await api(`/admin/${type}/${item.id}/photos/${id}/edit`, { method: 'PUT', body: { ...await prepare(id, look, auto, leftOut), match_to: matchTo } });
        if (id === current) setEdit({ ...NEUTRAL, ...saved.edit });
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
    setNoBlur(leftOut);
    if (ids.includes(current) && !errors.length && done === ids.length) setChanged(false);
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
          <Preview photo={photo} edit={edit} original={original} erase={erase} onSpot={(spot) => change({ spots: [...(edit.spots || []), spot] })} onKeep={(k) => { setEdit((e) => ({ ...e, keep: [...(e.keep || []), k].slice(-300) })); setChanged(true); }} />
          <div className="actions">
            <span className="soft">Photo {number(current)} of {photos.length}. {changed ? 'This look is not saved yet.' : photo.edit ? 'Edited.' : 'Not edited.'}</span>
            <button type="button" className="button small quiet" aria-pressed={original} onClick={() => setOriginal(!original)}>{original ? 'Show the edit' : 'Show without the edit'}</button>
          </div>
        </div>
        <fieldset className="panel grade-tools" disabled={Boolean(job)}>
          <legend className="hidden-label">Colour settings</legend>
          <button type="button" className="button dark" onClick={fixThis}>Auto fix light and colour</button>
          <section>
            <h2>Erase spots</h2>
            <p className="soft">{erase && erase !== 'keep' ? 'Click a pimple, mark or speck in the photo to erase it.' : 'Choose a size, then click the spot in the photo.'}</p>
            <div className="filters" role="group" aria-label="Eraser size">
              {ERASERS.map(([label, r]) => <button key={label} type="button" aria-pressed={erase === r} onClick={() => { setErase(erase === r ? 0 : r); setOriginal(false); }}>{label}</button>)}
            </div>
            {edit.spots?.length > 0 && <button type="button" className="text-button" onClick={() => change({ spots: edit.spots.slice(0, -1) })}>Undo last spot ({edit.spots.length})</button>}
          </section>
          <div className="filters" role="group" aria-label="Ready-made looks">
            {Object.entries(LOOKS).map(([name, look]) => <button key={name} type="button" onClick={() => change({ ...NEUTRAL, smooth: edit.smooth, faces: edit.faces, blur: edit.blur, ...look })}>{name}</button>)}
          </div>
          {GROUPS.map(([title, sliders]) => (
            <section key={title}>
              <h2>{title}</h2>
              {Object.entries(sliders).map(([k, label]) => (
                <label key={k} className="slider"><span>{label}</span><output>{edit[k]}</output>
                  <input type="range" min={LIMITS[k][0]} max={LIMITS[k][1]} value={edit[k]} onChange={(e) => change({ [k]: Number(e.target.value) })} onDoubleClick={() => change({ [k]: 0 })} />
                </label>
              ))}
              {title === 'AI retouch' && edit.blur > 0 && (
                <>
                  <p className="soft">Check the blur before saving. If part of a person is blurred, paint over it.</p>
                  <div className="filters">
                    <button type="button" aria-pressed={erase === 'keep'} onClick={() => { setErase(erase === 'keep' ? 0 : 'keep'); setOriginal(false); }}>Keep sharp brush</button>
                    {edit.keep?.length > 0 && <button type="button" onClick={() => change({ keep: undefined })}>Clear painting</button>}
                  </div>
                </>
              )}
            </section>
          ))}
          <button type="button" className="text-button" disabled={isNeutral(edit)} onClick={() => change({ ...NEUTRAL, match: 0, spots: undefined, keep: undefined })}>Set everything to 0</button>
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
              <button type="button" className="button quiet" disabled={!chosen.length} onClick={() => save(chosen, edit, undefined, true)}>Auto fix each of {count(chosen.length)}</button>
              {edited.length > 0 && <button type="button" className="text-button danger" onClick={removeEdits}>Remove edit from {count(edited.length)}</button>}
            </div>
            <p className="soft">Auto fix each: every photo gets its own light and colour, together with your other settings. Erased spots stay on their own photo.{edit.blur > 0 && ' Background blur is only added to photos with a clear face. Look through them afterwards, because the AI can miss part of a person.'}</p>
            <label className="check"><input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} />Also bring the others closer to this photo's brightness (for photos taken in the same light)</label>
          </>
        )}
        {noBlur.length > 0 && <p className="callout" role="status">Background blur was left out of photo {noBlur.join(', ')}, because no clear face was found. Everything else was saved. To blur one yourself, open it and use the slider.</p>}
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

/** Admin tab: edit one photo, then give the same look to the others. */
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
        <div><h1>Photo editor</h1><p>Edit one photo, then apply the look to all. Your uploaded photos are kept, so you can undo at any time.</p></div>
        {item && (
          <label className="inline">Album <select value={value} onChange={choose} disabled={busy}>
            {groups.map(([t, label, items]) => <optgroup key={t} label={label}>{items.map((x) => <option key={x.id} value={`${t}/${x.id}`}>{x.title} ({x.photos.length})</option>)}</optgroup>)}
          </select></label>
        )}
      </div>
      {item ? <Editor key={`${value}:${item.photos.map((p) => p.version).join()}`} type={type} item={item} notify={notify} setBusy={setBusy} /> : <p className="empty">Add photos to a client gallery or a shoot first. Then edit them here.</p>}
    </>
  );
}
