# Catastro-Chat → Plataforma de Aptitud Productiva — Diseño

**Fecha:** 2026-07-09
**Estado:** Aprobado (pendiente revisión de spec por el usuario)
**Municipio objetivo:** San Martín de los Llanos, Meta (DANE `50689`)

## 1. Objetivo

Permitir a un usuario evaluar si un **sector (vereda)** o **predio** de San Martín tiene
**vocación de uso** para un proyecto productivo de **cacao, plátano o porcicultura
(cerdos)**, detectar **posible conflicto de uso**, y recibir un **informe accionable** que
cruza los datos catastrales reales del municipio con la zonificación oficial de aptitud de
la UPRA (la misma fuente de datos de la plataforma SIPRA).

Reemplaza el enfoque anterior (chat catastral por roles) por una herramienta de
identificación de áreas aptas para proyectos productivos.

> **Nota de alcance de cultivos:** el café se descartó por inviabilidad agronómica —
> San Martín es llanura cálida (~400 msnm) y el café requiere altura. Se sustituyó por
> **porcicultura tecnificada**, relevante para la economía llanera.

## 2. Verdad de fondo sobre los datos (define el alcance honesto)

- Los **predios NO tienen coordenadas** en el CSV catastral anonimizado (solo código,
  dirección, área, avalúo, cadena cruda). → No se pueden pintar individualmente en el
  mapa ni determinar en qué polígono de aptitud caen. Esto es coherente con SIPRA, donde
  "Aptitud por predio" está deshabilitado.
- Las **veredas SÍ tienen geometría** (shapefile DANE 2024, EPSG:4326 = mismo CRS que las
  APIs de aptitud). → El mapa es interactivo por vereda y se puede calcular **aptitud real
  por vereda** mediante intersección espacial.
- Por lo tanto el análisis vive en **dos niveles honestos**:
  1. **Municipal**: coroplético completo de aptitud + tabla de valores (ha, %).
  2. **Por vereda**: intersección aptitud × límite de vereda → % de aptitud por vereda.
- El **predio** se muestra como ficha de datos catastrales + el contexto espacial de *su*
  vereda. Nunca se le inventa una ubicación puntual.

## 3. Fuentes de datos

### 3.1 Catastro local (PostgreSQL, ya existente)
- Tabla `predios` poblada por `PrediosCsvSeeder` desde
  `storage/app/private/50689-San_Martin_R1.csv` (~20.091 filas).
- El **dígito de zona** del código catastral (posición 6, índice 5–6 del código de 37
  dígitos) es la clasificación oficial urbano/rural, verificada contra los datos:
  - `01` = urbano (15.983 filas)
  - `00` = rural (4.108 filas)

### 3.2 Aptitud UPRA (Socrata SODA, datos.gov.co) — confirmado contra datos reales
| Actividad | Dataset | Cobertura | Filtro San Martín |
|---|---|---|---|
| Cacao | `jdjx-qer4` | Nacional | `cod_dane_m=50689` — limpio, 1.318 polígonos |
| Cerdos (porcicultura) | `xx9f-77ru` | Nacional | `cod_dane_m=50689` — limpio, 1.052 polígonos |
| Plátano | `s677-e5cz` | **Solo Meta** | Sin campo municipio → recorte espacial por borde de San Martín |

- Esquema (cacao/cerdos): `the_geom` (MultiPolygon WGS84), `municipio`, `departamen`,
  `cod_depart`, `cod_dane_m`, `gridcode`, `aptitud`, `area_ha`, `consecutiv`.
- Esquema (plátano Meta): `the_geom`, `gridcode`, `aptitud` (MAYÚSCULAS), `area_ha`,
  `consecutiv` — **sin** `municipio`/`cod_dane_m`.
- Clases de aptitud a normalizar a un enum canónico: `Aptitud alta`, `Aptitud media`,
  `Aptitud baja`, `No apta`, `Exclusión legal`.
- Validación de fidelidad: el resumen de cacao San Martín coincide exactamente con la
  "Tabla de valores" de SIPRA (Alta 31.463 ha 5,3% · Media 126.275 21,2% · Baja 138.378
  23,3% · No apta 297.502 50,0% · Exclusión legal 923 0,2%). Cerdos San Martín:
  Alta 33,1% · Media 20,0% · Baja 9,7% · No apta 37,1% · Exclusión legal 0,2%.
- La API pública (endpoint clásico `/resource/{id}.json`) responde **sin autenticación**.
  Un `SODA_APP_TOKEN` opcional solo sube el límite de tasa. Paginación necesaria
  (`$limit=1000` + `$offset`) porque San Martín > 1.000 filas.

### 3.3 Veredas DANE (shapefile local, ya descargado)
- `storage/app/private/Veredas/shp_CRVeredas_2024.{shp,dbf,shx,prj,cpg,qmd}` — nacional,
  32.130 veredas, EPSG:4326.
- Campos útiles del DBF: `DPTOMPIO` (DANE mpio 5 díg), `NOMB_MPIO`, `NOM_DEP`,
  `NOMBRE_VER`, `CODIGO_VER`, `AREA_HA`.
- Filtro San Martín: `DPTOMPIO = '50689'` (≈40–60 veredas).

## 4. Arquitectura: precómputo estático + runtime liviano

### 4.1 Preprocesamiento (comandos offline, se corren una vez)
1. **Extraer veredas de San Martín**
   - Node + librería `shapefile` (streaming del .shp/.dbf) + `@turf/simplify`.
   - Filtra `DPTOMPIO='50689'`, simplifica geometría, escribe
     `storage/app/public/geo/veredas_sanmartin.geojson` (propiedades: `codigo_ver`,
     `nombre_ver`, `area_ha`).
   - También calcula el **borde del municipio** (unión de veredas) →
     `storage/app/public/geo/sanmartin_borde.geojson` (para recortar plátano).
2. **Construir aptitud por actividad** (`aptitud:construir {actividad}`)
   - Node + `@turf`. Para cacao/cerdos: baja Socrata por `cod_dane_m=50689` (paginado).
     Para plátano: baja el dataset Meta y recorta con `sanmartin_borde` (turf intersect).
   - Normaliza etiquetas de aptitud, simplifica geometría, y genera **3 salidas/actividad**:
     - `aptitud_{actividad}.geojson` — polígonos para el mapa (color por clase).
     - `aptitud_{actividad}_resumen.json` — ha + % por clase (nivel municipal).
     - `aptitud_{actividad}_por_vereda.json` — intersección aptitud×vereda → por cada
       vereda: ha y % por clase de aptitud + clase dominante.
   - Justificación: la API cruda pesa ~60 MB por actividad; el precómputo simplificado son
     cientos de KB, y el runtime queda sin trabajo geoespacial. **Alternativa descartada:**
     PostGIS + ST_Intersection en runtime (setup pesado, innecesario para municipio fijo).

### 4.2 Runtime
- **Laravel**: sirve los GeoJSON/JSON estáticos (vía `storage:link`) y expone endpoints
  de datos + informe IA.
- **React (Inertia)**: react-leaflet + tiles OpenStreetMap para el mapa; consume los
  estáticos y llama al endpoint de informe.
- **Ollama**: genera el informe a partir del contexto armado por Laravel.

## 5. Cambios en el modelo de datos (catastro)

- **Migración**: agregar a `predios`:
  - `zona_predial` (string: `urbano` | `rural`) — decodificado del dígito de zona del
    código catastral en el seeder.
  - `vereda_normalizada` (string, nullable) — nombre canónico que empata con `NOMBRE_VER`
    del DANE.
- **`PrediosCsvSeeder`**: setear `zona_predial` durante la ingesta.
- **Comando `predios:normalizar-veredas`**: para predios rurales, asigna la vereda DANE
  combinando (a) el nombre extraído de `direccion` (regex VDA existente) y (b) matching
  difuso contra los `NOMBRE_VER` oficiales de San Martín (resuelve acentos/typos:
  "PINALITO"→"Piñalito", "CASTANEDA"→"La Castañeda"). Sin match → `Sector Rural – {nombre}`.
  Se registra un indicador de confianza del match.
- **Corrección de bug**: el filtro actual `whereNull('vereda_sector')` en
  `PredioController::index` clasifica 1.341 fincas rurales como "urbano". Se reemplaza por
  `zona_predial` para clasificar correctamente.

## 6. Flujo de usuario y pantallas

- **Vista principal** (`/`, la vista **Welcome** existente — se reemplaza su contenido
  por defecto de Laravel por la plataforma de aptitud; es la landing por defecto):
  - Mapa de San Martín (contorno de veredas).
  - Selector de actividad (cacao / plátano / cerdos).
  - Buscador dual: dropdown de veredas (nombres DANE) **o** input de ID de predio.
- **Al elegir actividad** → coroplético de aptitud + tabla de valores municipal (ha, %) +
  leyenda de 5 clases.
- **Al elegir vereda** → resalta y hace zoom a su polígono; muestra su aptitud
  (`por_vereda.json`) + agregados catastrales de la vereda (conteo de predios, área total,
  mezcla de destino económico) + botón "Generar informe".
- **Al buscar predio (ID)** → ficha catastral del predio + resalta su vereda en el mapa +
  botón "Generar informe".
- **Informe IA** (`POST /informe`): Laravel arma el prompt con {datos catastrales del nivel
  elegido + resumen de aptitud municipal + aptitud de la vereda (si aplica)} → Ollama →
  devuelve **vocación**, **conflicto de uso** y **recomendaciones**.
  - "Conflicto de uso" = uso actual (destino económico catastral) vs vocación (aptitud
    UPRA). Ej.: zona apta alta bajo uso residencial = potencial subutilizado; zona no apta
    en uso agropecuario intensivo = posible conflicto.

## 7. Endpoints (Laravel)

- `GET /` → vista principal `Welcome` (Inertia) con: lista de veredas, lista de
  actividades, rutas a los GeoJSON estáticos.
- `GET /api/vereda/{codigo_ver}` → agregados catastrales + aptitud por actividad de la vereda.
- `GET /api/predio/{predio}` → ficha del predio + su vereda.
- `POST /informe` → genera el informe IA (valida actividad + nivel + identificador).

## 8. Reutilización y compatibilidad

- Se reutiliza: patrón Inertia+React, modelo `Predio`, integración Ollama (se re-enfoca el
  prompt de "roles" a "informe de aptitud productiva").
- Se conservan `/buscar` y el chat por predio existentes (no se rompen); la nueva
  experiencia vive en `/`.
- Config: agregar `services.socrata` (`base_url` ← `SOCRATA_BASE_URL`, `token` ←
  `SOCRATA_APP_TOKEN`, opcional) y un mapa de datasets por actividad. El token ya está en
  `.env` (solo eleva el rate limit; la lectura funciona sin él). `services.ollama` ya existe.

## 9. Límites honestos (explícitos en UI y en el prompt IA)

- No se geolocalizan predios individuales (sin geometría predial).
- El match predio→vereda es heurístico; se muestra confianza y los "Sector Rural" quedan
  como grupo aparte.
- El avalúo catastral es anonimizado/perturbado — no es valor oficial.
- La aptitud por vereda es una intersección areal (proporción de hectáreas por clase), no
  una afirmación sobre un lote específico.

## 10. Componentes / unidades (límites claros)

| Unidad | Qué hace | Depende de |
|---|---|---|
| `veredas:extraer` (Node) | shapefile nacional → GeoJSON San Martín + borde | shapefile local |
| `aptitud:construir` (Node) | API Socrata → GeoJSON + resúmenes por actividad | Socrata, borde, veredas |
| Migración + seeder | `zona_predial`, ingesta | CSV |
| `predios:normalizar-veredas` | predio → vereda canónica | veredas GeoJSON, predios |
| `AptitudController` | sirve datos de vereda/predio | predios, JSON estáticos |
| `InformeController` | arma prompt y llama Ollama | predios, resúmenes, Ollama |
| Vista `Welcome` (React) | mapa + selector + buscador + informe | endpoints, GeoJSON |

## 11. Manejo de errores

- Socrata caído durante preprocesamiento → el comando falla explícito; el runtime usa el
  último GeoJSON/JSON en disco (los estáticos son la fuente en runtime, no la API en vivo).
- Ollama caído → mensaje claro (patrón ya existente `errorMotorNoDisponible`).
- Predio/vereda inexistente → 404 amigable.
- Vereda sin datos de aptitud (borde) → se muestra "sin cobertura" en vez de 0 engañoso.

## 12. Pruebas

- Unit: normalización de etiquetas de aptitud; decodificación `zona_predial`; matching
  difuso de veredas (casos con acento/typo).
- Feature: `/api/vereda/{cod}` retorna estructura esperada; `/informe` valida input y
  maneja Ollama caído (mock HTTP).
- Verificación de datos: los resúmenes de cacao y cerdos coinciden con las cifras conocidas
  (test de regresión sobre `aptitud_*_resumen.json`).

## 13. Fuera de alcance (mejoras futuras)

- Geolocalización de predios individuales (requiere geometría predial IGAC).
- Café (inviable agronómicamente en San Martín) y otros cultivos del catálogo Socrata
  (aguacate, maíz, caña, etc. — fáciles de extender con el mismo pipeline).
- Streaming del informe IA token a token.
