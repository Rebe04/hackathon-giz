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
            'aptitud_estimada' => ['nullable', 'array'],
            'aptitud_estimada.clases' => ['nullable', 'array'],
            'aptitud_estimada.dominante' => ['nullable', 'string'],
            'aptitud_estimada.area_ha' => ['nullable', 'numeric'],
        ]);

        $contexto = $this->construirContexto(
            $validated['actividad'],
            $validated['nivel'],
            $validated['id'] ?? null,
            $validated['aptitud_estimada'] ?? null,
        );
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
        return 'Eres un analista de aptitud productiva agropecuaria para el municipio de San Martín '
            .'de los Llanos (Meta, Colombia). Cruzas datos catastrales reales con la zonificación de '
            .'aptitud de la UPRA. Responde SIEMPRE en español, en markdown, estructurado en tres secciones '
            .'con el encabezado en negrita: **Vocación de uso**, **Posible conflicto de uso** y '
            .'**Recomendaciones accionables** (máximo 4, concretas). '
            .'Los predios rurales están georreferenciados con una coordenada estimada dentro de su vereda, '
            .'por lo que el análisis puede ser puntual a nivel de predio; solo los avalúos catastrales son anonimizados. '
            .'Fundamenta CADA afirmación en las cifras del contexto (porcentajes de aptitud, hectáreas, '
            .'área y coordenadas del predio) y cítalas explícitamente. No des recomendaciones genéricas que '
            .'servirían para cualquier finca del país; ánclalas a los datos entregados. '
            .'Si el contexto incluye una "Aptitud ESTIMADA del predio", úsala como el desglose puntual del '
            .'predio, pero deja EXPLÍCITO en el informe que es una estimación de demostración (promediada '
            .'sobre una huella aproximada), pendiente la geometría catastral real del IGAC. '
            .'No inventes datos que no estén en el contexto.';
    }

    private function construirContexto(string $actividad, string $nivel, ?string $id, ?array $aptitudEstimada = null): string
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
                .$this->bloqueAptitud($v, 'de la vereda')
                ."Predios catastrales en la vereda: {$agg['conteo']} (área total {$agg['area_total']} m²).\n"
                .'Usos actuales (destino económico): '.$agg['destinos']."\n";
        }

        if ($nivel === 'predio' && $id !== null) {
            $predio = Predio::find($id);
            if ($predio !== null) {
                $areaHa = round(((float) $predio->area_terreno) / 10000, 2);
                $ctx .= "\nPredio seleccionado:\n"
                    ."- Código catastral: {$predio->codigo_catastral}\n"
                    ."- Dirección: {$predio->direccion}\n"
                    .'- Zona: '.$predio->zona_predial."\n"
                    .'- Vereda: '.($predio->vereda_normalizada ?? 'no asignada')
                    .($predio->codigo_ver !== null ? " (código {$predio->codigo_ver})" : '')."\n"
                    ."- Uso actual del suelo (destino económico): {$predio->tipo_suelo}\n"
                    ."- Área del terreno: {$predio->area_terreno} m² ({$areaHa} ha)\n";
                if ($predio->latitud !== null && $predio->longitud !== null) {
                    $ctx .= '- Ubicación estimada del predio (coordenada dentro de su vereda): '
                        .round((float) $predio->latitud, 5).', '.round((float) $predio->longitud, 5)."\n";
                }
                if ($predio->codigo_ver !== null) {
                    $etiqueta = 'de su vereda ('.($predio->vereda_normalizada ?? $predio->codigo_ver).')';
                    $ctx .= $this->bloqueAptitud(AptitudData::vereda($actividad, $predio->codigo_ver), $etiqueta);
                }
                if ($aptitudEstimada !== null) {
                    $ctx .= $this->bloqueAptitudEstimada($aptitudEstimada);
                }
            }
        }

        return $ctx."\nGenera el informe citando explícitamente las cifras anteriores. "
            .'Sé específico para ESTE caso y evita generalidades.';
    }

    /**
     * Formatea el desglose de aptitud UPRA (todas las clases con % y ha, la clase
     * dominante y el % de área apta) para que el modelo razone con cifras concretas
     * en lugar de generalidades. Devuelve '' si no hay datos de aptitud.
     *
     * @param  array<string, mixed>|null  $apt
     */
    private function bloqueAptitud(?array $apt, string $etiqueta): string
    {
        if ($apt === null || empty($apt['clases'])) {
            return '';
        }

        $lineas = [];
        $apta = 0.0;
        foreach ($apt['clases'] as $clase => $v) {
            $lineas[] = "  - {$clase}: {$v['ha']} ha ({$v['pct']}%)";
            if ($clase === 'Aptitud alta' || $clase === 'Aptitud media') {
                $apta += (float) $v['pct'];
            }
        }

        $total = $apt['total_ha'] ?? null;
        $cabecera = "Aptitud UPRA {$etiqueta}".($total !== null ? " (sobre {$total} ha)" : '').":\n";

        return $cabecera.implode("\n", $lineas)."\n"
            .'  Clase dominante: '.($apt['dominante'] ?? 'sin datos')
            .'. Área apta (alta + media): '.round($apta, 1)."%.\n";
    }

    /**
     * Formatea el desglose de aptitud ESTIMADO a nivel de predio (promediado sobre
     * una huella aproximada del tamaño real del predio). Va rotulado como estimación
     * de demostración: cuando llegue la geometría catastral real del IGAC, el cálculo
     * será exacto sobre el polígono del predio. Devuelve '' si no hay clases.
     *
     * @param  array<string, mixed>  $apt
     */
    private function bloqueAptitudEstimada(array $apt): string
    {
        $orden = ['Aptitud alta', 'Aptitud media', 'Aptitud baja', 'No apta', 'Exclusión legal'];
        $lineas = [];
        $apta = 0.0;
        foreach ($orden as $clase) {
            if (! isset($apt['clases'][$clase])) {
                continue;
            }
            $v = $apt['clases'][$clase];
            $ha = (float) ($v['ha'] ?? 0);
            $pct = (float) ($v['pct'] ?? 0);
            $lineas[] = "  - {$clase}: {$ha} ha ({$pct}%)";
            if ($clase === 'Aptitud alta' || $clase === 'Aptitud media') {
                $apta += $pct;
            }
        }
        if ($lineas === []) {
            return '';
        }

        $areaHa = isset($apt['area_ha']) ? (float) $apt['area_ha'] : null;
        $dom = in_array($apt['dominante'] ?? null, $orden, true) ? $apt['dominante'] : 'sin datos';
        $cabecera = "\nAptitud ESTIMADA del predio"
            .($areaHa !== null ? " (sobre su área real de {$areaHa} ha)" : '')
            .', promediada sobre una huella circular aproximada del tamaño del predio centrada en su '
            .'coordenada estimada. IMPORTANTE: es una ESTIMACIÓN de demostración, pendiente la geometría '
            ."catastral real del IGAC; con ella el cálculo será exacto sobre el polígono del predio.\n";

        return $cabecera.implode("\n", $lineas)."\n"
            .'  Clase dominante estimada: '.$dom
            .'. Área apta estimada (alta + media): '.round($apta, 1)."%.\n";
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
