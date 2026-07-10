<?php

namespace App\Http\Controllers;

use App\Models\Predio;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

final class PredioController extends Controller
{
    private const string URBANO = 'urbano';

    /**
     * Display the public property search page.
     */
    public function index(Request $request): Response
    {
        $vereda = trim((string) $request->input('vereda_sector', '')) ?: null;
        $q = trim((string) $request->input('q', '')) ?: null;

        $predios = null;

        if ($vereda !== null || $q !== null) {
            $query = Predio::query();

            if ($vereda === self::URBANO) {
                $query->where('zona_predial', self::URBANO);
            } elseif ($vereda !== null) {
                $query->where('vereda_sector', $vereda);
            }

            if ($q !== null) {
                $query->where(function ($sub) use ($q): void {
                    $sub->where('direccion', 'ilike', "%{$q}%")
                        ->orWhere('codigo_catastral', 'ilike', "%{$q}%");
                });
            }

            $predios = $query->orderByRaw('vereda_sector NULLS FIRST')
                ->orderBy('direccion')
                ->paginate(12)
                ->withQueryString()
                ->through(fn (Predio $p): array => [
                    'id' => $p->id,
                    'codigo_catastral' => $p->codigo_catastral,
                    'direccion' => $p->direccion,
                    'vereda_sector' => $p->vereda_sector,
                    'zona_predial' => $p->zona_predial,
                    'tipo_suelo' => $p->tipo_suelo,
                    'area_terreno' => (float) $p->area_terreno,
                    'avaluo_catastral' => (float) $p->avaluo_catastral,
                ]);
        }

        $veredas = Predio::query()
            ->whereNotNull('vereda_sector')
            ->distinct()
            ->orderBy('vereda_sector')
            ->pluck('vereda_sector');

        return Inertia::render('Predios/Search', [
            'veredas' => $veredas,
            'filters' => ['vereda_sector' => $vereda, 'q' => $q],
            'predios' => $predios,
        ]);
    }

    /**
     * Display a single property's detail page.
     */
    public function show(Predio $predio): Response
    {
        return Inertia::render('Predios/Show', [
            'predio' => [
                'id' => $predio->id,
                'codigo_catastral' => $predio->codigo_catastral,
                'direccion' => $predio->direccion,
                'vereda_sector' => $predio->vereda_sector,
                'tipo_suelo' => $predio->tipo_suelo,
                'area_terreno' => (float) $predio->area_terreno,
                'avaluo_catastral' => (float) $predio->avaluo_catastral,
            ],
        ]);
    }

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
}
