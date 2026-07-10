import { open } from 'shapefile';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUTA_VEREDAS_SHP, RUTA_VEREDAS_DBF, RUTA_GEO, SAN_MARTIN_DANE, simplificar } from './lib.mjs';

const features = [];
// NOTA: el .cpg del shapefile indica UTF-8 (verificado); 'latin1' producía mojibake
// (p. ej. "LA CASTAÃ‘EDA" en vez de "LA CASTAÑEDA"). Desviación del plan (que indicaba 'latin1').
const source = await open(RUTA_VEREDAS_SHP, RUTA_VEREDAS_DBF, { encoding: 'utf-8' });
for (;;) {
  const { done, value } = await source.read();
  if (done) break;
  const p = value.properties || {};
  if (String(p.DPTOMPIO || '').trim() !== SAN_MARTIN_DANE) continue;
  features.push({
    type: 'Feature',
    properties: {
      codigo_ver: String(p.CODIGO_VER || '').trim(),
      nombre_ver: String(p.NOMBRE_VER || '').trim(),
      area_ha: Number(p.AREA_HA || 0),
    },
    geometry: value.geometry,
  });
}

const fc = { type: 'FeatureCollection', features };
simplificar(fc, 0.0006);
writeFileSync(join(RUTA_GEO, 'veredas_sanmartin.geojson'), JSON.stringify(fc));
console.log('veredas San Martín:', features.length);
console.log('ejemplos:', features.slice(0, 8).map(f => f.properties.nombre_ver));
