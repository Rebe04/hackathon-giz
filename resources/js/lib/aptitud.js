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
