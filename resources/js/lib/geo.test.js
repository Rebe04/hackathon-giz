import { describe, it, expect } from 'vitest';
import { puntoEnAnillo, puntoEnPoligono, indexarAptitud, estimarAptitudEnHuella } from './geo';

// Anillo cuadrado unitario en orden GeoJSON [lng, lat].
const cuadrado = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];

describe('puntoEnAnillo', () => {
    it('detecta puntos dentro y fuera', () => {
        expect(puntoEnAnillo(cuadrado, 0.5, 0.5)).toBe(true);
        expect(puntoEnAnillo(cuadrado, 2, 2)).toBe(false);
        expect(puntoEnAnillo(cuadrado, -0.1, 0.5)).toBe(false);
    });
});

describe('puntoEnPoligono', () => {
    it('respeta los huecos (anillos interiores)', () => {
        const hueco = [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75], [0.25, 0.25]];
        const conHueco = [cuadrado, hueco];
        expect(puntoEnPoligono(conHueco, 0.1, 0.1)).toBe(true); // dentro del anillo, fuera del hueco
        expect(puntoEnPoligono(conHueco, 0.5, 0.5)).toBe(false); // dentro del hueco
    });
});

// Dos rectángulos contiguos con clases distintas; la frontera está en lng = -73.70.
// (Cada rectángulo tiene 0.02° de ancho y alto, holgado para contener la huella.)
const features = [
    {
        properties: { aptitud: 'Aptitud alta' },
        geometry: {
            type: 'Polygon',
            coordinates: [[[-73.72, 3.69], [-73.70, 3.69], [-73.70, 3.71], [-73.72, 3.71], [-73.72, 3.69]]],
        },
    },
    {
        properties: { aptitud: 'Aptitud media' },
        geometry: {
            type: 'Polygon',
            coordinates: [[[-73.70, 3.69], [-73.68, 3.69], [-73.68, 3.71], [-73.70, 3.71], [-73.70, 3.69]]],
        },
    },
];

describe('estimarAptitudEnHuella', () => {
    const indice = indexarAptitud(features);

    it('un predio pequeño dentro de una sola zona da 100% esa clase', () => {
        // 1 ha → radio ~56 m, muy lejos de la frontera → toda la huella en "alta".
        const r = estimarAptitudEnHuella({ lat: 3.70, lng: -73.71, areaM2: 10000, indice });
        expect(r).not.toBeNull();
        expect(r.dominante).toBe('Aptitud alta');
        expect(r.clases['Aptitud alta'].pct).toBe(100);
        expect(r.clases['Aptitud media']).toBeUndefined();
        expect(r.areaHa).toBe(1);
    });

    it('un predio sobre la frontera reparte la aptitud según su extensión', () => {
        // 100 ha → radio ~564 m (~0.005°) centrado en la frontera → ~50/50.
        const r = estimarAptitudEnHuella({ lat: 3.70, lng: -73.70, areaM2: 1_000_000, indice });
        expect(r).not.toBeNull();
        expect(r.clases['Aptitud alta']).toBeDefined();
        expect(r.clases['Aptitud media']).toBeDefined();
        expect(Math.abs(r.clases['Aptitud alta'].pct - 50)).toBeLessThan(15);
        expect(Math.abs(r.clases['Aptitud media'].pct - 50)).toBeLessThan(15);
        // Cobertura total (todas las muestras caen en alguna clase) → suma ~100.
        expect(r.clases['Aptitud alta'].pct + r.clases['Aptitud media'].pct).toBeCloseTo(100, 1);
        expect(r.radioM).toBeGreaterThan(500);
        expect(r.areaHa).toBe(100);
    });

    it('devuelve null si la huella no toca ninguna zona', () => {
        const r = estimarAptitudEnHuella({ lat: 10, lng: -50, areaM2: 10000, indice });
        expect(r).toBeNull();
    });

    it('devuelve null con datos inválidos', () => {
        expect(estimarAptitudEnHuella({ lat: null, lng: -73.7, areaM2: 10000, indice })).toBeNull();
        expect(estimarAptitudEnHuella({ lat: 3.7, lng: -73.7, areaM2: 0, indice })).toBeNull();
        expect(estimarAptitudEnHuella({ lat: 3.7, lng: -73.7, areaM2: 10000, indice: [] })).toBeNull();
    });
});
