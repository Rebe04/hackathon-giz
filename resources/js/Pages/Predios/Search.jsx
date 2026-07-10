import { Head, Link, router } from "@inertiajs/react";
import { useState } from "react";

const formatCurrency = (n) =>
    new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0,
    }).format(n ?? 0);

const formatArea = (n) => `${new Intl.NumberFormat("es-CO").format(n ?? 0)} m²`;

const tipoSueloColor = (tipo) => {
    const colors = {
        Agropecuario: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
        Residencial: "bg-sky-100 text-sky-800 ring-sky-600/20",
        Comercial: "bg-amber-100 text-amber-800 ring-amber-600/20",
        Servicios: "bg-teal-100 text-teal-800 ring-teal-600/20",
        "Uso Público": "bg-violet-100 text-violet-800 ring-violet-600/20",
        Recreacional: "bg-lime-100 text-lime-800 ring-lime-600/20",
        Transporte: "bg-orange-100 text-orange-800 ring-orange-600/20",
        Institucional: "bg-indigo-100 text-indigo-800 ring-indigo-600/20",
        Educativo: "bg-cyan-100 text-cyan-800 ring-cyan-600/20",
        Salubridad: "bg-rose-100 text-rose-800 ring-rose-600/20",
        Industrial: "bg-stone-200 text-stone-800 ring-stone-600/20",
    };

    return colors[tipo] ?? "bg-slate-100 text-slate-700 ring-slate-600/20";
};

const decodeLabel = (label) =>
    label.replace(/&laquo;/g, "«").replace(/&raquo;/g, "»");

export default function Search({ veredas, filters, predios }) {
    const [q, setQ] = useState(filters.q ?? "");
    const [vereda, setVereda] = useState(filters.vereda_sector ?? "");

    const submit = (overrides = {}) => {
        router.get(
            route("predios.index"),
            {
                vereda_sector: vereda || undefined,
                q: q || undefined,
                ...overrides,
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        submit();
    };

    const handleVeredaChange = (e) => {
        const value = e.target.value;
        setVereda(value);
        submit({ vereda_sector: value || undefined });
    };

    return (
        <>
            <Head title="Buscar predio — Catastro-Chat" />

            <div className="min-h-screen bg-stone-50">
                {/* Hero */}
                <div className="px-4 text-white bg-gradient-to-b from-emerald-700 to-teal-700 py-14 sm:py-20">
                    <div className="max-w-4xl mx-auto text-center">
                        <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
                            Catastro-Chat
                        </h1>
                        <p className="max-w-2xl mx-auto mt-4 text-base text-emerald-50 sm:text-lg">
                            Encuentra tu predio en San Martín, Meta y entiende
                            su información catastral en un lenguaje sencillo y
                            claro — sin tecnicismos.
                        </p>
                    </div>

                    {/* Search card */}
                    <div className="max-w-3xl mx-auto mt-8">
                        <form
                            onSubmit={handleSubmit}
                            className="p-4 bg-white shadow-md rounded-2xl ring-1 ring-stone-900/5 sm:p-6"
                        >
                            <div className="flex flex-col gap-3 sm:flex-row">
                                <input
                                    type="text"
                                    value={q}
                                    onChange={(e) => setQ(e.target.value)}
                                    placeholder="Dirección o código catastral…"
                                    className="w-full shadow-sm rounded-xl border-stone-300 text-stone-900 focus:border-emerald-500 focus:ring-emerald-500 sm:flex-1"
                                />

                                <select
                                    value={vereda}
                                    onChange={handleVeredaChange}
                                    className="w-full shadow-sm rounded-xl border-stone-300 text-stone-900 focus:border-emerald-500 focus:ring-emerald-500 sm:w-64"
                                >
                                    <option value="">Todas las veredas</option>
                                    <option value="urbano">
                                        Zona Urbana (Casco urbano)
                                    </option>
                                    {veredas.map((v) => (
                                        <option key={v} value={v}>
                                            {v}
                                        </option>
                                    ))}
                                </select>

                                <button
                                    type="submit"
                                    className="w-full px-6 py-2 font-semibold text-white transition shadow-sm rounded-xl bg-emerald-600 hover:bg-emerald-500 sm:w-auto"
                                >
                                    Buscar
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

                {/* Results */}
                <div className="max-w-6xl px-4 py-10 mx-auto sm:py-14">
                    {predios !== null && (
                        <>
                            {predios.data.length === 0 ? (
                                <div className="p-10 text-center bg-white border border-dashed shadow-sm rounded-2xl border-stone-300">
                                    <p className="text-lg font-semibold text-stone-700">
                                        No encontramos predios con esos
                                        criterios.
                                    </p>
                                    <p className="mt-2 text-sm text-stone-500">
                                        Intenta ampliar la búsqueda: usa menos
                                        palabras, revisa la ortografía o
                                        selecciona &quot;Todas las
                                        veredas&quot;.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <p className="mb-4 text-sm text-stone-500">
                                        Mostrando {predios.from}–{predios.to} de{" "}
                                        {predios.total} predios
                                    </p>

                                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                        {predios.data.map((p) => (
                                            <Link
                                                key={p.id}
                                                href={route(
                                                    "predios.show",
                                                    p.id,
                                                )}
                                                className="p-5 transition bg-white border shadow-sm group rounded-2xl border-stone-200 hover:shadow-md hover:ring-1 hover:ring-emerald-500/30"
                                            >
                                                <p className="font-mono text-xs text-stone-400">
                                                    {p.codigo_catastral}
                                                </p>
                                                <p className="mt-1 font-bold line-clamp-2 text-stone-900">
                                                    {p.direccion}
                                                </p>
                                                <p className="mt-1 text-sm text-stone-500">
                                                    📍{" "}
                                                    {p.vereda_sector ??
                                                        "Zona Urbana"}
                                                </p>

                                                <span
                                                    className={`mt-3 inline-block rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${tipoSueloColor(
                                                        p.tipo_suelo,
                                                    )}`}
                                                >
                                                    {p.tipo_suelo}
                                                </span>

                                                <div className="flex flex-wrap gap-2 mt-4 text-xs">
                                                    <span className="rounded-lg bg-stone-100 px-2.5 py-1 text-stone-700">
                                                        📐{" "}
                                                        {formatArea(
                                                            p.area_terreno,
                                                        )}
                                                    </span>
                                                    <span className="rounded-lg bg-stone-100 px-2.5 py-1 text-stone-700">
                                                        💰{" "}
                                                        {formatCurrency(
                                                            p.avaluo_catastral,
                                                        )}
                                                    </span>
                                                </div>

                                                <p className="mt-4 text-sm font-semibold transition text-emerald-700 group-hover:text-emerald-600">
                                                    Ver análisis con IA →
                                                </p>
                                            </Link>
                                        ))}
                                    </div>

                                    {predios.links.length > 3 && (
                                        <div className="flex flex-wrap justify-center gap-1 mt-8">
                                            {predios.links.map((link, i) =>
                                                link.url === null ? (
                                                    <span
                                                        key={i}
                                                        className="rounded-lg px-3 py-1.5 text-sm text-stone-400"
                                                        dangerouslySetInnerHTML={{
                                                            __html: decodeLabel(
                                                                link.label,
                                                            ),
                                                        }}
                                                    />
                                                ) : (
                                                    <Link
                                                        key={i}
                                                        href={link.url}
                                                        preserveScroll
                                                        className={`rounded-lg px-3 py-1.5 text-sm transition ${
                                                            link.active
                                                                ? "bg-emerald-600 text-white"
                                                                : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                                                        }`}
                                                        dangerouslySetInnerHTML={{
                                                            __html: decodeLabel(
                                                                link.label,
                                                            ),
                                                        }}
                                                    />
                                                ),
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}
                </div>
            </div>
        </>
    );
}
