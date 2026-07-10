# Plataforma de Aptitud Productiva — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir catastro-chat en una plataforma que cruza el catastro real de San Martín (Meta) con la zonificación de aptitud UPRA (cacao, plátano, cerdos) y genera un informe IA de vocación / conflicto de uso / recomendaciones, sobre un mapa interactivo por vereda.

**Architecture:** Precómputo estático offline (Node + shapefile + @turf) genera GeoJSON + JSON de resumen a `storage/app/public/geo/`. El runtime (Laravel + Inertia/React) sólo lee esos estáticos y expone endpoints de datos + informe (Ollama). El mapa usa react-leaflet + tiles OSM. Los predios no tienen coordenadas: se analizan a nivel municipal y por vereda (asignación por centroide), nunca como punto individual.

**Tech Stack:** Laravel 13 (PHP 8.3), Inertia.js 2, React 18 (JSX), PostgreSQL, Tailwind 3, Pest 4, Node + `shapefile` + `@turf/turf@7`, `react-leaflet@4` + `leaflet@1.9`.

## Global Constraints

- PHP `^8.3`, Laravel `^13.8`, Pest `^4.7`. Sigue el estilo existente: clases `final`, tipos estrictos, español en textos de dominio/UI.
- React `^18.2` → fijar `react-leaflet@^4` y `leaflet@^1.9` (react-leaflet v5 exige React 19). NO subir React.
- Municipio fijo: San Martín de los Llanos, Meta. DANE municipio = `50689`.
- Datasets Socrata (datos.gov.co): cacao `jdjx-qer4` (nacional), cerdos `xx9f-77ru` (nacional), plátano `s677-e5cz` (solo Meta → recorte por centroide-en-vereda).
- Clases de aptitud canónicas (exactas): `Aptitud alta`, `Aptitud media`, `Aptitud baja`, `No apta`, `Exclusión legal`.
- Token Socrata ya en `.env` como `SOCRATA_APP_TOKEN` (opcional; sólo eleva rate limit). Shapefile veredas ya en `storage/app/private/Veredas/shp_CRVeredas_2024.*` (EPSG:4326).
- Fuente de verdad del catastro: tabla `predios` (ya poblada por `PrediosCsvSeeder`). Código catastral = 37 dígitos; dígito de zona en `substr(codigo, 5, 2)`: `01`=urbano, `00`=rural.
- Validación de fidelidad (test de regresión): resumen cacao San Martín debe dar Alta ≈31.463 ha, Media ≈126.275, Baja ≈138.378, No apta ≈297.502, Exclusión legal ≈923 (±1 ha por redondeo).
- Runtime NO llama a Socrata en vivo: siempre lee los JSON/GeoJSON estáticos en disco.
- No es repositorio git (commits opcionales; los pasos "Commit" pueden omitirse si `git` no está inicializado — en su lugar, marcar el checkbox al terminar la tarea).

---

## File Structure

**Preprocesamiento (Node, nuevo):**
- `scripts/geo/lib.mjs` — helpers compartidos (fetch Socrata paginado, normalizar aptitud, simplificar, cargar veredas).
- `scripts/geo/extraer-veredas.mjs` — shapefile nacional → `veredas_sanmartin.geojson`.
- `scripts/geo/construir-aptitud.mjs` — Socrata → `aptitud_{act}.geojson` + `_resumen.json` + `_por_vereda.json`.

**Salidas estáticas (generadas, en `storage/app/public/geo/`):**
- `veredas_sanmartin.geojson`
- `aptitud_cacao.geojson`, `aptitud_cerdos.geojson`, `aptitud_platano.geojson`
- `aptitud_{act}_resumen.json`, `aptitud_{act}_por_vereda.json`

**Catastro (Laravel):**
- `database/migrations/XXXX_add_zona_and_vereda_to_predios.php` — nuevo.
- `app/Models/Predio.php` — modificar (helper `zonaDesdeCodigo`, fillable/casts).
- `database/seeders/PrediosCsvSeeder.php` — modificar (setear `zona_predial`).
- `app/Support/VeredaNormalizer.php` — nuevo (normalización + fuzzy match).
- `app/Console/Commands/NormalizarVeredas.php` — nuevo (`predios:normalizar-veredas`).

**Runtime backend (Laravel):**
- `config/services.php` — modificar (`socrata`).
- `app/Support/AptitudData.php` — nuevo (lee JSON estáticos).
- `app/Http/Controllers/AptitudController.php` — nuevo (`/`, `/api/vereda/{cod}`, `/api/predio/{predio}`).
- `app/Http/Controllers/InformeController.php` — nuevo (`POST /informe`).
- `routes/web.php` — modificar.

**Frontend (React):**
- `resources/js/Pages/Welcome.jsx` — reemplazar contenido.
- `resources/js/Components/Aptitud/MapaVeredas.jsx` — nuevo (mapa + capas).
- `resources/js/Components/Aptitud/SelectorActividad.jsx` — nuevo.
- `resources/js/Components/Aptitud/PanelInforme.jsx` — nuevo.
- `resources/js/lib/aptitud.js` — nuevo (colores, etiquetas, fetch helpers).

---

## Task 1: Dependencias y scaffolding del pipeline

**Files:**
- Modify: `package.json` (devDependencies + scripts)
- Create: `scripts/geo/lib.mjs`
- Modify: `config/services.php`
- Test: manual (smoke)

**Interfaces:**
- Produces: `scripts/geo/lib.mjs` exporta `fetchSocrataSanMartin(datasetId, {scope})`, `normalizarAptitud(raw)`, `simplificar(geojson, tol)`, `SAN_MARTIN_DANE='50689'`, `RUTA_GEO`, `RUTA_VEREDAS_SHP`, `RUTA_VEREDAS_DBF`, `BASE`, `TOKEN`.

- [ ] **Step 1: Instalar dependencias Node**

Run:
```bash
npm install -D shapefile @turf/turf@^7 dotenv
npm install leaflet@^1.9 react-leaflet@^4
```
Expected: sin errores de peer-deps (react-leaflet 4 acepta React 18).

- [ ] **Step 2: Crear `storage:link` y carpeta geo**

Run:
```bash
php artisan storage:link
mkdir -p storage/app/public/geo
```
Expected: `public/storage` symlink creado.

- [ ] **Step 3: Añadir config Socrata**

En `config/services.php`, antes del `];` final, añadir:
```php
    'socrata' => [
        'base_url' => env('SOCRATA_BASE_URL', 'https://www.datos.gov.co'),
        'app_token' => env('SOCRATA_APP_TOKEN'),
        'datasets' => [
            'cacao' => ['id' => 'jdjx-qer4', 'scope' => 'nacional'],
            'cerdos' => ['id' => 'xx9f-77ru', 'scope' => 'nacional'],
            'platano' => ['id' => 's677-e5cz', 'scope' => 'meta'],
        ],
    ],
```

- [ ] **Step 4: Escribir `scripts/geo/lib.mjs`**

```javascript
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
```

- [ ] **Step 5: Smoke test de la lib**

Run:
```bash
node -e "import('./scripts/geo/lib.mjs').then(m => m.fetchSocrataSanMartin('jdjx-qer4',{scope:'nacional'}).then(f => console.log('cacao filas:', f.length)))"
```
Expected: `cacao filas: 1318`.

- [ ] **Step 6: Commit** (o marcar tarea si no hay git)

```bash
git add package.json package-lock.json config/services.php scripts/geo/lib.mjs
git commit -m "chore: scaffolding pipeline geo y deps (turf, leaflet, react-leaflet)"
```

---

## Task 2: Extraer veredas de San Martín del shapefile

**Files:**
- Create: `scripts/geo/extraer-veredas.mjs`
- Output: `storage/app/public/geo/veredas_sanmartin.geojson`

**Interfaces:**
- Consumes: `lib.mjs` (`RUTA_VEREDAS_SHP`, `RUTA_VEREDAS_DBF`, `RUTA_GEO`, `SAN_MARTIN_DANE`, `simplificar`).
- Produces: `veredas_sanmartin.geojson` — FeatureCollection; cada feature `properties = { codigo_ver, nombre_ver, area_ha }`, geometría Polygon/MultiPolygon en EPSG:4326.

- [ ] **Step 1: Escribir el script de extracción**

```javascript
import { open } from 'shapefile';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RUTA_VEREDAS_SHP, RUTA_VEREDAS_DBF, RUTA_GEO, SAN_MARTIN_DANE, simplificar } from './lib.mjs';

const features = [];
const source = await open(RUTA_VEREDAS_SHP, RUTA_VEREDAS_DBF, { encoding: 'latin1' });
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
```

- [ ] **Step 2: Ejecutar y verificar conteo y nombres**

Run:
```bash
node scripts/geo/extraer-veredas.mjs
```
Expected: imprime `veredas San Martín: N` con N entre ~35 y ~70, y una lista de nombres reales (p. ej. "PIÑALITO", "ALTO RUBIANO", "LA CASTAÑEDA"). Si N=0, revisar el campo `DPTOMPIO` (parseo del .dbf) — imprimir `Object.keys(p)` de la primera fila para depurar.

- [ ] **Step 3: Verificar el archivo de salida**

Run:
```bash
node -e "const fc=require('./storage/app/public/geo/veredas_sanmartin.geojson'); console.log('features:', fc.features.length, 'props ejemplo:', JSON.stringify(fc.features[0].properties))"
```
Expected: `features: N` y `props ejemplo: {"codigo_ver":"...","nombre_ver":"...","area_ha":...}`.

- [ ] **Step 4: Commit**

```bash
git add scripts/geo/extraer-veredas.mjs
git commit -m "feat(geo): extraer veredas de San Martín del shapefile DANE"
```

---

## Task 3: Construir aptitud por actividad (GeoJSON + resúmenes)

**Files:**
- Create: `scripts/geo/construir-aptitud.mjs`
- Output: `aptitud_{act}.geojson`, `aptitud_{act}_resumen.json`, `aptitud_{act}_por_vereda.json` para act ∈ {cacao, cerdos, platano}

**Interfaces:**
- Consumes: `lib.mjs`, `veredas_sanmartin.geojson`.
- Produces (formato exacto que consumirá el backend):
  - `aptitud_{act}_resumen.json`: `{ actividad, total_ha, clases: { "<clase>": { ha, pct } } }`
  - `aptitud_{act}_por_vereda.json`: `{ "<codigo_ver>": { nombre_ver, total_ha, clases: { "<clase>": { ha, pct } }, dominante } }`
  - `aptitud_{act}.geojson`: FeatureCollection, `properties = { aptitud, area_ha }`, simplificado.

- [ ] **Step 1: Escribir el script**

```javascript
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

    if (resumen.clases[aptitud]) { resumen.clases[aptitud].ha += ha; resumen.total_ha += ha; }
    if (vereda) {
      const b = porVereda[vereda.properties.codigo_ver];
      if (b.clases[aptitud]) { b.clases[aptitud].ha += ha; b.total_ha += ha; }
    }
    feats.push({ type: 'Feature', properties: { aptitud, area_ha: +ha.toFixed(2) }, geometry: geom });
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
```

- [ ] **Step 2: Ejecutar el pipeline**

Run:
```bash
node scripts/geo/construir-aptitud.mjs
```
Expected: 3 líneas (cacao, cerdos, platano). Cacao debe mostrar aprox `Aptitud alta 5.3%`, `Aptitud media 21.2%`, `Aptitud baja 23.3%`, `No apta 50%`, `Exclusión legal 0.2%`.

- [ ] **Step 3: Verificar fidelidad de cacao (regresión de datos)**

Run:
```bash
node -e "const r=require('./storage/app/public/geo/aptitud_cacao_resumen.json'); const a=r.clases['Aptitud alta'].ha; if(Math.abs(a-31463)>2) throw new Error('cacao Alta='+a); console.log('OK cacao Alta ha =', a)"
```
Expected: `OK cacao Alta ha = 31463` (±2).

- [ ] **Step 4: Verificar plátano recortado a San Martín**

Run:
```bash
node -e "const r=require('./storage/app/public/geo/aptitud_platano_resumen.json'); console.log('platano total_ha:', r.total_ha); if(r.total_ha<=0) throw new Error('platano sin datos')"
```
Expected: `total_ha` > 0 y del orden de cientos de miles de ha (municipio), no millones (todo Meta).

- [ ] **Step 5: Commit**

```bash
git add scripts/geo/construir-aptitud.mjs
git commit -m "feat(geo): construir aptitud (geojson + resúmenes municipal y por vereda)"
```

---

## Task 4: Migración + decodificación urbano/rural

**Files:**
- Create: `database/migrations/2026_07_10_000000_add_zona_and_vereda_to_predios.php`
- Modify: `app/Models/Predio.php`
- Modify: `database/seeders/PrediosCsvSeeder.php` (array de retorno de `mapRow`)
- Test: `tests/Unit/PredioZonaTest.php`

**Interfaces:**
- Produces: `Predio::zonaDesdeCodigo(string $codigo): string` → `'urbano'` | `'rural'`. Columnas nuevas: `zona_predial` (string), `vereda_normalizada` (string, nullable), `codigo_ver` (string, nullable).

- [ ] **Step 1: Escribir el test de decodificación de zona**

Crear `tests/Unit/PredioZonaTest.php`:
```php
<?php

use App\Models\Predio;

it('decodifica zona urbana del código catastral', function () {
    // dígito de zona (substr 5,2) = '01' => urbano
    expect(Predio::zonaDesdeCodigo('5068901000000010001000000000100100104'))->toBe('urbano');
});

it('decodifica zona rural del código catastral', function () {
    // dígito de zona (substr 5,2) = '00' => rural
    expect(Predio::zonaDesdeCodigo('5068900020000000100010000000001001001'))->toBe('rural');
});

it('trata códigos no urbanos como rural por defecto', function () {
    expect(Predio::zonaDesdeCodigo('50689'))->toBe('rural');
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar)**

Run: `php artisan test --filter=PredioZonaTest`
Expected: FAIL — `Call to undefined method App\Models\Predio::zonaDesdeCodigo()`.

- [ ] **Step 3: Añadir el helper y campos al modelo**

En `app/Models/Predio.php`, añadir a `$fillable` los strings `'zona_predial'`, `'vereda_normalizada'`, `'codigo_ver'`, y añadir el método estático:
```php
    /**
     * Decodifica la clasificación urbano/rural desde el dígito de zona
     * del código catastral (substr posición 5, largo 2): '01' = urbano.
     */
    public static function zonaDesdeCodigo(string $codigo): string
    {
        return substr($codigo, 5, 2) === '01' ? 'urbano' : 'rural';
    }
```

- [ ] **Step 4: Escribir la migración**

Crear `database/migrations/2026_07_10_000000_add_zona_and_vereda_to_predios.php`:
```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('predios', function (Blueprint $table) {
            $table->string('zona_predial', 10)->default('rural')->after('vereda_sector');
            $table->string('vereda_normalizada')->nullable()->after('zona_predial');
            $table->string('codigo_ver', 20)->nullable()->after('vereda_normalizada');
            $table->index('zona_predial');
            $table->index('vereda_normalizada');
        });
    }

    public function down(): void
    {
        Schema::table('predios', function (Blueprint $table) {
            $table->dropIndex(['zona_predial']);
            $table->dropIndex(['vereda_normalizada']);
            $table->dropColumn(['zona_predial', 'vereda_normalizada', 'codigo_ver']);
        });
    }
};
```

- [ ] **Step 5: Setear `zona_predial` en el seeder**

En `database/seeders/PrediosCsvSeeder.php`, dentro de `mapRow`, antes del `return`, añadir:
```php
        $zonaPredial = \App\Models\Predio::zonaDesdeCodigo($codigo);
```
y en el array de retorno, después de `'vereda_sector' => $veredaSector,`, añadir:
```php
            'zona_predial' => $zonaPredial,
```

- [ ] **Step 6: Migrar y correr el test**

Run:
```bash
php artisan migrate
php artisan test --filter=PredioZonaTest
```
Expected: migración OK; 3 tests PASS.

- [ ] **Step 7: Commit**

```bash
git add database/migrations app/Models/Predio.php database/seeders/PrediosCsvSeeder.php tests/Unit/PredioZonaTest.php
git commit -m "feat(catastro): campos zona_predial/vereda_normalizada + decodificación urbano-rural"
```

---

## Task 5: Normalizador de veredas + comando de asignación

**Files:**
- Create: `app/Support/VeredaNormalizer.php`
- Create: `app/Console/Commands/NormalizarVeredas.php`
- Test: `tests/Unit/VeredaNormalizerTest.php`

**Interfaces:**
- Consumes: `veredas_sanmartin.geojson` (nombres canónicos), tabla `predios`.
- Produces:
  - `VeredaNormalizer::normalizar(string $texto): string` — MAYÚSCULAS, sin acentos, ñ→n, espacios colapsados, sin artículo inicial (LA/EL/LOS/LAS).
  - `VeredaNormalizer::emparejar(string $rawDireccion, array $canonicos): ?array` → `['nombre' => string, 'codigo_ver' => string, 'confianza' => float]` o `null`. `$canonicos` = lista de `['nombre_ver'=>..., 'codigo_ver'=>...]`.
  - Comando artisan `predios:normalizar-veredas`.

- [ ] **Step 1: Escribir el test del normalizador**

Crear `tests/Unit/VeredaNormalizerTest.php`:
```php
<?php

use App\Support\VeredaNormalizer;

it('normaliza acentos, ñ y artículos', function () {
    expect(VeredaNormalizer::normalizar('La Castañeda'))->toBe('CASTANEDA');
    expect(VeredaNormalizer::normalizar('PIÑALITO'))->toBe('PINALITO');
    expect(VeredaNormalizer::normalizar('  El  Merey '))->toBe('MEREY');
});

$canonicos = [
    ['nombre_ver' => 'Piñalito', 'codigo_ver' => '50689001'],
    ['nombre_ver' => 'La Castañeda', 'codigo_ver' => '50689007'],
    ['nombre_ver' => 'Alto Rubiano', 'codigo_ver' => '50689003'],
];

it('empareja una dirección con VDA explícita', function () use ($canonicos) {
    $m = VeredaNormalizer::emparejar('LAS MILPAS VDA PINALITO', $canonicos);
    expect($m['nombre'])->toBe('Piñalito');
    expect($m['codigo_ver'])->toBe('50689001');
    expect($m['confianza'])->toBe(1.0);
});

it('empareja un nombre suelto con typo por similitud', function () use ($canonicos) {
    $m = VeredaNormalizer::emparejar('LA CASTANED', $canonicos); // truncado
    expect($m['nombre'])->toBe('La Castañeda');
    expect($m['confianza'])->toBeGreaterThan(0.8);
});

it('retorna null cuando no hay parecido suficiente', function () use ($canonicos) {
    expect(VeredaNormalizer::emparejar('ZONA INDUSTRIAL XYZ', $canonicos))->toBeNull();
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar)**

Run: `php artisan test --filter=VeredaNormalizerTest`
Expected: FAIL — clase `VeredaNormalizer` no existe.

- [ ] **Step 3: Implementar `VeredaNormalizer`**

Crear `app/Support/VeredaNormalizer.php`:
```php
<?php

namespace App\Support;

final class VeredaNormalizer
{
    private const float UMBRAL = 0.80;

    public static function normalizar(string $texto): string
    {
        $t = mb_strtoupper(trim($texto));
        $t = strtr($t, ['Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ñ' => 'N', 'Ü' => 'U']);
        $t = preg_replace('/\s+/', ' ', $t) ?? $t;
        $t = preg_replace('/^(LA|EL|LOS|LAS) /', '', $t) ?? $t;

        return trim($t);
    }

    /**
     * @param  array<int, array{nombre_ver: string, codigo_ver: string}>  $canonicos
     * @return array{nombre: string, codigo_ver: string, confianza: float}|null
     */
    public static function emparejar(string $rawDireccion, array $canonicos): ?array
    {
        $nombre = self::extraerNombre($rawDireccion);
        if ($nombre === '') {
            return null;
        }
        $objetivo = self::normalizar($nombre);

        $mejor = null;
        $mejorPct = 0.0;
        foreach ($canonicos as $c) {
            $cn = self::normalizar($c['nombre_ver']);
            if ($cn === $objetivo) {
                return ['nombre' => $c['nombre_ver'], 'codigo_ver' => $c['codigo_ver'], 'confianza' => 1.0];
            }
            similar_text($objetivo, $cn, $pct);
            if ($pct / 100 > $mejorPct) {
                $mejorPct = $pct / 100;
                $mejor = $c;
            }
        }

        if ($mejor !== null && $mejorPct >= self::UMBRAL) {
            return ['nombre' => $mejor['nombre_ver'], 'codigo_ver' => $mejor['codigo_ver'], 'confianza' => round($mejorPct, 2)];
        }

        return null;
    }

    private static function extraerNombre(string $direccion): string
    {
        if (preg_match('/\bVDA\.?\s+(.+)$/i', $direccion, $m) === 1) {
            return trim($m[1]);
        }

        return trim($direccion);
    }
}
```

- [ ] **Step 4: Correr el test (debe pasar)**

Run: `php artisan test --filter=VeredaNormalizerTest`
Expected: 4 tests PASS.

- [ ] **Step 5: Escribir el comando de asignación**

Crear `app/Console/Commands/NormalizarVeredas.php`:
```php
<?php

namespace App\Console\Commands;

use App\Models\Predio;
use App\Support\VeredaNormalizer;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

final class NormalizarVeredas extends Command
{
    protected $signature = 'predios:normalizar-veredas';

    protected $description = 'Asigna cada predio rural a una vereda DANE (vereda_normalizada + codigo_ver).';

    public function handle(): int
    {
        $ruta = 'public/geo/veredas_sanmartin.geojson';
        if (! Storage::disk('local')->exists($ruta)) {
            $this->error("Falta {$ruta}. Corre primero: node scripts/geo/extraer-veredas.mjs");

            return self::FAILURE;
        }

        $fc = json_decode((string) Storage::disk('local')->get($ruta), true);
        $canonicos = array_map(fn ($f) => [
            'nombre_ver' => $f['properties']['nombre_ver'],
            'codigo_ver' => $f['properties']['codigo_ver'],
        ], $fc['features']);

        $asignados = 0;
        $sinMatch = 0;

        Predio::query()->where('zona_predial', 'rural')->chunkById(500, function ($predios) use ($canonicos, &$asignados, &$sinMatch): void {
            foreach ($predios as $predio) {
                $m = VeredaNormalizer::emparejar((string) $predio->direccion, $canonicos);
                if ($m !== null) {
                    $predio->vereda_normalizada = $m['nombre'];
                    $predio->codigo_ver = $m['codigo_ver'];
                    $asignados++;
                } else {
                    $nombre = trim((string) $predio->direccion);
                    $predio->vereda_normalizada = $nombre !== '' ? "Sector Rural – {$nombre}" : 'Sector Rural – (sin nombre)';
                    $predio->codigo_ver = null;
                    $sinMatch++;
                }
                $predio->save();
            }
        });

        $this->info("Veredas asignadas: {$asignados}. Sin match (Sector Rural): {$sinMatch}.");

        return self::SUCCESS;
    }
}
```

- [ ] **Step 6: Correr el comando contra datos reales**

Run:
```bash
node scripts/geo/extraer-veredas.mjs   # asegura el geojson
php artisan predios:normalizar-veredas
```
Expected: `Veredas asignadas: <miles>. Sin match (Sector Rural): <cientos>.`

- [ ] **Step 7: Commit**

```bash
git add app/Support/VeredaNormalizer.php app/Console/Commands/NormalizarVeredas.php tests/Unit/VeredaNormalizerTest.php
git commit -m "feat(catastro): normalización de veredas por fuzzy match contra nombres DANE"
```

---

## Task 6: Corregir clasificación urbano/rural en la búsqueda existente

**Files:**
- Modify: `app/Http/Controllers/PredioController.php` (bloque `index`, líneas ~30-34 y el `->through(...)`)
- Test: `tests/Feature/PredioZonaFiltroTest.php`

**Interfaces:**
- Consumes: columna `zona_predial`.
- Produces: filtro `urbano` usa `where('zona_predial','urbano')` en vez de `whereNull('vereda_sector')`; el payload de cada predio incluye `zona_predial`.

- [ ] **Step 1: Escribir el test del filtro**

Crear `tests/Feature/PredioZonaFiltroTest.php`:
```php
<?php

use App\Models\Predio;

it('el filtro urbano usa zona_predial, no vereda nula', function () {
    Predio::create([
        'codigo_catastral' => '5068901000000010001000000000100100104',
        'direccion' => 'CALLE 5 4-32', 'vereda_sector' => null,
        'zona_predial' => 'urbano', 'tipo_suelo' => 'Residencial',
        'area_terreno' => 300, 'avaluo_catastral' => 1000,
    ]);
    Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'EL PLACER', 'vereda_sector' => null,
        'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 2000,
    ]);

    $this->get(route('predios.index', ['vereda_sector' => 'urbano']))
        ->assertInertia(fn ($page) => $page
            ->where('predios.total', 1)
            ->where('predios.data.0.zona_predial', 'urbano'));
});
```
> Nota: requiere exponer `zona_predial` en el mapeo del controlador (Step 3).

- [ ] **Step 2: Ejecutar (debe fallar)**

Run: `php artisan test --filter=PredioZonaFiltroTest`
Expected: FAIL — la finca rural "EL PLACER" (vereda_sector null) hoy cae en el filtro urbano, `total` = 2, no 1.

- [ ] **Step 3: Corregir el controlador**

En `app/Http/Controllers/PredioController.php`, reemplazar:
```php
            if ($vereda === self::URBANO) {
                $query->whereNull('vereda_sector');
            } elseif ($vereda !== null) {
```
por:
```php
            if ($vereda === self::URBANO) {
                $query->where('zona_predial', self::URBANO);
            } elseif ($vereda !== null) {
```
Y en el `->through(fn (Predio $p): array => [ ... ])`, añadir `'zona_predial' => $p->zona_predial,`.

- [ ] **Step 4: Correr el test (debe pasar)**

Run: `php artisan test --filter=PredioZonaFiltroTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Http/Controllers/PredioController.php tests/Feature/PredioZonaFiltroTest.php
git commit -m "fix(catastro): filtro urbano usa zona_predial en vez de vereda nula"
```

---

## Task 7: Servicio de lectura de datos de aptitud

**Files:**
- Create: `app/Support/AptitudData.php`
- Test: `tests/Unit/AptitudDataTest.php`

**Interfaces:**
- Consumes: JSON estáticos en `storage/app/public/geo/` (disco `public`).
- Produces:
  - `AptitudData::actividades(): array` → `['cacao','platano','cerdos']`.
  - `AptitudData::esActividadValida(string $act): bool`.
  - `AptitudData::resumen(string $act): ?array` (contenido de `aptitud_{act}_resumen.json`).
  - `AptitudData::vereda(string $act, string $codigoVer): ?array` (entrada de `aptitud_{act}_por_vereda.json`).

- [ ] **Step 1: Escribir el test con Storage fake**

Crear `tests/Unit/AptitudDataTest.php`:
```php
<?php

use App\Support\AptitudData;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_resumen.json', json_encode([
        'actividad' => 'cacao', 'total_ha' => 100,
        'clases' => ['Aptitud alta' => ['ha' => 30, 'pct' => 30]],
    ]));
    Storage::disk('public')->put('geo/aptitud_cacao_por_vereda.json', json_encode([
        '50689001' => ['nombre_ver' => 'Piñalito', 'total_ha' => 10, 'clases' => [], 'dominante' => 'Aptitud alta'],
    ]));
});

it('lista actividades válidas', function () {
    expect(AptitudData::actividades())->toContain('cacao', 'platano', 'cerdos');
    expect(AptitudData::esActividadValida('cacao'))->toBeTrue();
    expect(AptitudData::esActividadValida('cafe'))->toBeFalse();
});

it('lee el resumen municipal', function () {
    expect(AptitudData::resumen('cacao')['total_ha'])->toBe(100);
});

it('lee la aptitud de una vereda', function () {
    expect(AptitudData::vereda('cacao', '50689001')['dominante'])->toBe('Aptitud alta');
    expect(AptitudData::vereda('cacao', 'nope'))->toBeNull();
});
```

- [ ] **Step 2: Ejecutar (debe fallar)**

Run: `php artisan test --filter=AptitudDataTest`
Expected: FAIL — clase no existe.

- [ ] **Step 3: Implementar `AptitudData`**

Crear `app/Support/AptitudData.php`:
```php
<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

final class AptitudData
{
    private const array ACTIVIDADES = ['cacao', 'platano', 'cerdos'];

    /** @return list<string> */
    public static function actividades(): array
    {
        return self::ACTIVIDADES;
    }

    public static function esActividadValida(string $act): bool
    {
        return in_array($act, self::ACTIVIDADES, true);
    }

    /** @return array<string, mixed>|null */
    public static function resumen(string $act): ?array
    {
        return self::leer("aptitud_{$act}_resumen.json");
    }

    /** @return array<string, mixed>|null */
    public static function vereda(string $act, string $codigoVer): ?array
    {
        $porVereda = self::leer("aptitud_{$act}_por_vereda.json");

        return $porVereda[$codigoVer] ?? null;
    }

    /** @return array<string, mixed>|null */
    private static function leer(string $archivo): ?array
    {
        $ruta = "geo/{$archivo}";
        if (! Storage::disk('public')->exists($ruta)) {
            return null;
        }

        return json_decode((string) Storage::disk('public')->get($ruta), true);
    }
}
```

- [ ] **Step 4: Correr el test (debe pasar)**

Run: `php artisan test --filter=AptitudDataTest`
Expected: 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add app/Support/AptitudData.php tests/Unit/AptitudDataTest.php
git commit -m "feat(aptitud): servicio de lectura de resúmenes estáticos"
```

---

## Task 8: Endpoints de datos (vereda y predio)

**Files:**
- Create: `app/Http/Controllers/AptitudController.php`
- Modify: `routes/web.php`
- Test: `tests/Feature/AptitudApiTest.php`

**Interfaces:**
- Consumes: `AptitudData`, `Predio`.
- Produces:
  - `GET /` → Inertia `Welcome` con props `{ actividades, veredasUrl, prediosTotal }`.
  - `GET /api/vereda/{codigoVer}?actividad=cacao` → JSON `{ codigo_ver, nombre_ver, aptitud, catastro }`.
  - `GET /api/predio/{predio}?actividad=cacao` → JSON `{ predio, vereda }`.
  - Métodos: `AptitudController::home`, `::vereda`, `::predio`.

- [ ] **Step 1: Escribir los tests de API**

Crear `tests/Feature/AptitudApiTest.php`:
```php
<?php

use App\Models\Predio;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_por_vereda.json', json_encode([
        '50689001' => ['nombre_ver' => 'Piñalito', 'total_ha' => 10,
            'clases' => ['Aptitud alta' => ['ha' => 6, 'pct' => 60]], 'dominante' => 'Aptitud alta'],
    ]));
});

it('devuelve aptitud + agregados catastrales de una vereda', function () {
    Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'LAS MILPAS VDA PINALITO', 'zona_predial' => 'rural',
        'vereda_normalizada' => 'Piñalito', 'codigo_ver' => '50689001',
        'tipo_suelo' => 'Agropecuario', 'area_terreno' => 50000, 'avaluo_catastral' => 1000,
    ]);

    $this->getJson('/api/vereda/50689001?actividad=cacao')
        ->assertOk()
        ->assertJsonPath('nombre_ver', 'Piñalito')
        ->assertJsonPath('aptitud.dominante', 'Aptitud alta')
        ->assertJsonPath('catastro.conteo', 1);
});

it('rechaza actividad inválida con 422', function () {
    $this->getJson('/api/vereda/50689001?actividad=cafe')->assertStatus(422);
});

it('devuelve un predio con su vereda', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'LAS MILPAS VDA PINALITO', 'zona_predial' => 'rural',
        'vereda_normalizada' => 'Piñalito', 'codigo_ver' => '50689001',
        'tipo_suelo' => 'Agropecuario', 'area_terreno' => 50000, 'avaluo_catastral' => 1000,
    ]);

    $this->getJson("/api/predio/{$p->id}?actividad=cacao")
        ->assertOk()
        ->assertJsonPath('predio.vereda_normalizada', 'Piñalito')
        ->assertJsonPath('vereda.codigo_ver', '50689001');
});
```

- [ ] **Step 2: Ejecutar (debe fallar)**

Run: `php artisan test --filter=AptitudApiTest`
Expected: FAIL — rutas 404 / controlador no existe.

- [ ] **Step 3: Implementar el controlador**

Crear `app/Http/Controllers/AptitudController.php`:
```php
<?php

namespace App\Http\Controllers;

use App\Models\Predio;
use App\Support\AptitudData;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AptitudController extends Controller
{
    public function home(): Response
    {
        return Inertia::render('Welcome', [
            'actividades' => AptitudData::actividades(),
            'veredasUrl' => '/storage/geo/veredas_sanmartin.geojson',
            'prediosTotal' => Predio::query()->count(),
        ]);
    }

    public function vereda(Request $request, string $codigoVer): JsonResponse
    {
        $act = $this->actividadValidada($request);
        $aptitud = AptitudData::vereda($act, $codigoVer);
        $catastro = $this->agregadosCatastrales(
            Predio::query()->where('codigo_ver', $codigoVer)
        );

        return response()->json([
            'codigo_ver' => $codigoVer,
            'nombre_ver' => $aptitud['nombre_ver'] ?? null,
            'aptitud' => $aptitud,
            'catastro' => $catastro,
        ]);
    }

    public function predio(Request $request, Predio $predio): JsonResponse
    {
        $act = $this->actividadValidada($request);
        $vereda = $predio->codigo_ver !== null
            ? array_merge(['codigo_ver' => $predio->codigo_ver], (array) AptitudData::vereda($act, $predio->codigo_ver))
            : null;

        return response()->json([
            'predio' => [
                'id' => $predio->id,
                'codigo_catastral' => $predio->codigo_catastral,
                'direccion' => $predio->direccion,
                'zona_predial' => $predio->zona_predial,
                'vereda_normalizada' => $predio->vereda_normalizada,
                'codigo_ver' => $predio->codigo_ver,
                'tipo_suelo' => $predio->tipo_suelo,
                'area_terreno' => (float) $predio->area_terreno,
                'avaluo_catastral' => (float) $predio->avaluo_catastral,
            ],
            'vereda' => $vereda,
        ]);
    }

    private function actividadValidada(Request $request): string
    {
        $act = (string) $request->query('actividad', 'cacao');
        if (! AptitudData::esActividadValida($act)) {
            throw ValidationException::withMessages(['actividad' => 'Actividad no soportada.']);
        }

        return $act;
    }

    /**
     * @param  Builder<Predio>  $query
     * @return array<string, mixed>
     */
    private function agregadosCatastrales(Builder $query): array
    {
        $predios = $query->get(['tipo_suelo', 'area_terreno']);
        $destinos = $predios->groupBy('tipo_suelo')->map->count()->sortDesc();

        return [
            'conteo' => $predios->count(),
            'area_total' => round((float) $predios->sum('area_terreno'), 2),
            'destinos' => $destinos,
        ];
    }
}
```

- [ ] **Step 4: Registrar rutas**

En `routes/web.php`, reemplazar el bloque `Route::get('/', function () { return Inertia::render('Welcome', ...); });` por:
```php
Route::get('/', [\App\Http\Controllers\AptitudController::class, 'home'])->name('home');
Route::get('/api/vereda/{codigoVer}', [\App\Http\Controllers\AptitudController::class, 'vereda'])->name('aptitud.vereda');
Route::get('/api/predio/{predio}', [\App\Http\Controllers\AptitudController::class, 'predio'])->name('aptitud.predio');
```

- [ ] **Step 5: Correr los tests (deben pasar)**

Run: `php artisan test --filter=AptitudApiTest`
Expected: 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add app/Http/Controllers/AptitudController.php routes/web.php tests/Feature/AptitudApiTest.php
git commit -m "feat(aptitud): endpoints de vereda y predio + home Inertia"
```

---

## Task 9: Endpoint de informe IA (Ollama re-enfocado)

**Files:**
- Create: `app/Http/Controllers/InformeController.php`
- Modify: `routes/web.php`
- Test: `tests/Feature/InformeTest.php`

**Interfaces:**
- Consumes: `AptitudData`, `Predio`, `config('services.ollama')`.
- Produces: `POST /informe` con body `{ actividad, nivel: 'municipio'|'vereda'|'predio', id? }` → `{ respuesta }` (200) | `{ error }` (503) | 422.

- [ ] **Step 1: Escribir los tests (modelados en ConsultarIaTest)**

Crear `tests/Feature/InformeTest.php`:
```php
<?php

use App\Models\Predio;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_resumen.json', json_encode([
        'actividad' => 'cacao', 'total_ha' => 594541,
        'clases' => ['Aptitud alta' => ['ha' => 31463, 'pct' => 5.3]],
    ]));
});

it('rechaza actividad inválida con 422', function () {
    $this->postJson('/informe', ['actividad' => 'cafe', 'nivel' => 'municipio'])
        ->assertStatus(422)->assertJsonValidationErrorFor('actividad');
});

it('genera el informe municipal (camino feliz)', function () {
    Http::fake(['*/api/generate' => Http::response(['response' => 'Vocación alta para cacao...'], 200)]);

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'municipio'])
        ->assertOk()->assertJson(['respuesta' => 'Vocación alta para cacao...']);

    Http::assertSent(fn ($r) => str_contains($r->url(), '/api/generate')
        && str_contains($r['prompt'], 'cacao')
        && str_contains($r['prompt'], 'San Martín'));
});

it('incluye datos del predio en el prompt', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'EL PLACER', 'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 1000,
    ]);
    Http::fake(['*/api/generate' => Http::response(['response' => 'ok'], 200)]);

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'predio', 'id' => (string) $p->id])->assertOk();

    Http::assertSent(fn ($r) => str_contains($r['prompt'], $p->codigo_catastral));
});

it('devuelve 503 cuando Ollama no responde', function () {
    Http::fake(fn () => throw new ConnectionException('refused'));

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'municipio'])
        ->assertStatus(503)->assertJsonStructure(['error']);
});
```

- [ ] **Step 2: Ejecutar (debe fallar)**

Run: `php artisan test --filter=InformeTest`
Expected: FAIL — ruta/controlador no existen.

- [ ] **Step 3: Implementar `InformeController`**

Crear `app/Http/Controllers/InformeController.php`:
```php
<?php

namespace App\Http\Controllers;

use App\Models\Predio;
use App\Support\AptitudData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;

final class InformeController extends Controller
{
    public function generar(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'actividad' => ['required', Rule::in(AptitudData::actividades())],
            'nivel' => ['required', Rule::in(['municipio', 'vereda', 'predio'])],
            'id' => ['nullable', 'string'],
        ]);

        $contexto = $this->construirContexto($validated['actividad'], $validated['nivel'], $validated['id'] ?? null);
        $system = $this->systemPrompt();

        try {
            $response = Http::timeout((int) config('services.ollama.timeout'))
                ->post(rtrim((string) config('services.ollama.url'), '/').'/api/generate', [
                    'model' => config('services.ollama.model'),
                    'system' => $system,
                    'prompt' => $contexto,
                    'stream' => false,
                ]);

            if ($response->failed()) {
                return $this->motorNoDisponible();
            }

            return response()->json(['respuesta' => (string) $response->json('response')]);
        } catch (\Throwable $e) {
            report($e);

            return $this->motorNoDisponible();
        }
    }

    private function systemPrompt(): string
    {
        return 'Eres un asistente de aptitud productiva agropecuaria para el municipio de San Martín '
            .'(Meta, Colombia). Cruzas datos catastrales reales con la zonificación de aptitud de la UPRA. '
            .'Responde SIEMPRE en español, estructurado en tres secciones: **Vocación de uso**, '
            .'**Posible conflicto de uso** y **Recomendaciones accionables**. '
            .'Sé honesto sobre las limitaciones: los avalúos son anonimizados y los predios no tienen '
            .'geolocalización individual; el análisis es municipal o por vereda. No inventes datos fuera del contexto.';
    }

    private function construirContexto(string $actividad, string $nivel, ?string $id): string
    {
        $resumen = AptitudData::resumen($actividad);
        $lineasApt = [];
        foreach (($resumen['clases'] ?? []) as $clase => $v) {
            $lineasApt[] = "  - {$clase}: {$v['ha']} ha ({$v['pct']}%)";
        }
        $ctx = "Actividad productiva evaluada: {$actividad}.\n"
            ."Aptitud del municipio de San Martín (UPRA):\n".implode("\n", $lineasApt)."\n";

        if ($nivel === 'vereda' && $id !== null) {
            $v = AptitudData::vereda($actividad, $id);
            $agg = $this->agregadosVereda($id);
            $ctx .= "\nVereda seleccionada: ".($v['nombre_ver'] ?? $id)."\n"
                .'Aptitud dominante de la vereda: '.($v['dominante'] ?? 'sin datos')."\n"
                ."Predios catastrales en la vereda: {$agg['conteo']} (área total {$agg['area_total']} m²).\n"
                .'Usos actuales (destino económico): '.$agg['destinos']."\n";
        }

        if ($nivel === 'predio' && $id !== null) {
            $predio = Predio::find($id);
            if ($predio !== null) {
                $ctx .= "\nPredio seleccionado:\n"
                    ."- Código catastral: {$predio->codigo_catastral}\n"
                    ."- Dirección: {$predio->direccion}\n"
                    .'- Zona: '.$predio->zona_predial."\n"
                    .'- Vereda: '.($predio->vereda_normalizada ?? 'no asignada')."\n"
                    ."- Uso actual (destino): {$predio->tipo_suelo}\n"
                    ."- Área del terreno: {$predio->area_terreno} m²\n";
                if ($predio->codigo_ver !== null) {
                    $v = AptitudData::vereda($actividad, $predio->codigo_ver);
                    $ctx .= 'Aptitud dominante de su vereda: '.($v['dominante'] ?? 'sin datos')."\n";
                }
            }
        }

        return $ctx."\nGenera el informe de aptitud productiva.";
    }

    /** @return array{conteo:int, area_total:float, destinos:string} */
    private function agregadosVereda(string $codigoVer): array
    {
        $predios = Predio::query()->where('codigo_ver', $codigoVer)->get(['tipo_suelo', 'area_terreno']);
        $destinos = $predios->groupBy('tipo_suelo')->map->count()->sortDesc()
            ->map(fn ($n, $tipo) => "{$tipo} ({$n})")->values()->implode(', ');

        return [
            'conteo' => $predios->count(),
            'area_total' => round((float) $predios->sum('area_terreno'), 2),
            'destinos' => $destinos !== '' ? $destinos : 'sin datos',
        ];
    }

    private function motorNoDisponible(): JsonResponse
    {
        return response()->json([
            'error' => 'El motor de IA local (Ollama) no está disponible. Verifica que esté corriendo e inténtalo de nuevo.',
        ], 503);
    }
}
```

- [ ] **Step 4: Registrar la ruta**

En `routes/web.php`, añadir:
```php
Route::post('/informe', [\App\Http\Controllers\InformeController::class, 'generar'])->name('informe.generar');
```

- [ ] **Step 5: Correr los tests (deben pasar)**

Run: `php artisan test --filter=InformeTest`
Expected: 4 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add app/Http/Controllers/InformeController.php routes/web.php tests/Feature/InformeTest.php
git commit -m "feat(informe): endpoint IA de vocación/conflicto/recomendaciones (Ollama)"
```

---

## Task 10: Utilidades de frontend (colores, etiquetas, fetch)

**Files:**
- Create: `resources/js/lib/aptitud.js`

**Interfaces:**
- Consumes: `resources/js/lib/axios.js` (instancia axios existente).
- Produces: `COLORES_APTITUD` (mapa clase→hex), `CLASES` (orden), `ACTIVIDADES` (`[{id,label,emoji}]`), `colorDeAptitud(clase)`, `fetchVereda(codigoVer, actividad)`, `fetchPredio(id, actividad)`, `generarInforme(payload)`.

- [ ] **Step 1: Escribir el módulo**

Crear `resources/js/lib/aptitud.js`:
```javascript
import axios from './axios';

export const CLASES = ['Aptitud alta', 'Aptitud media', 'Aptitud baja', 'No apta', 'Exclusión legal'];

export const COLORES_APTITUD = {
    'Aptitud alta': '#1a7a1a',
    'Aptitud media': '#5cb85c',
    'Aptitud baja': '#d6e9a8',
    'No apta': '#e0e0e0',
    'Exclusión legal': '#9e9e9e',
};

export const ACTIVIDADES = [
    { id: 'cacao', label: 'Cacao', emoji: '🌱' },
    { id: 'platano', label: 'Plátano', emoji: '🍌' },
    { id: 'cerdos', label: 'Cerdos', emoji: '🐷' },
];

export function colorDeAptitud(clase) {
    return COLORES_APTITUD[clase] || '#cccccc';
}

export function fetchVereda(codigoVer, actividad) {
    return axios.get(`/api/vereda/${codigoVer}`, { params: { actividad } }).then((r) => r.data);
}

export function fetchPredio(id, actividad) {
    return axios.get(`/api/predio/${id}`, { params: { actividad } }).then((r) => r.data);
}

export function generarInforme(payload) {
    return axios.post('/informe', payload).then((r) => r.data);
}
```

- [ ] **Step 2: Verificar build**

Run: `npm run build`
Expected: build OK sin errores de import.

- [ ] **Step 3: Commit**

```bash
git add resources/js/lib/aptitud.js
git commit -m "feat(ui): utilidades de aptitud (colores, actividades, fetch)"
```

---

## Task 11: Componente de mapa (react-leaflet + capas de aptitud)

**Files:**
- Create: `resources/js/Components/Aptitud/MapaVeredas.jsx`
- Modify: `resources/css/app.css` (import CSS de leaflet)

**Interfaces:**
- Consumes: props `{ actividad, veredasUrl, veredaSeleccionada, onSeleccionarVereda }`; `/storage/geo/aptitud_{act}.geojson`; `colorDeAptitud`.
- Produces: `<MapaVeredas />` — renderiza tiles OSM, capa de aptitud coloreada y contorno de veredas clicable.

- [ ] **Step 1: Importar el CSS de leaflet**

En `resources/css/app.css`, al inicio del archivo, añadir:
```css
@import 'leaflet/dist/leaflet.css';
```

- [ ] **Step 2: Escribir el componente**

Crear `resources/js/Components/Aptitud/MapaVeredas.jsx`:
```jsx
import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import { colorDeAptitud } from '@/lib/aptitud';

const CENTRO_SAN_MARTIN = [3.7, -73.7];

export default function MapaVeredas({ actividad, veredasUrl, veredaSeleccionada, onSeleccionarVereda }) {
    const [veredas, setVeredas] = useState(null);
    const [aptitud, setAptitud] = useState(null);

    useEffect(() => {
        fetch(veredasUrl).then((r) => r.json()).then(setVeredas).catch(() => setVeredas(null));
    }, [veredasUrl]);

    useEffect(() => {
        if (!actividad) return;
        setAptitud(null);
        fetch(`/storage/geo/aptitud_${actividad}.geojson`)
            .then((r) => r.json()).then(setAptitud).catch(() => setAptitud(null));
    }, [actividad]);

    return (
        <MapContainer center={CENTRO_SAN_MARTIN} zoom={10} className="h-full w-full" scrollWheelZoom>
            <TileLayer
                attribution='&copy; OpenStreetMap'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {aptitud && (
                <GeoJSON
                    key={`apt-${actividad}`}
                    data={aptitud}
                    style={(f) => ({
                        fillColor: colorDeAptitud(f.properties.aptitud),
                        fillOpacity: 0.6, weight: 0, color: 'transparent',
                    })}
                />
            )}
            {veredas && (
                <GeoJSON
                    key={`ver-${veredaSeleccionada || 'none'}`}
                    data={veredas}
                    style={(f) => ({
                        color: f.properties.codigo_ver === veredaSeleccionada ? '#ff2d20' : '#333',
                        weight: f.properties.codigo_ver === veredaSeleccionada ? 3 : 1,
                        fillOpacity: 0,
                    })}
                    onEachFeature={(f, layer) => {
                        layer.bindTooltip(f.properties.nombre_ver);
                        layer.on('click', () => onSeleccionarVereda?.(f.properties));
                    }}
                />
            )}
        </MapContainer>
    );
}
```

- [ ] **Step 3: Verificar build**

Run: `npm run build`
Expected: build OK.

- [ ] **Step 4: Commit**

```bash
git add resources/js/Components/Aptitud/MapaVeredas.jsx resources/css/app.css
git commit -m "feat(ui): mapa de veredas con capa de aptitud (react-leaflet)"
```

---

## Task 12: Vista Welcome — selector, mapa, tabla de valores

**Files:**
- Replace: `resources/js/Pages/Welcome.jsx`
- Create: `resources/js/Components/Aptitud/SelectorActividad.jsx`

**Interfaces:**
- Consumes: props Inertia `{ actividades, veredasUrl, prediosTotal }`, `MapaVeredas`, `PanelInforme` (Task 13), `ACTIVIDADES`, `CLASES`, `colorDeAptitud`, `/storage/geo/aptitud_{act}_resumen.json`.
- Produces: la landing por defecto con selector de actividad + mapa + panel lateral con tabla de valores municipal.

- [ ] **Step 1: Escribir el selector**

Crear `resources/js/Components/Aptitud/SelectorActividad.jsx`:
```jsx
import { ACTIVIDADES } from '@/lib/aptitud';

export default function SelectorActividad({ actividad, onCambiar }) {
    return (
        <div className="flex gap-2">
            {ACTIVIDADES.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    onClick={() => onCambiar(a.id)}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                        actividad === a.id
                            ? 'bg-green-700 text-white'
                            : 'bg-white text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50'
                    }`}
                >
                    <span className="mr-1">{a.emoji}</span>{a.label}
                </button>
            ))}
        </div>
    );
}
```

- [ ] **Step 2: Reemplazar `Welcome.jsx`**

Reemplazar todo el contenido de `resources/js/Pages/Welcome.jsx`:
```jsx
import { Head } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import MapaVeredas from '@/Components/Aptitud/MapaVeredas';
import SelectorActividad from '@/Components/Aptitud/SelectorActividad';
import PanelInforme from '@/Components/Aptitud/PanelInforme';
import { CLASES, colorDeAptitud } from '@/lib/aptitud';

export default function Welcome({ veredasUrl, prediosTotal }) {
    const [actividad, setActividad] = useState('cacao');
    const [resumen, setResumen] = useState(null);
    const [vereda, setVereda] = useState(null); // {codigo_ver, nombre_ver}

    useEffect(() => {
        fetch(`/storage/geo/aptitud_${actividad}_resumen.json`)
            .then((r) => r.json()).then(setResumen).catch(() => setResumen(null));
    }, [actividad]);

    return (
        <>
            <Head title="Aptitud Productiva — San Martín" />
            <div className="flex h-screen flex-col bg-gray-50">
                <header className="flex items-center justify-between border-b bg-white px-6 py-3">
                    <div>
                        <h1 className="text-lg font-bold text-gray-900">Aptitud Productiva — San Martín (Meta)</h1>
                        <p className="text-xs text-gray-500">{prediosTotal?.toLocaleString('es-CO')} predios · datos UPRA + catastro</p>
                    </div>
                    <SelectorActividad actividad={actividad} onCambiar={(a) => { setActividad(a); setVereda(null); }} />
                </header>

                <div className="flex min-h-0 flex-1">
                    <div className="min-h-0 flex-1">
                        <MapaVeredas
                            actividad={actividad}
                            veredasUrl={veredasUrl}
                            veredaSeleccionada={vereda?.codigo_ver}
                            onSeleccionarVereda={(v) => setVereda(v)}
                        />
                    </div>

                    <aside className="w-96 overflow-y-auto border-l bg-white p-4">
                        <h2 className="mb-2 text-sm font-semibold text-gray-700">Aptitud municipal</h2>
                        {resumen ? (
                            <table className="w-full text-sm">
                                <tbody>
                                    {CLASES.map((c) => (
                                        <tr key={c} className="border-b last:border-0">
                                            <td className="py-1">
                                                <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle"
                                                      style={{ background: colorDeAptitud(c) }} />
                                                {c}
                                            </td>
                                            <td className="py-1 text-right tabular-nums">{resumen.clases[c]?.ha?.toLocaleString('es-CO')} ha</td>
                                            <td className="py-1 text-right tabular-nums text-gray-500">{resumen.clases[c]?.pct}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <p className="text-sm text-gray-400">Cargando…</p>
                        )}

                        <PanelInforme actividad={actividad} vereda={vereda} />
                    </aside>
                </div>
            </div>
        </>
    );
}
```

- [ ] **Step 3: Verificar build**

Run: `npm run build`
Expected: build OK (nota: `PanelInforme` se crea en Task 13; si build falla por import faltante, continuar a Task 13 y volver a construir).

- [ ] **Step 4: Commit**

```bash
git add resources/js/Pages/Welcome.jsx resources/js/Components/Aptitud/SelectorActividad.jsx
git commit -m "feat(ui): vista Welcome con selector, mapa y tabla de valores municipal"
```

---

## Task 13: Panel de búsqueda + informe IA

**Files:**
- Create: `resources/js/Components/Aptitud/PanelInforme.jsx`

**Interfaces:**
- Consumes: `fetchVereda`, `fetchPredio`, `generarInforme`, props `{ actividad, vereda }`.
- Produces: panel que, al haber vereda seleccionada, muestra su aptitud + agregados catastrales y un botón "Generar informe" que llama a `/informe` y renderiza el resultado; incluye input de ID de predio y botón de informe municipal.

- [ ] **Step 1: Escribir el panel**

Crear `resources/js/Components/Aptitud/PanelInforme.jsx`:
```jsx
import { useEffect, useState } from 'react';
import { fetchVereda, fetchPredio, generarInforme } from '@/lib/aptitud';

export default function PanelInforme({ actividad, vereda }) {
    const [detalle, setDetalle] = useState(null);
    const [predioId, setPredioId] = useState('');
    const [predio, setPredio] = useState(null);
    const [informe, setInforme] = useState('');
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setInforme(''); setError('');
        if (vereda?.codigo_ver) {
            fetchVereda(vereda.codigo_ver, actividad).then(setDetalle).catch(() => setDetalle(null));
        } else {
            setDetalle(null);
        }
    }, [vereda, actividad]);

    const buscarPredio = () => {
        if (!predioId) return;
        setError('');
        fetchPredio(predioId, actividad).then((d) => setPredio(d)).catch(() => setError('Predio no encontrado.'));
    };

    const pedirInforme = (nivel, id) => {
        setCargando(true); setError(''); setInforme('');
        generarInforme({ actividad, nivel, id })
            .then((d) => setInforme(d.respuesta))
            .catch((e) => setError(e?.response?.data?.error || 'No se pudo generar el informe.'))
            .finally(() => setCargando(false));
    };

    return (
        <div className="mt-6 border-t pt-4">
            <h2 className="mb-2 text-sm font-semibold text-gray-700">Consulta por sector o predio</h2>

            <div className="mb-3 flex gap-2">
                <input
                    value={predioId}
                    onChange={(e) => setPredioId(e.target.value)}
                    placeholder="ID de predio"
                    className="w-full rounded border-gray-300 text-sm"
                />
                <button type="button" onClick={buscarPredio}
                        className="rounded bg-gray-800 px-3 py-1 text-sm text-white">Buscar</button>
            </div>

            {predio?.predio && (
                <div className="mb-3 rounded bg-gray-50 p-2 text-xs">
                    <div className="font-semibold">{predio.predio.codigo_catastral}</div>
                    <div>{predio.predio.direccion} · {predio.predio.zona_predial}</div>
                    <div>Vereda: {predio.predio.vereda_normalizada || '—'}</div>
                    <div>Uso actual: {predio.predio.tipo_suelo} · {predio.predio.area_terreno} m²</div>
                    <button type="button" disabled={cargando}
                            onClick={() => pedirInforme('predio', String(predio.predio.id))}
                            className="mt-2 rounded bg-green-700 px-3 py-1 text-white disabled:opacity-50">
                        Generar informe del predio
                    </button>
                </div>
            )}

            {detalle && (
                <div className="mb-3 rounded bg-green-50 p-2 text-xs">
                    <div className="font-semibold">{detalle.nombre_ver}</div>
                    <div>Aptitud dominante: {detalle.aptitud?.dominante || 'sin datos'}</div>
                    <div>Predios: {detalle.catastro?.conteo} · {Math.round(detalle.catastro?.area_total || 0).toLocaleString('es-CO')} m²</div>
                    <button type="button" disabled={cargando}
                            onClick={() => pedirInforme('vereda', vereda.codigo_ver)}
                            className="mt-2 rounded bg-green-700 px-3 py-1 text-white disabled:opacity-50">
                        Generar informe de la vereda
                    </button>
                </div>
            )}

            <button type="button" disabled={cargando}
                    onClick={() => pedirInforme('municipio', null)}
                    className="mb-3 w-full rounded border border-green-700 px-3 py-1 text-sm text-green-700 disabled:opacity-50">
                Informe general del municipio
            </button>

            {cargando && <p className="text-sm text-gray-500">Generando informe con IA local…</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}
            {informe && <div className="whitespace-pre-wrap rounded bg-gray-50 p-3 text-sm text-gray-800">{informe}</div>}
        </div>
    );
}
```

- [ ] **Step 2: Verificar build**

Run: `npm run build`
Expected: build OK (ahora sí, con `PanelInforme` presente).

- [ ] **Step 3: Commit**

```bash
git add resources/js/Components/Aptitud/PanelInforme.jsx
git commit -m "feat(ui): panel de búsqueda por predio/vereda + informe IA"
```

---

## Task 14: Verificación end-to-end manual

**Files:** ninguno (verificación).

- [ ] **Step 1: Regenerar datos estáticos (si no se hizo)**

Run:
```bash
node scripts/geo/extraer-veredas.mjs
node scripts/geo/construir-aptitud.mjs
php artisan predios:normalizar-veredas
```
Expected: los 7 archivos en `storage/app/public/geo/` existen.

- [ ] **Step 2: Correr toda la suite**

Run: `php artisan test`
Expected: todos verdes (Unit: PredioZona, VeredaNormalizer, AptitudData; Feature: PredioZonaFiltro, AptitudApi, Informe, y los tests preexistentes de auth/profile/consultarIa).

- [ ] **Step 3: Levantar la app y verificar en el navegador**

Run: `composer dev` (o `php artisan serve` + `npm run dev`), abrir `http://catastro-chat.test` (o `http://127.0.0.1:8000`).
Verificar manualmente:
- El mapa carga con contorno de veredas y capa de aptitud de cacao coloreada.
- Cambiar a plátano y cerdos recolorea el mapa y actualiza la tabla de valores.
- Click en una vereda la resalta (rojo) y muestra su aptitud + agregados catastrales.
- "Generar informe de la vereda" produce texto en 3 secciones (requiere Ollama corriendo; si no, muestra el error 503 claro).
- Buscar un ID de predio existente muestra su ficha y permite generar informe.

- [ ] **Step 4: Verificar con Ollama apagado (degradación elegante)**

Detener Ollama y pulsar "Generar informe": debe aparecer el mensaje de motor no disponible, sin romper la UI.

- [ ] **Step 5: Commit final**

```bash
git add -A
git commit -m "chore: verificación e2e de la plataforma de aptitud productiva"
```

---

## Self-Review (completado por el autor del plan)

**Cobertura del spec:**
- §3.1 catastro + zona → Task 4 ✓ · §3.2 fuentes (cacao/cerdos/platano) → Task 1,3 ✓ · §3.3 veredas → Task 2 ✓
- §4.1 preprocesamiento → Tasks 2,3 ✓ · §4.2 runtime → Tasks 7,8,9,10-13 ✓
- §5 modelo de datos + normalización + fix bug → Tasks 4,5,6 ✓
- §6 flujo/pantallas → Tasks 11,12,13 ✓ · §7 endpoints → Tasks 8,9 ✓
- §9 límites honestos → en system prompt (Task 9) y UI (Task 12,13) ✓ · §12 pruebas → cada task TDD ✓
- Desviación deliberada vs spec §4.1: no se genera `sanmartin_borde.geojson`; el recorte de plátano usa centroide-en-cualquier-vereda (más robusto). Documentado en Task 3.

**Placeholders:** ninguno — todo el código está completo.

**Consistencia de tipos:** `AptitudData::vereda/resumen/actividades`, `VeredaNormalizer::normalizar/emparejar`, `Predio::zonaDesdeCodigo`, y las claves JSON (`clases`, `dominante`, `codigo_ver`, `nombre_ver`, `total_ha`, `pct`, `ha`) se usan idénticas entre el pipeline Node (Task 3) y los consumidores PHP/JS (Tasks 7-13). Colores/actividades centralizados en `lib/aptitud.js`.
