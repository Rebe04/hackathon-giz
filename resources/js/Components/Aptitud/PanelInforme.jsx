import { useEffect, useState } from 'react';
import { fetchPredio, generarInforme, ventajasDe, AVISO_IA, ACTIVIDADES } from '@/lib/aptitud';
import Markdown from '@/Components/Markdown';

const sanitizar = (s) => String(s).replace(/[^\w.-]+/g, '_');

export default function PanelInforme({ actividad, vereda, detalle, aptitudEstimada, onPredioEncontrado }) {
    const [predioId, setPredioId] = useState('');
    const [predio, setPredio] = useState(null);
    const [informe, setInforme] = useState('');
    const [cargando, setCargando] = useState(false);
    const [exportando, setExportando] = useState(false);
    const [error, setError] = useState('');

    // Al cambiar de vereda o actividad, el informe previo ya no aplica.
    useEffect(() => {
        setInforme('');
        setError('');
    }, [vereda, actividad]);

    const buscarPredio = () => {
        const termino = predioId.trim();
        if (!termino) return;
        setError('');
        fetchPredio(termino, actividad)
            .then((d) => {
                setPredio(d);
                onPredioEncontrado?.(d);
            })
            .catch((e) => {
                setPredio(null);
                setError(e?.response?.data?.error || 'No se encontró ningún predio con ese código catastral.');
            });
    };

    const pedirInforme = (nivel, id) => {
        setCargando(true); setError(''); setInforme('');
        const payload = { actividad, nivel, id };
        // Adjunta el estimado por huella para que el informe lo cite (solo predio).
        if (nivel === 'predio' && aptitudEstimada?.clases) {
            payload.aptitud_estimada = {
                clases: aptitudEstimada.clases,
                dominante: aptitudEstimada.dominante,
                area_ha: aptitudEstimada.areaHa,
                radio_m: aptitudEstimada.radioM,
            };
        }
        generarInforme(payload)
            .then((d) => setInforme(d.respuesta))
            .catch((e) => setError(e?.response?.data?.error || 'No se pudo generar el informe.'))
            .finally(() => setCargando(false));
    };

    // Arma el contexto del PDF según lo que esté seleccionado ahora.
    const contextoPDF = () => {
        if (predio?.predio) {
            return {
                titulo: `Predio ${predio.predio.codigo_catastral}`,
                subtitulo: [predio.predio.direccion, predio.predio.zona_predial].filter(Boolean).join(' · '),
                ventajas: ventajasDe({ nivel: 'predio', actividad, aptitud: predio.vereda, predio: predio.predio }),
                archivo: `informe-predio-${sanitizar(predio.predio.codigo_catastral)}.pdf`,
            };
        }
        if (detalle) {
            return {
                titulo: `Vereda ${detalle.nombre_ver}`,
                subtitulo: `Aptitud dominante: ${detalle.aptitud?.dominante || 'sin datos'}`,
                ventajas: ventajasDe({ nivel: 'vereda', actividad, aptitud: detalle.aptitud, catastro: detalle.catastro }),
                archivo: `informe-vereda-${sanitizar(detalle.nombre_ver)}.pdf`,
            };
        }
        return {
            titulo: 'Municipio de San Martín de los Llanos',
            subtitulo: 'Informe general municipal',
            ventajas: [],
            archivo: 'informe-municipio.pdf',
        };
    };

    const descargarPDF = async () => {
        const fecha = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
        const actLabel = ACTIVIDADES.find((a) => a.id === actividad)?.label || actividad;
        const ctx = contextoPDF();
        setExportando(true);
        try {
            // jsPDF + html2canvas se cargan solo al exportar (chunk aparte).
            const { exportarInformePDF } = await import('@/lib/pdf');
            await exportarInformePDF({
                titulo: ctx.titulo,
                subtitulo: ctx.subtitulo,
                metaLinea: `${actLabel} · ${fecha}`,
                ventajas: ctx.ventajas,
                informeTexto: informe,
                archivo: ctx.archivo,
            });
        } catch (e) {
            setError('No se pudo generar el PDF.');
        } finally {
            setExportando(false);
        }
    };

    return (
        <div className="mt-6 border-t pt-4">
            <h2 className="mb-1 text-sm font-semibold text-gray-700">Buscar predio</h2>
            <p className="mb-2 text-xs text-gray-500">Escribe el código catastral (37 dígitos) o parte de él.</p>

            <div className="mb-3 flex gap-2">
                <input
                    value={predioId}
                    onChange={(e) => setPredioId(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && buscarPredio()}
                    placeholder="Código catastral, ej. 5068900020000000602130000000001001001"
                    className="w-full rounded border-gray-300 text-sm"
                />
                <button type="button" onClick={buscarPredio}
                        className="rounded bg-gray-800 px-3 py-1 text-sm text-white">Buscar</button>
            </div>

            {predio?.predio && (
                <div className="mb-3 rounded bg-gray-50 p-2 text-xs">
                    <div className="font-semibold">{predio.predio.codigo_catastral}</div>
                    <div>{predio.predio.direccion} · {predio.predio.zona_predial}</div>
                    <div>Vereda: {predio.predio.vereda_normalizada || '—'}</div>
                    <div>Uso actual: {predio.predio.tipo_suelo} · {predio.predio.area_terreno} m²</div>
                    {predio.predio.latitud != null
                        ? <div className="mt-1 text-green-700">📍 Georreferenciado en el mapa ({Number(predio.predio.latitud).toFixed(4)}, {Number(predio.predio.longitud).toFixed(4)}).</div>
                        : <div className="mt-1 text-amber-600">Sin coordenadas: solo se analiza a nivel municipal.</div>}
                    <button type="button" disabled={cargando}
                            onClick={() => pedirInforme('predio', String(predio.predio.id))}
                            className="mt-2 rounded bg-green-700 px-3 py-1 text-white disabled:opacity-50">
                        Generar informe del predio
                    </button>
                </div>
            )}

            {detalle && (
                <div className="mb-3 rounded bg-green-50 p-2 text-xs">
                    <div className="font-semibold">{detalle.nombre_ver}</div>
                    <div>Aptitud dominante: {detalle.aptitud?.dominante || 'sin datos'}</div>
                    <div>Predios: {detalle.catastro?.conteo} · {Math.round(detalle.catastro?.area_total || 0).toLocaleString('es-CO')} m²</div>
                    <button type="button" disabled={cargando}
                            onClick={() => pedirInforme('vereda', vereda.codigo_ver)}
                            className="mt-2 rounded bg-green-700 px-3 py-1 text-white disabled:opacity-50">
                        Generar informe de la vereda
                    </button>
                </div>
            )}

            <button type="button" disabled={cargando}
                    onClick={() => pedirInforme('municipio', null)}
                    className="mb-3 w-full rounded border border-green-700 px-3 py-1 text-sm text-green-700 disabled:opacity-50">
                Informe general del municipio
            </button>

            {cargando && <p className="text-sm text-gray-500">Generando informe con IA local…</p>}
            {error && <p className="text-sm text-red-600">{error}</p>}

            {informe && (
                <div className="mt-2">
                    <Markdown text={informe} className="rounded bg-gray-50 p-3 text-sm text-gray-800" />
                    <button type="button" onClick={descargarPDF} disabled={exportando}
                            className="mt-2 w-full rounded bg-red-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                        {exportando ? 'Generando PDF…' : '⬇ Descargar informe en PDF'}
                    </button>
                </div>
            )}

            <p className="mt-6 border-t pt-3 text-[11px] italic leading-snug text-gray-400">{AVISO_IA}</p>
        </div>
    );
}
