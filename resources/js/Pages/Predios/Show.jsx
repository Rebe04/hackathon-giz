import { Head, Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import http from '../../lib/axios';

const formatCurrency = (n) =>
    new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
    }).format(n ?? 0);

const formatArea = (n) => `${new Intl.NumberFormat('es-CO').format(n ?? 0)} m²`;

const tipoSueloColor = (tipo) => {
    const colors = {
        Agropecuario: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
        Residencial: 'bg-sky-100 text-sky-800 ring-sky-600/20',
        Comercial: 'bg-amber-100 text-amber-800 ring-amber-600/20',
        Servicios: 'bg-teal-100 text-teal-800 ring-teal-600/20',
        'Uso Público': 'bg-violet-100 text-violet-800 ring-violet-600/20',
        Recreacional: 'bg-lime-100 text-lime-800 ring-lime-600/20',
        Transporte: 'bg-orange-100 text-orange-800 ring-orange-600/20',
        Institucional: 'bg-indigo-100 text-indigo-800 ring-indigo-600/20',
        Educativo: 'bg-cyan-100 text-cyan-800 ring-cyan-600/20',
        Salubridad: 'bg-rose-100 text-rose-800 ring-rose-600/20',
        Industrial: 'bg-stone-200 text-stone-800 ring-stone-600/20',
    };

    return colors[tipo] ?? 'bg-slate-100 text-slate-700 ring-slate-600/20';
};

const ROLES = [
    { id: 'ciudadano', label: 'Ciudadano' },
    { id: 'planeacion', label: 'Planeación Territorial' },
    { id: 'tesoreria', label: 'Tesorería y Finanzas' },
];

const mensajeDeError = (err) =>
    err?.response?.data?.error ??
    'No pudimos conectar con el asistente de IA. Inténtalo de nuevo.';

export default function Show({ predio }) {
    const [rol, setRol] = useState('ciudadano');
    const [mensajes, setMensajes] = useState([]);
    const [input, setInput] = useState('');
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState(null);
    const finRef = useRef(null);
    const reintentarRef = useRef(null);

    // Auto-scroll al último mensaje.
    useEffect(() => {
        finRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [mensajes, cargando]);

    // Análisis inicial al montar y en cada cambio de rol.
    useEffect(() => {
        let ignore = false;

        const pedirAnalisisInicial = () => {
            setError(null);
            setCargando(true);
            http.post(route('predios.consultar-ia', predio.id), {
                rol,
                chat: [],
                mensaje_actual: '',
            })
                .then((res) => {
                    if (!ignore) {
                        setMensajes([
                            { role: 'assistant', content: res.data.respuesta },
                        ]);
                    }
                })
                .catch((err) => {
                    if (ignore) return;
                    setError(mensajeDeError(err));
                    reintentarRef.current = pedirAnalisisInicial;
                })
                .finally(() => {
                    if (!ignore) setCargando(false);
                });
        };

        setMensajes([]);
        pedirAnalisisInicial();

        return () => {
            ignore = true;
        };
    }, [rol, predio.id]);

    const enviar = (e) => {
        e?.preventDefault();
        const texto = input.trim();
        if (texto === '' || cargando) return;

        const historial = mensajes;
        setMensajes((prev) => [...prev, { role: 'user', content: texto }]);
        setInput('');

        const enviarMensaje = () => {
            setError(null);
            setCargando(true);
            http.post(route('predios.consultar-ia', predio.id), {
                rol,
                chat: historial,
                mensaje_actual: texto,
            })
                .then((res) => {
                    setMensajes((prev) => [
                        ...prev,
                        { role: 'assistant', content: res.data.respuesta },
                    ]);
                })
                .catch((err) => {
                    setError(mensajeDeError(err));
                    reintentarRef.current = enviarMensaje;
                })
                .finally(() => setCargando(false));
        };

        enviarMensaje();
    };

    const reintentar = () => {
        setError(null);
        reintentarRef.current?.();
    };

    return (
        <>
            <Head title={`${predio.direccion} — Catastro-Chat`} />

            <div className="min-h-screen px-4 py-10 bg-stone-50 sm:py-14">
                <div className="max-w-2xl mx-auto">
                    <Link
                        href={route('predios.index')}
                        className="text-sm font-medium text-emerald-700 hover:text-emerald-600"
                    >
                        ← Volver a la búsqueda
                    </Link>

                    <div className="p-6 mt-4 bg-white border shadow-sm rounded-2xl border-stone-200 sm:p-8">
                        <p className="font-mono text-xs text-stone-400">
                            {predio.codigo_catastral}
                        </p>
                        <h1 className="mt-1 text-2xl font-bold text-stone-900">
                            {predio.direccion}
                        </h1>
                        <p className="mt-1 text-sm text-stone-500">
                            📍 {predio.vereda_sector ?? 'Zona Urbana'}
                        </p>

                        <span
                            className={`mt-4 inline-block rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${tipoSueloColor(
                                predio.tipo_suelo,
                            )}`}
                        >
                            {predio.tipo_suelo}
                        </span>

                        <div className="grid grid-cols-2 gap-4 mt-6">
                            <div className="p-4 bg-stone-100 rounded-xl">
                                <p className="text-xs text-stone-500">
                                    Área del terreno
                                </p>
                                <p className="mt-1 text-lg font-semibold text-stone-900">
                                    {formatArea(predio.area_terreno)}
                                </p>
                            </div>
                            <div className="p-4 bg-stone-100 rounded-xl">
                                <p className="text-xs text-stone-500">
                                    Avalúo catastral
                                </p>
                                <p className="mt-1 text-lg font-semibold text-stone-900">
                                    {formatCurrency(predio.avaluo_catastral)}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Chat de IA */}
                    <div className="mt-6 overflow-hidden bg-white border shadow-sm rounded-2xl border-stone-200">
                        {/* Pestañas de rol */}
                        <div className="flex gap-1 border-b bg-stone-50 border-stone-200 p-1.5">
                            {ROLES.map((r) => (
                                <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => setRol(r.id)}
                                    disabled={cargando && rol !== r.id}
                                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                                        rol === r.id
                                            ? 'bg-emerald-600 text-white shadow-sm'
                                            : 'text-stone-600 hover:bg-stone-200/70 disabled:opacity-40'
                                    }`}
                                >
                                    {r.label}
                                </button>
                            ))}
                        </div>

                        {/* Mensajes */}
                        <div className="flex flex-col gap-3 px-4 py-5 overflow-y-auto h-96 sm:px-6">
                            {mensajes.map((m, i) => (
                                <div
                                    key={i}
                                    className={`flex ${
                                        m.role === 'user'
                                            ? 'justify-end'
                                            : 'justify-start'
                                    }`}
                                >
                                    <div
                                        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${
                                            m.role === 'user'
                                                ? 'bg-emerald-600 text-white'
                                                : 'bg-stone-100 text-stone-800'
                                        }`}
                                    >
                                        {m.role === 'assistant' && (
                                            <span className="mr-1">🧠</span>
                                        )}
                                        {m.content}
                                    </div>
                                </div>
                            ))}

                            {cargando && (
                                <div className="flex justify-start">
                                    <div className="flex items-center gap-2 px-4 py-3 bg-stone-100 rounded-2xl">
                                        <span className="text-sm text-stone-500">
                                            Pensando
                                        </span>
                                        <span className="flex gap-1">
                                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400 [animation-delay:-0.3s]" />
                                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400 [animation-delay:-0.15s]" />
                                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone-400" />
                                        </span>
                                    </div>
                                </div>
                            )}

                            {error && (
                                <div className="flex justify-start">
                                    <div className="max-w-[85%] rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-200">
                                        <p>⚠️ {error}</p>
                                        <button
                                            type="button"
                                            onClick={reintentar}
                                            className="mt-1.5 text-xs font-semibold text-red-800 underline hover:text-red-900"
                                        >
                                            Reintentar
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div ref={finRef} />
                        </div>

                        {/* Entrada */}
                        <form
                            onSubmit={enviar}
                            className="flex gap-2 p-3 border-t border-stone-200 bg-stone-50"
                        >
                            <input
                                type="text"
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                placeholder="Escribe tu pregunta sobre este predio…"
                                disabled={cargando}
                                className="flex-1 text-sm bg-white border shadow-sm rounded-xl border-stone-300 text-stone-900 focus:border-emerald-500 focus:ring-emerald-500 disabled:opacity-60"
                            />
                            <button
                                type="submit"
                                disabled={cargando || input.trim() === ''}
                                className="px-4 py-2 text-sm font-semibold text-white transition shadow-sm rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                Enviar
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </>
    );
}
