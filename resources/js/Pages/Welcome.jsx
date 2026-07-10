import { Head } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import MapaVeredas from '@/Components/Aptitud/MapaVeredas';
import SelectorActividad from '@/Components/Aptitud/SelectorActividad';
import SelectorVereda from '@/Components/Aptitud/SelectorVereda';
import PanelInforme from '@/Components/Aptitud/PanelInforme';
import { CLASES, colorDeAptitud } from '@/lib/aptitud';

export default function Welcome({ veredasUrl, prediosTotal }) {
    const [actividad, setActividad] = useState('cacao');
    const [resumen, setResumen] = useState(null);
    const [veredasGeo, setVeredasGeo] = useState(null);
    const [vereda, setVereda] = useState(null); // {codigo_ver, nombre_ver}
    const [predioMarca, setPredioMarca] = useState(null); // {codigo_catastral, codigo_ver}

    useEffect(() => {
        fetch(`/storage/geo/aptitud_${actividad}_resumen.json`)
            .then((r) => r.json()).then(setResumen).catch(() => setResumen(null));
    }, [actividad]);

    useEffect(() => {
        fetch(veredasUrl).then((r) => r.json()).then(setVeredasGeo).catch(() => setVeredasGeo(null));
    }, [veredasUrl]);

    const listaVeredas = useMemo(() => {
        if (!veredasGeo?.features) return [];
        return veredasGeo.features
            .map((f) => ({ codigo_ver: f.properties.codigo_ver, nombre_ver: f.properties.nombre_ver }))
            .sort((a, b) => a.nombre_ver.localeCompare(b.nombre_ver, 'es'));
    }, [veredasGeo]);

    const seleccionarVereda = (v) => {
        setVereda(v);
        setPredioMarca(null);
    };

    const cambiarActividad = (a) => {
        setActividad(a);
        setVereda(null);
        setPredioMarca(null);
    };

    // Un predio encontrado se ubica en el mapa al nivel de su vereda (no hay coordenadas exactas).
    const onPredioEncontrado = (d) => {
        const codigoVer = d?.vereda?.codigo_ver ?? null;
        if (codigoVer) {
            setVereda({ codigo_ver: codigoVer, nombre_ver: d.predio.vereda_normalizada || d.vereda.nombre_ver });
            setPredioMarca({ codigo_catastral: d.predio.codigo_catastral, codigo_ver: codigoVer });
        } else {
            setPredioMarca(null);
        }
    };

    return (
        <>
            <Head title="Aptitud Productiva — San Martín" />
            <div className="flex h-screen flex-col bg-gray-50">
                <header className="flex items-center justify-between border-b bg-white px-6 py-3">
                    <div>
                        <h1 className="text-lg font-bold text-gray-900">Aptitud Productiva — San Martín (Meta)</h1>
                        <p className="text-xs text-gray-500">{prediosTotal?.toLocaleString('es-CO')} predios · datos UPRA + catastro</p>
                    </div>
                    <SelectorActividad actividad={actividad} onCambiar={cambiarActividad} />
                </header>

                <div className="flex min-h-0 flex-1">
                    <div className="min-h-0 flex-1">
                        <MapaVeredas
                            actividad={actividad}
                            veredas={veredasGeo}
                            veredaSeleccionada={vereda?.codigo_ver}
                            onSeleccionarVereda={seleccionarVereda}
                            predioMarca={predioMarca}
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

                        <div className="mt-6 border-t pt-4">
                            <label className="mb-1 block text-sm font-semibold text-gray-700">Elegir vereda</label>
                            <p className="mb-2 text-xs text-gray-500">Selecciónala aquí o haz clic en el mapa.</p>
                            <SelectorVereda veredas={listaVeredas} valor={vereda?.codigo_ver} onSeleccionar={seleccionarVereda} />
                        </div>

                        <PanelInforme actividad={actividad} vereda={vereda} onPredioEncontrado={onPredioEncontrado} />
                    </aside>
                </div>
            </div>
        </>
    );
}
