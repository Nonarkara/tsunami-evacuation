import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { type CoastalRegion, type Place } from "./research";
import type { RouteData } from './crowd';
import { routeArrows } from './rehearsal';
import type { BuildingPack } from "./buildings";
import { riskPoint, villageHit, villageSummary, type RiskVillageSnapshot } from "./ddpm-maps";
import { placeReference } from './place-references';
import { contourInk, contourCasing, type ContourPack } from './contours';

/**
 * Basic 2D reference map used when 3D rendering is unavailable.
 * It draws only mapped facts: place markers and OpenStreetMap building footprints.
 * The rehearsal may supply its sourced routes and synthetic exercise frame.
 */
export function StudyMap({
  region,
  selected,
  onSelect,
  buildings,
  villages,
  focus,
  overview,
  pinchEdge,
  trackedId,
  onManualMove,
  routes,
  crowd,
  contours,
}: {
  region: CoastalRegion;
  selected: number;
  onSelect: (n: number) => void;
  buildings?: BuildingPack;
  villages?: RiskVillageSnapshot | null;
  focus?: [number, number] | null;
  overview?: number;
  pinchEdge?: string;
  trackedId?: number;
  onManualMove?: () => void;
  routes?: RouteData;
  crowd?: GeoJSON.Feature<GeoJSON.Point>[];
  contours?: ContourPack;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markersRef = useRef<{index:number;marker:L.Marker}[]>([]);
  const buildingLayerRef = useRef<L.LayerGroup | null>(null);
  const villageLayerRef = useRef<L.LayerGroup | null>(null);

  const satLayerRef = useRef<L.TileLayer | null>(null);
  const topoLayerRef = useRef<L.TileLayer | null>(null);

  const callback = useRef(onSelect);
  callback.current = onSelect;
  const manualMove = useRef(onManualMove);
  manualMove.current = onManualMove;

  const [baseLayer, setBaseLayer] = useState<"sat" | "topo">("sat");
  const [isFlownIn, setIsFlownIn] = useState(false);
  const [failed, setFailed] = useState(false);

  const activePlace: Place | undefined = region.places[selected];

  // Initialize Map
  useEffect(() => {
    if (!container.current) return;

    const m = L.map(container.current, {
      center: region.center,
      zoom: region.zoom,
      scrollWheelZoom: false,
      zoomControl: false,
      attributionControl: false,
    });
    map.current = m;
    m.createPane('study-contours').style.zIndex = '350';
    m.on('dragstart boxzoomstart click', () => manualMove.current?.());
    const mapElement = container.current;
    const pauseFromInput = (event: Event) => {
      if (event instanceof KeyboardEvent && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', '='].includes(event.key)) return;
      manualMove.current?.();
    };
    mapElement.addEventListener('keydown', pauseFromInput);
    mapElement.addEventListener('pointerdown', pauseFromInput);


    L.control.zoom({ position: "topright" }).addTo(m);
    L.control.scale({ position: "bottomleft", imperial: false }).addTo(m);

    // High-resolution Esri World Imagery (Satellite / Aerial Aerials)
    let satErrors = 0;
    const sat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution:
          '&copy; <a href="https://www.esri.com/">Esri imagery and contributors</a>',
        maxZoom: 18,
      },
    ).on("tileerror", () => {
      satErrors++;
      if (satErrors > 6) setFailed(true);
    });

    // High-contrast Esri Topographic Map (Elevation & Contours)
    const topo = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution:
          '&copy; <a href="https://www.esri.com/">Esri Topographic</a>',
        maxZoom: 18,
      },
    );

    satLayerRef.current = sat;
    topoLayerRef.current = topo;

    // Default to Satellite Imagery
    sat.addTo(m);

    // Mapped building footprints, drawn as outlines only.
    const buildingGroup = L.layerGroup().addTo(m);
    buildingLayerRef.current = buildingGroup;
    const villageGroup = L.layerGroup().addTo(m);
    villageLayerRef.current = villageGroup;

    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(container.current);
    setTimeout(() => m.invalidateSize(), 80);

    return () => {
      observer.disconnect();
      mapElement.removeEventListener('keydown', pauseFromInput);
      mapElement.removeEventListener('pointerdown', pauseFromInput);
      m.remove();
      map.current = null;
      buildingLayerRef.current = null;
      villageLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !contours || baseLayer !== 'sat') return;
    const pane = 'study-contours';
    const major: L.LatLngTuple[][] = [], minor: L.LatLngTuple[][] = [];
    for (const { geometry, properties } of contours.features) {
      if (geometry.type !== 'LineString') continue;
      const points = geometry.coordinates.map(([lng, lat]): L.LatLngTuple => [lat, lng]);
      (properties.elevation % 50 === 0 ? major : minor).push(points);
    }
    const renderer = L.canvas({ pane }).addTo(m);
    const path = { renderer, pane, interactive: false, smoothFactor: 0 };
    const casing = L.polyline(major, { ...path, color: contourCasing, weight: 2.25, opacity: 0.75 }).addTo(m);
    const indexLines = L.polyline(major, { ...path, color: contourInk, weight: 1.35, opacity: 0.84 }).addTo(m);
    const detailLines = L.polyline(minor, { ...path, color: contourInk, weight: 0.75 }).addTo(m);
    const labels = L.geoJSON(contours, {
      filter: feature => feature.geometry.type === 'Point',
      pointToLayer: (feature, latlng) => {
        const value = document.createElement('span');
        value.textContent = `${feature.properties.elevation} m`;
        return L.marker(latlng, { pane, interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'fallback-contour-label', html: value, iconSize: [28, 14] }) });
      },
    });
    const onZoom = () => {
      const zoom = m.getZoom();
      detailLines.setStyle({ opacity: zoom >= 15 ? 0.55 : zoom >= 13 ? 0.32 : 0.14 });
      if (zoom >= 12) labels.addTo(m); else labels.remove();
    };
    m.on('zoomend', onZoom);
    onZoom();
    return () => {
      m.off('zoomend', onZoom);
      labels.remove(); detailLines.remove(); indexLines.remove(); casing.remove(); renderer.remove();
    };
  }, [contours, baseLayer]);

  const renderCrowd = useRef<{
    bounds: L.LatLngBounds;
    group: L.LayerGroup;
    canvas: L.Canvas;
    markers: Map<string, L.CircleMarker>;
  } | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !routes) return;
    const paths = L.layerGroup().addTo(m);
    const bounds = L.latLngBounds([]);
    for (const route of routes.routes) {
      const points = route.coordinates.map(([lng, lat]) => L.latLng(lat, lng));
      L.polyline(points, { color: '#12354e', weight: 5, interactive: false }).addTo(paths);
      L.polyline(points, { color: '#fafaf7', weight: 2, interactive: false }).addTo(paths);
      points.forEach(point => bounds.extend(point));
      for (const arrow of routeArrows(route, 300).features) {
        const [lng, lat] = arrow.geometry.coordinates;
        const element = document.createElement('span');
        element.className = 'fallback-direction';
        element.textContent = '▲';
        element.style.rotate = `${Number(arrow.properties?.heading) || 0}deg`;
        L.marker([lat, lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'fallback-arrow', html: element, iconSize: [12, 12] }) }).addTo(paths);
      }
    }
    for (const route of routes.routes) {
      const [lng, lat] = route.coordinates[0];
      L.circleMarker([lat, lng], { radius: 5, color: '#12354e', weight: 2, fillColor: '#fafaf7', fillOpacity: 1, interactive: false }).addTo(paths);
    }
    const [longitude, latitude] = routes.destination;
    L.marker([latitude, longitude], {
      interactive: false, keyboard: false, icon: L.divIcon({ className: 'fallback-practice-end', iconSize: [12, 12] }),
    }).addTo(paths);
    const people = L.layerGroup().addTo(m);
    const canvas = L.canvas().addTo(m);
    renderCrowd.current = { bounds, group: people, canvas, markers: new Map() };
    m.fitBounds(bounds, { padding: [24, 24], animate: false });
    return () => { renderCrowd.current = null; people.remove(); paths.remove(); canvas.remove(); };
  }, [routes]);

  useEffect(() => {
    if (!renderCrowd.current) return;
    const { group, canvas: renderer, markers } = renderCrowd.current;
    const visible = new Set<string>();
    for (const point of crowd ?? []) {
      const [lng, lat] = point.geometry.coordinates;
      const status = point.properties?.status;
      const tracked = trackedId !== undefined && point.properties?.person === trackedId;
      const id = String(tracked ? 'tracked:' + trackedId : point.properties?.person ?? `${status}:${point.properties?.edge}`);
      visible.add(id);
      let marker = markers.get(id);
      if (!marker) {
        const running = point.properties?.run === true;
        const fillColor = status === 'queued' ? '#f59e0b' : status === 'pending' ? '#9ba39a' : '#fafaf7';
        marker = L.circleMarker([lat, lng], {
          renderer, radius: tracked ? 6 : status === 'walking' ? 2.5 : 5, weight: tracked ? 2 : 1,
          color: tracked ? '#f59e0b' : '#12354e', fillColor, fillOpacity: running ? 0 : 1, interactive: false,
        }).addTo(group);
        markers.set(id, marker);
      } else {
        const previous = marker.getLatLng();
        if (previous.lat !== lat || previous.lng !== lng) marker.setLatLng([lat, lng]);
      }
    }
    for (const [id, marker] of markers) {
      if (visible.has(id)) continue;
      group.removeLayer(marker);
      markers.delete(id);
    }
  }, [routes, crowd, trackedId]);

  const pinchCount = crowd?.find(point => point.properties?.status === 'queued' && point.properties?.edge === pinchEdge);
  const waitingAtPinch = pinchCount?.properties?.count;
  const pinchLng = pinchCount?.geometry.coordinates[0], pinchLat = pinchCount?.geometry.coordinates[1];
  const pinchMarker = useRef<L.Marker | null>(null);
  useEffect(() => {
    if (!map.current || pinchLng === undefined || pinchLat === undefined || !waitingAtPinch) return;
    const label = document.createElement('span');
    label.className = 'classroom-map-queue';
    label.textContent = String(waitingAtPinch);
    const icon = L.divIcon({ className: 'fallback-queue-label', html: label, iconSize: [0, 0] });
    pinchMarker.current = L.marker([pinchLat, pinchLng], { icon, interactive: false, keyboard: false }).addTo(map.current);
    return () => { pinchMarker.current?.remove(); pinchMarker.current = null; };
  }, [pinchLng, pinchLat, waitingAtPinch]);

  // Switch Base Tile Layer (Satellite vs Topo)
  useEffect(() => {
    if (!map.current || !satLayerRef.current || !topoLayerRef.current) return;
    const m = map.current;
    if (baseLayer === "sat") {
      m.removeLayer(topoLayerRef.current);
      satLayerRef.current.addTo(m);
    } else {
      m.removeLayer(satLayerRef.current);
      topoLayerRef.current.addTo(m);
    }
  }, [baseLayer]);

  // Update Region Markers & Fit Bounds
  useEffect(() => {
    if (!map.current) return;
    const m = map.current;

    // Clear old markers
    markersRef.current.forEach(({marker}) => marker.remove());
    markersRef.current = [];

    // Add new markers for region
    markersRef.current = region.places.flatMap((p, i) => {
      const reference=placeReference(region.id,i);if(!reference)return [];
      const marker = L.marker([reference.coord[1],reference.coord[0]], {
        keyboard: true,
        title: `${i + 1}. ${p.name} (${p.thaiName}) · OSM ${reference.node}`,
        icon: L.divIcon({
          className: `place-marker ${selected === i ? "selected" : ""}`,
          html: `<span>${i + 1}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      })
        .bindTooltip(
          `<div class="marker-tip">
            <strong>${i + 1}. ${p.name}</strong> <small>(${p.thaiName})</small><br/>
            <span>Mapped street-node context · ${reference.node} · not a beach centre, entrance or refuge</span>
          </div>`,
          {
            direction: "top",
            offset: [0, -16],
            className: "map-marker-tooltip",
          },
        )
        .addTo(m)
        .on("click", () => {
          callback.current(i);
        });
      return [{index:i,marker}];
    });

    if (region.places.length > 0 && !isFlownIn && !routes) {
      m.fitBounds(
        L.latLngBounds(region.places.map((p) => L.latLng(p.lat, p.lng))),
        { padding: [40, 40], maxZoom: 13 },
      );
    }
  }, [region]);

  // Draw the OpenStreetMap building snapshot for the selected place.
  useEffect(() => {
    const group = buildingLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!buildings || buildings.features.length === 0) return;
    L.geoJSON(buildings as unknown as GeoJSON.FeatureCollection, {
      interactive: false,
      style: {
        color: "#12354e",
        weight: 0.6,
        opacity: 0.45,
        fill: true,
        fillColor: "#dbe4e8",
        fillOpacity: 0.14,
      },
    }).addTo(group);
  }, [buildings]);

  useEffect(() => {
    const group = villageLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!villages) return;
    for (const feature of villages.features) {
      const hit = villageHit(feature.properties);
      const [lon, lat] = feature.geometry.coordinates;
      if (!hit) continue;
      const label=document.createElement('span');label.textContent=villageSummary(hit);
      L.circleMarker([lat, lon], {
        radius: 4,
        color: riskPoint.stroke,
        weight: riskPoint.strokeWidth,
        fillColor: riskPoint.fill,
        fillOpacity: 1,
      }).bindTooltip(label, { direction: "top", className: "map-marker-tooltip" }).addTo(group);
    }
  }, [villages]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (focus) m.stop().setView([focus[1], focus[0]], 14, { animate: false });
    else if (overview && renderCrowd.current) m.stop().fitBounds(renderCrowd.current.bounds, { padding: [24, 24], animate: false });
  }, [focus, overview]);

  // Fly-In Camera Action to Active Place
  const flyToPlace = useCallback((p: Place, zoomLevel = 15) => {
    if (!map.current) return;
    setIsFlownIn(true);
    map.current.flyTo([p.lat, p.lng], zoomLevel, {
      duration: .25,
      animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      easeLinearity: 0.25,
    });
  }, []);

  const resetRegionalOverview = useCallback(() => {
    if (!map.current || region.places.length === 0) return;
    setIsFlownIn(false);
    map.current.fitBounds(
      L.latLngBounds(region.places.map((p) => L.latLng(p.lat, p.lng))),
      { padding: [40, 40], maxZoom: 13 },
    );
  }, [region]);

  // Synchronize Active Marker Selection
  useEffect(() => {
    markersRef.current.forEach(({marker,index}) => {
      const isSelected = selected === index;
      const el = marker.getElement();
      if (el) el.classList.toggle("selected", isSelected);
    });

    if (activePlace && isFlownIn) {
      flyToPlace(activePlace, 15);
    }
  }, [selected, activePlace, isFlownIn, flyToPlace]);

  return (
    <div className="map-wrap map-reference">
      {/* Interactive Leaflet Map Viewport */}
      <div
        ref={container}
        className={`map ${baseLayer === "sat" ? "satellite-view" : "topo-view"}`}
        role="region"
        aria-label={`Interactive map of ${region.name}`}
      />

      {failed && (
        <div className="map-fallback-banner" role="alert">
          Satellite tiles unavailable. Try the topographic layer or retry later. No offline basemap is installed.
        </div>
      )}

      {/* ── § Layer & Camera Controls ── */}
      <div className="map-controls-overlay">
        <div className="control-button-group">
          <button
            className={`map-ctrl-btn ${baseLayer === "sat" ? "active" : ""}`}
            onClick={() => setBaseLayer(baseLayer === "sat" ? "topo" : "sat")}
            title="Toggle between Esri Satellite Aerial Imagery and Topographic Contours"
          >
            {baseLayer === "sat" ? "Aerial" : "Topo"}
          </button>
        </div>

        <div className="control-button-group">
          {activePlace && (
            <button
              className={`map-ctrl-btn fly-btn ${isFlownIn ? "flown" : ""}`}
              onClick={() => {
                if (isFlownIn) {
                  resetRegionalOverview();
                } else {
                  flyToPlace(activePlace, 15);
                }
              }}
              title="Move the map to the selected place"
            >
              {isFlownIn ? "Region" : "Focus"}
            </button>
          )}

          <button
            className="map-ctrl-btn"
            onClick={resetRegionalOverview}
            title="Reset map view to entire coastal subduction reach"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
