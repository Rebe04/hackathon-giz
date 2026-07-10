<?php

namespace App\Http\Controllers;

use App\Models\Predio;
use App\Support\AptitudData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;

final class InformeController extends Controller
{
    public function generar(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'actividad' => ['required', Rule::in(AptitudData::actividades())],
            'nivel' => ['required', Rule::in(['municipio', 'vereda', 'predio'])],
            'id' => ['nullable', 'string'],
        ]);

        $contexto = $this->construirContexto($validated['actividad'], $validated['nivel'], $validated['id'] ?? null);
        $system = $this->systemPrompt();

        try {
            $response = Http::timeout((int) config('services.ollama.timeout'))
                ->post(rtrim((string) config('services.ollama.url'), '/').'/api/generate', [
                    'model' => config('services.ollama.model'),
                    'system' => $system,
                    'prompt' => $contexto,
                    'stream' => false,
                ]);

            if ($response->failed()) {
                return $this->motorNoDisponible();
            }

            return response()->json(['respuesta' => (string) $response->json('response')]);
        } catch (\Throwable $e) {
            report($e);

            return $this->motorNoDisponible();
        }
    }

    private function systemPrompt(): string
    {
        return 'Eres un asistente de aptitud productiva agropecuaria para el municipio de San Martín '
            .'(Meta, Colombia). Cruzas datos catastrales reales con la zonificación de aptitud de la UPRA. '
            .'Responde SIEMPRE en español, estructurado en tres secciones: **Vocación de uso**, '
            .'**Posible conflicto de uso** y **Recomendaciones accionables**. '
            .'Sé honesto sobre las limitaciones: los avalúos son anonimizados y los predios no tienen '
            .'geolocalización individual; el análisis es municipal o por vereda. No inventes datos fuera del contexto.';
    }

    private function construirContexto(string $actividad, string $nivel, ?string $id): string
    {
        $resumen = AptitudData::resumen($actividad);
        $lineasApt = [];
        foreach (($resumen['clases'] ?? []) as $clase => $v) {
            $lineasApt[] = "  - {$clase}: {$v['ha']} ha ({$v['pct']}%)";
        }
        $ctx = "Actividad productiva evaluada: {$actividad}.\n"
            ."Aptitud del municipio de San Martín (UPRA):\n".implode("\n", $lineasApt)."\n";

        if ($nivel === 'vereda' && $id !== null) {
            $v = AptitudData::vereda($actividad, $id);
            $agg = $this->agregadosVereda($id);
            $ctx .= "\nVereda seleccionada: ".($v['nombre_ver'] ?? $id)."\n"
                .'Aptitud dominante de la vereda: '.($v['dominante'] ?? 'sin datos')."\n"
                ."Predios catastrales en la vereda: {$agg['conteo']} (área total {$agg['area_total']} m²).\n"
                .'Usos actuales (destino económico): '.$agg['destinos']."\n";
        }

        if ($nivel === 'predio' && $id !== null) {
            $predio = Predio::find($id);
            if ($predio !== null) {
                $ctx .= "\nPredio seleccionado:\n"
                    ."- Código catastral: {$predio->codigo_catastral}\n"
                    ."- Dirección: {$predio->direccion}\n"
                    .'- Zona: '.$predio->zona_predial."\n"
                    .'- Vereda: '.($predio->vereda_normalizada ?? 'no asignada')."\n"
                    ."- Uso actual (destino): {$predio->tipo_suelo}\n"
                    ."- Área del terreno: {$predio->area_terreno} m²\n";
                if ($predio->codigo_ver !== null) {
                    $v = AptitudData::vereda($actividad, $predio->codigo_ver);
                    $ctx .= 'Aptitud dominante de su vereda: '.($v['dominante'] ?? 'sin datos')."\n";
                }
            }
        }

        return $ctx."\nGenera el informe de aptitud productiva.";
    }

    /** @return array{conteo:int, area_total:float, destinos:string} */
    private function agregadosVereda(string $codigoVer): array
    {
        $predios = Predio::query()->where('codigo_ver', $codigoVer)->get(['tipo_suelo', 'area_terreno']);
        $destinos = $predios->groupBy('tipo_suelo')->map->count()->sortDesc()
            ->map(fn ($n, $tipo) => "{$tipo} ({$n})")->values()->implode(', ');

        return [
            'conteo' => $predios->count(),
            'area_total' => round((float) $predios->sum('area_terreno'), 2),
            'destinos' => $destinos !== '' ? $destinos : 'sin datos',
        ];
    }

    private function motorNoDisponible(): JsonResponse
    {
        return response()->json([
            'error' => 'El motor de IA local (Ollama) no está disponible. Verifica que esté corriendo e inténtalo de nuevo.',
        ], 503);
    }
}
