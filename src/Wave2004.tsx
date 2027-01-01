import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as maplibregl from 'maplibre-gl';
import mapWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as LibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { usePlaybackClock } from './hooks/usePlaybackClock';
import { ReadingDialog } from './ReadingDialog';
import { manualLanguage } from './manual-content';
import { bearing } from './rehearsal';
import { ContourControl, addContours, registerHeights, showContourGround } from './heights';
import { CrowdLayer } from './CrowdLayer';
import { crowdAt, crowdRule, escape, type Streets } from './escape-crowd';
import { classroom } from './classroom';
import { RAMP, WaveSurfaceLayer } from './WaveSurfaceLayer';
import { BANG_NIANG, between, cellAt, floodedKm2, levelsAt, loadWave, localTime, type Plan, type Wave } from './wave-data';
import { parseBuildings } from './buildings';
import { street, runStreet, cameras } from './street-frame';
import { RehearsalGuide } from './RehearsalGuide';
import './wave-view.css';

maplibregl.setWorkerUrl(mapWorker);

const RATE = 60, LEAVE = [0, 10, 20, street.delayMinutes], PACES = [classroom.slow, classroom.walk, classroom.run];
const line = (coordinates: [number, number][]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } });
const collect = <T extends GeoJSON.Geometry>(features: GeoJSON.Feature<T>[]) => ({ type: 'FeatureCollection' as const, features });

export default function Wave2004({ active }: { active: boolean }) {
  const language = manualLanguage(location.search, navigator.language), th = language === 'th';
  const t = (en: string, thai: string) => th ? thai : en;
  const [wave, setWave] = useState<Wave>(), [plan, setPlan] = useState<Plan>(), [streets, setStreets] = useState<Streets>(), [failed, setFailed] = useState<'data' | 'map'>();
  const [attempt, setAttempt] = useState(0), [ready, setReady] = useState(false);
  const [leave, setLeave] = useState(0), [pace, setPace] = useState(PACES[0]), [face, setFace] = useState<'wave' | 'sites'>('wave');
  const host = useRef<HTMLDivElement>(null), map = useRef<LibreMap | null>(null), layer = useRef<WaveSurfaceLayer | null>(null), crowd = useRef<CrowdLayer | null>(null);
  const [streetView,setStreetView] = useState(false), [streetError,setStreetError] = useState(false);
  const [walkStart,setWalkStart] = useState<number>();
  const [elevation,setElevation] = useState<number>();
  const [submerged,setSubmerged] = useState(false);
  const [view,setView] = useState(street);
  const lens = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof import('./street-scene').createStreet> | null>(null);
  const begun = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    let disposed = false;
    const timer = setTimeout(() => abort.abort(), 45000);
    setFailed(undefined);
    const read = <T,>(url: string) => fetch(url, { signal: abort.signal }).then(r => { if (!r.ok) throw new Error('File unavailable'); return r.json() as Promise<T>; });
    Promise.all([loadWave('/data/khao-lak-2004-wave.bin', abort.signal), read<Plan>('/data/khao-lak-plan.json'), read<Streets>('/data/khao-lak-crowd.json')])
      .then(([w, p, s]) => {
        if (disposed) return;
        setWave(w); setPlan(p); setStreets(s);
      }).catch(() => {
        abort.abort();
        if (!disposed) setFailed('data');
      }).finally(() => clearTimeout(timer));
    return () => { disposed = true; clearTimeout(timer); abort.abort(); };
  }, [attempt]);

  const story = useMemo(() => {
    if (!wave) return;
    const sea = levelsAt(wave, cellAt(wave, ...BANG_NIANG)!), land = floodedKm2(wave), most = Math.max(...land);
    const at = (i: number) => wave.times[Math.max(0, i)];
    const lands = land.findIndex(v => v > .02), low = Math.min(...sea.slice(0, lands));
    return { sea, land, turns: at(sea.slice(0, lands).reduce((last, v, i) => v < low + .1 ? i : last, 0)), falls: at(sea.findIndex(v => v < -.1)), lands: at(lands), widest: at(land.indexOf(most)), most, start: wave.times[0], end: wave.times[wave.times.length - 1] };
  }, [wave]);
  const start = story?.start ?? 0, duration = story ? story.end - story.start : 0;
  const setOff = (story?.falls ?? 0) + leave * 60;
  // Water can reach people on the way or at a site: arriving is not the same as being safe.
  const group = useMemo(() => wave && streets && story ? escape(streets, wave, setOff, pace, crowdRule.people, plan?.sites.map(s => s.at)) : undefined, [wave, streets, plan, story, setOff, pace]);
  const contact = useMemo(() => {
    if (!group) return;
    const index=group.counts.findIndex(row=>row.met>0);
    return index<0 ? undefined : group.times[index];
  },[group]);
  const places = useMemo(() => new Float64Array(crowdRule.people * 3), []);
  const stride = useMemo(() => new Float32Array(crowdRule.people * 3), []);
  const draw = (at: number) => {
    if (!group || !streets) return;
    const people = crowdAt(group, streets, at, places, streetView ? stride : undefined);
    if (streetView) {
      const under=scene.current?.draw(at,people,pace,stride,walkStart===undefined?undefined:at-walkStart) ?? false;
      const ground=Math.round(Number(lens.current?.dataset.ground));
      if(Number.isFinite(ground)&&ground!==elevation)setElevation(ground);
      if(under!==submerged)setSubmerged(under);
    }
    else { layer.current?.show(at); crowd.current?.show(people); }
  };
  const clock = usePlaybackClock({ rate: streetView ? 1 : RATE, duration, updateWater: false, drawCamera: s => draw(start + s) });
  const now = start + clock.seconds;
  // Begin at the modeled drawdown rather than showing the final outcome.
  useEffect(() => { if (story && !begun.current) clock.seek(story.falls - story.start); }, [story]);
  const redraw = useRef(() => draw(now));
  redraw.current = () => draw(now);
  useEffect(() => { if (!clock.isPlaying) draw(now); }, [now, ready, group, streetView, clock.isPlaying,walkStart]);
  useEffect(() => {
    const canvas = lens.current;
    if (!streetView || !wave || !streets || !canvas) return;
    let closed = false;
    const fail = () => {
      if (closed) return;
      clock.pause(); setStreetView(false); setStreetError(true);
    };
    canvas.addEventListener('webglcontextlost', fail);
    const controller = new AbortController();
    const area = 'khao-lak-' + view.area;
    const buildings = fetch('/data/buildings-'+area+'.json', {signal:controller.signal})
      .then(r=>r.json()).then(data=>parseBuildings(data,area)).catch(()=>undefined);
    Promise.all([import('./street-scene'),buildings]).then(([{createStreet},pack]) => {
      if (closed) return;
      scene.current = createStreet(canvas,wave,streets,view,pack);
      redraw.current();
    }).catch(fail);
    return () => {
      closed = true; controller.abort(); canvas.removeEventListener('webglcontextlost',fail);
      scene.current?.dispose(); scene.current = null;
    };
  }, [streetView,wave,streets,view]);
  const switchView = (run = false) => {
    clock.pause(); setWalkStart(undefined); setStreetError(false);
    if (streetView && !run) { setStreetView(false); return; }
    setFace('wave');
    if (run) { setView(runStreet); setLeave(street.delayMinutes); setPace(classroom.run); }
    if (!begun.current || run) clock.seek((run ? runStreet : view).cue - start);
    begun.current = true;
    setStreetView(true);
  };
  useEffect(() => {
    if (!active) clock.pause();
    const stop = () => { if (document.hidden || document.querySelector('dialog[open]')) clock.pause(); };
    const dialogs = new MutationObserver(stop); dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', stop);
    return () => { dialogs.disconnect(); document.removeEventListener('visibilitychange', stop); };
  }, [active]);

  useEffect(() => {
    if (!wave || !plan || !host.current) return;
    registerHeights(); setReady(false);
    const width = host.current.clientWidth, phone = width < 600; let m: LibreMap;
    const view = { center: (phone ? [98.2505, 8.664] : [98.2545, 8.6725]) as [number, number], zoom: phone ? 13.1 + Math.min(0, Math.log2(width / 366)) : 13.35, pitch: 50, bearing: 88 };
    try {
      m = new maplibregl.Map({ container: host.current, pixelRatio: Math.min(2, Math.max(1, window.devicePixelRatio || 1)), ...view, minZoom: 10, maxZoom: 17, maxPitch: 75, renderWorldCopies: false, attributionControl: false,
        style: { version: 8, sources: {
          aerial: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18 },
          dem: { type: 'raster-dem', tiles: ['heights://khaolak/{z}/{x}/{y}'], encoding: 'terrarium', tileSize: 256, minzoom: 5, maxzoom: 13 } },
          layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#a3ab97' } }, { id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': .5, 'hillshade-shadow-color': '#70776b', 'hillshade-highlight-color': '#e9e9df', 'hillshade-accent-color': '#8f978a' } }, { id: 'aerial', type: 'raster', source: 'aerial', paint: { 'raster-saturation': -.45, 'raster-brightness-min': .12 } }],
          sky: { 'sky-color': '#dfe6e4', 'horizon-color': '#f1f2ec', 'fog-color': '#f1f2ec', 'fog-ground-blend': .7, 'horizon-fog-blend': .7 },
          terrain: { source: 'dem', exaggeration: 1 } } });
    } catch { setFailed('map'); return; }
    map.current = m;
    const reportBearing=()=>{m.getContainer().dataset.bearing=String(m.getBearing())};
    reportBearing();
    m.on('rotateend',reportBearing);
    m.scrollZoom.disable();
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new ContourControl(t('Contour map or photograph', 'แผนที่เส้นชั้นความสูงหรือภาพถ่าย'), plain => showContourGround(m, plain)), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-left');
    const markers = plan.sites.map((site, i) => {
      const el = document.createElement('span'); el.className = 'wave-site'; el.dataset.kind = site.kind; el.textContent = String(i + 1);
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', `${i + 1}: ${th ? site.th : site.en}`); el.title = `${site.th} · ${site.en}`;
      return new maplibregl.Marker({ element: el, anchor: site.kind === 'building' ? 'top-right' : 'bottom-left', opacityWhenCovered: '1' }).setLngLat(site.at).addTo(m);
    });
    m.once('style.load', () => {
      const side = 24, pixels = new Uint8Array(side * side * 4);
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        const d = Math.abs(y - (5 + Math.abs(x - 11.5))); if (y < 19 && d < 4.2) pixels.set(d < 2.6 ? [245, 158, 11, 255] : [24, 28, 28, 255], (y * side + x) * 4);
      }
      m.addImage('ddpm-arrow', { width: side, height: side, data: pixels });
      m.addSource('zone', { type: 'geojson', data: collect(plan.zone.map(line)) });
      m.addSource('paths', { type: 'geojson', data: collect(plan.routes.map(r => line(r.path))) });
      m.addSource('arrows', { type: 'geojson', data: collect(plan.arrows.map(([a, b]) => ({ type: 'Feature' as const, properties: { heading: bearing(a, b) }, geometry: { type: 'Point' as const, coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } }))) });
      addContours(m, 'khaolak');
      const surface = new WaveSurfaceLayer(wave, () => setFailed('map')); m.addLayer(surface); layer.current = surface;
      m.addLayer({ id: 'zone', type: 'line', source: 'zone', paint: { 'line-color': '#fafaf7', 'line-width': 1.6, 'line-dasharray': [3, 2.5] } });
      m.addLayer({ id: 'path-edge', type: 'line', source: 'paths', paint: { 'line-color': '#181c1c', 'line-width': 5 } });
      m.addLayer({ id: 'paths', type: 'line', source: 'paths', paint: { 'line-color': '#fafaf7', 'line-width': 2.4 } });
      m.addLayer({ id: 'arrows', type: 'symbol', source: 'arrows', layout: { 'icon-image': 'ddpm-arrow', 'icon-size': .85, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true } });
      const people = new CrowdLayer(wave); m.addLayer(people); crowd.current = people;
      setReady(true);
    });
    m.on('dragstart', clock.pause);
    m.getCanvas().addEventListener('webglcontextlost', () => { clock.pause(); setFailed('map'); });
    const size = new ResizeObserver(() => m.resize()); size.observe(host.current);
    return () => { size.disconnect(); markers.forEach(k => k.remove()); m.remove(); map.current = null; layer.current = null; crowd.current = null; };
  }, [wave, plan, attempt]);

  const end = group?.counts.at(-1), live = group?.counts[Math.max(0, Math.min(group.counts.length - 1, Math.floor((now - start) / crowdRule.snap)))];
  const n = (v = 0) => v.toLocaleString('en');

  if (failed === 'data') return <div className="wave-view"><p role="alert">{t('The 2004 reconstruction did not load.', 'โหลดแบบจำลองปี 2547 ไม่สำเร็จ')} <button type="button" onClick={() => setAttempt(n => n + 1)}>{t('Try again', 'ลองใหม่')}</button></p></div>;
  const frame = wave && between(wave, now), read = (v: number[]) => frame ? v[frame.a] + (v[frame.b] - v[frame.a]) * frame.t : 0;
  const sea = story ? read(story.sea) : 0, land = story ? read(story.land) : 0;
  const state = !story ? t('Loading the wave…', 'กำลังโหลดคลื่น…')
    : now < story.falls ? t('The sea is at its usual level.', 'ทะเลอยู่ที่ระดับปกติ')
    : now < story.lands && now >= story.turns ? t(`Sea rising · ${sea.toFixed(1)} m vs mean`, `น้ำขึ้น · ${sea.toFixed(1)} ม. เทียบระดับเฉลี่ย`)
    : now < story.lands ? t(`Sea retreat · ${Math.abs(sea).toFixed(1)} m below mean`, `ทะเลกำลังลดลง ต่ำกว่าปกติ ${Math.abs(sea).toFixed(1)} ม.`)
    : t(`${land.toFixed(land < .1 ? 2 : 1)} km² of land flooded.`, `น้ำท่วมแผ่นดิน ${land.toFixed(land < .1 ? 2 : 1)} ตร.กม.`);
  const play = () => { if (clock.isPlaying) return clock.pause(); if (!begun.current) { begun.current = true; clock.seek((story?.falls ?? start)-start); } clock.start(); };
  function replay(at:number) {
    clock.pause();
    begun.current=true;
    setFace('wave'); setStreetView(false); setWalkStart(undefined);
    clock.seek(at-start);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) clock.start();
  }
  const W = 300, H = 60, y = (v: number) => H * (7.5 - v) / 14.5, x = (s: number) => W * (s - start) / Math.max(1, duration);
  const range = ([a, b]: [number, number]) => a === b ? a.toFixed(b ? 1 : 0) : `${a.toFixed(a ? 1 : 0)}–${b.toFixed(1)}`;

  const key = <p className="wave-key"><span className="wave-ramp" style={{ background: `linear-gradient(90deg,${RAMP.map(([, c]) => c).join(',')})` }} aria-hidden="true" /><span>{t('Water height −3 to 8 m', 'ระดับน้ำ −3 ถึง 8 ม.')}</span></p>;
  const legend = <p className="wave-lines"><span data-line="arrow">{t('DDPM arrow', 'ลูกศร ปภ.')}</span><span data-line="path">{t('our route', 'เส้นทางที่เราคำนวณ')}</span><span data-line="zone">{t('DDPM risk area', 'พื้นที่เสี่ยง ปภ.')}</span><span data-line="contour">{t('ground height, contour', 'เส้นชั้นความสูง')}</span></p>;
  const sources = (label: string) => <ReadingDialog language={language} title={t('Sources and limits', 'ที่มาและข้อจำกัด')} triggerLabel={label} className="wave-sources">{legend}{key}<Method th={th} /></ReadingDialog>;
  // Site readings are for the whole event, so this tab needs no clock running, but it does need every numbered site on the map.
  function walk(){
    if(walkStart!==undefined){clock.pause();setWalkStart(undefined);return;}
    setWalkStart(clock.seconds>=duration ? start : now);
    clock.start();
  }
  const showSites = () => {
    setFace('sites'); setStreetView(false); clock.pause();
    const m = map.current, at = plan?.sites.map(s => s.at) ?? [];
    if (!m || !at.length) return;
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    if (at.every(p => { const q = m.project(p); return q.x > 24 && q.x < w - 24 && q.y > 24 && q.y < h - 24; })) return;
    const lng = at.map(p => p[0]), lat = at.map(p => p[1]);
    m.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: { top: h * .4, bottom: 40, left: 28, right: 52 }, bearing: m.getBearing(), pitch: m.getPitch() });
  };

  return <section className="wave-view" lang={language} aria-label={t('The 2004 tsunami at Khao Lak and the DDPM evacuation plan', 'สึนามิปี 2547 ที่เขาหลัก กับแผนอพยพของ ปภ.')} data-ready={ready} data-hierarchy>
    <div className="wave-stage">
      <div className="wave-map" style={{visibility: streetView ? 'hidden' : 'visible'}} ref={host} role="application" aria-label={t('3D map of Bang Niang and Khuk Khak', 'แผนที่สามมิติ บางเนียงและคึกคัก')} />
      {streetView && <canvas key={view.eye} ref={lens} className="street-eye" tabIndex={0}
        aria-label={t('Modelled street at eye level. Drag or use left and right arrows to turn.', 'ถนนจำลองระดับสายตา ลากหรือกดลูกศรซ้ายขวาเพื่อหันมอง')}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) scene.current?.turn(e.movementX*.006); }}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); scene.current?.turn(e.key === 'ArrowLeft' ? .15 : -.15); }
        }} />}
      <div className="wave-tools">
      <div className="wave-camera">
        <button type="button" disabled={!group} onClick={() => switchView()}>{streetView ? t('Map','แผนที่') : t('Street view','ระดับถนน')}</button>
        {!streetView && <button type="button" className="rotate-terrain" disabled={!ready}
          onClick={()=>{const m=map.current;if(m)m.rotateTo(m.getBearing()+45,{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:450})}}
          aria-label={t('Rotate terrain 45 degrees','หมุนภูมิประเทศ 45 องศา')}>{t('Rotate','หมุน')}</button>}
        {streetView && <button type="button" aria-label={t('Switch street towards site ', 'เปลี่ยนถนนไปจุดที่ ') + (view.site === 5 ? 2 : 5)} onClick={() => {
          clock.pause(); setWalkStart(undefined); setView(cameras[(cameras.indexOf(view)+1)%cameras.length]);
        }}>{t('Site','จุด')} {view.site} ⇄</button>}
        {streetView && <button type="button" className="street-walk" data-walking={walkStart!==undefined} onClick={walk}
          title={walkStart===undefined ? t('Follow the practice street at the selected pace. Drag to look around.', 'เคลื่อนตามถนนด้วยความเร็วที่เลือก ลากเพื่อมองรอบตัว') : t('Return to the fixed camera and pause','กลับไปที่กล้องเดิมและหยุด')}>
          {walkStart===undefined?(pace===classroom.run?t('Run','วิ่ง'):t('Walk','เดิน')):t('Exit','ออก')}</button>}
        <button type="button" disabled={!group} onClick={() => switchView(true)}
          title={t('Leave 30 minutes after the sea falls at 3 m/s', 'ออกหลังน้ำลด 30 นาที ที่ 3 ม./วิ')}>{t('Load demo','โหลดตัวอย่าง')}</button>
        <span>{streetView && <>{submerged ? t('Camera underwater','กล้องอยู่ใต้น้ำ') : walkStart!==undefined && elevation!==undefined ? t(`Ground ≈${elevation} m`,`พื้น ≈${elevation} ม.`) : t('1× · Drag','1× · ลาก')}<br /></>}© Esri, OSM{!streetView && ', DDPM'}</span>
      </div>
      <div className="wave-faces" role="group" aria-label={t('Panel', 'ข้อมูล')}>
        <button type="button" aria-pressed={face === 'wave'} onClick={() => setFace('wave')}>{t('People', 'อพยพ')}</button>
        <button type="button" aria-pressed={face === 'sites'} onClick={showSites}>{t('Sites', 'จุด ปภ.')}</button>
        {sources(t('Key & sources', 'ที่มาและคำอธิบาย'))}
      </div>
      </div>
      {streetError && <p role="alert" className="wave-nomap">{t('Street view unavailable. Try again or use the map.', 'เปิดภาพถนนไม่ได้ ลองอีกครั้งหรือใช้แผนที่')}</p>}
      {!streetView && failed === 'map' && <p className="wave-nomap" role="alert">{t('This device cannot draw the 3D map. The times and site readings still work.', 'อุปกรณ์นี้แสดงแผนที่สามมิติไม่ได้ แต่ยังดูเวลาและค่าของแต่ละจุดได้')}</p>}
    </div>
    <div className="wave-panel" data-face={face}>
      <header className="wave-clock">
        {story ? <RehearsalGuide th={th} now={now} falls={story.falls} turns={story.turns} lands={story.lands}
          departure={setOff} contact={contact} slowed={live?.slowed??0} moving={live?.walking??0}
          pause={clock.pause} replay={replay} run={()=>switchView(true)} /> : <b>–:–</b>}
        <p><small>{streetView ? t('2004 model · Illustrative heights','แบบจำลองปี 2547 · ความสูงอาคารสมมติ') : t('26 Dec 2004, computer model', '26 ธ.ค. 2547 แบบจำลอง')}</small><span data-rank="2">{state}</span></p>
      </header>
      <div className="wave-play">
        <button type="button" className="primary" onClick={play} disabled={!story}>{clock.isPlaying ? t('Pause', 'หยุด') : t('Play', 'เล่น')}</button>
        <div className="wave-tide" style={{ '--at': `${100 * clock.seconds / Math.max(1, duration)}%` } as CSSProperties}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2={W} y1={y(0)} y2={y(0)} />
            {story && wave && <path d={story.sea.map((v, i) => `${i ? 'L' : 'M'}${x(wave.times[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('')} />}
          </svg>
          <input type="range" min={0} max={duration} step={1} value={clock.seconds} disabled={!story} aria-label={t('Time', 'เวลา')} aria-valuetext={`${localTime(now)}. ${state}`}
            onChange={e => { begun.current = true; clock.pause(); clock.seek(Number(e.target.value)); }} />
          {story && <p className="wave-marks" aria-hidden="true"><span style={{ left: `${x(story.falls) / 3}%` }}>{localTime(story.falls)} {t('sea falls', 'น้ำลด')}</span><span style={{ left: `${x(story.lands) / 3}%` }}>{localTime(story.lands)} {t('on land', 'ขึ้นฝั่ง')}</span></p>}
        </div>
      </div>
      <div className="wave-walk">
        <h2>{end && t(`By the end, water reaches ${n(end.met)} of ${n(crowdRule.people)}${end.atSite ? `, ${n(end.atSite)} at a site` : ''}.`, `เมื่อจบ น้ำถึง ${n(end.met)} จาก ${n(crowdRule.people)} คน${end.atSite ? ` อยู่ที่จุดอพยพ ${n(end.atSite)}` : ''}`)}</h2>
        <div className="wave-choices">
          <label>{t('Leave', 'ออกเดิน')} <select value={leave} onChange={e => { clock.pause(); setLeave(Number(e.target.value)); }}>{LEAVE.map(v => <option key={v} value={v}>{v ? t(`${v} min after`, `ช้าไป ${v} นาที`) : t('as the sea falls', 'ทันทีที่น้ำลด')}</option>)}</select></label>
          <label>{t('Pace', 'ความเร็ว')} <select value={pace} onChange={e => { clock.pause(); setWalkStart(undefined); setPace(Number(e.target.value)); }}>{PACES.map(v => <option key={v} value={v}>{v} {t('m/s', 'ม./วิ')}{v === classroom.run ? t(' run',' วิ่ง') : v === classroom.slow ? t(' slower', ' ช้า') : ''}</option>)}</select></label>
        </div>
        <p className="wave-count wave-lines"><strong>{t('Now','ขณะนี้')}</strong>{live && ([['inside', live.inside, t('not left', 'ยังไม่ออก')], ['walker', live.walking, t('on route','บนเส้นทาง')], ['arrived', live.arrived, t('at a site', 'ถึงจุด')], ['met', live.met, t('in water', 'น้ำถึงตัว')]] as const).map(([state, count, label]) => <span key={state} data-line={state}>{n(count)} {label}</span>)}</p>
      </div>
      <div className="wave-sites">
        <h2>{t('Water at the official sites', 'น้ำที่จุดอพยพของ ปภ.')}</h2>
        <table aria-label={t('Water at the official sites', 'น้ำที่จุดอพยพของ ปภ.')}><thead><tr><th scope="col">{t('Metres above ground', 'เมตรเหนือพื้นดิน')}</th><th scope="col">{t('At site', 'ที่จุด')}</th><th scope="col">{t('Within 60 m', 'ในระยะ 60 ม.')}</th></tr></thead>
          <tbody>{plan?.sites.map((s, i) => <tr key={s.id}><th scope="row"><i data-kind={s.kind} aria-hidden="true">{i + 1}</i>{th ? s.th : s.en}</th><td>{range(s.waterM)}</td><td>{range(s.within60M)}</td></tr>)}</tbody></table>
        <p>{t('Published earthquake source, then the same source raised by a third. Neither is a maximum.', 'ค่าจากแหล่งกำเนิดตามงานวิจัย และเมื่อเพิ่มขนาดแหล่งกำเนิดอีกหนึ่งในสาม ไม่ใช่ค่าสูงสุดทั้งคู่')}</p>
      </div>
      <footer>
        {streetView ? <p className="street-credit">{t('Eye level 1.65 m · Moving figures only · © OpenStreetMap contributors', 'ระดับสายตา 1.65 ม. · เฉพาะคนที่เคลื่อนที่ · © OpenStreetMap')}</p> : <>
        {legend}
        {key}</>}
        {sources(t('Sources and limits', 'ที่มาและข้อจำกัด'))}
      </footer>
      <p className="wave-safety">{t('Not a forecast, a warning or a safety limit. If the sea draws back or the ground shakes, go high and inland. DDPM 1784.', 'ไม่ใช่คำพยากรณ์ คำเตือน หรือเส้นเขตปลอดภัย ถ้าน้ำทะเลลดหรือแผ่นดินไหว ให้ขึ้นที่สูงและออกห่างทะเล ปภ. โทร 1784')}</p>
    </div>
  </section>;
}

function Method({ th }: { th: boolean }) {
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text} ↗</a>;
  return th ? <div lang="th">
    <h3>คลื่น</h3><p>คำนวณการไหลของน้ำจากแผ่นดินไหวถึงชายฝั่งด้วยสมการคลื่นน้ำตื้น ใช้แหล่งกำเนิดห้าส่วนของ Grilli และคณะ (2007) ตาม{link('https://www.dhigroup.com/upload/publications/mike21/Luger_2010.pdf', 'ตารางของ Luger และ Harris')} เวลาเริ่มของแต่ละส่วนและการวัดความลึกจากกึ่งกลางรอยเลื่อนเป็นข้อสมมติ</p>
    <h3>ตรวจกับของจริง</h3><p>เทียบกับระดับน้ำที่วัดได้หลังเหตุการณ์ 32 จุดจาก{link('https://www.ngdc.noaa.gov/hazel/view/hazards/tsunami/runup-search', 'ฐานข้อมูล NOAA')} แบบจำลองต่ำกว่าค่าที่วัดได้โดยเฉลี่ยราวหนึ่งในสี่ อีก 12 จุดไม่มีน้ำในแบบจำลองอยู่ใกล้ จึงไม่ได้นับรวม เวลาคลื่นถึงฝั่งยังไม่ได้ตรวจยืนยัน ที่ภูเก็ตเครื่องวัดเริ่มขยับนาทีที่ 116 โดยน้ำลดก่อน แต่แบบจำลองมีน้ำขึ้น 10 ซม. นาทีที่ 66 จุดที่สูงมากเฉพาะที่ เช่น 15.8 ม. ที่บ้านน้ำเค็ม แบบจำลองไม่ถึง</p>
    <h3>ภูมิประเทศ</h3><p>พื้นดินต่ำกว่า 10 ม. จาก {link('https://doi.org/10.4121/21997565', 'DeltaDTM')} ซึ่งหักความสูงต้นไม้และอาคารแล้ว ที่สูงกว่านั้นจาก Copernicus GLO-30 พื้นทะเลจาก NOAA ใกล้ฝั่งค่อนข้างหยาบ ความสูงบนแผนที่ไม่ได้ขยาย เส้นชั้นความสูงตัดจากข้อมูลชุดเดียวกันนี้ ช่องละ 30 ม. จึงไม่ใช่ผลสำรวจ เหนือ 10 ม. อาจรวมความสูงของยอดไม้</p>
    <h3>แผนอพยพ</h3><p>จุดอพยพ ลูกศร และพื้นที่เสี่ยง อ่านจากแผนที่ ปภ. PG_6 และ PG_7 (สร้าง 9 พฤษภาคม 2568) เส้นทางสีขาวเป็นทางเดินสั้นที่สุดบน OpenStreetMap จากลูกศรส่วนใหญ่ไปยังจุดที่ใกล้ที่สุด ปภ. พิมพ์เฉพาะลูกศร ไม่ได้พิมพ์เส้นเหล่านี้ และยังไม่มีการสำรวจภาคสนาม ลูกศรสามอันไม่มีเส้น</p>
    <h3>ระดับถนน</h3><p>กดเดินหรือวิ่งเพื่อเคลื่อนกล้องตามแนวถนนด้วยความเร็วที่เลือก สูงสุด 96 ม. กล้องไม่ได้คาดการณ์ความเร็วของคุณขณะติดคิว ลากเพื่อมองรอบตัว กดหยุดเพื่อหยุดทั้งกล้องและเวลา ระดับพื้นประมาณจากข้อมูลระดับสูงกริด 30 ม. เดียวกับแบบจำลองน้ำ ไม่ใช่คำแนะนำเส้นทาง แนวอาคารมาจาก OpenStreetMap ปัจจุบัน ความสูง รูปด้าน ต้นไม้และอุปกรณ์ริมถนนเป็นภาพสมมติ ไม่มีผลต่อการคำนวณน้ำหรือคน กดปุ่มจุดเพื่อสลับกล้องทั้งสี่มุม ใช้ภาพพื้นผิวจาก Esri เมื่อโหลดได้ จากระดับสายตา 1.65 ม. (© OpenStreetMap) มองย้อนตามถนนไปหาคนที่กำลังเคลื่อนที่ ตัวอย่างวิ่งสมมติความเร็ว 3 ม./วิ ออกหลังน้ำลด 30 นาที บนถนนไปจุดที่ 2 ผิวน้ำคำนวณระหว่างกริด 30 ม. ภาพแสดงเฉพาะคนที่เคลื่อนที่ ใช้อ่านความลึกเฉพาะจุดหรือผลของแต่ละคนไม่ได้</p>
    <h3>คนหนีน้ำ</h3><p>5,000 คนเป็นจำนวนสมมติ ไม่ใช่จำนวนประชากร แบ่งตามพื้นที่อาคาร 1,676 หลังบน OpenStreetMap ในเขตเสี่ยงของ ปภ. จุดบนแผนที่คือถนนใกล้อาคาร ไม่ใช่ตัวอาคาร คนทยอยออกในช่วง 10 นาที บวกเวลาเดินถึงถนน แล้วเดินทางสั้นที่สุดไปยังถนนที่ใกล้จุดอพยพที่ใกล้ที่สุดโดยไม่เปลี่ยนใจ คนที่ไปถึงแล้วนับว่าน้ำถึงตัวด้วยถ้าพื้นที่จุดนั้นท่วม ถนนกว้าง 1.5–8 ม. ตามประเภทถนน ซึ่งเป็นค่าสมมติ รับคนได้ 4 คนต่อตารางเมตร ยิ่งแน่นยิ่งเดินช้าตามสูตรของ Weidmann (1993) และคนข้างหลังต้องรอ ทางเดินที่คำนวณไปทางเดียวกับลูกศร ปภ. 16 จาก 22 อัน “ทันทีที่น้ำลด” คือเมื่อน้ำในแบบจำลองนอกบางเนียงต่ำกว่าปกติ 10 ซม. ซึ่งคนจริงอาจไม่สังเกตเห็น นับว่าน้ำถึงตัวเมื่อน้ำลึก 10 ซม. ไม่ได้หมายความว่าเสียชีวิต</p>
    <h3>สิ่งที่ไม่ได้รวม</h3><p>น้ำขึ้นน้ำลงของวันนั้น สิ่งปลูกสร้างและต้นไม้ในปี 2547 เศษซาก และการจราจร ภาพนี้คือเหตุการณ์เดียวในอดีต ครั้งต่อไปอาจสูงกว่าหรือมาเร็วกว่า</p>
  </div> : <div>
    <h3>The wave</h3><p>Water flow computed from the earthquake to the shore with the shallow-water equations. The earthquake is the five-part source of Grilli and others (2007), as {link('https://www.dhigroup.com/upload/publications/mike21/Luger_2010.pdf', 'tabulated by Luger and Harris')}. The start time of each part, and measuring depth at the middle of the fault, are assumptions.</p>
    <h3>Checked against 2004</h3><p>Compared with 32 water heights measured after the event, from the {link('https://www.ngdc.noaa.gov/hazel/view/hazards/tsunami/runup-search', 'NOAA database')}. The model is about a quarter lower on average. Another 12 places had no modelled water nearby and are not counted. Arrival time is not confirmed: the Phuket tide gauge first moved at 116 minutes, downward; the model first shows a 10 cm rise there at 66. It misses very high local readings, such as 15.8 m at Ban Nam Khem.</p>
    <h3>The ground</h3><p>Below 10 m, {link('https://doi.org/10.4121/21997565', 'DeltaDTM')}, which removes trees and buildings. Higher ground is Copernicus GLO-30. The seabed is NOAA’s and is coarse close to shore. Heights on the map are not exaggerated. The contour lines are cut from this same 30 m data, so they are not a survey, and above 10 m they can follow the treetops.</p>
    <h3>The plan</h3><p>Sites, arrows and the risk area are read from DDPM sheets PG_6 and PG_7, created 9 May 2025. White lines are the shortest mapped walks on OpenStreetMap from most of the arrows to the nearest site. DDPM prints the arrows, not these lines, and nobody has surveyed them. Three arrows have no line.</p>
    <h3>Street view</h3><p>Walk or Run moves the camera up to 96 m along the mapped network at the selected pace. The camera does not predict your progress in a queue. Drag to look around. Pause stops both playback and camera motion. Ground is interpolated from the same 30 m elevation grid as the water model. The camera path is illustrative and gives no directions. Building footprints come from modern OpenStreetMap data. Building heights, facades, trees and street furniture are illustrative. They have no effect on the water or crowd model. The site button cycles through four cameras. Esri World Imagery supplies surface detail when available. The camera is 1.65 m above the mapped road (© OpenStreetMap contributors) and looks back along a mapped road towards people approaching it. Load demo sets an assumed 3 m/s pace and a 30-minute delay after drawdown, on the road to site 2. The surface is interpolated between 30 m grid cells. Figures show moving people only. Local depth and individual outcomes cannot be read from this illustration.</p>
    <h3>The people</h3><p>5,000 is an assumed number, not a population. They are shared between 1,676 OpenStreetMap buildings in the DDPM risk area by footprint. Dots stand on the street by the building, not inside it. People set off over 10 minutes, plus the walk to the street, and take the shortest mapped walk to the street beside the nearest site, without changing their mind. People already there count as reached if the ground at that site floods. Street widths of 1.5 to 8 m are assumed from the road type. A street holds 4 people per square metre; people slow as it fills (Weidmann, 1993) and those behind wait. These walks go the same way as 16 of the 22 DDPM arrows. “As the sea falls” is when the modelled sea off Bang Niang is 10 cm below normal, which people may not notice. Reached means 10 cm of modelled water. It does not mean a death.</p>
    <h3>Left out</h3><p>That day’s tide, the buildings and trees of 2004, debris and traffic. This is one past event. The next could be higher or faster.</p>
  </div>;
}
