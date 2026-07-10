# Chat de IA con roles en el Detalle del Predio — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir la sección estática de análisis de IA del detalle del predio en un chat con selector de roles que consulta un modelo local de Ollama.

**Architecture:** Endpoint Laravel `POST /predios/{predio}/consultar-ia` que arma un system prompt por rol con `match()`, concatena datos del predio + historial + mensaje actual, y llama a Ollama `/api/generate` (stream:false) vía la fachada `Http` con timeout de 45 s y manejo de errores 503. El frontend (`Show.jsx`) es un chat en React que dispara un análisis inicial en `useEffect([rol])` y envía mensajes con `axios`.

**Tech Stack:** Laravel 13 · Inertia 2 · React 18 · Tailwind 3 · Pest 4 · Ollama (phi3/llama3) · axios.

## Global Constraints

- **El proyecto NO es un repositorio git todavía.** Los pasos "commit" son **opcionales**; el cierre real de cada tarea es la verificación (tests o build). Si el ejecutor corre `git init` primero, puede commitear con los mensajes indicados.
- PHP `^8.3`, Laravel `^13.8`, Pest `^4.7`. Los tests de `Feature` ya aplican `RefreshDatabase` (ver `tests/Pest.php`) sobre SQLite `:memory:` (ver `phpunit.xml`).
- **No existe `PredioFactory`** (solo `UserFactory`). Crear predios en tests con `Predio::create([...])`.
- Endpoint **público** dentro del grupo `web` (CSRF vía cookie `XSRF-TOKEN`; los tests omiten CSRF automáticamente).
- Contrato del request: `{ rol, chat: [{role, content}], mensaje_actual }`. Respuesta: `{ respuesta }` (200) · `{ error }` (503) · 422 validación.
- Roles válidos exactos: `ciudadano`, `planeacion`, `tesoreria`.
- Modelo por defecto `phi3` (configurable con `OLLAMA_MODEL`). URL/modelo/timeout salen de `config('services.ollama.*')`.
- Paleta Tailwind existente: `emerald` / `teal` / `stone`. Los inputs usan `@tailwindcss/forms` (ya instalado).
- Import del cliente axios desde `Show.jsx`: **ruta relativa** `../../lib/axios` (no hay alias `@` configurado).
- **No agregar dependencias** salvo `axios`.

---

### Task 1: Endpoint backend `consultarIA` (config + ruta + controlador + tests)

**Files:**
- Create: `tests/Feature/ConsultarIaTest.php`
- Modify: `config/services.php` (agregar bloque `ollama` antes del `];` de cierre)
- Modify: `.env` y `.env.example` (agregar variables `OLLAMA_*`)
- Modify: `routes/web.php:19` (agregar ruta POST tras `predios.show`)
- Modify: `app/Http/Controllers/PredioController.php` (nuevo método `consultarIA` + 2 helpers privados + imports)

**Interfaces:**
- Produces: ruta con nombre `predios.consultar-ia` (verbo POST, param `{predio}`); método `PredioController::consultarIA(Request $request, Predio $predio): JsonResponse` que responde `{ respuesta: string }` (200) o `{ error: string }` (503).
- Consumes: `App\Models\Predio` (campos `codigo_catastral`, `direccion`, `vereda_sector`, `tipo_suelo`, `area_terreno`, `avaluo_catastral`, `cadena_datos_crudos`).

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/Feature/ConsultarIaTest.php`:

```php
<?php

use App\Models\Predio;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

function crearPredio(): Predio
{
    return Predio::create([
        'codigo_catastral' => '50-680-00-00-0001-0001',
        'direccion' => 'Calle 5 # 4-32',
        'vereda_sector' => 'Alto de Cumaral',
        'tipo_suelo' => 'Residencial',
        'cadena_datos_crudos' => 'RAW;50680;0001;0001',
        'area_terreno' => 320.50,
        'avaluo_catastral' => 85000000,
    ]);
}

it('rechaza un rol inválido con 422', function () {
    $predio = crearPredio();

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'alcalde',
        'chat' => [],
        'mensaje_actual' => 'Hola',
    ])->assertStatus(422)->assertJsonValidationErrorFor('rol');
});

it('devuelve la respuesta de Ollama en el camino feliz', function () {
    $predio = crearPredio();

    Http::fake([
        '*/api/generate' => Http::response(['response' => 'Este predio es residencial...'], 200),
    ]);

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'ciudadano',
        'chat' => [],
        'mensaje_actual' => '¿Qué significa este predio?',
    ])->assertOk()->assertJson(['respuesta' => 'Este predio es residencial...']);

    Http::assertSent(function ($request) use ($predio) {
        return str_contains($request->url(), '/api/generate')
            && $request['model'] === config('services.ollama.model')
            && $request['stream'] === false
            && str_contains($request['prompt'], $predio->direccion);
    });
});

it('genera un análisis inicial cuando mensaje_actual viene vacío', function () {
    $predio = crearPredio();

    Http::fake([
        '*/api/generate' => Http::response(['response' => 'Análisis inicial...'], 200),
    ]);

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'ciudadano',
        'chat' => [],
        'mensaje_actual' => '',
    ])->assertOk();

    Http::assertSent(fn ($request) => str_contains($request['prompt'], 'análisis inicial'));
});

it('devuelve 503 cuando Ollama no está disponible', function () {
    $predio = crearPredio();

    Http::fake(function () {
        throw new ConnectionException('Connection refused');
    });

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'tesoreria',
        'chat' => [],
        'mensaje_actual' => '¿Cuánto pago de predial?',
    ])->assertStatus(503)->assertJsonStructure(['error']);
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `php artisan test --filter=ConsultarIaTest`
Expected: FAIL — la ruta `predios.consultar-ia` no existe (`RouteNotFoundException` / 404).

- [ ] **Step 3: Agregar el bloque `ollama` a `config/services.php`**

Insertar antes de la línea `];` de cierre del array (después del bloque `slack`):

```php
    'ollama' => [
        'url' => env('OLLAMA_URL', 'http://localhost:11434'),
        'model' => env('OLLAMA_MODEL', 'phi3'),
        'timeout' => (int) env('OLLAMA_TIMEOUT', 45),
    ],
```

- [ ] **Step 4: Agregar variables a `.env` y `.env.example`**

Agregar al final de **ambos** archivos:

```
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=phi3
OLLAMA_TIMEOUT=45
```

- [ ] **Step 5: Registrar la ruta en `routes/web.php`**

Inmediatamente después de la línea 19 (`Route::get('/predios/{predio}', ...)->name('predios.show');`) agregar:

```php
Route::post('/predios/{predio}/consultar-ia', [PredioController::class, 'consultarIA'])
    ->name('predios.consultar-ia');
```

- [ ] **Step 6: Implementar `consultarIA` + helpers en `PredioController`**

En `app/Http/Controllers/PredioController.php`, agregar los imports que faltan (bajo los `use` existentes):

```php
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;
```

Y agregar estos métodos dentro de la clase (después de `show()`):

```php
    /**
     * Consulta al asistente de IA local (Ollama) con el rol seleccionado.
     */
    public function consultarIA(Request $request, Predio $predio): JsonResponse
    {
        $validated = $request->validate([
            'rol' => ['required', Rule::in(['ciudadano', 'planeacion', 'tesoreria'])],
            'chat' => ['array'],
            'chat.*.role' => ['required_with:chat', Rule::in(['user', 'assistant'])],
            'chat.*.content' => ['required_with:chat', 'string'],
            'mensaje_actual' => ['nullable', 'string'],
        ]);

        $systemPrompt = $this->systemPromptParaRol($validated['rol']);
        $prompt = $this->construirPrompt(
            $predio,
            $validated['chat'] ?? [],
            trim((string) ($validated['mensaje_actual'] ?? '')),
        );

        try {
            $response = Http::timeout((int) config('services.ollama.timeout'))
                ->post(rtrim((string) config('services.ollama.url'), '/').'/api/generate', [
                    'model' => config('services.ollama.model'),
                    'system' => $systemPrompt,
                    'prompt' => $prompt,
                    'stream' => false,
                ]);

            if ($response->failed()) {
                return $this->errorMotorNoDisponible();
            }

            return response()->json([
                'respuesta' => (string) $response->json('response'),
            ]);
        } catch (\Throwable $e) {
            report($e);

            return $this->errorMotorNoDisponible();
        }
    }

    /**
     * Construye el system prompt según el rol seleccionado.
     */
    private function systemPromptParaRol(string $rol): string
    {
        $base = 'Eres el asistente de Catastro-Chat para el municipio de San Martín (Meta, Colombia). '
            .'Responde siempre en español claro. Sé honesto: si la información no alcanza para responder, dilo. '
            .'Las cifras (como el avalúo) son demostrativas y anonimizadas; no constituyen un valor catastral oficial. '
            .'No inventes datos que no estén en el contexto del predio.';

        return $base.' '.match ($rol) {
            'planeacion' => 'Actúa como un experto en planeación territorial y urbanismo. '
                .'Enfócate en el uso del suelo, el ordenamiento territorial (POT), la clasificación del suelo '
                .'y las implicaciones del área y el tipo de suelo. Usa un tono técnico pero comprensible.',
            'tesoreria' => 'Actúa como un experto en tesorería, recaudo e impuesto predial. '
                .'Enfócate en el avalúo catastral, la base gravable, el impuesto predial y el recaudo municipal. '
                .'Usa un tono técnico y preciso.',
            default => 'Actúa como un asistente empático y cercano para un ciudadano común. '
                .'Explica la información del predio en un lenguaje muy sencillo, sin tecnicismos, '
                .'como si le hablaras a un vecino que no conoce de temas catastrales.',
        };
    }

    /**
     * Arma el prompt con los datos del predio, el historial y el mensaje actual.
     *
     * @param  array<int, array{role: string, content: string}>  $chat
     */
    private function construirPrompt(Predio $predio, array $chat, string $mensajeActual): string
    {
        $contexto = "Datos del predio:\n"
            ."- Código catastral: {$predio->codigo_catastral}\n"
            ."- Dirección: {$predio->direccion}\n"
            .'- Vereda o sector: '.($predio->vereda_sector ?? 'Zona urbana')."\n"
            ."- Tipo de suelo: {$predio->tipo_suelo}\n"
            ."- Área del terreno: {$predio->area_terreno} m²\n"
            .'- Avalúo catastral: $'.number_format((float) $predio->avaluo_catastral, 0, ',', '.')." COP\n"
            ."- Datos crudos: {$predio->cadena_datos_crudos}\n";

        $historial = '';
        foreach ($chat as $mensaje) {
            $etiqueta = ($mensaje['role'] ?? 'user') === 'assistant' ? 'Asistente' : 'Usuario';
            $historial .= "{$etiqueta}: {$mensaje['content']}\n";
        }

        $mensaje = $mensajeActual !== ''
            ? $mensajeActual
            : 'Genera un análisis inicial de este predio para este rol.';

        return $contexto
            .($historial !== '' ? "\nConversación previa:\n{$historial}" : '')
            ."\nUsuario: {$mensaje}\nAsistente:";
    }

    /**
     * Respuesta estándar cuando el motor de IA local no responde.
     */
    private function errorMotorNoDisponible(): JsonResponse
    {
        return response()->json([
            'error' => 'El motor de IA local (Ollama) no está disponible. Verifica que esté corriendo e inténtalo de nuevo.',
        ], 503);
    }
```

- [ ] **Step 7: Correr los tests y verificar que pasan**

Run: `php artisan test --filter=ConsultarIaTest`
Expected: PASS — 4 tests verdes.

- [ ] **Step 8: (Opcional) Commit**

Solo si el repo está inicializado (`git init`):

```bash
git add config/services.php routes/web.php app/Http/Controllers/PredioController.php tests/Feature/ConsultarIaTest.php .env.example
git commit -m "feat(predios): endpoint consultarIA con Ollama y roles"
```

---

### Task 2: Cliente axios en el frontend

**Files:**
- Modify: `package.json` (dependencia `axios`)
- Create: `resources/js/lib/axios.js`

**Interfaces:**
- Produces: export default `http` (instancia axios con `withCredentials`, `withXSRFToken` y header `X-Requested-With`), importable desde `resources/js/Pages/Predios/Show.jsx` como `../../lib/axios`.

- [ ] **Step 1: Instalar axios**

Run: `npm install axios`
Expected: `axios` aparece en `dependencies` de `package.json` y se actualiza `package-lock.json`.

- [ ] **Step 2: Crear el cliente HTTP**

Crear `resources/js/lib/axios.js`:

```js
import axios from 'axios';

const http = axios.create({
    withCredentials: true,
    withXSRFToken: true,
    headers: {
        'X-Requested-With': 'XMLHttpRequest',
    },
});

export default http;
```

- [ ] **Step 3: Verificar que el build resuelve el import**

Run: `npm run build`
Expected: build exitoso sin errores de resolución de `axios` (Task 3 lo consumirá; este build solo confirma que el paquete y el archivo existen).

- [ ] **Step 4: (Opcional) Commit**

```bash
git add package.json package-lock.json resources/js/lib/axios.js
git commit -m "chore(frontend): agregar cliente axios"
```

---

### Task 3: `Show.jsx` como interfaz de chat con roles

**Files:**
- Modify: `resources/js/Pages/Predios/Show.jsx` (reescritura completa; reemplaza el bloque punteado de las líneas 83–90 por la tarjeta de chat, y agrega imports/estado/handlers)

**Interfaces:**
- Consumes: `http` desde `../../lib/axios` (Task 2); ruta `predios.consultar-ia` (Task 1) vía el global `route()` de Ziggy; prop `predio` (con `id`, `codigo_catastral`, `direccion`, `vereda_sector`, `tipo_suelo`, `area_terreno`, `avaluo_catastral`).

- [ ] **Step 1: Reescribir `Show.jsx` completo**

Reemplazar TODO el contenido de `resources/js/Pages/Predios/Show.jsx` por:

```jsx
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
```

- [ ] **Step 2: Verificar el build**

Run: `npm run build`
Expected: build exitoso, sin errores de sintaxis ni de import.

- [ ] **Step 3: Verificación manual en el navegador**

1. Asegurar Ollama corriendo con `phi3` descargado (`ollama pull phi3`).
2. Run: `composer dev` (levanta server + vite + queue + logs).
3. Abrir un predio desde la búsqueda → tras "Pensando…" aparece el análisis inicial de **Ciudadano**.
4. Cambiar a **Planeación Territorial** y **Tesorería y Finanzas** → el chat se reinicia y genera un análisis con el tono de cada rol.
5. Escribir una pregunta de seguimiento y enviar → responde con memoria del contexto.
6. Detener Ollama y enviar un mensaje → aparece la burbuja roja con **Reintentar**; reiniciar Ollama y pulsar Reintentar → responde.

Expected: los 6 pasos se comportan como se describe.

- [ ] **Step 4: (Opcional) Commit**

```bash
git add resources/js/Pages/Predios/Show.jsx
git commit -m "feat(predios): chat de IA con selector de roles en Show"
```

---

## Notas de ejecución

- **Orden:** Task 1 → Task 2 → Task 3. Task 3 depende del cliente axios (Task 2) y del endpoint (Task 1).
- **Ollama:** para la verificación manual el modelo debe estar descargado (`ollama pull phi3`). Los tests de Pest **no** requieren Ollama (usan `Http::fake`).
- **Sin git:** si el proyecto no está inicializado, omitir los pasos "commit"; el cierre de cada tarea es que sus tests/build pasen.
