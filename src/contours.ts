import { useEffect, useState } from 'react';
import type { ExpressionSpecification, Map as TerrainMap } from 'maplibre-gl';

export type ContourPack = GeoJSON.FeatureCollection<
  GeoJSON.LineString | GeoJSON.Point, { elevation: number; sourceId: string }
>;

const bundles = import.meta.glob<string>('./generated/khao-lak-contours-10m.geojson', {
  eager: true, query: '?url&no-inline', import: 'default',
});
const url = bundles['./generated/khao-lak-contours-10m.geojson'];
export const hasKhaoLakContours = Boolean(url);
export const mitrearthSource = 'https://www.mitrearth.org/8-30-flood-mitigation-data/';
export const contourInk = '#eae6d5';
export const contourCasing = '#243a3b';

export function useContours(enabled: boolean) {
  const [result, setResult] = useState<{ data?: ContourPack; failed?: true }>({});
  useEffect(() => {
    if (!enabled || !url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Could not load contours');
        return response.json();
      })
      .then((data: ContourPack) => {
        if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) {
          throw new Error('Invalid contour collection');
        }
        if (!controller.signal.aborted) setResult({ data });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ failed: true }); });
    return () => { controller.abort(); setResult({}); };
  }, [enabled]);
  return enabled ? result : {};
}

export function addContours(map: TerrainMap, data: ContourPack) {
  const source = 'study-contours';
  const casing = 'study-contour-casing';
  const labels = 'study-contour-labels';
  const before = 'route-casing';
  const indexLine: ExpressionSpecification = ['==', ['%', ['get', 'elevation'], 50], 0];
  map.addSource(source, { type: 'geojson', data, tolerance: 0 });
  map.addLayer({
    id: casing, type: 'line', source, filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': contourCasing, 'line-width': 2.25, 'line-opacity': ['case', indexLine, 0.75, 0.32] },
  }, before);
  map.addLayer({
    id: source, type: 'line', source, filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': contourInk, 'line-width': ['case', indexLine, 1.35, 0.75],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, ['case', indexLine, 0.84, 0.14],
        15, ['case', indexLine, 0.9, 0.55]] },
  }, before);
  map.addLayer({
    id: labels, type: 'symbol', source, minzoom: 12, filter: ['==', ['geometry-type'], 'Point'],
    layout: { 'text-field': ['concat', ['to-string', ['get', 'elevation']], ' m'], 'text-size': 11,
      'text-font': ['Jost Regular'], 'text-ignore-placement': true },
    paint: { 'text-color': contourInk, 'text-halo-color': contourCasing, 'text-halo-width': 1.5 },
  }, before);
  return () => {
    for (const id of [labels, source, casing]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(source)) map.removeSource(source);
  };
}
