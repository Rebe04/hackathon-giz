/**
 * Geometría pura sobre coordenadas [lng, lat] (orden GeoJSON), sin dependencias:
 * point-in-polygon por ray casting y estimación de aptitud "promediando" la
 * zonificación UPRA sobre una huella del tamaño real del predio.
 *
 * Es el equivalente en el navegador de app/Support/Geo.php. Se calcula aquí
 * porque el mapa ya tiene cargada la capa de aptitud (no hace falta otra petición).
 */
import { CLASES } from './aptitud';

// Ray casting: ¿el punto (x=lng, y=lat) cae dentro del anillo [[lng,lat], ...]?
export function puntoEnAnillo(ring, x, y) {
    let dentro = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0];
        const yi = ring[i][1];
        const xj = ring[j][0];
        const yj = ring[j][1];
        const cruza = (yi > y) !== (yj > y)
            && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi;
        if (cruza) dentro = !dentro;
    }
    return dentro;
}

// Dentro del anillo exterior (índice 0) y fuera de cualquier hueco (1+).
export function puntoEnPoligono(rings, x, y) {
    if (!rings.length || !puntoEnAnillo(rings[0], x, y)) return false;
    for (let k = 1; k < rings.length; k++) {
        if (puntoEnAnillo(rings[k], x, y)) return false;
    }
    return true;
}

// Normaliza la geometría GeoJSON a una lista de polígonos (cada uno: lista de anillos).
function poligonosDeFeature(geometry) {
    if (!geometry) return [];
    return geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
}

/**
 * Indexa la capa UPRA una sola vez: por feature guarda su clase, sus polígonos y
 * su bounding box (para descartar rápido los que no tocan la huella). Conviene
 * memoizarlo por actividad, no reconstruirlo en cada selección de predio.
 */
export function indexarAptitud(features) {
    const items = [];
    for (const f of features) {
        const clase = f?.properties?.aptitud;
        if (!clase) continue;
        const polys = poligonosDeFeature(f.geometry);
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const poly of polys) {
            for (const [x, y] of poly[0]) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
        items.push({ clase, polys, bbox: [minX, minY, maxX, maxY] });
    }
    return items;
}

// Clase de aptitud UPRA en un punto (lng,lat) entre los features candidatos, o null.
function claseEnPunto(items, x, y) {
    for (const it of items) {
        const [minX, minY, maxX, maxY] = it.bbox;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        for (const poly of it.polys) {
            if (puntoEnPoligono(poly, x, y)) return it.clase;
        }
    }
    return null;
}

/**
 * Estima el desglose de aptitud de un predio promediando la zonificación UPRA
 * sobre una huella CIRCULAR del tamaño real del predio (área = areaM2) centrada
 * en su coordenada estimada. Muestreo determinista en malla → reproducible.
 *
 * Cuando el IGAC entregue la geometría catastral real, se reemplaza el círculo
 * por el polígono del predio sin cambiar el resto del cálculo.
 *
 * @param {{lat:number, lng:number, areaM2:number, indice:Array}} args  indice = indexarAptitud(features)
 * @param {number} [malla=25] puntos por lado de la malla que cubre la huella
 * @returns {{clases:Object, dominante:string|null, areaHa:number, radioM:number, cobertura:number, muestras:number}|null}
 */
export function estimarAptitudEnHuella({ lat, lng, areaM2, indice }, malla = 25) {
    if (lat == null || lng == null || !areaM2 || areaM2 <= 0 || !indice?.length) return null;

    const areaHa = areaM2 / 10000;
    const radioM = Math.sqrt(areaM2 / Math.PI);
    // metros → grados alrededor de esta latitud.
    const dLat = radioM / 111320;
    const dLng = radioM / ((111320 * Math.cos((lat * Math.PI) / 180)) || 1e-9);

    // Solo los features cuyo bbox toca el de la huella (descarte barato).
    const cercanos = indice.filter((it) => !(
        it.bbox[2] < lng - dLng || it.bbox[0] > lng + dLng
        || it.bbox[3] < lat - dLat || it.bbox[1] > lat + dLat
    ));
    if (cercanos.length === 0) return null;

    const conteo = {};
    let clasificadas = 0;
    let total = 0;
    for (let i = 0; i < malla; i++) {
        const u = malla === 1 ? 0 : (i / (malla - 1)) * 2 - 1; // [-1, 1]
        for (let j = 0; j < malla; j++) {
            const v = malla === 1 ? 0 : (j / (malla - 1)) * 2 - 1;
            if (u * u + v * v > 1) continue; // fuera del círculo
            total++;
            const clase = claseEnPunto(cercanos, lng + u * dLng, lat + v * dLat);
            if (clase) {
                conteo[clase] = (conteo[clase] || 0) + 1;
                clasificadas++;
            }
        }
    }
    if (clasificadas === 0) return null;

    const clases = {};
    let dominante = null;
    let maxN = 0;
    for (const c of CLASES) {
        const n = conteo[c] || 0;
        if (n === 0) continue;
        const pct = Math.round((n / clasificadas) * 1000) / 10; // 1 decimal
        clases[c] = { pct, ha: Math.round((pct / 100) * areaHa * 100) / 100 };
        if (n > maxN) {
            maxN = n;
            dominante = c;
        }
    }

    return {
        clases,
        dominante,
        areaHa: Math.round(areaHa * 100) / 100,
        radioM: Math.round(radioM),
        cobertura: Math.round((clasificadas / Math.max(total, 1)) * 100) / 100,
        muestras: clasificadas,
    };
}
