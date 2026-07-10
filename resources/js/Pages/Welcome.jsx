import { Head } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import MapaVeredas from '@/Components/Aptitud/MapaVeredas';
import SelectorActividad from '@/Components/Aptitud/SelectorActividad';
import SelectorVereda from '@/Components/Aptitud/SelectorVereda';
import PanelInforme from '@/Components/Aptitud/PanelInforme';
import { CLASES, colorDeAptitud, fetchVereda, ventajasDe } from '@/lib/aptitud';
import { estimarAptitudEnHuella, indexarAptitud } from '@/lib/geo';

export default function Welcome({ veredasUrl, prediosTotal }) {
    const [actividad, setActividad] = useState('cacao');
    const [resumen, setResumen] = useState(null);
    const [veredasGeo, setVeredasGeo] = useState(null);
    const [aptitudGeo, setAptitudGeo] = useState(null); // zonificación UPRA (polígonos finos)
    const [vereda, setVereda] = useState(null); // {codigo_ver, nombre_ver}
    const [predioMarca, setPredioMarca] = useState(null); // {codigo_catastral, codigo_ver, lat, lng}
    const [predioData, setPredioData] = useState(null); // respuesta completa de /api/predio
    const [detalle, setDetalle] = useState(null); // aptitud + catastro de la vereda seleccionada

    useEffect(() => {
        fetch(`/storage/geo/aptitud_${actividad}_resumen.json`)
            .then((r) => r.json()).then(setResumen).catch(() => setResumen(null));
    }, [actividad]);

    useEffect(() => {
        fetch(veredasUrl).then((r) => r.json()).then(setVeredasGeo).catch(() => setVeredasGeo(null));
    }, [veredasUrl]);

    // Capa de zonificación UPRA (polígonos finos de aptitud). La usa el mapa para
    // pintar el color y también el estimado por predio (huella × aptitud).
    useEffect(() => {
        setAptitudGeo(null);
        fetch(`/storage/geo/aptitud_${actividad}.geojson`)
            .then((r) => r.json()).then(setAptitudGeo).catch(() => setAptitudGeo(null));
    }, [actividad]);

    // Fuente única del detalle de vereda (lo consumen la tarjeta del mapa y el panel).
    useEffect(() => {
        if (vereda?.codigo_ver) {
            fetchVereda(vereda.codigo_ver, actividad).then(setDetalle).catch(() => setDetalle(null));
        } else {
            setDetalle(null);
        }
    }, [vereda, actividad]);

    const listaVeredas = useMemo(() => {
        if (!veredasGeo?.features) return [];
        return veredasGeo.features
            .map((f) => ({ codigo_ver: f.properties.codigo_ver, nombre_ver: f.properties.nombre_ver }))
            .sort((a, b) => a.nombre_ver.localeCompare(b.nombre_ver, 'es'));
    }, [veredasGeo]);

    // Índice espacial de la capa UPRA (se reconstruye solo al cambiar de actividad).
    const aptitudIndice = useMemo(
        () => (aptitudGeo?.features ? indexarAptitud(aptitudGeo.features) : null),
        [aptitudGeo],
    );

    const seleccionarVereda = (v) => {
        setVereda(v);
        setPredioMarca(null);
        setPredioData(null);
    };

    const cambiarActividad = (a) => {
        setActividad(a);
        setVereda(null);
        setPredioMarca(null);
        setPredioData(null);
    };

    // Un predio encontrado se ubica en su coordenada real (dentro de su vereda);
    // si además tiene vereda DANE, se resalta esa vereda en el mapa.
    const onPredioEncontrado = (d) => {
        setPredioData(d);
        const cv = d?.predio?.codigo_ver ?? null;
        const lat = d?.predio?.latitud ?? null;
        const lng = d?.predio?.longitud ?? null;
        if (cv) {
            setVereda({ codigo_ver: cv, nombre_ver: d.predio.vereda_normalizada || d.vereda?.nombre_ver });
        }
        setPredioMarca(
            lat != null && lng != null
                ? { codigo_catastral: d.predio.codigo_catastral, codigo_ver: cv, lat, lng }
                : null
        );
    };

    // Estimado de aptitud A NIVEL DE PREDIO: se promedia la zonificación UPRA sobre
    // una huella circular del tamaño real del predio (área = area_terreno) centrada
    // en su coordenada estimada. Es una estimación de demostración; con la geometría
    // catastral real del IGAC el mismo motor dará el dato exacto sobre el polígono.
    const predioAptitudEstimada = useMemo(() => {
        const p = predioData?.predio;
        if (!p || p.latitud == null || p.longitud == null || !aptitudIndice) return null;
        return estimarAptitudEnHuella({
            lat: Number(p.latitud),
            lng: Number(p.longitud),
            areaM2: Number(p.area_terreno),
            indice: aptitudIndice,
        });
    }, [predioData, aptitudIndice]);

    // Huella (círculo) del predio para dibujar sobre el mapa.
    const huellaPredio = useMemo(() => {
        const p = predioData?.predio;
        if (!p || p.latitud == null || p.longitud == null || !predioAptitudEstimada) return null;
        return { lat: Number(p.latitud), lng: Number(p.longitud), radioM: predioAptitudEstimada.radioM };
    }, [predioData, predioAptitudEstimada]);

    const ventajasMapa = useMemo(() => {
        if (predioData?.predio) {
            return ventajasDe({ nivel: 'predio', actividad, aptitud: predioData.vereda, predio: predioData.predio });
        }
        if (vereda && detalle) {
            return ventajasDe({ nivel: 'vereda', actividad, aptitud: detalle.aptitud, catastro: detalle.catastro });
        }
        return [];
    }, [predioData, vereda, detalle, actividad]);

    // La leyenda de convenciones se adapta a la selección: un predio muestra su
    // aptitud ESTIMADA por huella (o, si no se pudo estimar, el desglose de su
    // vereda); una vereda muestra el suyo; y sin selección se ve el del municipio.
    const leyenda = useMemo(() => {
        if (predioData?.predio && predioAptitudEstimada?.clases) {
            const est = predioAptitudEstimada;
            return {
                titulo: `Aptitud estimada del predio${est.areaHa ? ` · ${est.areaHa.toLocaleString('es-CO')} ha` : ''}`,
                clases: est.clases,
                dominante: est.dominante,
                estimada: true,
                nota: 'Promediada sobre una huella aproximada del tamaño del predio; pendiente la geometría real del IGAC.',
            };
        }
        if (predioData?.predio && predioData.vereda?.clases) {
            const nom = predioData.predio.vereda_normalizada || predioData.vereda.nombre_ver || vereda?.nombre_ver;
            return {
                titulo: nom ? `Aptitud · vereda del predio (${nom})` : 'Aptitud · vereda del predio',
                clases: predioData.vereda.clases,
                dominante: predioData.vereda.dominante ?? null,
            };
        }
        if (detalle?.aptitud?.clases) {
            const nom = detalle.nombre_ver || vereda?.nombre_ver;
            return {
                titulo: nom ? `Aptitud · vereda ${nom}` : 'Aptitud de la vereda',
                clases: detalle.aptitud.clases,
                dominante: detalle.aptitud.dominante ?? null,
            };
        }
        if (resumen?.clases) {
            return { titulo: 'Aptitud municipal', clases: resumen.clases, dominante: null };
        }
        return null;
    }, [predioData, predioAptitudEstimada, detalle, vereda, resumen]);

    const tarjetaTitulo = predioData?.predio
        ? predioData.predio.codigo_catastral
        : (detalle?.nombre_ver || vereda?.nombre_ver || 'Selección');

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
                            aptitud={aptitudGeo}
                            veredaSeleccionada={vereda?.codigo_ver}
                            onSeleccionarVereda={seleccionarVereda}
                            predioMarca={predioMarca}
                            huella={huellaPredio}
                            tarjetaTitulo={tarjetaTitulo}
                            ventajas={ventajasMapa}
                        />
                    </div>

                    <aside className="w-[30rem] overflow-y-auto border-l bg-white p-4">
                        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-700">
                            {leyenda?.titulo || 'Aptitud municipal'}
                            {leyenda?.estimada && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">estimada</span>
                            )}
                        </h2>
                        {leyenda ? (
                            <>
                                <table className="w-full text-sm">
                                    <tbody>
                                        {CLASES.map((c) => {
                                            const info = leyenda.clases[c];
                                            const esDominante = leyenda.dominante === c;
                                            return (
                                                <tr key={c} className={`border-b last:border-0 ${esDominante ? 'font-semibold text-gray-900' : ''}`}>
                                                    <td className="py-1">
                                                        <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle"
                                                              style={{ background: colorDeAptitud(c) }} />
                                                        {c}
                                                    </td>
                                                    <td className="py-1 text-right tabular-nums">{(info?.ha ?? 0).toLocaleString('es-CO')} ha</td>
                                                    <td className={`py-1 text-right tabular-nums ${esDominante ? 'text-gray-700' : 'text-gray-500'}`}>{info?.pct ?? 0}%</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                {leyenda.nota && (
                                    <p className="mt-1 text-[11px] italic leading-snug text-amber-600">ⓘ {leyenda.nota}</p>
                                )}
                            </>
                        ) : (
                            <p className="text-sm text-gray-400">Cargando…</p>
                        )}

                        <div className="mt-6 border-t pt-4">
                            <label className="mb-1 block text-sm font-semibold text-gray-700">Elegir vereda</label>
                            <p className="mb-2 text-xs text-gray-500">Selecciónala aquí o haz clic en el mapa.</p>
                            <SelectorVereda veredas={listaVeredas} valor={vereda?.codigo_ver} onSeleccionar={seleccionarVereda} />
                        </div>

                        <PanelInforme
                            actividad={actividad}
                            vereda={vereda}
                            detalle={detalle}
                            aptitudEstimada={predioAptitudEstimada}
                            onPredioEncontrado={onPredioEncontrado}
                        />
                    </aside>
                </div>
            </div>
        </>
    );
}
