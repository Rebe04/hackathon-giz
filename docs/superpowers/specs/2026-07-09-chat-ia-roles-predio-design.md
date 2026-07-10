# Chat de IA con roles en el Detalle del Predio — Diseño

**Fecha:** 2026-07-09
**Proyecto:** Catastro-Chat (MVP para la GIZ)
**Stack:** Laravel 13 · Inertia 2 · React 18 · Tailwind 3 · Ollama (local)

## 1. Objetivo

Transformar el recuadro gris estático de análisis de IA en `Predios/Show.jsx` en una
**interfaz de chat dinámica** con un **selector de roles** (Ciudadano / Planeación
Territorial / Tesorería y Finanzas). El chat consulta un modelo de Ollama corriendo
localmente en la GPU/CPU del usuario, con un system prompt distinto según el rol.

No se persiste nada en base de datos: la conversación vive en el estado de React.

## 2. Alcance (y lo que queda fuera — YAGNI)

Incluye:
- Endpoint backend `POST /predios/{predio}/consultar-ia`.
- Reescritura de la sección de análisis en `Show.jsx` como chat con pestañas de rol.
- Configuración de Ollama vía `config/services.php` + `.env`.
- Dependencia `axios` en el frontend.
- Tests de Pest para el endpoint.

Queda fuera:
- Persistencia en BD de conversaciones.
- Streaming token por token (usamos respuesta completa + loader "Pensando…").
- Renderizado de Markdown (texto plano con saltos de línea preservados).
- Autenticación en el endpoint (público, igual que la búsqueda y el detalle).

## 3. Arquitectura y flujo de datos

```
Show.jsx (React)
  │  useEffect([rol]) → dispara análisis inicial al montar y en cada cambio de rol
  │  onSubmit → envía mensaje del usuario
  ▼
axios.post('/predios/{id}/consultar-ia', { rol, chat, mensaje_actual })
  ▼
PredioController@consultarIA (Laravel)
  │  valida rol/chat/mensaje_actual
  │  carga el Predio (route-model binding)
  │  construye systemPrompt con match($rol) + reglas base
  │  construye prompt con datos del predio + historial + mensaje_actual
  ▼
Http::timeout(45)->post(OLLAMA_URL + '/api/generate', { model, system, prompt, stream:false })
  ▼
Ollama local (phi3 / llama3)  →  { response: "..." }
  ▼
JSON { respuesta } (200)  |  JSON { error } (503 si Ollama caído/timeout)  |  422 validación
  ▼
Show.jsx agrega la respuesta al arreglo de mensajes
```

**Nota importante:** `show()` NO llama a la IA. El análisis inicial es una llamada
`axios` del lado del cliente *después* de renderizar, para no demorar el render.

## 4. Backend

### 4.1 Rutas (`routes/web.php`)

Agregar justo después de la ruta `predios.show` (línea 19 actual):

```php
Route::post('/predios/{predio}/consultar-ia', [PredioController::class, 'consultarIA'])
    ->name('predios.consultar-ia');
```

Queda dentro del grupo `web` (CSRF + sesión). Pública, sin `auth`.

### 4.2 Configuración (`config/services.php`)

Agregar un bloque `ollama`:

```php
'ollama' => [
    'url'     => env('OLLAMA_URL', 'http://localhost:11434'),
    'model'   => env('OLLAMA_MODEL', 'phi3'),
    'timeout' => (int) env('OLLAMA_TIMEOUT', 45),
],
```

En `.env` y `.env.example`:

```
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=phi3
OLLAMA_TIMEOUT=45
```

`phi3` por defecto (más liviano y rápido para demo local); cambiar a `llama3`
es una sola línea en `.env`.

### 4.3 Contrato del request

Body JSON que envía el frontend:

| Campo           | Tipo                                   | Notas |
|-----------------|----------------------------------------|-------|
| `rol`           | `'ciudadano' \| 'planeacion' \| 'tesoreria'` | requerido |
| `chat`          | `Array<{ role: 'user'\|'assistant', content: string }>` | historial acumulado (puede venir vacío) |
| `mensaje_actual`| `string \| null`                       | mensaje nuevo del usuario; **vacío/null = generar análisis inicial** |

Validación inline en el controlador (`$request->validate`), no FormRequest, para
mantener toda la lógica en el controlador como se pidió:

```php
$validated = $request->validate([
    'rol'             => ['required', Rule::in(['ciudadano', 'planeacion', 'tesoreria'])],
    'chat'            => ['array'],
    'chat.*.role'     => ['required_with:chat', Rule::in(['user', 'assistant'])],
    'chat.*.content'  => ['required_with:chat', 'string'],
    'mensaje_actual'  => ['nullable', 'string'],
]);
```

### 4.4 `PredioController`

**`show(Predio $predio)`** — se mantiene como está hoy (route-model binding,
retorna `Inertia::render('Predios/Show', ['predio' => ...])`). No se toca salvo
que se confirme necesario. **No** llama a la IA.

**`consultarIA(Request $request, Predio $predio)`** — nuevo método:

1. Valida (§4.3).
2. **System prompt** con `match($validated['rol'])`:
   - `ciudadano` → asistente empático y cercano; explica en lenguaje muy sencillo,
     sin tecnicismos, como a un vecino.
   - `planeacion` → experto en planeación territorial y urbanismo (POT, usos del
     suelo, ordenamiento); tono técnico pero claro.
   - `tesoreria` → experto en tesorería, recaudo e impuesto predial / fiscalidad
     municipal; enfoque en avalúo, base gravable y recaudo.
   - `default` → ciudadano (aunque la validación ya lo garantiza).
   - Reglas base comunes: responder en español (Colombia), ser honesto, si falta
     información decirlo, y aclarar que las cifras (avalúo) son **demostrativas /
     anonimizadas** y no constituyen valor oficial.
3. **Prompt de contexto**: concatenar los datos del `$predio` (código catastral,
   dirección, vereda/sector, tipo de suelo, área, avalúo, `cadena_datos_crudos`).
4. **Historial**: recorrer `$validated['chat']` y anexarlo al prompt como turnos
   `Usuario:` / `Asistente:` para dar memoria a la conversación.
5. **Mensaje actual**: si `mensaje_actual` viene vacío/null, usar la instrucción
   por defecto `"Genera un análisis inicial de este predio para este rol."`;
   de lo contrario, el texto del usuario.
6. **Llamada a Ollama** con `try/catch`:
   ```php
   $response = Http::timeout(config('services.ollama.timeout'))
       ->post(config('services.ollama.url').'/api/generate', [
           'model'  => config('services.ollama.model'),
           'system' => $systemPrompt,
           'prompt' => $prompt,
           'stream' => false,
       ]);
   ```
7. **Respuesta**:
   - Éxito → `response()->json(['respuesta' => $response->json('response')])` (200).
   - Si `$response->failed()` o se lanza `ConnectionException` / timeout →
     `response()->json(['error' => 'El motor de IA local (Ollama) no está disponible. Verifica que esté corriendo e inténtalo de nuevo.'], 503)`.

Toda la lógica de construcción del prompt y la llamada vive en el controlador
(según lo pedido). URL/modelo/timeout salen de `config()` (buenas prácticas).

## 5. Frontend (`Show.jsx`)

### 5.1 Cliente HTTP

Nuevo `resources/js/lib/axios.js`:

```js
import axios from 'axios';

const http = axios.create({
    withCredentials: true,
    withXSRFToken: true,
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

export default http;
```

axios lee automáticamente la cookie `XSRF-TOKEN` (que Laravel emite en el grupo
`web`) y envía el header `X-XSRF-TOKEN`, satisfaciendo CSRF. Requiere
`npm install axios`.

### 5.2 Estado del componente

| Estado      | Tipo | Uso |
|-------------|------|-----|
| `rol`       | string | rol activo; default `'ciudadano'` |
| `mensajes`  | `Array<{role, content}>` | conversación en pantalla |
| `input`     | string | texto del campo |
| `cargando`  | boolean | muestra "Pensando…" y deshabilita el envío |
| `error`     | string \| null | mensaje de error para la burbuja roja |

### 5.3 Comportamiento

- **`useEffect` con dependencia `[rol]`**: al montar y en cada cambio de rol,
  limpia `mensajes` y dispara el **análisis inicial** (`consultar('')` con
  `mensaje_actual` vacío, `chat: []`). Guardado contra el doble-invoke de
  React 18 StrictMode (flag `ignore` en el cleanup o `AbortController`).
- **Cambio de pestaña**: `setRol(nuevo)` — el efecto se encarga del reinicio +
  análisis inicial.
- **Enviar mensaje**: `chat` es el **historial anterior** (los `mensajes` actuales,
  antes del turno nuevo) y el texto va aparte en `mensaje_actual` — así no se
  duplica ni depende del `setState` asíncrono. Se muestra el mensaje del usuario
  agregándolo a `mensajes`, se hace `POST { rol, chat: mensajesPrevios,
  mensaje_actual: input }`, y al responder se agrega `{role:'assistant',
  content: respuesta}`. Enter envía; el botón se deshabilita mientras `cargando`.
- **Función común `consultar(mensaje_actual)`**: hace el `http.post`, maneja
  `cargando`, éxito y error (setea `error` con el mensaje del 503 o uno genérico).

### 5.4 UI (Tailwind, paleta emerald/teal/stone existente)

Reemplaza el bloque punteado (líneas 83–90 actuales) por una tarjeta de chat:

- **Pestañas de rol**: control segmentado (3 botones tipo pill); activo en
  emerald, inactivos en stone. Etiquetas: "Ciudadano", "Planeación Territorial",
  "Tesorería y Finanzas".
- **Lista de mensajes**: scrolleable con auto-scroll al final. Burbujas de usuario
  a la derecha (emerald), del asistente a la izquierda (blanco/stone con 🧠).
  Texto con `whitespace-pre-wrap`.
- **"Pensando…"**: burbuja del asistente con tres puntos animados (`animate-bounce`
  escalonado) mientras `cargando`.
- **Burbuja de error** (roja) con botón **Reintentar** que repite la última acción.
- **Fila de entrada**: input/textarea + botón enviar (emerald), deshabilitados
  mientras `cargando`.

### 5.5 Dependencia

`npm install axios` (agregar a `package.json`).

## 6. Manejo de errores

- **Backend**: `try/catch` alrededor de la llamada Http; `ConnectionException`,
  timeout o `$response->failed()` → 503 con JSON `{ error }` amigable. Validación
  fallida → 422 (JSON estándar de Laravel).
- **Frontend**: `catch` del axios → setea `error` → burbuja roja con "Reintentar".
  El botón reintenta la última operación (análisis inicial o el último mensaje).

## 7. Pruebas

**Pest — `tests/Feature/ConsultarIaTest.php`** (usa `Http::fake`):

1. `rol` inválido → 422.
2. Camino feliz: `Http::fake` retorna `{ response: '...' }` → 200 con
   `{ respuesta: '...' }`; `Http::assertSent` verifica que el payload contiene el
   modelo configurado y datos del predio (p. ej. la dirección) en el `prompt`.
3. `mensaje_actual` vacío → el `prompt` enviado contiene la instrucción de
   análisis inicial (`Http::assertSent`).
4. Ollama caído: `Http::fake` lanza `ConnectionException` → 503 con `{ error }`.

**Frontend**: no hay harness de tests JS en el proyecto; no se agrega uno
(fuera de alcance). Verificación manual en navegador (§8).

## 8. Verificación manual

1. `composer dev` (levanta server + vite + queue + logs) y Ollama corriendo con
   `phi3` (o `llama3`) descargado.
2. Abrir un predio → aparece el análisis inicial de **Ciudadano** tras "Pensando…".
3. Cambiar a **Planeación** y **Tesorería** → el chat se reinicia y genera un
   análisis con el tono del rol.
4. Enviar una pregunta de seguimiento → la IA responde con memoria del contexto.
5. Apagar Ollama y enviar → aparece la burbuja roja con "Reintentar".

## 9. Archivos afectados

- `routes/web.php` — nueva ruta POST.
- `config/services.php` — bloque `ollama`.
- `.env`, `.env.example` — variables `OLLAMA_*`.
- `app/Http/Controllers/PredioController.php` — método `consultarIA` (+ imports:
  `Illuminate\Support\Facades\Http`, `Illuminate\Validation\Rule`).
- `resources/js/lib/axios.js` — nuevo cliente HTTP.
- `resources/js/Pages/Predios/Show.jsx` — reescritura de la sección de análisis.
- `package.json` — dependencia `axios`.
- `tests/Feature/ConsultarIaTest.php` — nuevo test.
