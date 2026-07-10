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
