import { ROKEHAN_STUDIO } from './scene-credit';
import { ClassroomLesson } from './ClassroomLesson';
import { classroom, classroomFromSearch, classroomLink, type ClassroomRun } from './classroom';
import { DockControls } from './BannerDock';
import { ReadingDialog } from './ReadingDialog';
import { ExerciseMethod } from './ExerciseMethod';
import { TechnicalData } from './TechnicalData';
import { PagedFlow } from './PagedFlow';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import terrainWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(terrainWorker);
// MapLibre shares 16 image slots across all sources. A slow imagery server held all 16,
// so the elevation tiles were not even requested and terrain startup stalled for 20-30 s.
// With more slots the browser's own per-host queue applies, so slow imagery no longer
// blocks the elevation host.
maplibregl.setMaxParallelImageRequests(32);
import { ReplayWaterLayer } from './ReplayWaterLayer';
import { RisingWaterLayer, groundAt, loadGround, type GroundGrid } from './rising-water';
import { ContourControl, DEEPEST, addContours, registerHeights, showContourGround } from './heights';
import { usePlaybackClock } from './hooks/usePlaybackClock';
import { useTerrainWater } from './useTerrainWater';
import { TimeScrubber } from './TimeScrubber';
import { buildingAreaId, parseBuildings, buildingDisplay, cameraStep, EYE_HEIGHT_M, type BuildingPack } from './buildings';
import { StudyMap } from './Map';
import { CameraSymbol } from './CameraSymbol';
import { WalkthroughCoach } from './WalkthroughCoach';
import { manualLanguage } from './manual-content';
import { SunIndicator } from './SunIndicator';
import type { CoastalRegion } from './research';
import { areaPacks, alongRoute, bearing, routeChainage, walkerProgress, walkerSchedule, nextTurn, routeArrows, demonstrationLevel, parseHazardReplay, type HazardReplay } from './rehearsal';
import { simulate, frame, arrivalBy, crowdAlong, crowdAlongPeak, crowdHistory, elevation, parseExerciseRoutes, parseTerrainGrid, type RouteData, type TerrainGrid, type Coord } from './crowd';
import { paceLines, segmentWaits, speedForSeconds, bottleneckSummaries } from './escape-timing';
import { waitClock } from './viz';
import { PaceRuler, ProfileQueue, StackBar, StackHistory } from './charts';
import { EscapeGuide, EscapeMethod, EscapePlayback, type EscapeGuideProps } from './EscapeGuide';
import { WarningLesson } from './WarningLesson';
import { rokehanScene, sceneTimeOfDay } from './scene-reference';
import { parseRoofShapes, roofRidges, applyRoofShapes, type RoofRecord } from './roofshapes';
import { depthRange, fileDepthScale, WATER_SHALLOW_CSS, WATER_DEEP_CSS } from './water-depth';
import { solarPosition } from './orientation';
import { DdpmMaps } from './DdpmMaps';
import { placeReference } from './place-references';
import { ddpmSheetUrls, DDPM_VILLAGE_SNAPSHOT, parseRiskVillages, villageHit, riskPoint, type RiskVillageSnapshot } from './ddpm-maps';

function sampledGround(map: maplibregl.Map, coord: Coord): number | null {
  const elevation = map.queryTerrainElevation(coord);
  // MapLibre also returns zero before DEM coverage. Accept zero only when a
  // loaded terrain tile supplies a sample at the camera coordinate.
  if (elevation === 0 && map.terrain?.getDrawnElevationForLngLat(new maplibregl.LngLat(...coord)) === undefined) return null;
  return elevation;
}

function positionEyeCamera(map: maplibregl.Map, from: Coord, ground: number, to: Coord, target: number) {
  if (!Number.isFinite(ground) || !Number.isFinite(target)) return false;
  try {
    const pose = map.calculateCameraOptionsFromTo(new maplibregl.LngLat(...from), ground + EYE_HEIGHT_M, new maplibregl.LngLat(...to), target + EYE_HEIGHT_M);
    if (!pose.center || ![...maplibregl.LngLat.convert(pose.center).toArray(), pose.zoom, pose.pitch, pose.bearing, pose.elevation].every(Number.isFinite)) return false;
    // Terrain may change between sampling and MapLibre's camera collision check.
    map.setCenterClampedToGround(false);
    map.jumpTo(pose);
    return true;
  } catch {
    return false;
  }
}

const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Run pace used by the mixed-pace exercise. An assumed walking model, not advice. */
const RUN_PACE = classroom.run;
/** Walking paces the reader can compare, in metres per second. */
const WALK_PACES = [0.8, 1.4, 2.4];

/** Water depth legend — shows the gradient from shallow to deep with scale labels. */
function WaterLegend({
  maxDepth,
  language,
}: {
  maxDepth: number;
  language: 'en' | 'th';
}) {
  if (maxDepth <= 0) return null;
  const t = (en: string, th: string) => (language === 'th' ? th : en);
  const steps = 5;
  return (
    <div className="water-legend" aria-label={t('Water depth scale', 'สเกลความลึกน้ำ')}>
      <div
        className="water-legend-gradient"
        style={{
          background: `linear-gradient(to right, ${WATER_SHALLOW_CSS}, ${WATER_DEEP_CSS})`,
        }}
        aria-hidden="true"
      />
      <div className="water-legend-labels" aria-hidden="true">
        {Array.from({ length: steps + 1 }).map((_, i) => {
          const depth = (maxDepth * i) / steps;
          return (
            <span key={`depth-${i}`} style={{ left: `${(100 * i) / steps}%` }}>
              {depth.toFixed(depth >= 10 || depth === 0 ? 0 : 1)}
            </span>
          );
        })}
      </div>
      <div className="water-legend-unit">{t('m', 'ม')}</div>
    </div>
  );
}

export function TerrainRehearsal({ region, selected, onSelect, consoleSlot, finding, onReview, onPlan, bannerDock, active:sceneActive }: { region: CoastalRegion; selected: number; onSelect: (n: number) => void; consoleSlot?: ReactNode; finding?: ReactNode; onReview:(run?: ClassroomRun)=>void; onPlan:()=>void; bannerDock:HTMLElement|null; active:boolean }) {
  const areaPack = areaPacks[region.id];
  const isStudy = !!areaPack?.routesUrl && (areaPack.placeIndex === undefined || areaPack.placeIndex === selected);
  const [classroomEntry] = useState(() => classroomFromSearch(location.search));
  const initialRun = classroomEntry.settings;
  const initialLesson = isStudy && new URLSearchParams(location.search).get('lesson') === 'escape';
  const waterLayer = useRef<ReplayWaterLayer | null>(null), rising = useRef<RisingWaterLayer | null>(null);
  const [ground, setGround] = useState<GroundGrid>(), [contourGround, setContourGround] = useState(false);
  const [waterSurfaceError, setWaterSurfaceError] = useState('');
  const host = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<'graphics' | 'tiles' | 'ground' | null>(null);
  const [dataAttempt, setDataAttempt] = useState(0);
  const [dataFailures, setDataFailures] = useState<{ routes?: boolean; grid?: boolean; replay?: boolean }>({});
  const [data, setData] = useState<RouteData>(), [grid, setGrid] = useState<TerrainGrid>();
  const [dimension, setDimension] = useState<'2d' | '3d'>('3d');
  const [hazard, setHazard] = useState<HazardReplay>(), [importError, setImportError] = useState('');
  const [animateWater, setAnimateWater] = useState(initialLesson), [peak, setPeak] = useState(10), [riseMinutes, setRiseMinutes] = useState(10);
  const [flat, setFlat] = useState(false), [terrainLoaded, setTerrainLoaded] = useState(false), [draped, setDraped] = useState(false);
  const [count, setCount] = useState(initialRun.count), [speed, setSpeed] = useState(initialRun.walk), [width, setWidth] = useState(initialRun.width);
  const [runShare, setRunShare] = useState(initialLesson ? 0 : initialRun.runShare), [targetMinutes, setTargetMinutes] = useState(30);
  const runCount = Math.round(count * runShare);
  const [slowChoice, setSlowShare] = useState(initialLesson ? 0 : initialRun.slowShare), [hills, setHills] = useState(initialRun.hills);
  const slowShare = speed > classroom.slow ? slowChoice : 0;
  const slope = hills && !!grid;
  // Set when the exercise gave up waiting for elevation and went on with level ground.
  const [levelFallback, setLevelFallback] = useState(false);
  const plan = useMemo(() => ({ slow: { count: Math.round(count * slowShare), speed: classroom.slow }, terrain: slope ? grid : undefined }), [count, slowShare, slope, grid]);

  const [mode, setMode] = useState<'crowd' | 'water' | 'escape'>(initialLesson?'escape':'crowd');
  const [started, setStarted] = useState(false), [preparation, setPreparation] = useState(initialRun.delay);
  const [waterSeconds, setWaterSeconds] = useState(0);
  const [rate, setRate] = useState(initialLesson?1:30);

  // Compute model and duration early for the playback hook
  const activeHazard = mode === 'escape' ? undefined : hazard;
  // Wait for the elevation grid rather than show level-ground times first and change them. The wait
  // is bounded: a failed or slow grid turns slopes off, so a later retry never removes a running exercise.
  const waitingForGrid = !!data && isStudy && hills && !grid, gridFailed = !!dataFailures.grid;
  useEffect(() => {
    if (!waitingForGrid) return;
    const id = setTimeout(() => { setHills(false); setLevelFallback(true); }, gridFailed ? 0 : 8000);
    return () => clearTimeout(id);
  }, [waitingForGrid, gridFailed]);
  // Elevation that arrives before anyone starts restores the exercise that was asked for.
  // Once someone has started, only they turn slopes on: a reset must not change a second setting.
  const everStarted = useRef(false);
  useEffect(() => {
    if (started) everStarted.current = true;
    if (grid && levelFallback && !everStarted.current) { setHills(true); setLevelFallback(false); }
  }, [grid, levelFallback, started]);
  const modelReady = !!data && isStudy && !waitingForGrid;
  const model = useMemo(() => data && modelReady ? simulate(data, count, speed, width, preparation, { count: runCount, speed: RUN_PACE }, undefined, plan) : undefined, [data, count, speed, width, preparation, runCount, modelReady, plan]);
  const duration = Math.max(model?.duration ?? 0, activeHazard?.frames.at(-1)?.seconds ?? 0, animateWater ? riseMinutes * 60 : 0);

  const alignCamera = useRef<((time: number) => void) | null>(null);
  const reducedMotion = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), []);
  const { seconds, isPlaying, stalled, start, pause, seek } = usePlaybackClock({
    rate,
    duration,
    updateWater: animateWater || !!activeHazard,
    onWater: setWaterSeconds,
    drawCamera: time => {
      if (reducedMotion.matches) return;
      if (animateWater && !activeHazard) rising.current?.show(demonstrationLevel(time, peak, riseMinutes * 60), peak);
      // Let the camera interpolate between clock renders, but hold it if the
      // visible readout falls behind under load.
      const displayedTime = cameraPlayback.current.seconds;
      alignCamera.current?.(Math.min(time, displayedTime + rate * 0.1));
    },
  });
  const cameraPlayback = useRef({ seconds, isPlaying });
  cameraPlayback.current = { seconds, isPlaying };
  const [camera, setCamera] = useState<'overview' | 'coast' | 'route' | 'walk'>(initialLesson?'walk':'overview');
  const userPickedCamera = useRef(false);
  const [cameraEpoch, setCameraEpoch] = useState(0);
  const coastRequestHandled=useRef(-1);
  const [compactLesson, setCompactLesson] = useState(() => matchMedia('(max-width: 760px), (max-height: 500px)').matches);
  useEffect(() => {
    const query = matchMedia('(max-width: 760px), (max-height: 500px)');
    const resize = () => setCompactLesson(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  const [operationView,setOperationView]=useState('operate');
  const [schematic,setSchematic] = useState(true);
  // Keep imported data intact; this learning mode always shows the chosen illustration.
  const [route, setRoute] = useState(initialRun.route), [water, setWater] = useState(0), [screen, setScreen] = useState(initialLesson);
  const pinchLabel = useRef<maplibregl.Marker | null>(null);
  const [fallbackFocus, setFallbackFocus] = useState<Coord>();
  const [fallbackOverview, setFallbackOverview] = useState(0);
  const [queueFocus, setQueueFocus] = useState<{ edge: string; status: string }>();
  const [point, setPoint] = useState<{ coord: Coord; elevation: number | null }>();
  const [buildingsEnabled, setBuildingsEnabled] = useState(true), [buildings, setBuildings] = useState<BuildingPack>();
  const [roofs, setRoofs] = useState<Map<string, RoofRecord>>();
  const [buildingError, setBuildingError] = useState('');
  const [riskVillages,setRiskVillages]=useState<RiskVillageSnapshot|null>(null),[riskError,setRiskError]=useState('');
  const [showRiskVillages,setShowRiskVillages]=useState(false),[listedFocus,setListedFocus]=useState<[number,number]|null>(null);
  const [villagePick,setVillagePick]=useState<ReturnType<typeof villageHit>>(null);
  const [freeWalk, setFreeWalk] = useState<{ coord: Coord; bearing: number }>();
  const [eyeViewReady, setEyeViewReady] = useState(false);
  const [pageVisible,setPageVisible] = useState(!document.hidden);
  const [modalOpen,setModalOpen] = useState(false);
  const manualCamera = useRef(false);
  const playbackAllowed=sceneActive&&pageVisible&&!modalOpen;
  const cameraSuspended=useRef(!playbackAllowed); cameraSuspended.current=!playbackAllowed;
  const [walkCompare, setWalkCompare] = useState<'off' | 'compare'>('off');
  const language = manualLanguage(location.search,navigator.language);
  const t = (en:string,th:string) => language==='th' ? th : en;
  const terrainGridRef = useRef(grid); terrainGridRef.current = grid;
  const lastSelection = useRef(`${region.id}:${selected}`);
  useEffect(()=>{setVillagePick(null);setListedFocus(null);},[selected]);
  useEffect(()=>{
    setRiskVillages(null);setRiskError('');setShowRiskVillages(false);setListedFocus(null);setVillagePick(null);
    if(region.id!=='khao-lak')return;
    const abort=new AbortController();
    fetch(DDPM_VILLAGE_SNAPSHOT,{signal:abort.signal}).then(response=>{if(!response.ok)throw Error('DDPM snapshot unavailable');return response.json();}).then(value=>{if(!abort.signal.aborted)setRiskVillages(parseRiskVillages(value));}).catch(error=>{if(error.name!=='AbortError')setRiskError(t('DDPM inventory unavailable; external sheets remain linked.','บัญชี ปภ. ไม่พร้อมใช้ ยังเปิดแผ่นแผนที่ภายนอกได้'));});
    return()=>abort.abort();
  },[region.id]);
  useEffect(()=>{
    const visibility=()=>{
      setPageVisible(!document.hidden);
      if(document.hidden){pause();map.current?.stop();}
    };
    document.addEventListener('visibilitychange',visibility);
    return()=>document.removeEventListener('visibilitychange',visibility);
  },[]);
  useEffect(()=>{
    // Reading a native dialog is a task change; closing it never resumes playback.
    const sync=()=>{
      const open=!!document.querySelector('dialog[open]');setModalOpen(open);
      if(open){pause();map.current?.stop();}
    };
    const observer=new MutationObserver(sync);
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
    sync();return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!sceneActive||!pageVisible){coastRequestHandled.current=cameraEpoch;pause();map.current?.stop();}
  },[sceneActive,pageVisible]);
  useEffect(()=>{
    // Scene/camera task switches pause the exercise, retaining its current clock.
    pause();map.current?.stop();
  },[operationView,dimension]);
  useEffect(() => {
    setBuildings(undefined); setBuildingError('');
    if (!buildingsEnabled) return;
    const abort = new AbortController(), area = buildingAreaId(region.id, selected);
    fetch(`/data/buildings-${area}.json`, { signal: abort.signal })
      .then(r => { if (!r.ok) throw new Error('Building snapshot unavailable'); return r.json(); })
      .then(value => { const pack = parseBuildings(value, area); if (!abort.signal.aborted) setBuildings(pack); })
      .catch(error => { if (error.name !== 'AbortError') setBuildingError('Buildings unavailable here. Terrain and rehearsal remain available. / ข้อมูลอาคารไม่พร้อมใช้งาน'); });
    return () => abort.abort();
  }, [region.id, selected, buildingsEnabled]);
  // The roof readings for this area. A pack may be absent for an area, and an
  // absent pack simply means no roof is drawn — it is not an error to report.
  useEffect(() => {
    setRoofs(undefined);
    if (!buildingsEnabled || !buildings) return;
    const abort = new AbortController(), area = buildingAreaId(region.id, selected);
    fetch(`/data/roofs-${area}.json`, { signal: abort.signal })
      .then(r => r.ok ? r.json() : null)
      .then(value => {
        if (abort.signal.aborted || value === null) return;
        try { setRoofs(parseRoofShapes(value, area, buildings)); } catch { setRoofs(undefined); }
      })
      .catch(() => { if (!abort.signal.aborted) setRoofs(undefined); });
    return () => abort.abort();
  }, [region.id, selected, buildingsEnabled, buildings]);
  // The external scene is matched to this place's sun and to the camera in use, so the
  // tool opens on what the reader is looking at. The sun is re-read once a minute.
  const [sunMinute, setSunMinute] = useState(0);
  useEffect(() => { const timer = setInterval(() => setSunMinute(m => m + 1), 60000); return () => clearInterval(timer); }, []);
  const roofCounts = useMemo(() => {
    const records = roofs ? Array.from(roofs.values()) : [];
    const gables = records.filter(r => r.shape === 'gable').length;
    const statedGables = records.filter(r => r.shape === 'gable' && r.method === 'osm-tag').length;
    return { gables, stated: statedGables, judged: gables - statedGables, total: records.length };
  }, [roofs]);
  const scene = useMemo(() => rokehanScene(buildings, {
    name: t(region.places[selected]?.name ?? '', region.places[selected]?.thaiName ?? region.places[selected]?.name ?? ''),
    timeOfDay: sceneTimeOfDay(solarPosition(new Date(), region.places[selected]?.lat ?? region.center[0], region.places[selected]?.lng ?? region.center[1]).altitude),
    camera: camera === 'walk' ? 'walk' : camera === 'overview' ? 'overview' : 'route',
    language: language === 'th' ? 'th' : 'en',
  }), [buildings, region.id, selected, camera, language, sunMinute]);
  useEffect(() => {
    if (!areaPack) return;
    let disposed = false;
    // A deadline should offer retry for unfinished parts. Unmount stays silent.
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), 45000);
    const signal = deadline.signal;
    setDataFailures({});
    async function read<T>(url: string | undefined, part: keyof typeof dataFailures, parse: (value: unknown) => T, apply: (value: T) => void) {
      if (!url) return;
      try {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error('Area dataset unavailable');
        const value = parse(await response.json());
        if (!signal.aborted) apply(value);
      } catch {
        if (!disposed) setDataFailures(previous => ({ ...previous, [part]: true }));
      }
    }
    if (!data) void read(areaPack.routesUrl, 'routes', parseExerciseRoutes, setData);
    if (!grid) void read(areaPack.terrainUrl, 'grid', parseTerrainGrid, setGrid);
    // Finer ground for the water. Without it the coarse grid above still draws the level.
    if (!ground && region.id === 'khao-lak') loadGround('/data/khao-lak-ground.bin', signal).then(value => { if (!signal.aborted) setGround(value); }, () => undefined);
    if (!hazard) void read(areaPack.hazardUrl, 'replay', value => parseHazardReplay(value, region.id), setHazard);
    return () => { disposed = true; clearTimeout(timer); deadline.abort(); };
  }, [areaPack, dataAttempt]);
  const compareModel = useMemo(() => data && isStudy && walkCompare === 'compare' ? simulate(data, count, speed, width, 0, { count: runCount, speed: RUN_PACE }, undefined, plan) : undefined, [data, count, speed, width, runCount, walkCompare, isStudy, plan]);
  const current = useMemo(() => model ? frame(model, started ? seconds : -1) : undefined, [model, seconds, started]);
  const compareCurrent = useMemo(() => compareModel ? frame(compareModel, started ? seconds : -1) : undefined, [compareModel, seconds, started]);
  useEffect(() => { pause(); seek(0); setStarted(false); setQueueFocus(undefined); }, [count, speed, width, preparation, runShare, slowShare, slope, region.id, selected]);
  const shownWaterLevel = animateWater ? demonstrationLevel(waterSeconds, peak, riseMinutes * 60) : water;
  useEffect(() => {
    if (flat || !host.current) { setReady(false); return; }
    setReady(false); setTerrainLoaded(false); setDraped(false); setEyeViewReady(false); setFailure(null); setWaterSurfaceError('');
    let m: maplibregl.Map; registerHeights(); setContourGround(false);
    const heights = region.id === 'khao-lak' ? 'khaolak' as const : 'world' as const;
    try {
      m = new maplibregl.Map({ container: host.current, center: isStudy ? [98.265, 8.669] : [region.center[1], region.center[0]], zoom: isStudy ? 13.6 : region.zoom, pitch: dimension === '2d' ? 0 : 58, bearing: -65, maxPitch: 130, minZoom: 5, maxZoom: 23, renderWorldCopies: false, pixelRatio: Math.min(2, Math.max(1, window.devicePixelRatio || 1)), canvasContextAttributes: {antialias:true},
        style: { version: 8, sources: {
          aerial: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Imagery © Esri and contributors' },
          dem: { type: 'raster-dem', tiles: [`heights://${heights}/{z}/{x}/{y}`], encoding: 'terrarium', tileSize: 256, maxzoom: DEEPEST[heights], attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain © Mapzen / source credits</a>' }
        }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#a3ab97' } }, { id: 'aerial', type: 'raster', source: 'aerial' }],
          // Daylight haze instead of a dark void above the horizon. Distant massing fades
          // into the horizon, which reads as depth; flat colour keeps the cel look.
          sky: { 'sky-color': '#dfe6e4', 'horizon-color': '#f1f2ec', 'fog-color': '#f1f2ec', 'fog-ground-blend': .55, 'horizon-fog-blend': .7 },
          light: { anchor: 'viewport', color: '#fffaf0', intensity: .42, position: [1.25, 195, 38] },
          terrain: dimension === '3d' ? { source: 'dem', exaggeration: 1 } : undefined },
        attributionControl: false
      });
    } catch { setFailure('graphics'); return; }
    map.current = m;
    const recordCamera=()=>{
      if(!host.current)return;
      host.current.dataset.cameraCenter=m.getCenter().toArray().map(value=>value.toFixed(7)).join(',');
      host.current.dataset.cameraZoom=m.getZoom().toFixed(6);
    };
    m.on('moveend',recordCamera);
    let didLoad = false, sourceErrors = 0;
    const loadTimeout = window.setTimeout(() => {
      if (!didLoad) setFailure('tiles');
    }, 18000);
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new ContourControl(t('Contour map or photograph','แผนที่เส้นชั้นความสูงหรือภาพถ่าย'), setContourGround), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 100 }), 'bottom-left');
    m.scrollZoom.disable();
    m.on('error', e => {
      sourceErrors++;
      if (e.error?.message?.includes('WebGL')) setFailure('graphics');
      else if (sourceErrors >= 4) setFailure('tiles');
    });
    let imageryReady = false;
    const showImageryState = (next: boolean) => {
      if (imageryReady === next) return;
      imageryReady = next;
      setDraped(next);
    };
    m.on('movestart', () => showImageryState(false));
    m.on('sourcedata', e => { if (e.sourceId === 'dem' && e.isSourceLoaded) setTerrainLoaded(true); });
    // The renderer chooses the current tile set before firing render.
    // Individual source events can still describe the previous view.
    m.on('render', () => showImageryState(
      !m.isMoving() && !!m.getSource('aerial') && m.isSourceLoaded('aerial'),
    ));
    // 'style.load', not 'load': 'load' waits for every imagery tile, so one slow photo
    // server held the controls back for 20+ s. Overlays need the style only; the walking
    // view still waits for ground height (eyeViewReady), and tile errors still surface.
    m.once('style.load', () => {
      didLoad = true; window.clearTimeout(loadTimeout); setFailure(null);
      for (const id of ['routes', 'people', 'water', 'ends', 'pinch', 'arrows', 'buildings','ddpm-villages','roof-ridges','choke-points']) m.addSource(id, { type: 'geojson', data: empty });
      // Relief shading from the same DEM tiles: without it the cel ground is a blank sheet,
      // so a street, a beach ridge and a hill read as one flat colour.
      m.addLayer({ id:'relief', type:'hillshade', source:'dem', paint:{ 'hillshade-exaggeration':.45, 'hillshade-shadow-color':'#8f948a', 'hillshade-highlight-color':'#fbf9f2', 'hillshade-accent-color':'#c6c6b6' } }, 'aerial');
      addContours(m, heights);
      m.addLayer({ id:'building-outlines', type:'line', source:'buildings', minzoom:15, paint:{ 'line-color':'#4c5347', 'line-width':.8, 'line-opacity':.65 } });
      // Massing is solid, not glass: at eye height a translucent box reads as a floating slab
      // rather than a building. Warm tones separate massing from ground without a second accent.
      m.addLayer({ id:'building-volumes', type:'fill-extrusion', source:'buildings', minzoom:15, filter:['==',['get','heightSource'],'heightTag'], paint:{ 'fill-extrusion-height':['get','renderHeight'], 'fill-extrusion-base':0, 'fill-extrusion-color':'#e9e4d8', 'fill-extrusion-opacity':1, 'fill-extrusion-vertical-gradient':true } });
      // Ground-level footprint outlines; the solid extrusion supplies the roof plane.
      // These lines are not elevated roof edges or certified building geometry.
      m.addLayer({ id:'building-footprint-outlines', type:'line', source:'buildings', minzoom:15, paint:{ 'line-color':'#f59e0b', 'line-width':.5, 'line-opacity':.55 } });
      // A roof ridge, for the buildings that have a roof reading. The ridge runs along
      // the footprint's long edge; the source states the roof shape, not its direction.
      // Heights are unknown for these buildings, so the roof is not drawn in three
      // dimensions - the ridge shows where the ridge would sit, seen from above.
      m.addLayer({ id: 'roof-ridge-halo', type: 'line', source: 'roof-ridges', minzoom: 15.4, paint: { 'line-color': '#f7f6f1', 'line-width': ['interpolate', ['linear'], ['zoom'], 15.4, 4.4, 17, 5.6], 'line-opacity': .55, 'line-dasharray': [2.5, 1.8] } });
      m.addLayer({ id: 'roof-ridges', type: 'line', source: 'roof-ridges', minzoom: 15.4, paint: { 'line-color': '#181c1c', 'line-width': ['interpolate', ['linear'], ['zoom'], 15.4, 2.2, 17, 3], 'line-opacity': .95, 'line-dasharray': [2.5, 1.8] } });
      m.addLayer({ id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': '#3b99ca', 'fill-opacity': .48 } });
      const surface = new ReplayWaterLayer(setWaterSurfaceError); m.addLayer(surface); waterLayer.current = surface;
      m.addLayer({ id: 'route-casing', type: 'line', source: 'routes', paint: { 'line-color': '#12354e', 'line-width': 8 } });
      m.addLayer({ id: 'routes', type: 'line', source: 'routes', paint: { 'line-color': ['match', ['get', 'route'], 0, '#fafaf7', 1, '#f59e0b', '#b9ddf0'], 'line-width': 3 } });
      m.addLayer({id:'ddpm-villages',type:'circle',source:'ddpm-villages',paint:{'circle-radius':4,'circle-color':riskPoint.fill,'circle-stroke-color':riskPoint.stroke,'circle-stroke-width':riskPoint.strokeWidth}});
      // The outline sits under every dot, so a dense group reads as one pale band with an
      // edge instead of a stack of dark rims.
      m.addLayer({ id: 'people-outline', type: 'circle', source: 'people', filter: ['all', ['==', ['get', 'status'], 'walking'], ['!=', ['get', 'run'], true]], paint: { 'circle-pitch-scale':'viewport', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3.8, 15, 5, 17, 6, 19, 9], 'circle-color': '#12354e' } });
      m.addLayer({ id: 'people', type: 'circle', source: 'people', filter: ['all', ['==', ['get', 'status'], 'walking'], ['!=', ['get', 'run'], true]], paint: { 'circle-pitch-scale':'viewport', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.6, 15, 3.7, 17, 4.6, 19, 7.5], 'circle-color': '#fafaf7' } });
      // Runners are drawn as hollow rings: a shape difference, never a colour that
      // would read as safer or safer-looking.
      m.addLayer({ id: 'runners', type: 'circle', source: 'people', filter: ['all', ['==', ['get', 'status'], 'walking'], ['==', ['get', 'run'], true]], paint: { 'circle-pitch-scale':'viewport', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3.8, 15, 6, 17, 8, 19, 11], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#12354e', 'circle-stroke-width': 2 } });
      // Slower walkers carry a dark centre: shape again, not a colour that ranks people.
      m.addLayer({ id: 'slower', type: 'circle', source: 'people', filter: ['all', ['==', ['get', 'status'], 'walking'], ['==', ['get', 'slow'], true]], paint: { 'circle-pitch-scale':'viewport', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 15, 2, 17, 2.8, 19, 4], 'circle-color': '#12354e' } });
      m.addLayer({ id: 'tracked-person', type: 'circle', source: 'people',
        filter: ['==', ['get', 'person'], -1],
        paint: { 'circle-pitch-scale': 'viewport', 'circle-radius': 6, 'circle-opacity': 0,
          'circle-stroke-color': '#f59e0b', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'pinch', type: 'circle', source: 'pinch', paint: { 'circle-pitch-scale':'viewport', 'circle-radius': 5, 'circle-color': '#f59e0b', 'circle-stroke-color': '#12354e', 'circle-stroke-width': 1.5 } });
      m.addLayer({ id: 'choke-points', type: 'circle', source: 'choke-points', paint: { 'circle-pitch-scale':'viewport', 'circle-radius': 8, 'circle-color': '#f59e0b', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'choke-points-label', type: 'symbol', source: 'choke-points', layout: { 'text-field': ['concat', '', ['number-format', ['get', 'rank'], { 'min-fraction-digits': 0 }]], 'text-size': 11, 'text-font': ['Jost Bold'], 'text-offset': [0, -1.2], 'text-anchor': 'top', 'visibility': 'none' }, paint: { 'text-color': '#f59e0b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } });
      m.addLayer({ id: 'waiting-groups', type: 'circle', source: 'people', filter: ['!=', ['get', 'status'], 'walking'], paint: { 'circle-pitch-scale':'viewport', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 15, 6.5, 17, 8, 19, 13], 'circle-color': ['match', ['get', 'status'], 'queued', '#f59e0b', '#9ba39a'], 'circle-stroke-color': '#12354e', 'circle-stroke-width': 1.5 } });
      m.addLayer({ id: 'route-starts', type: 'circle', source: 'ends',
        filter: ['==', ['get', 'role'], 'origin'],
        paint: { 'circle-pitch-scale': 'viewport', 'circle-radius': 5, 'circle-color': '#fafaf7',
          'circle-stroke-color': '#12354e', 'circle-stroke-width': 2 } });
      const squareSide = 12;
      const square = new Uint8Array(squareSide * squareSide * 4);
      for (let y = 0; y < squareSide; y++) for (let x = 0; x < squareSide; x++) {
        const border = x < 2 || y < 2 || x > 9 || y > 9;
        square.set(border ? [250, 250, 247, 255] : [18, 53, 78, 255], (y * squareSide + x) * 4);
      }
      m.addImage('practice-end', { width: squareSide, height: squareSide, data: square });
      m.addLayer({ id: 'route-end', type: 'symbol', source: 'ends', filter: ['==', ['get', 'role'], 'destination'],
        layout: { 'icon-image': 'practice-end', 'icon-allow-overlap': true } });
      const side = 20, pixels = new Uint8Array(side * side * 4);
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        const edge = Math.abs(x - 9.5);
        const arrow = y >= 5 && y <= 15 && Math.abs(y - (5 + edge)) < 2.5;
        if (arrow) { const i = (y * side + x) * 4; pixels.set([250,250,247,255], i); }
      }
      m.addImage('route-chevron', { width: side, height: side, data: pixels });
      m.addLayer({ id: 'direction-arrows', type: 'symbol', source: 'arrows', layout: { 'icon-image': 'route-chevron', 'icon-size': .8, 'icon-rotate': ['get','heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-keep-upright': false, 'icon-allow-overlap': false } });
      setReady(true);
    });
    m.on('click', e => {
      userPickedCamera.current = true;
      pause();manualCamera.current=true;setCamera('overview');
      const listed=m.getLayer('ddpm-villages')?m.queryRenderedFeatures(e.point,{layers:['ddpm-villages']})[0]:undefined;
      if(listed){setVillagePick(villageHit(listed.properties));setPoint(undefined);return;}
      setVillagePick(null);
      const group = m.getLayer('waiting-groups') ? m.queryRenderedFeatures(e.point, { layers: ['waiting-groups'] })[0] : undefined;
      if (group?.properties) { setQueueFocus({ edge: String(group.properties.edge), status: String(group.properties.status) }); setPoint(undefined); return; }
      setQueueFocus(undefined);
      setPoint({ coord: [e.lngLat.lng, e.lngLat.lat], elevation: m.queryTerrainElevation(e.lngLat) ?? (terrainGridRef.current ? elevation(terrainGridRef.current, [e.lngLat.lng,e.lngLat.lat]) : null) });
    });
    m.getCanvas().addEventListener('webglcontextlost', () => {
      pause();
      m.stop();
      setFailure('graphics');
    });
    const observer = new ResizeObserver(() => m.resize()); observer.observe(host.current);
    return () => { window.clearTimeout(loadTimeout); observer.disconnect(); m.remove(); map.current = null; waterLayer.current = null; };
  }, [flat, region.id, mapAttempt]);
  useEffect(() => {
    if (!ready || !sceneActive || flat || camera !== 'walk' || dimension !== '3d' || eyeViewReady || failure) return;
    const timer = window.setTimeout(() => setFailure('ground'), 18000);
    return () => window.clearTimeout(timer);
  }, [ready, sceneActive, flat, camera, dimension, eyeViewReady, failure]);
  useEffect(() => {
    if (eyeViewReady || camera !== 'walk' || dimension !== '3d') {
      setFailure(previous => previous === 'ground' ? null : previous);
    }
  }, [eyeViewReady, camera, dimension]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getSource('buildings')) return;
    (m.getSource('buildings') as GeoJSONSource).setData(buildingsEnabled && buildings ? buildingDisplay(buildings) : empty);
    for (const id of ['building-outlines','building-footprint-outlines','building-volumes']) if (m.getLayer(id)) m.setLayoutProperty(id,'visibility',buildingsEnabled && buildings && (id !== 'building-volumes' || dimension === '3d') ? 'visible' : 'none');
    // The ridges follow the buildings: they are derived from the footprint the
    // reading was attached to, and they are shown only while the buildings are.
    (m.getSource('roof-ridges') as GeoJSONSource | undefined)?.setData(buildingsEnabled && buildings && roofs ? roofRidges(applyRoofShapes(buildings.features, roofs) as never) : empty);
    for (const id of ['roof-ridges','roof-ridge-halo']) if (m.getLayer(id)) m.setLayoutProperty(id,'visibility',buildingsEnabled && buildings && roofs ? 'visible' : 'none');
  }, [ready, buildings, buildingsEnabled, roofs, dimension, flat]);
  useEffect(()=>{
    const source=map.current?.getSource('ddpm-villages') as GeoJSONSource|undefined;
    source?.setData(region.id==='khao-lak'&&showRiskVillages&&mode!=='escape'&&riskVillages?riskVillages:empty);
    if(!showRiskVillages||mode==='escape')setVillagePick(null);
  },[ready,region.id,showRiskVillages,riskVillages,mode]);
  useEffect(() => {
    const m = map.current; if (!m || !ready || !data) return;
    (m.getSource('routes') as GeoJSONSource | undefined)?.setData(isStudy ? { type: 'FeatureCollection', features: data.routes.map((r, i) => ({ type: 'Feature', properties: { route: i }, geometry: { type: 'LineString', coordinates: r.coordinates } })) } : empty);
    (m.getSource('ends') as GeoJSONSource | undefined)?.setData(isStudy ? { type: 'FeatureCollection', features: [data.destination, ...data.routes.map(r => r.coordinates[0])].map((p, i) => ({ type: 'Feature', properties: { role: i === 0 ? 'destination' : 'origin' }, geometry: { type: 'Point', coordinates: p } })) } : empty);
    if (model && isStudy) {
      const p = model.people[0].legs.find(l => l.edge === model.bottleneck)?.from;
      (m.getSource('pinch') as GeoJSONSource | undefined)?.setData(p ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } } : empty);
    }
  }, [ready, data, isStudy, model]);
  useEffect(() => {
    if (!ready) return;
    const m = map.current; if (!m) return;
    const celShade = mode === 'escape' && schematic;
    showContourGround(m, celShade || contourGround);
    // This walk-through has no photograph to swap.
    const swap = m.getContainer().querySelector<HTMLElement>('.contour-toggle')?.parentElement; if (swap) swap.hidden = celShade;
    if (m.getLayer('bg')) m.setLayoutProperty('bg', 'visibility', 'visible');
    if (m.getLayer('building-outlines')) m.setPaintProperty('building-outlines', 'line-opacity', celShade ? 1 : .65);
    if (m.getLayer('building-footprint-outlines')) m.setPaintProperty('building-footprint-outlines', 'line-opacity', celShade ? .9 : .55);
    // In the escape rehearsal only the practice line should read as the way ahead; the other
    // two mapped approaches drop to a hairline so two pale lines cannot be mistaken for it.
    if (m.getLayer('routes')) {
      m.setPaintProperty('routes', 'line-color', mode === 'escape'
        ? ['case', ['==', ['get', 'route'], route], '#f59e0b', '#b8b2a4']
        : ['match', ['get', 'route'], 0, '#fafaf7', 1, '#f59e0b', '#b9ddf0']);
      m.setPaintProperty('routes', 'line-width', mode === 'escape'
        ? ['case', ['==', ['get', 'route'], route], 4.5, 1.5] : 3);
    }
    if (m.getLayer('route-casing')) {
      m.setPaintProperty('route-casing', 'line-color', mode === 'escape' ? '#2b2b22' : '#12354e');
      m.setPaintProperty('route-casing', 'line-width', mode === 'escape'
        ? ['case', ['==', ['get', 'route'], route], 9, 3] : 8);
    }
  }, [ready, mode, schematic, route, contourGround]);

  useEffect(() => {
    if (ready && current) (map.current?.getSource('people') as GeoJSONSource)?.setData(isStudy && (mode === 'crowd' || mode === 'escape') ? { type: 'FeatureCollection', features: current.features } : empty);
  }, [ready, current, isStudy, mode]);
  const risingLevel = screen || animateWater ? shownWaterLevel : undefined;
  useEffect(() => {
    const m = map.current; if (!m || !ready || !ground) return;
    const layer = new RisingWaterLayer(ground, setWaterSurfaceError); m.addLayer(layer, 'route-casing'); rising.current = layer;
    return () => { rising.current = null; if (map.current === m && m.getLayer(layer.id)) m.removeLayer(layer.id); };
  }, [ready, ground]);
  useEffect(() => { rising.current?.show(activeHazard ? undefined : risingLevel, animateWater ? peak : 20); }, [ready, ground, activeHazard, risingLevel, animateWater, peak]);
  const waterFrame = useTerrainWater({
    map, layer: waterLayer, ready, visible: sceneActive, dimension, surfaceError: !!waterSurfaceError,
    grid, level: ground ? undefined : risingLevel,
    replay: activeHazard, seconds: waterSeconds,
  });
  useEffect(()=>{
    waterLayer.current?.setAnimating(isPlaying&&playbackAllowed);
    return()=>waterLayer.current?.setAnimating(false);
  },[isPlaying,playbackAllowed,ready]);
  useEffect(() => {
    const m = map.current; if (!m || !ready || flat || !m.getSource('dem')) return;
    m.setTerrain(dimension === '3d' ? { source: 'dem', exaggeration: 1 } : null);
    m.setCenterClampedToGround(true);
    m.stop();
    if (dimension === '2d') m.jumpTo({elevation:0});
    if (dimension === '2d' && data && isStudy) fitRoutes(0);
    else m.jumpTo({ pitch: dimension === '2d' ? 0 : 58, bearing: 0, zoom: dimension === '2d' ? region.zoom : undefined });
  }, [dimension, ready, flat]);
  const active = data?.routes[route];
  const chainage = useMemo(() => active ? routeChainage(active) : [], [active]);
  const selectedWalker = model?.people.find(p => p.route === route);
  const progress = selectedWalker && active ? walkerProgress(selectedWalker, active, started ? seconds : -1, chainage) : undefined;
  const selectedSchedule = selectedWalker ? walkerSchedule(selectedWalker, seconds) : undefined;
  // Hold the selected person's identity, origin and release slot fixed.
  const selectedPersonId = selectedWalker?.id;
  const trackedId = classroomEntry.guided && mode === 'crowd' ? selectedPersonId : undefined;
  useEffect(() => {
    const m = map.current;
    if (ready && m?.getLayer('tracked-person')) m.setFilter('tracked-person', ['==', ['get', 'person'], trackedId ?? -1]);
  }, [trackedId, ready]);
  const runnerTwin = useMemo(() => {
    if (!data || !isStudy || selectedPersonId === undefined || camera !== 'walk' || operationView !== 'guide') return undefined;
    return simulate(data, count, speed, width, preparation, { count: runCount, speed: RUN_PACE }, selectedPersonId, plan).people[selectedPersonId];
  }, [data, isStudy, selectedPersonId, count, speed, width, preparation, runCount, camera, operationView, plan]);
  const runnerProgress = runnerTwin && active ? walkerProgress(runnerTwin, active, started ? seconds : -1, chainage) : undefined;
  const selectedCompareWalker = compareModel?.people.find(p => p.route === route);
  const compareProgress = selectedCompareWalker && active ? walkerProgress(selectedCompareWalker, active, started ? seconds : -1, chainage) : undefined;

  const arrows = useMemo(() => {
    if (!data || !active || !isStudy) return empty;
    if (camera === 'walk' || mode === 'escape') return routeArrows(active, camera === 'walk' ? 20 : 120);
    return { ...empty, features: data.routes.flatMap(path => routeArrows(path).features) };
  }, [active, data, isStudy, camera, mode]);
  const arrowAnchor = camera === 'walk' && progress ? Math.floor(progress.metres / 10) * 10 : null;
  useEffect(() => {
    const m = map.current;
    const source = m?.getSource('arrows') as GeoJSONSource | undefined;
    if (!source) return;
    const visible = arrowAnchor === null ? arrows : {
      ...arrows,
      features: arrows.features.filter(feature => {
        const metres = feature.properties?.chainageM ?? 0;
        return metres > arrowAnchor + 16 && metres < arrowAnchor + 300;
      }),
    };
    source.setData(visible);
    for (const id of ['route-starts', 'route-end']) {
      if (m?.getLayer(id)) m.setLayoutProperty(id, 'visibility', camera === 'walk' && dimension === '3d' ? 'none' : 'visible');
    }
  }, [ready, arrows, arrowAnchor, camera, dimension]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || flat || !active || !isStudy || !selectedWalker || dimension !== '3d' || (camera !== 'route' && camera !== 'walk')) return;
    const walking = camera === 'walk';
    let lastPosition = '';
    let hasGround = false;
    if (walking) setEyeViewReady(false);
    const align = (time: number) => {
      if (manualCamera.current || cameraSuspended.current || document.hidden) return;
      const canvas = m.getCanvas();
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      const position = walkerProgress(selectedWalker, active, time, chainage);
      const aheadDistance = Math.min(position.total, position.metres + (walking ? 25 : 100));
      const ahead = position.metres >= position.total
        ? cameraStep(position.coord, position.heading, 25)
        : alongRoute(active, aheadDistance, chainage).coord;
      const ground = walking ? sampledGround(m, position.coord) : 0;
      const target = walking ? sampledGround(m, ahead) : 0;
      if (ground === null || target === null || !Number.isFinite(ground) || !Number.isFinite(target)) {
        lastPosition = '';
        if (hasGround) setEyeViewReady(false);
        hasGround = false;
        return;
      }
      const key = `${position.metres}:${ground}:${target}:${canvas.clientWidth}:${canvas.clientHeight}`;
      if (key === lastPosition) return;
      if (walking) {
        if (!positionEyeCamera(m, position.coord, ground, ahead, target)) {
          setEyeViewReady(false);
          pause();
          setFailure('ground');
          return;
        }
        if (host.current) {
          host.current.dataset.eyeViewport = `${canvas.clientWidth}x${canvas.clientHeight}`;
          host.current.dataset.eyeZoom = m.getZoom().toFixed(6);
        }
        if (!hasGround) setEyeViewReady(true);
        hasGround = true;
      } else {
        m.jumpTo({ center: position.coord, zoom: 16, pitch: 65, bearing: bearing(position.coord, ahead) });
      }
      lastPosition = key;
      if (host.current) {
        host.current.dataset.followSeconds = time.toFixed(3);
        host.current.dataset.followBearing = m.getBearing().toFixed(3);
      }
    };
    const alignWhenStill = () => {
      const current = cameraPlayback.current;
      if (!current.isPlaying) align(started ? current.seconds : -1);
    };
    alignCamera.current = align;
    const alignWhenDemChanges = (event: maplibregl.MapSourceDataEvent) => {
      if (walking && event.sourceId === 'dem' && !hasGround) alignWhenStill();
    };
    m.on('idle', alignWhenStill);
    m.on('sourcedata', alignWhenDemChanges);
    m.on('resize', alignWhenStill);
    alignWhenStill();
    return () => {
      alignCamera.current = null;
      m.off('idle', alignWhenStill);
      m.off('sourcedata', alignWhenDemChanges);
      m.off('resize', alignWhenStill);
    };
  }, [ready, flat, active, isStudy, selectedWalker, chainage, dimension, camera, started, terrainLoaded, cameraEpoch, playbackAllowed, pause]);
  useEffect(() => {
    if (!isPlaying) alignCamera.current?.(started ? seconds : -1);
  }, [isPlaying, seconds, started]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !sceneActive || isStudy || camera !== 'walk' || !freeWalk || dimension !== '3d' || manualCamera.current || cameraSuspended.current) return;
    setEyeViewReady(false);
    let lastGround: string | undefined;
    const align = () => {
      if(manualCamera.current || cameraSuspended.current) return;
      if(!m.getCanvas().clientWidth || !m.getCanvas().clientHeight) return;
      const ahead = cameraStep(freeWalk.coord, freeWalk.bearing, 25);
      const ground = sampledGround(m, freeWalk.coord), target = sampledGround(m, ahead);
      if (ground === null || target === null) {lastGround=undefined;setEyeViewReady(false);return;}
      const key=`${ground.toFixed(3)}:${target.toFixed(3)}:${m.getCanvas().clientWidth}:${m.getCanvas().clientHeight}`;
      if (key === lastGround) return;
      if (!positionEyeCamera(m, freeWalk.coord, ground, ahead, target)) {
        setEyeViewReady(false);
        setFailure('ground');
        return;
      }
      lastGround = key;
      if(host.current){host.current.dataset.eyeViewport=`${m.getCanvas().clientWidth}x${m.getCanvas().clientHeight}`;host.current.dataset.eyeZoom=m.getZoom().toFixed(6);}
      setEyeViewReady(true);
    };
    m.on('idle',align); m.on('resize',align); align();
    const canvas = m.getCanvas();
    const key = (event: KeyboardEvent) => {
      const move = ['w','s','a','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key);
      if (!move) return;
      event.preventDefault(); event.stopPropagation();
      setFreeWalk(p => {
        if (!p) return p;
        if (event.key === 'a' || event.key === 'ArrowLeft') return {...p,bearing:p.bearing-8};
        if (event.key === 'd' || event.key === 'ArrowRight') return {...p,bearing:p.bearing+8};
        return {...p,coord:cameraStep(p.coord,p.bearing,event.key === 's' || event.key === 'ArrowDown' ? -2 : 2)};
      });
    };
    canvas.addEventListener('keydown',key,true);
    return () => { m.off('idle',align); m.off('resize',align); canvas.removeEventListener('keydown',key,true); };
  }, [ready, isStudy, camera, freeWalk, dimension, cameraEpoch,sceneActive,playbackAllowed]);
  useEffect(() => {
    const m=map.current;
    if (!m || !ready) return;
    const leaveEyeView = (event: maplibregl.MapLibreEvent) => {
      if (event.originalEvent) {
        userPickedCamera.current = true;
        manualCamera.current=true;pause();setCamera('overview');
        // MapLibre already interrupted the old transition for this gesture. Do not
        // stop here: that would also cancel the zoom/rotation the user just asked for.
        m.setCenterClampedToGround(true);
      }
    };
    m.on('movestart',leaveEyeView);
    return () => { m.off('movestart',leaveEyeView); };
  }, [ready]);
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    const markers = region.places.flatMap((place, i) => {
      const reference=placeReference(region.id,i);if(!reference)return [];
      const button = document.createElement('button');
      button.className = `terrain-place-label${i === selected ? ' selected' : ''}`;
      button.title = t(`Mapped street node for ${place.name} · ${reference.node}`,`จุดถนนอ้างอิง ${place.thaiName} · ${reference.node}`);
      button.setAttribute('aria-label',t(`Select mapped context for ${place.name}`,`เลือกบริบทแผนที่ ${place.thaiName}`));
      button.dataset.sourceNode=reference.node;
      button.addEventListener('click', event => { event.stopPropagation(); setPoint(undefined); setQueueFocus(undefined); setVillagePick(null);setListedFocus(null);onSelect(i); });
      return [new maplibregl.Marker({ element: button }).setLngLat(reference.coord).addTo(m)];
    });
    const key = `${region.id}:${selected}`;
    if (lastSelection.current !== key) {
      const p = region.places[selected];
      if (p) { setCamera('overview'); m.flyTo({ center: [p.lng, p.lat], zoom: 14, pitch: dimension === '2d' ? 0 : 58, bearing: 0, duration: 1500 }); }
      lastSelection.current = key;
    }
    return () => markers.forEach(marker => marker.remove());
  }, [ready, selected, region.id, onSelect, dimension, language]);
  function fitRoutes(duration = 1600) {
    const m = map.current; if (!m || !data) return;
    const bounds = new maplibregl.LngLatBounds();
    data.routes.forEach(r => r.coordinates.forEach(p => bounds.extend(p)));
    m.fitBounds(bounds, { padding: { top: 32, bottom: 68, left: 48, right: 48 }, pitch: dimension === '2d' ? 0 : 48, bearing: dimension === '2d' ? 0 : -35, duration: reducedMotion.matches ? 0 : duration });
  }
  useEffect(() => { if (ready && data && isStudy && camera === 'overview' && !queueFocus) fitRoutes(); }, [ready, data, isStudy]);
  // Refit the untouched overview when the map narrows. Preserve manual framing.
  useEffect(() => {
    const m=map.current;
    if (!m || !ready || !data || !isStudy || camera!=='overview' || queueFocus || started) return;
    let width=m.getContainer().clientWidth;
    const refit=()=>{
      const next=m.getContainer().clientWidth;
      if (next && next<width && next<430 && !manualCamera.current && !userPickedCamera.current) fitRoutes(0);
      if(next) width=next;
    };
    m.on('resize',refit);
    return ()=>{m.off('resize',refit)};
  },[ready,data,isStudy,camera,queueFocus,dimension,started]);
  function view(which: typeof camera) {
    userPickedCamera.current = true;
    manualCamera.current=false;
    pause();map.current?.stop();
    if (which === 'walk') setRate(1);
    setCamera(which); setCameraEpoch(epoch=>epoch+1);
    setQueueFocus(undefined);
    map.current?.setCenterClampedToGround(true);
    if (which === 'overview' && isStudy) { setFallbackFocus(undefined); setFallbackOverview(value => value + 1); fitRoutes(); return; }
    if (which === 'overview') map.current?.flyTo({ center: isStudy ? [98.265, 8.669] : [region.center[1], region.center[0]], zoom: isStudy ? 13.6 : region.zoom, pitch: dimension === '2d' ? 0 : 58, bearing: dimension === '2d' ? 0 : -65, duration: 1800 });
  }
  useEffect(() => {
    if (!ready || dimension !== '3d' || camera !== 'coast' || !playbackAllowed || manualCamera.current || coastRequestHandled.current===cameraEpoch) return;
    coastRequestHandled.current=cameraEpoch;
    map.current?.flyTo({center:data && isStudy ? alongRoute(data.routes[route],(model?.distance[route] ?? 0)*.7).coord : [region.places[selected].lng,region.places[selected].lat],zoom:15.5,pitch:70,bearing:85,duration:3000,essential:false});
  }, [ready,dimension,camera,cameraEpoch,selected,region.id,data,isStudy,route,model,playbackAllowed]);
  function jumpToEvent(time: number, focus: 'routes' | 'junction' | 'end') {
    userPickedCamera.current = true;
    pause();
    map.current?.stop();
    setCamera('overview');
    if (focus !== 'routes' || time > 0) setStarted(true);
    seek(time);
    setWaterSeconds(time);
    if (focus === 'junction') { inspectQueue(); return; }
    setQueueFocus(undefined);
    map.current?.setCenterClampedToGround(true);
    setFallbackFocus(focus === 'end' && data ? [...data.destination] : undefined);
    if (focus === 'end' && data) {
      map.current?.jumpTo({ center: data.destination, zoom: 16, pitch: dimension === '2d' ? 0 : 40 });
    } else {
      setFallbackOverview(value => value + 1);
      fitRoutes(0);
    }
  }
  function inspectQueue() {
    const p = model?.people[0].legs.find(l => l.edge === model.bottleneck)?.from;
    if (!p || !model) return;
    setFallbackFocus([...p]);
    pause();map.current?.stop();
    setCamera('overview'); setQueueFocus({ edge: model.bottleneck, status: 'queued' });
    map.current?.setCenterClampedToGround(true);
    map.current?.flyTo({ center: p, zoom: 17, pitch: dimension === '2d' ? 0 : 60, bearing: dimension === '2d' ? 0 : 70, duration: reducedMotion.matches ? 0 : 750 });
  }
  async function importScenario(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Scenario file exceeds 10MB. Subset the grid first.');
      const value = parseHazardReplay(JSON.parse(await file.text()), region.id);
      setHazard(value); setAnimateWater(false); setScreen(true); seek(0); setStarted(false); pause(); setImportError('');
    } catch (error) { setImportError(error instanceof Error ? error.message : 'Scenario could not be read.'); }
  }
  function startExercise() {
    if (!playbackAllowed || duration <= 0) return;
    if (isPlaying) {
      pause();
      return;
    }
    if (seconds >= duration || (mode === 'crowd' && crowdFinished)) seek(0);
    if (classroomEntry.guided && mode === 'crowd' && !started && !userPickedCamera.current
        && !manualCamera.current && ready && !flat && !failure && dimension === '3d' && !reducedMotion.matches) {
      map.current?.stop();
      setCamera('route');
    }
    if ((!ready || failure === 'graphics') && mode === 'crowd' && model) setFlat(true);
    setStarted(true);
    start();
  }
  const nextDirection = active && progress ? nextTurn(active, progress.metres, chainage) : null;
  /* Escape mode already shows the turn in the guide cue above; repeating it here
     splits one instruction across two bands. Other modes have no cue band. */
  const cueDirection = mode === 'escape' ? null : nextDirection;
  const queueCount = current?.features.find(f => f.properties?.edge === queueFocus?.edge && f.properties?.status === queueFocus?.status)?.properties?.count ?? 0;
  const routeNamesTh:Record<string,string>={'North approach':'เส้นทางเหนือ','Central approach':'เส้นทางกลาง','South approach':'เส้นทางใต้'};
  const routeName = active ? t(active.name,routeNamesTh[active.name]??active.name) : t('Practice route','เส้นทางฝึก');
  const progressLabel = progress ? {preparing:t('preparing','เตรียมในแบบฝึก'),moving:t('moving','กำลังเดิน'),queued:t('queued','รอคิว'),arrived:t('arrived','ถึงปลายทาง')}[progress.state] : '';
  const [halfArrived, mostArrived] = useMemo(() => [.5, .9].map(share => model ? arrivalBy(model.people, share) : 0), [model]);
  // Undefined without a model: water playback has no crowd to finish.
  const lastArrival = useMemo(() => model && arrivalBy(model.people, 1), [model]);
  const history = useMemo(() => model && crowdHistory(model).map(s => [s.arrived, s.queued, s.walking, s.pending]), [model]);
  const crowdFinished = lastArrival !== undefined && seconds >= lastArrival;
  const playbackAction = isPlaying ? t('Pause','หยุด') : crowdFinished
    ? t('Replay','เล่นใหม่') : started ? t('Resume','เล่นต่อ') : t('Start','เริ่ม');
  const actionName = isPlaying ? t('Pause rehearsal','หยุดชั่วคราวแบบฝึก') : crowdFinished
    ? t('Replay rehearsal','เล่นแบบฝึกใหม่') : started ? t('Resume rehearsal','เล่นต่อแบบฝึก') : t('Start rehearsal','เริ่มแบบฝึก');
  const spoken = (s: number) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return t(`${h ? `${h} h ` : ''}${m % 60} min`, `${h ? `${h} ชม. ` : ''}${m % 60} นาที`); };
  const routeKey = t('○ Coastal starts → ■ Practice end (unapproved)', '○ จุดเริ่มริมฝั่ง → ■ ปลายทางฝึก (ยังไม่รับรอง)');
  const classroomStatus = crowdFinished ? t('Group reached the practice endpoint', 'กลุ่มถึงปลายทางฝึกแล้ว')
    : `${routeName} · ${progress?.state === 'preparing' ? t('Waiting to depart','รอออกเดินทาง')
      : progress?.state === 'queued' ? t('Waiting at a junction','รอคิวที่จุดเชื่อม')
      : progress?.state === 'arrived' ? t('Participant reached the endpoint','ตัวแทนถึงปลายทางแล้ว')
      : cueDirection && cueDirection.distanceM <= 300 ? (cueDirection.direction === 'left'
        ? t(`← Left in ${cueDirection.distanceM} m`, `← อีก ${cueDirection.distanceM} ม. เลี้ยวซ้าย`)
        : t(`→ Right in ${cueDirection.distanceM} m`, `→ อีก ${cueDirection.distanceM} ม. เลี้ยวขวา`))
      : t('Follow the route arrows','ตามลูกศรไปตามเส้นทาง')}`;
  const paceLadder = useMemo(() => active && model ? paceLines(active, model, WALK_PACES, RUN_PACE, runCount) : [], [active, model, runCount]);
  const waits = useMemo(() => active && model ? segmentWaits(route, active, model) : [], [active, model, route]);
  const bottlenecks = useMemo(
    () => active && model ? bottleneckSummaries(route, active, model).filter(b => b.maxWaitSeconds >= 1) : [],
    [active, model, route],
  );
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    // Choke points for the active route (shown in Escape mode)
    if (active && bottlenecks.length > 0) {
      const chokeFeatures = bottlenecks.map((b, idx) => ({
        type: 'Feature' as const,
        properties: { rank: idx + 1, edge: b.edge, maxWaitSeconds: b.maxWaitSeconds, queueCount: b.queueCount },
        geometry: { type: 'Point' as const, coordinates: alongRoute(active, b.chainageM).coord }
      }));
      (m.getSource('choke-points') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: chokeFeatures });
    } else {
      (m.getSource('choke-points') as GeoJSONSource | undefined)?.setData(empty);
    }

  }, [ready, active, bottlenecks]);
  // Choke points layer styling (Escape mode)
  useEffect(() => {
    const m = map.current; if (!m) return;
    if (m.getLayer('choke-points')) {
      const visible = mode === 'escape' ? 'visible' : 'none';
      m.setLayoutProperty('choke-points', 'visibility', visible);
      m.setPaintProperty('choke-points', 'circle-radius', ['interpolate', ['linear'], ['get', 'maxWaitSeconds'], 0, 8, 300, 16]);
      m.setPaintProperty('choke-points', 'circle-color', '#f59e0b');
      m.setPaintProperty('choke-points', 'circle-stroke-width', 2);
      m.setPaintProperty('choke-points', 'circle-stroke-color', '#ffffff');
    }
    if (m.getLayer('choke-points-label')) {
      const visible = mode === 'escape' ? 'visible' : 'none';
      m.setLayoutProperty('choke-points-label', 'visibility', visible);
      m.setLayoutProperty('choke-points-label', 'text-field', ['concat', '', ['number-format', ['get', 'rank'], { 'min-fraction-digits': 0 }]]);
      m.setLayoutProperty('choke-points-label', 'text-size', 11);
      m.setLayoutProperty('choke-points-label', 'text-font', ['Jost Bold']);
      m.setLayoutProperty('choke-points-label', 'text-offset', ['literal', [0, -1.2]]);
      m.setLayoutProperty('choke-points-label', 'text-anchor', 'top');
      m.setPaintProperty('choke-points-label', 'text-color', '#f59e0b');
      m.setPaintProperty('choke-points-label', 'text-halo-color', '#ffffff');
      m.setPaintProperty('choke-points-label', 'text-halo-width', 1.5);
    }
  }, [mode, bottlenecks, route]);
  const queues = useMemo(() => new Map(current?.features
    .filter(feature => feature.properties?.status === 'queued')
    .map(feature => [feature.properties?.edge, feature.properties?.count ?? 0])), [current]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !model || mode !== 'crowd') return;
    const point = model.people[0].legs.find(leg => leg.edge === model.bottleneck)?.from;
    if (!point) return;
    const label = document.createElement('span');
    label.className = 'classroom-map-queue';
    label.setAttribute('aria-hidden', 'true');
    label.hidden = true;
    const marker = new maplibregl.Marker({ element: label, anchor: 'left', offset: [8, 0] }).setLngLat(point).addTo(m);
    pinchLabel.current = marker;
    return () => { marker.remove(); pinchLabel.current = null; };
  }, [ready, model, mode]);
  useEffect(() => {
    const label = pinchLabel.current?.getElement();
    if (!label) return;
    const waiting = queues.get(model?.bottleneck) ?? 0;
    label.hidden = waiting === 0;
    label.textContent = waiting.toLocaleString(language);
  }, [queues, model, language, mode, ready]);
  const pathBins = Math.max(1, Math.round((chainage.at(-1) ?? 0) / 100));
  const along = useMemo(() => active && current ? crowdAlong(current.features, active, chainage, pathBins) : undefined, [active, current, chainage, pathBins]);
  // One scale for the whole run, so a bar that shrinks means fewer people, not a new axis.
  const alongMax = useMemo(() => active && model ? 100 * Math.ceil(.01 * crowdAlongPeak(model, active, chainage, pathBins)) : 0, [active, model, chainage, pathBins]);
  const profile = useMemo(() => active && grid ? active.coordinates.map(p => elevation(grid, p)) : [], [active, grid]);
  const knownHeights = profile.filter((h): h is number => h !== null && Number.isFinite(h));
  const heightText = (h: number | null | undefined) => h == null ? t('unknown','ไม่ทราบ') : `≈ ${Math.round(h)} m`;
  const heightRange = knownHeights.length ? `${Math.round(Math.min(...knownHeights))}–${Math.round(Math.max(...knownHeights))} m` : t('unavailable','ไม่มีข้อมูล');
  const guideAvailable=camera==='walk'&&!flat&&!!progress&&!!selectedSchedule;
  const walkerGroundElev = progress ? (ground && groundAt(ground,progress.coord)) ?? (grid ? elevation(grid,progress.coord) : null) : null;
  useEffect(()=>{if(!isStudy){setMode('crowd');setAnimateWater(false);setScreen(false);}},[isStudy]);
  const escapeProps:EscapeGuideProps|undefined = model && selectedSchedule && progress ? {
    language, started, playing:isPlaying, ready:ready&&!flat&&(dimension==='2d'||eyeViewReady), state:progress.state,
    remainingM:Math.max(0,progress.total-progress.metres), totalM:progress.total,
    seconds, duration, rate, pace:selectedWalker?.speed ?? speed, schematic, onStyle:()=>setSchematic(v=>!v),
    finishSeconds:selectedSchedule.finishSeconds, queueSeconds:selectedSchedule.queueSeconds,
    groundElevation:walkerGroundElev, waterLevel:shownWaterLevel, peak, nextTurn:nextDirection,
    onPlay:startExercise, onReset:()=>{seek(0);setStarted(false);pause();setQueueFocus(undefined);},
    onSeek:value=>{seek(value);setStarted(true);pause();}, onRate:setRate, onPlan, onReview,
    method:<ReadingDialog language={language} title={t('What this exercise can show','แบบฝึกนี้บอกอะไรได้')}><EscapeMethod language={language}/></ReadingDialog>,
  } : undefined;
  useEffect(()=>{if(!guideAvailable)setOperationView('operate');},[guideAvailable]);
  function showListedPoint(feature:GeoJSON.Feature<GeoJSON.Point>) {
    const coord:Coord=[feature.geometry.coordinates[0],feature.geometry.coordinates[1]];
    manualCamera.current=true;pause();setCamera('overview');setFreeWalk(undefined);setQueueFocus(undefined);setPoint(undefined);setVillagePick(villageHit(feature.properties));
    setShowRiskVillages(true);setMode('crowd');setListedFocus(coord);
    const m=map.current;if(m){m.stop();m.setCenterClampedToGround(true);m.jumpTo({center:coord,zoom:14,pitch:0,bearing:0,elevation:0});}
  }
  const showClassroom = mode === 'crowd' && operationView === 'operate' && isStudy && !!model && !!data;
  const compactReading = compactLesson && showClassroom;
  /* Takes the route-cue line, not a line of its own: on a phone anything below the console is out of reach. */
  const elevationNotice = isStudy && (levelFallback || dataFailures.grid) && <div className="dataset-status elevation-notice">
    <span role="status">{levelFallback
      ? grid ? t('Elevation loaded. This run is level ground.','โหลดความสูงแล้ว แต่รอบนี้คิดทางราบ') : t('No elevation data: level-ground times.','ไม่มีข้อมูลความสูง คิดเวลาทางราบ')
      : t('No elevation data: profile and water off.','ไม่มีข้อมูลความสูง ปิดกราฟและภาพน้ำ')}</span>
    {levelFallback && grid
      ? <button onClick={() => { setHills(true); setLevelFallback(false); }}>{t('Use slopes','คิดทางชัน')}</button>
      : <button onClick={() => setDataAttempt(value => value + 1)}>{t('Retry','โหลดใหม่')}</button>}
  </div>;
  const stallNotice = stalled && <div className="dataset-status playback-recovery">
    <span role="status">{t('Paused: slow frames.', 'หยุดเพราะภาพกระตุก')}</span>
    {ready && !flat && dimension === '3d' && <button onClick={event => {
      const resume = event.currentTarget.closest('.terrain-operations')
        ?.querySelector<HTMLButtonElement>('.classroom-start .rehearsal-play, .escape-playback .primary, .guide-playback button');
      map.current?.stop();
      userPickedCamera.current = true;
      setDimension('2d');
      setCamera('overview');
      setQueueFocus(undefined);
      seek(seconds);
      requestAnimationFrame(() => resume?.focus({ preventScroll: true }));
    }}>{t('Switch to 2D', 'ใช้แผนที่ 2 มิติ')}</button>}
  </div>;
  const exerciseTimeline = (
      <div className="rehearsal-timeline">
        <button onClick={() => { seek(0); setStarted(false); pause(); setQueueFocus(undefined); }}>{t('Reset','รีเซ็ต')}</button>
        <label className="timeline-label"><span>{started ? t('Elapsed +','ผ่านไป +') : t('Ready · ','พร้อม · ')}{minutes(seconds)}</span><TimeScrubber language={language} label={t("Exercise time", "เวลาแบบฝึก")} duration={duration} value={seconds} onChange={value => { seek(value); setStarted(true); pause(); }} /></label>
        <label title={t('Playback speed','ความเร็วการเล่น')}><span className="sr-only">{t('Speed','ความเร็ว')}</span><select aria-label="Playback speed / ความเร็ว" value={rate} onChange={e => setRate(Number(e.target.value))}><option value={1}>1×</option><option value={5}>5×</option><option value={30}>30×</option><option value={120}>120×</option></select></label>
      </div>
  );
  // The source sheets contain these specific area labels. Keep the broader
  // catalogue accessible when the evidence does not establish a match.
  const localSheet = region.id === 'khao-lak'
    ? region.places[selected]?.name === 'Khuk Khak' ? 'PG_7'
      : region.places[selected]?.name === 'Nang Thong' ? 'PG_6' : undefined
    : undefined;
  const operationsContent = <><div className="operations-content" hidden={operationView!=='guide'}>
      {camera === 'walk' && !flat && progress && selectedSchedule && <WalkthroughCoach language={manualLanguage(location.search,navigator.language)} state={progress.state} remainingM={Math.max(0,progress.total-progress.metres)} finishSeconds={selectedSchedule.finishSeconds} remainingSeconds={selectedSchedule.remainingSeconds} queueSeconds={selectedSchedule.queueSeconds} pace={selectedWalker?.speed ?? 0} runner={runnerTwin?.run && runnerProgress ? { pace: runnerTwin.speed, remainingM: Math.max(0, runnerProgress.total - runnerProgress.metres), finishSeconds: runnerTwin.finish } : undefined} onReview={onReview} full/>}
      </div><div className="operations-content" hidden={operationView!=='operate'}>
    {camera === 'walk' && !isStudy && !flat && <div className="ground-walk-controls" aria-label="Terrain camera controls">
      <button aria-label="Turn camera left" onClick={()=>setFreeWalk(p=>p ? {...p,bearing:p.bearing-8}:p)}>↶</button>
      <button aria-label="Move camera forward" onClick={()=>setFreeWalk(p=>p ? {...p,coord:cameraStep(p.coord,p.bearing,2)}:p)}>↑</button>
      <button aria-label="Move camera backward" onClick={()=>setFreeWalk(p=>p ? {...p,coord:cameraStep(p.coord,p.bearing,-2)}:p)}>↓</button>
      <button aria-label="Turn camera right" onClick={()=>setFreeWalk(p=>p ? {...p,bearing:p.bearing+8}:p)}>↷</button>
      <span>{eyeViewReady ? '1.65m camera' : 'Loading ground height'} · no route guidance / ไม่ใช่เส้นทางอพยพ</span>
    </div>}
    {!isStudy && <>
      <div className="area-data-status">
        <strong>{t('Terrain reference · no local rehearsal', 'ดูภูมิประเทศ · ยังไม่มีแบบฝึกพื้นที่นี้')}</strong>
        <p>{t('If a tsunami warning is issued, follow local evacuation signs inland or uphill.', 'เมื่อมีคำเตือนสึนามิ ให้ตามป้ายอพยพในพื้นที่ เข้าไปในแผ่นดินหรือขึ้นที่สูง')}</p>
        {localSheet && <a href={ddpmSheetUrls(localSheet).pdf600} target="_blank" rel="noreferrer">{t('Published DDPM map', 'แผนที่ ปภ. ที่เผยแพร่')} {localSheet} ↗</a>}
        <button className="link-button" onClick={onPlan}>{t('Make a local plan','จัดทำแผนในพื้นที่')} →</button>
      </div>
      <WarningLesson language={language}/>
    </>}
    {!model && !waitingForGrid && (hazard || animateWater) && <div className="imported-replay-controls"><button onClick={startExercise}>{isPlaying ? 'Pause' : started ? 'Run' : 'Start warning'}</button><label>Warning +{minutes(seconds)}<TimeScrubber language={language} label="Imported scenario time" duration={duration} value={seconds} onChange={value => { setStarted(true); seek(value); pause(); }} /></label><span>{waterFrame ? `Imported research frame \u00b7 ${depthRange(waterFrame.depthM).min.toFixed(1)}\u2013${depthRange(waterFrame.depthM).max.toFixed(1)} m deep` : 'No model frame at this time'}</span></div>}
    {isStudy && model && data && <>
      <div className="rehearsal-panel" hidden={mode !== 'crowd'}>
      <div className="rehearsal-controls" id="rehearsal-controls">
        <div className="control-group"><span className="control-group-label">{t('Group','กลุ่ม')}</span>
          <label>{t('People','ผู้คน')}<select aria-label={t('People','ผู้คน')} value={count} onChange={e => setCount(Number(e.target.value))}><option value={500}>500</option><option value={1500}>1,500</option><option value={5000}>5,000</option></select></label>
          <label title={t('Assumed running pace: 3 m/s','ความเร็ววิ่งสมมติ 3 ม./วินาที')}>{t('Runners','ผู้วิ่ง')}<select aria-label={t('Share of the group moving at a run pace','สัดส่วนผู้ใช้ความเร็ววิ่ง')} value={runShare} onChange={e => setRunShare(Number(e.target.value))}><option value={0}>{t('None','ไม่มี')}</option><option value={0.1}>10%</option><option value={0.25}>25%</option><option value={0.5}>50%</option></select></label>
          <label title={t(`Assumed slower pace: ${classroom.slow} m/s, for people who need more time`,`ความเร็วสมมติของผู้เดินช้า ${classroom.slow} ม./วินาที`)}>{t('Slower','เดินช้า')}<select aria-label={t('Share of the group walking slower','สัดส่วนผู้เดินช้า')} disabled={speed <= classroom.slow} value={slowShare} onChange={e => setSlowShare(Number(e.target.value))}><option value={0}>{t('None','ไม่มี')}</option><option value={0.1}>10%</option><option value={0.25}>25%</option></select></label>
        </div>
        <div className="control-group"><span className="control-group-label">{t('Movement','การเคลื่อนที่')}</span>
          <label title={t('Walking pace of the group. An assumed exercise parameter.','จังหวะเดินของกลุ่ม เป็นค่าตั้งสมมติของแบบฝึก')}>{t('Pace','จังหวะ')}<select aria-label="Walking pace" value={speed} onChange={e => setSpeed(Number(e.target.value))}><option value={0.8}>0.8 m/s</option><option value={1.4}>1.4 m/s</option><option value={2.4}>2.4 m/s</option></select></label>
          <label>{t('Delay','เวลาเตรียม')}<select aria-label={t('Preparation delay','เวลาเตรียม')} value={preparation} onChange={e => setPreparation(Number(e.target.value))}><option value={0}>0 s</option><option value={60}>1 min</option><option value={300}>5 min</option></select></label>
          <label title={t('Climbs slow everyone, from coarse elevation data','ทางขึ้นทำให้ทุกคนช้าลง คำนวณจากข้อมูลความสูงแบบหยาบ')}>{t('Slopes','ทางชัน')}<select aria-label={t('Slopes change pace','ให้ความชันมีผลต่อความเร็ว')} disabled={!grid} value={slope ? 1 : 0} onChange={e => { setHills(e.target.value === '1'); setLevelFallback(false); }}><option value={1}>{t('On','คิด')}</option><option value={0}>{t('Off','ไม่คิด')}</option></select></label>
        </div>
        <div className="control-group"><span className="control-group-label">{t('Scenario','สถานการณ์')}</span>
          <label>{t('Route','เส้นทาง')}<select aria-label={t('Route','เส้นทาง')} value={route} onChange={e => { pause(); setRoute(Number(e.target.value)); }}>{data.routes.map((r, i) => <option value={i} key={r.name}>{t(r.name.replace(" approach", ""), (routeNamesTh[r.name] ?? r.name).replace("เส้นทาง", ""))}</option>)}</select></label>
          <label title={t('Illustrative water level','ระดับน้ำเพื่อการสาธิต')}>{t('Water','น้ำ')}<select aria-label={t('Illustrative water level','ระดับน้ำเพื่อการสาธิต')} disabled={!!hazard || flat || !grid} value={animateWater ? peak : 0} onChange={e => {
            const val = Number(e.target.value);
            if (val === 0) {
              setAnimateWater(false);
              setScreen(false);
            } else {
              setPeak(val);
              setAnimateWater(true);
              setScreen(true);
            }
          }}><option value={0}>{t('Off','ปิด')}</option><option value={5}>+5 m</option><option value={10}>+10 m</option><option value={15}>+15 m</option><option value={20}>+20 m</option></select></label>
        </div>
      </div>
      {(started || hazard || animateWater) && <p className="exercise-boundary" aria-live="polite">{[
        started && (progress?.state === 'preparing' ? t('Getting ready','กำลังเตรียมตัว') : progress?.state === 'queued' ? t('Waiting in the queue','กำลังรอคิว') : progress?.state === 'arrived' ? t('At the practice end','ถึงปลายทางฝึกแล้ว') : t('Walking','กำลังเดิน')),
        hazard ? (waterFrame ? t('unverified replay; walkers unaffected','ข้อมูลเล่นซ้ำที่ยังไม่ยืนยัน ไม่มีผลต่อคนเดิน') : t('no replay frame; walkers unaffected','ไม่มีภาพเล่นซ้ำเวลานี้ ไม่มีผลต่อคนเดิน')) : animateWater && t(`Illustrative level +${shownWaterLevel.toFixed(1)} m MSL · walkers unaffected`,`ระดับน้ำสาธิต +${shownWaterLevel.toFixed(1)} ม. ไม่มีผลต่อคนเดิน`),
      ].filter(Boolean).join(' · ')}</p>}
      <div className="rehearsal-readout" aria-label="Crowd counts">
        <StackBar total={count} label={t('Crowd state','สถานะกลุ่มคน')} parts={[
          { kind: 'pending', label: t('awaiting','รอออกเดิน'), value: current?.pending ?? count },
          { kind: 'walking', label: t('moving','กำลังเคลื่อนที่'), value: current?.walking ?? 0 },
          { kind: 'queued', label: t('queued','รอที่จุด'), value: current?.queued ?? 0 },
          { kind: 'arrived', label: t('at end','ถึงปลายทาง'), value: current?.arrived ?? 0 },
        ]}>
          {history && <StackHistory kinds={['arrived','queued','walking','pending']} columns={history} duration={model.duration} position={started ? seconds : 0}
            label={t(`Crowd state over the whole run, 0:00 to ${minutes(model.duration)}. Half have arrived by ${minutes(halfArrived)}, 90% by ${minutes(mostArrived)}.`,`สถานะกลุ่มคนตลอดแบบฝึก 0:00 ถึง ${minutes(model.duration)} ถึงปลายทางครึ่งหนึ่งภายใน ${minutes(halfArrived)} และ 90% ภายใน ${minutes(mostArrived)}`)} />}
        </StackBar>
        <span>{t('90% arrive by','ถึง 90% ใน')} <strong>{minutes(mostArrived)}</strong> · {t('max wait','รอนานสุด')} <strong>{minutes(model.maxQueueWait)}</strong></span>
        {runCount > 0 && <span className="runner-count"><strong>{current?.running.toLocaleString(language)}</strong> / {runCount.toLocaleString(language)} {t("running now · included in moving","กำลังวิ่ง · รวมในผู้เคลื่อนที่")}</span>}
      </div>
      {finding}
      {active && model && (
        <div className="escape-timing" aria-label="Modelled time to the exercise end">
          <div className="escape-timing-head">
            <strong>{t('Time to the exercise end','เวลาถึงปลายทางแบบฝึก')}</strong>
            <label className="target-time">{t('Target','เป้าหมาย')}<select aria-label="Target time to the exercise end" value={targetMinutes} onChange={e => setTargetMinutes(Number(e.target.value))}><option value={20}>20 min</option><option value={30}>30 min</option><option value={45}>45 min</option><option value={60}>60 min</option></select></label>
          </div>
          <PaceRuler
            unitLabel={t('Pace m/s → free-flow minutes','จังหวะ ม./วิ → เวลาเมื่อไม่มีคิว (นาที)')}
            marks={paceLadder.map(line => ({ label: `${line.run ? '▸' : ''}${line.pace}→${Math.round(line.seconds / 60)}′`, minutes: line.seconds / 60, kind: line.run ? 'run' : line.pace === speed ? 'own' : 'walk' }))}
            target={targetMinutes}
            targetLabel={t(`${targetMinutes} min needs ${speedForSeconds(active, targetMinutes * 60, model.paceFactors).toFixed(1)} m/s`,`${targetMinutes} นาที ต้อง ${speedForSeconds(active, targetMinutes * 60, model.paceFactors).toFixed(1)} ม./วิ`)}
            ariaLabel={t(`Free-flow time to the exercise end: ${paceLadder.map(l => `${l.label} ${minutes(l.seconds)}`).join(', ')}. ${targetMinutes} minutes needs ${speedForSeconds(active, targetMinutes * 60, model.paceFactors).toFixed(1)} m/s without queueing.`,`เวลาถึงปลายทางเมื่อไม่มีคิว: ${paceLadder.map(l => `${l.pace} ม./วิ ${minutes(l.seconds)}`).join(', ')}`)} />
          <p className="field-note">{t('Free flow, no queueing. Exercise times, not wave-arrival margins or advice.','ไม่มีคิว เป็นเวลาแบบฝึก ไม่ใช่เวลาก่อนคลื่นมาถึงหรือคำแนะนำ')}</p>
        </div>
      )}
      {walkCompare === 'compare' && compareProgress && progress && (
        <div className="compare-panel" aria-label="Departure timing comparison">
          <div className="compare-heading">Exercise comparison · same route, different preparation delays</div>
          <p className="field-note">{preparation===0 ? 'Both conditions currently have zero preparation delay. Choose a delay to compare.' : `At warning +${minutes(seconds)}: 0s preparation has ${compareCurrent?.pending} awaiting release and ${compareCurrent?.queued} queued; selected delay has ${current?.pending} awaiting release and ${current?.queued} queued.`}</p>
          <p className="field-note">Mapped route progress · 0–100%</p>
          <div className="compare-timeline">
            <div className="compare-bar">
              <div className="compare-track"><div className="compare-fill immediate" style={{width: `${Math.min(100, (compareProgress.metres / compareProgress.total) * 100)}%`}}></div></div>
              <span className="compare-label">0 s preparation · {Math.round(compareProgress.metres)} / {Math.round(compareProgress.total)} m · {compareProgress.state === 'arrived' ? 'arrived' : compareProgress.state}</span>
            </div>
            <div className="compare-bar">
              <div className="compare-track"><div className="compare-fill delayed" style={{width: `${Math.min(100, (progress.metres / progress.total) * 100)}%`}}></div></div>
              <span className="compare-label">Selected ({Math.round(preparation / 60)} min preparation) · {Math.round(progress.metres)} / {Math.round(progress.total)} m · {progress.state}</span>
            </div>
          </div>
          <p className="compare-note">Both rows use the exercise clock and an unapproved endpoint; this is not a safety comparison.</p>
        </div>
      )}
      </div>
      {mode === 'escape' && escapeProps && <EscapeGuide {...escapeProps}/>}
      <div className={`terrain-secondary ${mode}`}>
      {mode === 'water' &&         <div className="water-experiment"><div className="water-control-row"><label><input type="checkbox" checked={screen} onChange={e => setScreen(e.target.checked)} /> Screen terrain</label>
          <label>{hazard ? 'Model depths' : `+${water} m`}<input aria-label="Static experimental water level" type="range" min={0} max={20} step={1} value={water} disabled={!screen || flat || !!hazard || !grid} onChange={e => setWater(Number(e.target.value))} /></label></div>
          <small>{hazard ? `${hazard.title} · ${hazard.model} · ${waterFrame ? 'interpolated model frame' : 'no frame at this time'}. ` : 'Blue = connected low terrain at a chosen static level, not tsunami physics. '}Imported frames and terrain screening do not alter agents or certify safety. Unshaded land is not classified safe.</small>
        </div>}
      <div className="terrain-analysis-row">
        <div className="route-profile"><strong>{t(areaPack?.label??region.places[selected].name,region.places[selected].thaiName)}: {routeName}{mode === 'escape' ? '' : ` · ${((model.distance[route] ?? 0) / 1000).toFixed(2)} km`}</strong><span>{progress ? (mode === 'escape' ? progressLabel : `${(Math.max(0, progress.total - progress.metres) / 1000).toFixed(2)} km ${t('to practice end','ถึงปลายทางฝึก')} · ${progressLabel}`) : t('Approximate DEM profile','ระดับภูมิประเทศแบบหยาบ')}</span>
          <ProfileQueue chainage={chainage} profile={profile} waits={waits} position={started && progress ? progress.metres : undefined}
            people={along} peopleMax={alongMax} peopleLabel={t('People per 100 m now','จำนวนคนต่อ 100 ม. ขณะนี้')}
            profileLabel={t('DEM m · gaps = missing','DEM ม. · เว้นข้อมูลที่ขาด')}
            queueLabel={t('Wait per segment','รอต่อช่วง')} queueMaxLabel={t('max per segment','สูงสุดต่อช่วง')}
            ariaLabel={t(`Terrain elevation profile ${heightRange}, gaps are missing data. Modelled queue wait per segment on the same distance axis; longest ${waits.length ? Math.floor(Math.max(...waits.map(w => w.waitSeconds))) : 0} s. Not a safety classification.`,`ระดับภูมิประเทศ ${heightRange} ช่องว่างคือไม่มีข้อมูล เวลารอคิวจำลองต่อช่วงทางบนแกนระยะทางเดียวกัน ไม่ใช่การจัดระดับความปลอดภัย`)} />
          <p className="route-cue">{!started ? t('Real warnings require prompt action following local guidance.','หากเตือนจริงให้รีบปฏิบัติตามคำแนะนำในพื้นที่') : progress?.state === 'preparing' ? t(`Model delay: ${Math.max(0,preparation-seconds).toFixed(0)} s remaining.`,`เวลารอจำลอง เหลือ ${Math.max(0,preparation-seconds).toFixed(0)} วินาที`) : progress?.state === 'queued' ? t('Selected walker is queued at a model node; physical crowd space is not simulated.','ตัวแทนที่เลือกรอคิวที่จุดจำลอง ไม่ได้จำลองพื้นที่ฝูงชนจริง') : progress?.state === 'arrived' ? t('Selected walker finished; other agents may still be en route.','ตัวแทนที่เลือกถึงปลายทางฝึก ตัวแทนอื่นอาจยังเดินอยู่') : cueDirection ? t(`Practice path: in ${cueDirection.distanceM} m, turn ${cueDirection.direction}.`,`เส้นทางฝึก: อีก ${cueDirection.distanceM} ม. เลี้ยว${cueDirection.direction==='left'?'ซ้าย':'ขวา'}`) : t('Follow the practice path.','ตามเส้นทางฝึก')}</p>
          <div className="profile-scale"><span>{t('Start','ต้นทาง')} {heightText(profile[0])}</span><span>{t('DEM range','ช่วง DEM')} ≈ {heightRange}</span><span>{t('End','ปลายทาง')} {heightText(profile.at(-1))}</span></div>
        </div>

        {bottlenecks.length > 0 && (
          <div className="bottlenecks-card" aria-label={t('Key route choke points', 'คอขวดสำคัญบนเส้นทาง')}>
            <span className="card-subhead">{t('Where people wait', 'จุดที่ต้องรอ')}</span>
            <ul className="choke-point-list">
              {bottlenecks.map((b, idx) => (
                <li key={b.edge} className={`choke-point-item ${queueFocus?.edge === b.edge ? 'focused' : ''}`}>
                  <button
                    type="button"
                    className="choke-focus-btn"
                    title={t('Inspect this network choke point on the map', 'ตรวจสอบจุดคอขวดนี้บนแผนที่')}
                    onClick={() => {
                      pause();
                      map.current?.stop();
                      setCamera('overview');
                      setQueueFocus({ edge: b.edge, status: 'queued' });
                      const legFrom = selectedWalker?.legs.find(l => l.edge === b.edge)?.from;
                      if (legFrom && map.current) {
                        map.current.flyTo({ center: legFrom, zoom: 16.8, pitch: dimension === '2d' ? 0 : 55, duration: 1200 });
                      }
                    }}
                  >
                    <span className="choke-rank">{idx + 1}</span>
                    <span className="choke-meta">
                      <strong>{(b.chainageM / 1000).toFixed(2)} km</strong>
                      <span className="choke-detail">
                        {t('Max wait', 'รอนานสุด')} {waitClock(b.maxWaitSeconds)}
                        {(queues.get(b.edge) ?? 0) > 0 ? ` · ${queues.get(b.edge)?.toLocaleString()} ${t('queued now', 'กำลังรอ')}` : ''}
                      </span>
                    </span>
                    <span className="choke-arrow">↗</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      </div>
    </>}
    </div></>;
  const mapDescription = villagePick ? `${villagePick.Village} \u00b7 DDPM ${villagePick.OBJECTID} \u00b7 ${t('inventory only','\u0e1a\u0e31\u0e0d\u0e0a\u0e35\u0e02\u0e49\u0e2d\u0e21\u0e39\u0e25\u0e40\u0e17\u0e48\u0e32\u0e19\u0e31\u0e49\u0e19')}` : showRiskVillages&&mode!=='escape'&&riskVillages ? `DDPM \u00b7 ${riskVillages.featureCount} \u00b7 ${t('inventory, not refuges','\u0e1a\u0e31\u0e0d\u0e0a\u0e35 \u0e44\u0e21\u0e48\u0e43\u0e0a\u0e48\u0e08\u0e38\u0e14\u0e2d\u0e1e\u0e22\u0e1e')}` : queueFocus ? `${queueCount.toLocaleString()} ${queueFocus.status === 'queued' ? t('queued','รอคิว') : t('awaiting release','รอปล่อยตัว')} · ${t('model node, no crowd footprint','จุดโครงข่าย ไม่จำลองพื้นที่ฝูงชน')}` : point ? `${point.coord[1].toFixed(5)}, ${point.coord[0].toFixed(5)} · ${point.elevation === null ? t('height unavailable','ไม่มีข้อมูลความสูง') : `DEM ≈ ${Math.round(point.elevation)} m · ${t('not a safety test','ไม่ยืนยันความปลอดภัย')}`}` : <>{`${camera === 'walk' && !flat ? '' : `${t(region.places[selected]?.name,region.places[selected]?.thaiName ?? region.places[selected]?.name)} · `}${flat ? (isStudy ? t('2D rehearsal','แบบฝึก 2 มิติ') : t('basic 2D reference','แผนที่อ้างอิง 2D')) : dimension === '2d' ? t('2D replay','เล่นซ้ำ 2D') : camera === 'walk' ? `${eyeViewReady ? t('1.65m eye','สายตา 1.65m') : t('Ground view loading','กำลังโหลดมุมมองพื้น')} · DEM${buildingsEnabled && buildings ? ` · ${t('unknown heights flat','ไม่ทราบความสูง: แบน')}` : ''}` : activeHazard && waterFrame ? `${t('depth','ความลึก')} ${depthRange(waterFrame.depthM).min.toFixed(1)}\u2013${depthRange(waterFrame.depthM).max.toFixed(1)} m` : buildingsEnabled && buildings ? (buildings.counts.heightTag ? `${buildings.counts.heightTag} ${t('building heights known; others flat','อาคารที่ทราบความสูง ที่เหลือแสดงแบบแบน')}` : t('Heights unknown · flat buildings','อาคารแบน · ไม่ทราบความสูง')) : terrainLoaded && draped ? t('1× relief','ความสูง 1 เท่า') : t('terrain loading','กำลังโหลดภูมิประเทศ')}`} <span className="nowrap">({t('practice only','ฝึกเท่านั้น')})</span></>;
  return <section className="terrain-rehearsal" {...(language === 'th' ? { lang: 'th' } : { lang: 'en' })} aria-label={t('Terrain and crowd rehearsal','ภูมิประเทศและการซ้อมอพยพ')} data-exercise-seconds={seconds.toFixed(3)} data-water-seconds={waterSeconds.toFixed(3)} data-experiment={mode} data-compact-lesson={compactReading ? "true" : undefined} data-water-source={activeHazard ? 'imported-replay' : 'illustration'} data-imported-replay={hazard ? 'retained' : 'none'} data-presentation="network-node-totals" data-camera={camera} data-buildings={buildingsEnabled && buildings ? 'shown' : 'off'} data-building-area={buildings?.area ?? ''} data-building-policy="explicit-height-tags-only" data-tagged-height-records={buildingsEnabled?buildings?.counts.heightTag??0:0} data-ddpm-source-records={showRiskVillages&&mode!=='escape'?riskVillages?.featureCount??0:0} data-state={flat ? 'flat' : ready ? 'ready' : 'loading'}>
    <DockControls target={bannerDock}><div className="terrain-toolbar">
      {isStudy && <><div className="experiment-tabs" role="group" aria-label="Active experiment"><button aria-pressed={mode === 'crowd'} aria-label="Rehearsal" title="Rehearsal — crowd queue on the mapped network" onClick={() => { setMode('crowd'); setAnimateWater(false); setScreen(false); pause(); }}><CameraSymbol name="rehearsal" /><span className="chip-word" aria-hidden="true">{t('Rehearsal','ฝึกซ้อม')}</span></button><button aria-pressed={mode === 'water'} aria-label="Water level" title="Water level — illustrative static level on the terrain" onClick={() => { setMode('water'); setAnimateWater(false); setQueueFocus(undefined); setScreen(true); pause(); }}><CameraSymbol name="water" /><span className="chip-word" aria-hidden="true">{t('Water','น้ำ')}</span></button><button aria-pressed={mode === 'escape'} aria-label="Escape / ฝึกอพยพ" title="Escape practice — water rise + crowd queue on mapped routes. Arrows are not approved evacuation directions. / ฝึกอพยพ — น้ำขึ้น + คิวชนบนเส้นทาง ลูกศรไม่ใช่เส้นทางรับรอง" disabled={!ready || !model || !data || flat} onClick={() => { setMode('escape'); setOperationView('operate'); setAnimateWater(true); setScreen(true); seek(0); setStarted(false); pause(); setQueueFocus(undefined); setDimension('3d'); view('walk'); }}><CameraSymbol name="escape" /><span className="chip-word" aria-hidden="true">{t('Escape','อพยพ')}</span></button></div><span className="toolbar-divider" aria-hidden="true" /></>}
      <div className="terrain-view-controls" role="group" aria-label="Camera controls">
        <button aria-pressed={!flat && dimension === '3d'} aria-label="3D terrain" title="3D terrain" onClick={() => { userPickedCamera.current = true; pause(); setFlat(false); setDimension('3d'); }}><CameraSymbol name="terrain3d" /><span className="chip-word" aria-hidden="true">{t('3D','3 มิติ')}</span></button>
        <button aria-pressed={!flat && dimension === '2d'} aria-label="2D map" title="2D map — plan view" onClick={() => { userPickedCamera.current = true; pause(); setFlat(false); setDimension('2d'); setCamera('overview'); setQueueFocus(undefined); }}><CameraSymbol name="map2d" /><span className="chip-word" aria-hidden="true">{t('2D','2 มิติ')}</span></button>
        {!flat && <><button disabled={!ready} aria-label="Fly-by" title="Fly-by — aerial sweep over the route or area" aria-pressed={camera === 'route' || camera === 'coast'} onClick={() => { setDimension('3d'); view(isStudy && model ? 'route' : 'coast'); }}><CameraSymbol name="flyby" /><span className="chip-word" aria-hidden="true">{t('Fly','บิน')}</span></button><button disabled={!ready || (isStudy && !model) || (!isStudy && !buildings?.walkStart)} aria-label="Walk-through" title="Walk-through — 1.65 m eye height on the mapped route" aria-pressed={camera === 'walk'} onClick={() => { setDimension('3d'); view('walk'); if (!isStudy) { const start=buildings?.walkStart;if(!start)return;const coord:Coord=start.coord; setFreeWalk({coord,bearing:start.bearing}); map.current?.easeTo({center:coord,zoom:16,pitch:60,duration:600}); map.current?.getCanvas().focus({preventScroll:true}); } }}><CameraSymbol name="walk" /><span className="chip-word" aria-hidden="true">{t('Walk','เดิน')}</span></button><button disabled={!ready} aria-label="Overview" title="Overview — the whole exercise area" aria-pressed={camera === 'overview' && !queueFocus} onClick={() => view('overview')}><CameraSymbol name="overview" /><span className="chip-word" aria-hidden="true">{t('Overview','ภาพรวม')}</span></button><button disabled={!ready || !isStudy || !model} aria-label="Queue" title="Queue — totals waiting at network nodes" aria-pressed={!!queueFocus} onClick={inspectQueue}><CameraSymbol name="queue" /><span className="chip-word" aria-hidden="true">{t('Queue','คิว')}</span></button>{isStudy && model && <><span className="toolbar-divider" aria-hidden="true" /><button aria-label="Compare departures" title="Compare immediate and delayed departure" aria-pressed={walkCompare === 'compare'} onClick={() => setWalkCompare(walkCompare === 'off' ? 'compare' : 'off')}><CameraSymbol name="compare" /><span className="chip-word" aria-hidden="true">{t('Compare','เทียบ')}</span></button></>}</>}
      </div>

    </div></DockControls>
    {flat ? <StudyMap region={region} selected={selected} onSelect={index=>{setVillagePick(null);setListedFocus(null);onSelect(index);}} buildings={buildings} villages={showRiskVillages&&mode!=='escape'?riskVillages:null} focus={fallbackFocus ?? listedFocus} overview={fallbackOverview} pinchEdge={model?.bottleneck} trackedId={trackedId} onManualMove={pause} routes={isStudy ? data : undefined} crowd={mode === 'water' ? undefined : current?.features} /> : <div className="terrain-stage">
      <div ref={host} className="terrain-canvas" aria-label="3D terrain map. Drag to pan, right-drag to tilt. Click for terrain height." />

      {!ready && !failure && <p className="terrain-notice" role="status">{t('Loading terrain…','กำลังโหลดภูมิประเทศ…')}</p>}
      {failure && <div className="terrain-notice">
        <p role="alert">{failure === 'graphics'
          ? t('3D graphics are unavailable.','กราฟิกสามมิติไม่พร้อมใช้งาน')
          : failure === 'ground'
            ? t('Ground elevation is unavailable for the walkthrough.','ไม่มีข้อมูลความสูงพื้นสำหรับมุมมองเดิน')
            : t('Map tiles could not load.','โหลดส่วนประกอบแผนที่ไม่สำเร็จ')}</p>
        <button onClick={() => { pause(); setMapAttempt(attempt => attempt + 1); }}>{t('Retry terrain','ลองอีกครั้ง')}</button>
        <button onClick={() => { pause(); setFlat(true); }}>{t('Open 2D map','แผนที่ 2 มิติ')}</button>
      </div>}

    </div>}
    <div className="terrain-caption"><div className="caption-top">
      <span className="map-description" data-inspecting={!!(point || queueFocus || villagePick)}>{mapDescription}</span>
      <ReadingDialog language={language} className="terrain-map-key" title={t('Map key','คำอธิบายแผนที่')} triggerLabel="ⓘ"><p className="key-description">{mapDescription}</p><p>{isStudy ? t('Open circles: coastal starts. Square: unapproved practice end. Chevrons: direction. Amber point: assumed pinch point. White points move; hollow rings use the model run pace; a dark centre marks a slower walker. Amber/gray counts wait at exact model nodes, not physical crowd footprints.','วงกลมโปร่ง: จุดเริ่มริมฝั่ง สี่เหลี่ยม: ปลายทางฝึกที่ยังไม่รับรอง ลูกศร: ทิศทาง จุดอำพัน: คอขวดสมมติ จุดขาวเคลื่อนที่ วงโปร่งใช้ความเร็ววิ่งของแบบจำลอง จุดที่มีแกนเข้มคือผู้เดินช้า จำนวนอำพัน/เทารอที่จุดโครงข่าย ไม่ใช่พื้นที่ฝูงชนจริง') : t('Geographic reference; no crowd or route layers here.','อ้างอิงภูมิศาสตร์ ไม่มีชั้นฝูงชนหรือเส้นทางในมุมมองนี้')} {t('Place labels anchor mapped street nodes near each place, not beach centres, entrances or refuges. Click terrain for approximate DEM height; no height establishes safety.','ป้ายสถานที่ยึดจุดถนน OSM ใกล้พื้นที่ ไม่ใช่ใจกลางหาด ทางเข้า หรือจุดอพยพ คลิกภูมิประเทศดู DEM โดยประมาณ ความสูงไม่ยืนยันความปลอดภัย')}</p>
<p>{region.id==='khao-lak' ? t('Contour lines and the 3D ground come from the same 30 m data: DeltaDTM below 10 m, with trees and buildings removed, and Copernicus GLO-30 above, which can follow treetops. Not a survey. The rising water is still water at the level you choose, shown where that ground is lower and open to the sea. It has no waves, speed or arrival time.','เส้นชั้นความสูงและพื้นสามมิติมาจากข้อมูลช่องละ 30 ม. ชุดเดียวกัน ต่ำกว่า 10 ม. ใช้ DeltaDTM ที่หักต้นไม้และอาคารแล้ว สูงกว่านั้นใช้ Copernicus GLO-30 ซึ่งอาจรวมยอดไม้ ไม่ใช่ผลสำรวจ น้ำที่เพิ่มขึ้นเป็นน้ำนิ่งตามระดับที่คุณเลือก แสดงเฉพาะพื้นที่ต่ำกว่าระดับนั้นและเปิดถึงทะเล ไม่มีคลื่น ความเร็ว หรือเวลามาถึง') : t('Contour lines are cut from the same public terrain tiles as the 3D ground. Not a survey.','เส้นชั้นความสูงตัดจากข้อมูลภูมิประเทศสาธารณะชุดเดียวกับพื้นสามมิติ ไม่ใช่ผลสำรวจ')}{region.id==='khao-lak'&&<> <a href="https://doi.org/10.4121/21997565" target="_blank" rel="noreferrer">DeltaDTM ↗</a> · © DLR, Airbus, ESA Copernicus GLO-30</>}</p>{showRiskVillages&&mode!=='escape'&&riskVillages&&<p>{t('DDPM inventory rings: one symbol for every Risk code; source snapshot','\u0e27\u0e07\u0e08\u0e38\u0e14\u0e1a\u0e31\u0e0d\u0e0a\u0e35 DDPM: \u0e43\u0e0a\u0e49\u0e2a\u0e31\u0e0d\u0e25\u0e31\u0e01\u0e29\u0e13\u0e4c\u0e40\u0e14\u0e35\u0e22\u0e27\u0e01\u0e31\u0e19\u0e17\u0e38\u0e01\u0e23\u0e2b\u0e31\u0e2a Risk \u0e20\u0e32\u0e1e\u0e02\u0e49\u0e2d\u0e21\u0e39\u0e25')} {riskVillages.reviewedAt}. {t('Not people, inundation depth, routes or refuges.','\u0e44\u0e21\u0e48\u0e43\u0e0a\u0e48\u0e04\u0e19 \u0e04\u0e27\u0e32\u0e21\u0e25\u0e36\u0e01\u0e19\u0e49\u0e33 \u0e40\u0e2a\u0e49\u0e19\u0e17\u0e32\u0e07 \u0e2b\u0e23\u0e37\u0e2d\u0e08\u0e38\u0e14\u0e2d\u0e1e\u0e22\u0e1e')}</p>}{mode==='escape'&&bottlenecks.length>0&&<p><span className="choke-legend"><span className="choke-legend-swatch" aria-hidden="true"/><span className="choke-legend-label">⚠ 1–3</span></span> {t('Choke points ranked by modeled wait (tap to inspect)','คอขวดเรียงตามเวลารอจำลอง (แตะเพื่อตรวจสอบ)')}</p>}<p>{t('Walk-through opens paused at 1×. Start explicitly; 5×/30×/120× compress exercise time. Manual input, changing task or leaving the page pauses playback. Rendering stalls do not jump the clock ahead. Images and coarse DEM remain source-limited; requesting 2 pixels per CSS pixel does not create street detail.','มุมมองเดินเริ่มหยุดที่ 1× กดเริ่มเอง ความเร็ว 5×/30×/120× ย่อเวลาแบบฝึก การควบคุมด้วยตนเอง เปลี่ยนงาน หรือออกจากหน้าจะหยุดเล่น การสะดุดไม่กระโดดเวลา ภาพและ DEM หยาบจำกัดตามต้นทาง การขอ 2 พิกเซลต่อพิกเซล CSS ไม่ได้เพิ่มรายละเอียดถนน')}</p><p>{t('Buildings retain OSM footprints. Only explicit source heights extrude; missing heights and floor-derived estimates remain flat. No entrance, walkability or refuge suitability is established. Imagery: Esri/contributors; terrain: the sources named here and Mapzen; paths: OSM contributors.','เก็บรูปอาคาร OSM ไว้ อาคารสามมิติใช้เฉพาะความสูงที่ต้นทางระบุ ส่วนที่ไม่ทราบหรือประมาณจากชั้นแสดงแบน ไม่ยืนยันทางเข้า การเดินผ่าน หรือความเหมาะสมเป็นที่อพยพ ภาพ: Esri/ผู้ร่วมสร้าง ภูมิประเทศ: Mapzen/แหล่งความสูงที่อ้างอิง ทาง: ผู้ร่วมสร้าง OSM')}</p>
{(mode === 'water' || animateWater || activeHazard) && <p><WaterLegend maxDepth={activeHazard ? fileDepthScale(activeHazard.frames ?? []) : animateWater ? peak : 0} language={language} /> <span className="water-legend-title">{activeHazard ? t('Imported replay depth scale', 'สเกลความลึกไฟล์เล่นซ้ำ') : t('Illustrative water depth scale', 'สเกลความลึกน้ำสาธิต')}</span></p>}
{roofs && roofs.size > 0 && <p>{t(`Ridge lines: the roof's ridge for buildings that have a roof reading — ${roofCounts.gables} gables here (${roofCounts.stated} stated by the source snapshot, ${roofCounts.judged} read from the aerial image). The ridge runs along the footprint's long edge, because the source gives the roof shape and not its direction. These buildings have no known height, so the roof is drawn in plan, not in three dimensions. ${roofCounts.total} of ${buildings?.features.length ?? 0} buildings in this area have a roof reading; the rest are not judged.`,`เส้นหลังคา: แนวหลังคาของอาคารที่มีข้อมูลรูปหลังคา — หลังคาจั่ว ${roofCounts.gables} หลังในพื้นที่นี้ (${roofCounts.stated} ระบุจากแหล่งข้อมูล ${roofCounts.judged} อ่านจากภาพถ่ายทางอากาศ) เส้นวางตามด้านยาวของอาคาร เพราะแหล่งข้อมูลระบุรูปหลังคาแต่ไม่ระบุทิศของหลังคา อาคารเหล่านี้ไม่มีความสูงที่ทราบ จึงแสดงหลังคาในแบบผัง ไม่ใช่ในสามมิติ มีข้อมูลรูปหลังคา ${roofCounts.total} จาก ${buildings?.features.length ?? 0} อาคารในพื้นที่นี้ ที่เหลือไม่ได้ประเมิน`)}</p>}{activeHazard && <p>{t(`Water shade: the depth the model gives for each cell \u2014 pale is shallow, dark is deep, on one scale for the whole file (0\u2013${fileDepthScale(activeHazard?.frames ?? []).toFixed(1)} m), so the water darkens as it deepens and one moment can be compared with the next. A cell the model gives no depth for is not shaded at all: unknown, never safe.`,`การลงสีน้ำ: ความลึกที่แบบจำลองให้ในแต่ละเซลล์ \u2014 สีอ่อนคือตื้น สีเข้มคือลึก โดยใช้สเกลเดียวกันทั้งไฟล์ (0\u2013${fileDepthScale(activeHazard?.frames ?? []).toFixed(1)} เมตร) น้ำจึงเข้มขึ้นเมื่อลึกขึ้น และเปรียบเทียบช่วงเวลาต่าง ๆ ได้ เซลล์ที่แบบจำลองไม่ให้ความลึกจะไม่ถูกลงสีเลย: ไม่ทราบ ไม่ใช่ปลอดภัย`)}</p>}{scene && <p>{t('Rokehan scene ↗ opens an external tool that draws this place from OpenStreetMap and elevation as a manga-style 3D scene, at the sourced OSM camera node, with this place’s approximate light and the current view’s scale. It estimates the heights and details this project does not have, so it is an illustration — not a survey, a street photograph or a verified evacuation path. It opens in a new tab: the tool only permits framing on its own site. Rokehan / Location Scout is by MIYADAIKU / ','ฉาก Rokehan ↗ เปิดเครื่องมือภายนอกที่วาดสถานที่นี้จาก OpenStreetMap และข้อมูลความสูงเป็นฉาก 3 มิติสไตล์มังงะ ที่จุด OSM ที่อ้างอิง พร้อมแสงโดยประมาณของสถานที่และระยะของมุมมองปัจจุบัน เครื่องมือประมาณความสูงและรายละเอียดที่โครงการนี้ยังไม่มี จึงเป็นภาพประกอบ ไม่ใช่งานสำรวจ ไม่ใช่ภาพถ่ายระดับถนน และไม่ใช่เส้นทางอพยพที่ยืนยันแล้ว เปิดในแท็บใหม่ เพราะเครื่องมืออนุญาตให้ฝังเฟรมเฉพาะบนเว็บของผู้พัฒนาเท่านั้น Rokehan / Location Scout โดย MIYADAIKU / ')}<span lang="ja">{ROKEHAN_STUDIO}</span>{t('; free to use with attribution. Camera node:', ' ใช้ฟรีโดยต้องให้เครดิต จุดกล้อง:')} <a href={`https://www.openstreetmap.org/${scene.node}`} target="_blank" rel="noreferrer">{scene.node}</a>.</p>}</ReadingDialog>
      {region.id==='khao-lak'&&<DdpmMaps language={language} snapshot={riskVillages} shown={showRiskVillages&&mode!=='escape'} onShown={value=>{setShowRiskVillages(value);pause();if(value){manualCamera.current=true;setMode('crowd');setCamera('overview');map.current?.stop();}}} error={riskError} onShowPoint={showListedPoint}/>}
      <span className="terrain-classroom-key classroom-key">{routeKey}</span>
      </div><div className="caption-bottom">
      {scene && <a className="scene-link" href={scene.url} target="_blank" rel="noopener noreferrer" title={t('External illustration by MIYADAIKU — opens in a new tab at the sourced OSM camera node, with this place\u2019s approximate light and the current view\u2019s scale. It estimates the heights and details this project does not have: an illustration, not a survey, street photograph or verified evacuation path.','ภาพประกอบจากเครื่องมือภายนอกโดย MIYADAIKU — เปิดในแท็บใหม่ที่จุด OSM ที่อ้างอิง พร้อมแสงโดยประมาณของสถานที่และระยะของมุมมองปัจจุบัน เครื่องมือประมาณความสูงและรายละเอียดที่โครงการนี้ยังไม่มี จึงเป็นภาพประกอบ ไม่ใช่งานสำรวจ ไม่ใช่ภาพถ่ายระดับถนน และไม่ใช่เส้นทางอพยพที่ยืนยันแล้ว')} aria-label={t('Rokehan scene — opens an external manga-style 3D illustration of this place in a new tab','ฉาก Rokehan — เปิดภาพประกอบสามมิติสไตล์มังงะของพื้นที่นี้ในแท็บใหม่')}>{t('Rokehan ↗', 'Rokehan ↗')}</a>}
      <p className="terrain-credits"><a href="https://www.esri.com/">© Esri &amp; contributors</a><span> · </span>{region.id==='khao-lak'?<a href="https://doi.org/10.4121/21997565" title="DeltaDTM">{t('Heights','ความสูง')}</a>:<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen</a>}<span> · </span><a href="https://www.openstreetmap.org/copyright">OSM</a></p>
      {camera === 'walk' && <SunIndicator language={manualLanguage(location.search,navigator.language)} latitude={region.places[selected]?.lat ?? region.center[0]} longitude={region.places[selected]?.lng ?? region.center[1]} />}
      </div>
    </div>
    <div className="terrain-operations"><DockControls target={bannerDock}><label className="operation-switch"><span className="sr-only">Scene task / งาน</span><select aria-label="Scene task / งาน" value={operationView} onChange={e=>setOperationView(e.target.value)}><option value="operate">{t('Operate','ควบคุม')}</option><option value="guide" disabled={!guideAvailable}>{t('Guide','นำฝึก')}</option></select></label></DockControls>      {guideAvailable && operationView==='guide' && <div className="guide-playback" aria-label={t('Guide playback','การเล่นแบบฝึก')}>
        <button disabled={!ready} onClick={startExercise}>{isPlaying?t('Pause','หยุดชั่วคราว'):t('Play route','เล่นเส้นทาง')}</button>
        <span>{t('Elapsed','ผ่านไป')} {minutes(seconds)}</span>
        <label>{t('Speed','ความเร็ว')} <select aria-label="Guide speed / ความเร็วในคู่มือ" value={rate} onChange={e=>setRate(Number(e.target.value))}><option value={1}>1×</option><option value={5}>5×</option><option value={30}>30×</option><option value={120}>120×</option></select></label>
      </div>}
{mode === 'escape' && operationView === 'operate' && escapeProps && <EscapePlayback {...escapeProps}/>}
      {showClassroom && model && data && (
        <div role="group" className="classroom-console" aria-label={t('Evacuation exercise','แบบฝึกอพยพ')}>
          <div className="classroom-start">
            <div><p className="last-arrival">{t('Last person arrives in','คนสุดท้ายถึงใน')} <strong>{spoken(lastArrival ?? model.duration)}</strong></p><span title={t(`Walking ${speed} m/s · running ${RUN_PACE} m/s in the model`, `แบบจำลองเดิน ${speed} ม./วิ · วิ่ง ${RUN_PACE} ม./วิ`)}>{count.toLocaleString(language)} {t('people','คน')}{runCount > 0 && <> · {runCount.toLocaleString(language)} {t('run','วิ่ง')}</>}{model.slowCount > 0 && <> · {model.slowCount.toLocaleString(language)} {t('slow','เดินช้า')}</>}</span></div>
            <button className="rehearsal-play" aria-label={actionName} onClick={startExercise}>{playbackAction}</button>
          </div>
          {stallNotice || elevationNotice || (started
            ? <p className="classroom-cue" role="status">{classroomStatus}</p>
            : <p className="classroom-cue classroom-key-line"><span className="classroom-key"><span className="full-route-key">{routeKey}</span><span className="short-route-key">{t('○ Start → ■ Drill end (unapproved)','○ เริ่ม → ■ จุดฝึก (ยังไม่รับรอง)')}</span></span></p>)}
          {classroomEntry.invalid && <p className="classroom-cue" role="status">{t('Exercise link settings unavailable.','ใช้การตั้งค่าจากลิงก์นี้ไม่ได้')} <a href={classroomLink(language, 'explore')}>{t('Open classroom preset','เปิดค่าตั้งต้นชั้นเรียน')}</a></p>}
          <ClassroomLesson language={language} data={data} model={model} person={selectedWalker}
            settings={{ count, walk: speed, runShare, slowShare, width, delay: preparation, hills: slope, route }}
            seconds={seconds} arrived={current?.arrived ?? 0} started={started} onJump={jumpToEvent} onReview={onReview}
            settingsControl={compactReading && <ReadingDialog language={language} className="classroom-settings"
              title={t('Exercise settings and results','การตั้งค่าและผลแบบฝึก')} triggerLabel={t('Settings & charts','ตั้งค่าและกราฟ')}>{operationsContent}</ReadingDialog>} />
          {exerciseTimeline}
        </div>
      )}
      {!showClassroom && stallNotice}
      {!showClassroom && elevationNotice}
      {isStudy && !model && !dataFailures.routes && <p className="classroom-cue" role="status">{data ? t('Loading elevation for the exercise…','กำลังโหลดข้อมูลความสูงสำหรับแบบฝึก…') : t('Loading exercise routes…','กำลังโหลดเส้นทางฝึก…')}</p>}
      {isStudy && (dataFailures.routes || dataFailures.replay) && <div className="dataset-status">
        <span role="status">{dataFailures.routes
          ? t('Practice routes unavailable.', 'เส้นทางฝึกยังโหลดไม่ได้')
          : t('Water replay unavailable.', 'ยังเล่นซ้ำข้อมูลน้ำไม่ได้')}</span>
        <button onClick={() => setDataAttempt(value => value + 1)}>{t('Retry data', 'ลองโหลดข้อมูลใหม่')}</button>
      </div>}
      {!compactReading && <PagedFlow label="Rehearsal controls and guide" className="operations-pages">{operationsContent}</PagedFlow>}
    </div>
      <DockControls target={bannerDock}><div className="exercise-console" id="exercise-console"><TechnicalData language={language} symbol /><ReadingDialog language={language} triggerLabel={t('Sources','แหล่งข้อมูล')} title={t('Sources, assumptions, settings & coverage','แหล่งข้อมูล สมมติฐาน การตั้งค่า และพื้นที่ครอบคลุม')}><div className="console-sections">
      {isStudy && model && data && <section className="console-section" id="console-method">
        <h3>{t('Sources and assumptions','แหล่งข้อมูลและสมมติฐาน')}</h3>
      <ExerciseMethod language={language} speed={speed} preparation={preparation} width={width} accessed={data.accessed} terrainAccessed={grid?.accessed} slope={slope} slower={model.slowCount}/>
      </section>}
      <details className="console-section" id="console-settings">
        <summary>{t('Scenario settings, data and coverage','การตั้งค่าฉากทัศน์ ข้อมูล และพื้นที่ครอบคลุม')}</summary>
      <label><input type="checkbox" checked={buildingsEnabled} disabled={flat} onChange={e=>setBuildingsEnabled(e.target.checked)} /> {t('OSM buildings','อาคาร OSM')}</label>
      {buildingsEnabled && <p className="building-source-note">{buildings ? <>{buildings.counts.total.toLocaleString()} {t('mapped footprints','รูปอาคารในแผนที่')} · {buildings.counts.heightTag} {t('explicit height tags extruded','ระบุความสูง แสดงสามมิติ')} · {buildings.counts.levelsEstimate + buildings.counts.unknown} {t('unknown or floor-estimated heights: flat','ไม่ทราบหรือประมาณจากชั้น: แบน')}. <a href={buildings.sourceUrl} target="_blank" rel="noreferrer">{t('OSM source','แหล่ง OSM')}</a> · {buildings.retrievedAt.slice(0,10)}. {t('Local snapshot, not every building. Source heights are not surveyed here. Footprints do not establish entrances, walkability or approved refuges.','ข้อมูลเฉพาะพื้นที่ ไม่ใช่อาคารทุกหลัง ยังไม่ได้สำรวจยืนยันความสูงต้นทาง รูปอาคารไม่ยืนยันทางเข้า การเดินผ่าน หรือจุดอพยพที่อนุมัติ')}</> : buildingError || t('Loading building snapshot…','กำลังโหลดข้อมูลอาคาร…')}</p>}

      <div className="scenario-settings-row">
        {model && <label>{t('Assumed pinch width','ความกว้างคอขวดสมมติ')}<select aria-label={t('Assumed pinch width','ความกว้างคอขวดสมมติ')} value={width} onChange={e => setWidth(Number(e.target.value))}><option value={1}>1 m</option><option value={2}>2 m</option><option value={6}>6 m</option></select></label>}
        {grid && <><label><input type="checkbox" checked={animateWater} disabled={!!hazard || flat} onChange={e => { setAnimateWater(e.target.checked); setMode('crowd'); setScreen(e.target.checked); }} /> {t('Animate illustrative water rise','แสดงน้ำสาธิตเพิ่มระดับ')}</label><label>{t('Screen peak','ระดับสาธิตสูงสุด')}<select aria-label={t('Demonstration peak level','ระดับน้ำสาธิตสูงสุด')} value={peak} onChange={e => setPeak(Number(e.target.value))}><option value={5}>+5 m MSL</option><option value={10}>+10 m MSL</option><option value={15}>+15 m MSL</option><option value={20}>+20 m MSL</option></select></label><label>{t('Rise duration','ระยะเวลาเพิ่มระดับ')}<select aria-label={t('Demonstration rise duration','ระยะเวลาเพิ่มระดับน้ำสาธิต')} value={riseMinutes} onChange={e => setRiseMinutes(Number(e.target.value))}><option value={5}>5 {t('exercise min','นาทีแบบฝึก')}</option><option value={10}>10 {t('exercise min','นาทีแบบฝึก')}</option><option value={20}>20 {t('exercise min','นาทีแบบฝึก')}</option></select></label></>}
        <button disabled={!ready || flat} onClick={() => { setDimension('3d'); view('coast'); }}>{t('Scenic coast view','วิวชายฝั่ง')}</button><button onClick={() => { setFlat(true); pause(); setQueueFocus(undefined); }}>{t('Basic map fallback','แผนที่พื้นฐาน')}</button>
      </div>
      <p className="scenario-provenance">{hazard && mode === 'escape' ? <>{t('Imported replay retained, but not displayed in Escape. Switch to Water level to inspect it. Escape uses the chosen illustrative surface only.','เก็บไฟล์เล่นซ้ำที่นำเข้าไว้ แต่ไม่แสดงในแบบฝึกอพยพ เลือกระดับน้ำเพื่อดูไฟล์นั้น แบบฝึกอพยพใช้ผิวน้ำสาธิตที่ตั้งขึ้นเท่านั้น')}</> : hazard ? <>{t('Imported research replay:','ผลวิจัยเล่นซ้ำที่นำเข้า:')} <a href={hazard.sourceUrl} target="_blank" rel="noreferrer">{hazard.title}</a> · {hazard.model} · {hazard.verticalDatum} · {t('approval not independently verified.','ยังไม่ได้ตรวจสอบการอนุมัติโดยอิสระ')} {waterFrame?.waveHeightM == null ? t('Wave height at a gauge is not supplied for this time.','ไม่มีข้อมูลความสูงคลื่นจากสถานีวัดในเวลานี้') : t(`Model wave height at ${hazard.waveGauge?.name}: ${waterFrame.waveHeightM.toFixed(2)} m (crest-to-trough).`,`ความสูงคลื่นจำลองที่ ${hazard.waveGauge?.name}: ${waterFrame.waveHeightM.toFixed(2)} เมตร (ยอดถึงท้องคลื่น)`)}</> : <>{t('Wave prediction and approved destinations are not connected.','ยังไม่เชื่อมต่อการพยากรณ์คลื่นและปลายทางที่ได้รับอนุมัติ')} {animateWater ? t(`The animated +${shownWaterLevel.toFixed(1)} m level is a user-chosen terrain demonstration, not a predicted wave height or arrival time.`,`ระดับเคลื่อนไหว +${shownWaterLevel.toFixed(1)} เมตรเป็นการสาธิตเทียบภูมิประเทศที่ผู้ใช้ตั้ง ไม่ใช่ความสูงคลื่นหรือเวลาถึงที่พยากรณ์`) : t('The water slider screens terrain; it does not predict tsunami wave height.','แถบระดับน้ำใช้เทียบภูมิประเทศ ไม่ได้พยากรณ์ความสูงคลื่นสึนามิ')}</>}</p>
      <label className="scenario-import">{t('Load research inundation frames (JSON, on this device only)','เปิดเฟรมน้ำท่วมวิจัย (JSON เฉพาะอุปกรณ์นี้)')}<input aria-label={t('Load research inundation scenario','เปิดฉากทัศน์น้ำท่วมวิจัย')} type="file" accept="application/json,.json" onChange={e => { void importScenario(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {hazard && <button onClick={() => { setHazard(undefined); pause(); }}>{t('Remove imported scenario','นำฉากทัศน์ที่นำเข้าออก')}</button>}
      {importError && <p role="alert">{importError}</p>}
      {waterSurfaceError && <p role="status">{t('3D water surface unavailable; footprint layer remains visible.','แสดงผิวน้ำสามมิติไม่ได้ ยังแสดงชั้นขอบเขตน้ำ')} {waterSurfaceError}</p>}
      <p>{t('Format: warning-relative seconds, EPSG:4326 cell bounds, north-to-south rows, MSL datum and depth in metres. A wave-height gauge needs its own location and crest-to-trough definition. No upload or automatic approval.','รูปแบบ: วินาทีจากคำเตือน ขอบเขตเซลล์ EPSG:4326 แถวจากเหนือไปใต้ อ้างอิง MSL และความลึกเป็นเมตร สถานีความสูงคลื่นต้องมีตำแหน่งและนิยามยอดถึงท้องคลื่นของตนเอง ไม่มีการอัปโหลดหรืออนุมัติอัตโนมัติ')} <a href="/data/hazard-replay.schema.json" target="_blank" rel="noreferrer">{t('Scenario file schema','ข้อกำหนดไฟล์ฉากทัศน์')}</a>.</p>
      <p>{t('Coverage: satellite/DEM views work across the listed regions; the sourced walking-network exercise currently covers Bang Niang only. Each additional beach needs its own route, destination and hazard pack. Public-source candidates:','พื้นที่ครอบคลุม: มีภาพถ่ายและ DEM สำหรับภูมิภาคในรายการ แบบฝึกโครงข่ายเดินที่มีแหล่งอ้างอิงครอบคลุมบางเนียงเท่านั้น ชายหาดอื่นต้องมีชุดเส้นทาง ปลายทาง และภัยของตนเอง แหล่งสาธารณะที่อาจนำมาใช้:')} <a href="https://www.clawpack.org/tsunamidata.html" target="_blank" rel="noreferrer">GeoClaw</a> · <a href="https://www.gebco.net/data-products/gridded-bathymetry-data" target="_blank" rel="noreferrer">GEBCO</a> · <a href="https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/tsunamis" target="_blank" rel="noreferrer">NOAA</a>. {t('Not connected live feeds.','ยังไม่ใช่ฟีดสดที่เชื่อมต่อแล้ว')}</p>
      </details>
      {consoleSlot && <details className="console-section"><summary>{t('Local context and personal plan','ข้อมูลพื้นที่และแผนส่วนบุคคล')}</summary>{consoleSlot}</details>}
        </div></ReadingDialog></div></DockControls>
  </section>;
}
