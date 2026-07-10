import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, GeoJSON, CircleMarker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { colorDeAptitud } from '@/lib/aptitud';

const CENTRO_SAN_MARTIN = [3.7, -73.7];

function CentrarEnVereda({ feature }) {
    const map = useMap();
    useEffect(() => {
        if (!feature) return;
        const bounds = L.geoJSON(feature).getBounds();
        if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
    }, [feature, map]);
    return null;
}

export default function MapaVeredas({ actividad, veredas, veredaSeleccionada, onSeleccionarVereda, predioMarca }) {
    const [aptitud, setAptitud] = useState(null);

    useEffect(() => {
        if (!actividad) return;
        setAptitud(null);
        fetch(`/storage/geo/aptitud_${actividad}.geojson`)
            .then((r) => r.json()).then(setAptitud).catch(() => setAptitud(null));
    }, [actividad]);

    const featureSel = useMemo(() => {
        if (!veredas || !veredaSeleccionada) return null;
        return veredas.features.find((f) => f.properties.codigo_ver === veredaSeleccionada) || null;
    }, [veredas, veredaSeleccionada]);

    const marcaCentro = useMemo(() => {
        if (!featureSel || !predioMarca) return null;
        const c = L.geoJSON(featureSel).getBounds().getCenter();
        return [c.lat, c.lng];
    }, [featureSel, predioMarca]);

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
                        fillOpacity: f.properties.codigo_ver === veredaSeleccionada ? 0.12 : 0,
                        fillColor: '#ff2d20',
                    })}
                    onEachFeature={(f, layer) => {
                        layer.bindTooltip(f.properties.nombre_ver);
                        layer.on('click', () => onSeleccionarVereda?.(f.properties));
                    }}
                />
            )}
            {marcaCentro && (
                <CircleMarker
                    center={marcaCentro}
                    radius={9}
                    pathOptions={{ color: '#fff', weight: 2, fillColor: '#ff2d20', fillOpacity: 0.95 }}
                >
                    <Popup>
                        <strong>{predioMarca.codigo_catastral}</strong>
                        <br />
                        Ubicación aproximada: centro de la vereda {featureSel?.properties?.nombre_ver}.
                        <br />
                        <em>Los predios del catastro anonimizado no tienen coordenadas exactas.</em>
                    </Popup>
                </CircleMarker>
            )}
            <CentrarEnVereda feature={featureSel} />
        </MapContainer>
    );
}
