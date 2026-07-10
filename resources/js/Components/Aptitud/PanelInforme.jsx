import { useEffect, useState } from 'react';
import { fetchVereda, fetchPredio, generarInforme } from '@/lib/aptitud';

export default function PanelInforme({ actividad, vereda, onPredioEncontrado }) {
    const [detalle, setDetalle] = useState(null);
    const [predioId, setPredioId] = useState('');
    const [predio, setPredio] = useState(null);
    const [informe, setInforme] = useState('');
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setInforme(''); setError('');
        if (vereda?.codigo_ver) {
            fetchVereda(vereda.codigo_ver, actividad).then(setDetalle).catch(() => setDetalle(null));
        } else {
            setDetalle(null);
        }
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
        generarInforme({ actividad, nivel, id })
            .then((d) => setInforme(d.respuesta))
            .catch((e) => setError(e?.response?.data?.error || 'No se pudo generar el informe.'))
            .finally(() => setCargando(false));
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
                    {predio.predio.codigo_ver
                        ? <div className="mt-1 text-green-700">📍 Ubicado en el mapa (nivel vereda).</div>
                        : <div className="mt-1 text-amber-600">Sin vereda oficial DANE asignada: solo se analiza a nivel municipal.</div>}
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
            {informe && <div className="whitespace-pre-wrap rounded bg-gray-50 p-3 text-sm text-gray-800">{informe}</div>}
        </div>
    );
}
