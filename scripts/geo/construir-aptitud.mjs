import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as turf from '@turf/turf';
import { RUTA_GEO, fetchSocrataSanMartin, normalizarAptitud, simplificar } from './lib.mjs';

const DATASETS = {
  cacao: { id: 'jdjx-qer4', scope: 'nacional' },
  cerdos: { id: 'xx9f-77ru', scope: 'nacional' },
  platano: { id: 's677-e5cz', scope: 'meta' },
};
const CLASES = ['Aptitud alta', 'Aptitud media', 'Aptitud baja', 'No apta', 'Exclusión legal'];

const veredas = JSON.parse(readFileSync(join(RUTA_GEO, 'veredas_sanmartin.geojson'), 'utf8')).features;

// Límite municipal de San Martín = unión de todas sus veredas. Se usa SOLO para el
// dataset scope='meta' (plátano), que no trae `cod_dane_m` y por tanto no puede filtrarse
// en el request Socrata como cacao/cerdos (scope='nacional').
const limiteMunicipio = turf.union({ type: 'FeatureCollection', features: veredas });

function veredaDeCentroide(geom) {
  let pt;
  try { pt = turf.centroid({ type: 'Feature', geometry: geom, properties: {} }); }
  catch { return null; }
  for (const v of veredas) {
    try { if (turf.booleanPointInPolygon(pt, v)) return v; } catch { /* geom inválida */ }
  }
  return null;
}

function vacio() { return Object.fromEntries(CLASES.map(c => [c, { ha: 0, pct: 0 }])); }
function pcts(clases, total) {
  for (const c of CLASES) clases[c].pct = total > 0 ? +(clases[c].ha / total * 100).toFixed(1) : 0;
}
function dominante(clases) {
  return CLASES.reduce((a, b) => (clases[b].ha > clases[a].ha ? b : a), CLASES[0]);
}

for (const [act, cfg] of Object.entries(DATASETS)) {
  const filas = await fetchSocrataSanMartin(cfg.id, { scope: cfg.scope });

  const resumen = { actividad: act, total_ha: 0, clases: vacio() };
  const porVereda = {};
  for (const v of veredas) {
    porVereda[v.properties.codigo_ver] = { nombre_ver: v.properties.nombre_ver, total_ha: 0, clases: vacio(), dominante: null };
  }
  const feats = [];

  for (const fila of filas) {
    const aptitud = normalizarAptitud(fila.aptitud);
    const ha = Number(fila.area_ha || 0);
    const geom = fila.the_geom;
    if (!geom) continue;

    // Para 'meta' (plátano) sólo se conservan polígonos cuyo centroide cae en alguna vereda de San Martín.
    const vereda = veredaDeCentroide(geom);
    if (cfg.scope === 'meta' && !vereda) continue;

    // DESVIACIÓN DEL PLAN: el dataset 'meta' (plátano) incluye polígonos regionales enormes
    // (p. ej. una clase "NO APTA" de ~1.54M ha en 8 partes) cuyo centroide-vértice-promedio
    // puede caer dentro de una vereda de San Martín aunque el polígono cubra gran parte del
    // departamento. Atribuir el area_ha COMPLETO de Socrata a San Martín en ese caso infla el
    // total (millones de ha en vez de cientos de miles, como exige el Step 4 del plan). Por
    // eso, sólo para scope='meta', se recorta geométricamente el polígono contra el límite
    // municipal (unión de veredas) y se usa el área/geom recortada. cacao/cerdos (scope=
    // 'nacional') no se tocan: ya vienen filtrados por cod_dane_m en el propio request Socrata.
    let geomFinal = geom;
    let ha2 = ha;
    if (cfg.scope === 'meta') {
      let recorte;
      try {
        recorte = turf.intersect({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: geom, properties: {} }, limiteMunicipio] });
      } catch { recorte = null; }
      if (!recorte) continue;
      geomFinal = recorte.geometry;
      ha2 = turf.area(recorte) / 10000;
    }

    if (resumen.clases[aptitud]) { resumen.clases[aptitud].ha += ha2; resumen.total_ha += ha2; }
    if (vereda) {
      const b = porVereda[vereda.properties.codigo_ver];
      if (b.clases[aptitud]) { b.clases[aptitud].ha += ha2; b.total_ha += ha2; }
    }
    feats.push({ type: 'Feature', properties: { aptitud, area_ha: +ha2.toFixed(2) }, geometry: geomFinal });
  }

  pcts(resumen.clases, resumen.total_ha);
  resumen.total_ha = +resumen.total_ha.toFixed(1);
  for (const c of CLASES) resumen.clases[c].ha = +resumen.clases[c].ha.toFixed(1);
  for (const cod of Object.keys(porVereda)) {
    const b = porVereda[cod];
    pcts(b.clases, b.total_ha);
    b.dominante = b.total_ha > 0 ? dominante(b.clases) : null;
    b.total_ha = +b.total_ha.toFixed(1);
    for (const c of CLASES) b.clases[c].ha = +b.clases[c].ha.toFixed(1);
  }

  const fc = { type: 'FeatureCollection', features: feats };
  simplificar(fc, 0.0008);
  writeFileSync(join(RUTA_GEO, `aptitud_${act}.geojson`), JSON.stringify(fc));
  writeFileSync(join(RUTA_GEO, `aptitud_${act}_resumen.json`), JSON.stringify(resumen, null, 2));
  writeFileSync(join(RUTA_GEO, `aptitud_${act}_por_vereda.json`), JSON.stringify(porVereda, null, 2));
  console.log(`${act}: ${feats.length} polígonos, total ${resumen.total_ha} ha, clases`, Object.fromEntries(CLASES.map(c => [c, resumen.clases[c].pct + '%'])));
}
