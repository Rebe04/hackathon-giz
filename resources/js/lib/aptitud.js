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

export const AVISO_IA =
    'Esta herramienta está impulsada por IA. La IA puede cometer errores; ' +
    'verifica la información antes de tomar decisiones.';

function labelActividad(actividad) {
    return ACTIVIDADES.find((a) => a.id === actividad)?.label || actividad;
}

// Porcentaje de área "apta" (alta + media) de una vereda, a partir de sus clases.
function pctApta(aptitud) {
    const c = aptitud?.clases || {};
    return Math.round((c['Aptitud alta']?.pct || 0) + (c['Aptitud media']?.pct || 0));
}

function haDe(m2) {
    return (m2 / 10000).toLocaleString('es-CO', { maximumFractionDigits: 1 });
}

/**
 * Deriva 3-5 "puntos a favor" para mostrar en la tarjeta del mapa y en el PDF.
 * `aptitud` es el objeto de aptitud de la vereda (dominante + clases); para un
 * predio se pasa la aptitud de su vereda. `catastro` sólo existe a nivel vereda.
 */
export function ventajasDe({ nivel, actividad, aptitud, catastro, predio }) {
    const act = labelActividad(actividad);
    const out = [];

    if (aptitud?.dominante) {
        out.push(`Aptitud dominante para ${act}: ${aptitud.dominante}.`);
    }
    const pa = pctApta(aptitud);
    if (pa > 0) {
        out.push(`${pa}% del área de la vereda es apta (alta o media).`);
    }

    if (nivel === 'predio' && predio) {
        if (predio.area_terreno) {
            out.push(`Área del predio: ${haDe(predio.area_terreno)} ha.`);
        }
        if (predio.tipo_suelo) {
            out.push(`Uso actual del suelo: ${predio.tipo_suelo}.`);
        }
        out.push(
            predio.codigo_ver
                ? 'Georreferenciado: se analiza como un punto dentro de su vereda.'
                : 'Sin vereda DANE: ubicación municipal aproximada, análisis a nivel municipio.'
        );
    } else if (catastro?.conteo) {
        out.push(`${catastro.conteo} predios en la vereda (${haDe(catastro.area_total || 0)} ha en total).`);
    }

    return out;
}
