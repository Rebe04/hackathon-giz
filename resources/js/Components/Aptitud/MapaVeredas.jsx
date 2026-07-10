import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, GeoJSON, CircleMarker, Circle, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { colorDeAptitud } from '@/lib/aptitud';

const CENTRO_SAN_MARTIN = [3.7, -73.7];

// Centra el mapa: en la vereda si hay una seleccionada; si no, en el punto.
function CentrarMapa({ feature, punto }) {
    const map = useMap();
    useEffect(() => {
        if (feature) {
            const bounds = L.geoJSON(feature).getBounds();
            if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
        } else if (punto) {
            map.setView(punto, 14);
        }
    }, [feature, punto, map]);
    return null;
}

// Marca del predio/vereda con una tarjeta (Popup) que se abre automáticamente.
function MarcaConTarjeta({ center, titulo, ventajas, esPredio }) {
    const ref = useRef(null);
    useEffect(() => {
        const marca = ref.current;
        if (!marca) return undefined;
        const t = setTimeout(() => marca.openPopup(), 0);
        return () => clearTimeout(t);
    }, [center, titulo, ventajas]);

    return (
        <CircleMarker
            ref={ref}
            center={center}
            radius={9}
            pathOptions={{ color: '#fff', weight: 2, fillColor: '#ff2d20', fillOpacity: 0.95 }}
        >
            <Popup autoClose={false} closeOnClick={false} maxWidth={260}>
                <div className="text-[13px] leading-snug">
                    <div className="mb-1 font-semibold text-gray-900">{titulo}</div>
                    {ventajas.length ? (
                        <ul className="ml-4 list-disc space-y-0.5 text-gray-700">
                            {ventajas.map((v, i) => (
                                <li key={i}>{v}</li>
                            ))}
                        </ul>
                    ) : (
                        <div className="text-gray-500">Sin datos de aptitud para esta selección.</div>
                    )}
                    {esPredio && (
                        <div className="mt-1 italic text-gray-400">Ubicación estimada dentro de la vereda.</div>
                    )}
                </div>
            </Popup>
        </CircleMarker>
    );
}

export default function MapaVeredas({
    actividad,
    veredas,
    aptitud,
    veredaSeleccionada,
    onSeleccionarVereda,
    predioMarca,
    huella,
    tarjetaTitulo,
    ventajas = [],
}) {
    const featureSel = useMemo(() => {
        if (!veredas || !veredaSeleccionada) return null;
        return veredas.features.find((f) => f.properties.codigo_ver === veredaSeleccionada) || null;
    }, [veredas, veredaSeleccionada]);

    // Ancla de la tarjeta: coord real del predio si existe; si no, centro de la vereda.
    const ancla = useMemo(() => {
        if (predioMarca && predioMarca.lat != null && predioMarca.lng != null) {
            return [predioMarca.lat, predioMarca.lng];
        }
        if (featureSel) {
            const c = L.geoJSON(featureSel).getBounds().getCenter();
            return [c.lat, c.lng];
        }
        return null;
    }, [predioMarca, featureSel]);

    return (
        <MapContainer center={CENTRO_SAN_MARTIN} zoom={10} className="h-full w-full" scrollWheelZoom>
            <TileLayer
                attribution='&copy; OpenStreetMap'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                crossOrigin="anonymous"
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
                        fillOpacity: f.properties.codigo_ver === veredaSeleccionada ? 0.12 : 0,
                        fillColor: '#ff2d20',
                    })}
                    onEachFeature={(f, layer) => {
                        layer.bindTooltip(f.properties.nombre_ver);
                        layer.on('click', () => onSeleccionarVereda?.(f.properties));
                    }}
                />
            )}
            {huella && (
                <Circle
                    center={[huella.lat, huella.lng]}
                    radius={huella.radioM}
                    pathOptions={{ color: '#ff2d20', weight: 1, dashArray: '5 4', fillColor: '#ff2d20', fillOpacity: 0.1 }}
                />
            )}
            {ancla && (
                <MarcaConTarjeta
                    center={ancla}
                    titulo={tarjetaTitulo || 'Selección'}
                    ventajas={ventajas}
                    esPredio={!!(predioMarca && predioMarca.lat != null)}
                />
            )}
            <CentrarMapa feature={featureSel} punto={ancla} />
        </MapContainer>
    );
}
