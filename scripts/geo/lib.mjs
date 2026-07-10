import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as turf from '@turf/turf';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const RUTA_GEO = join(__dirname, '..', '..', 'storage', 'app', 'public', 'geo');
export const RUTA_VEREDAS_SHP = join(__dirname, '..', '..', 'storage', 'app', 'private', 'Veredas', 'shp_CRVeredas_2024.shp');
export const RUTA_VEREDAS_DBF = join(__dirname, '..', '..', 'storage', 'app', 'private', 'Veredas', 'shp_CRVeredas_2024.dbf');
export const SAN_MARTIN_DANE = '50689';
export const BASE = process.env.SOCRATA_BASE_URL || 'https://www.datos.gov.co';
export const TOKEN = process.env.SOCRATA_APP_TOKEN || '';

const MAPA_APTITUD = {
  'aptitud alta': 'Aptitud alta',
  'aptitud media': 'Aptitud media',
  'aptitud baja': 'Aptitud baja',
  'no apta': 'No apta',
  'exclusion legal': 'Exclusión legal',
};

export function normalizarAptitud(raw) {
  const k = (raw || '').toString().trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  return MAPA_APTITUD[k] || raw;
}

export async function fetchSocrataSanMartin(datasetId, { scope }) {
  const headers = TOKEN ? { 'X-App-Token': TOKEN } : {};
  const limit = 1000;
  let offset = 0;
  const filas = [];
  for (;;) {
    const params = new URLSearchParams({ $limit: String(limit), $offset: String(offset), $order: 'consecutiv' });
    if (scope === 'nacional') params.set('cod_dane_m', SAN_MARTIN_DANE);
    const url = `${BASE}/resource/${datasetId}.json?${params.toString()}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Socrata ${datasetId} HTTP ${res.status}`);
    const page = await res.json();
    filas.push(...page);
    if (page.length < limit) break;
    offset += limit;
  }
  return filas;
}

export function simplificar(geojson, tol = 0.0008) {
  return turf.simplify(geojson, { tolerance: tol, highQuality: false, mutate: true });
}
