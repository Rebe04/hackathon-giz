<?php

namespace App\Http\Controllers;

use App\Models\Predio;
use App\Support\AptitudData;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

final class AptitudController extends Controller
{
    public function home(): Response
    {
        return Inertia::render('Welcome', [
            'actividades' => AptitudData::actividades(),
            'veredasUrl' => '/storage/geo/veredas_sanmartin.geojson',
            'prediosTotal' => Predio::query()->count(),
        ]);
    }

    public function vereda(Request $request, string $codigoVer): JsonResponse
    {
        $act = $this->actividadValidada($request);
        $aptitud = AptitudData::vereda($act, $codigoVer);
        $catastro = $this->agregadosCatastrales(
            Predio::query()->where('codigo_ver', $codigoVer)
        );

        return response()->json([
            'codigo_ver' => $codigoVer,
            'nombre_ver' => $aptitud['nombre_ver'] ?? null,
            'aptitud' => $aptitud,
            'catastro' => $catastro,
        ]);
    }

    public function predio(Request $request, string $termino): JsonResponse
    {
        $act = $this->actividadValidada($request);

        $predio = $this->buscarPredio(trim($termino));
        if ($predio === null) {
            return response()->json([
                'error' => 'No se encontró ningún predio con ese código catastral.',
            ], 404);
        }

        $vereda = $predio->codigo_ver !== null
            ? array_merge(['codigo_ver' => $predio->codigo_ver], (array) AptitudData::vereda($act, $predio->codigo_ver))
            : null;

        return response()->json([
            'predio' => [
                'id' => $predio->id,
                'codigo_catastral' => $predio->codigo_catastral,
                'direccion' => $predio->direccion,
                'zona_predial' => $predio->zona_predial,
                'vereda_normalizada' => $predio->vereda_normalizada,
                'codigo_ver' => $predio->codigo_ver,
                'tipo_suelo' => $predio->tipo_suelo,
                'area_terreno' => (float) $predio->area_terreno,
                'avaluo_catastral' => (float) $predio->avaluo_catastral,
                'latitud' => $predio->latitud !== null ? (float) $predio->latitud : null,
                'longitud' => $predio->longitud !== null ? (float) $predio->longitud : null,
            ],
            'vereda' => $vereda,
        ]);
    }

    /**
     * Resuelve un predio a partir de lo que el usuario escribe en el buscador.
     * Prioridad: código catastral exacto → id interno (si es numérico corto) →
     * prefijo del código catastral (búsqueda parcial que devuelve la primera coincidencia).
     */
    private function buscarPredio(string $termino): ?Predio
    {
        if ($termino === '') {
            return null;
        }

        $predio = Predio::query()->where('codigo_catastral', $termino)->first();
        if ($predio !== null) {
            return $predio;
        }

        if (ctype_digit($termino) && strlen($termino) <= 7) {
            $predio = Predio::query()->find((int) $termino);
            if ($predio !== null) {
                return $predio;
            }
        }

        if (ctype_digit($termino) && strlen($termino) >= 6 && strlen($termino) < 37) {
            return Predio::query()->where('codigo_catastral', 'like', $termino.'%')->first();
        }

        return null;
    }

    private function actividadValidada(Request $request): string
    {
        $act = (string) $request->query('actividad', 'cacao');
        if (! AptitudData::esActividadValida($act)) {
            throw ValidationException::withMessages(['actividad' => 'Actividad no soportada.']);
        }

        return $act;
    }

    /**
     * @param  Builder<Predio>  $query
     * @return array<string, mixed>
     */
    private function agregadosCatastrales(Builder $query): array
    {
        $predios = $query->get(['tipo_suelo', 'area_terreno']);
        $destinos = $predios->groupBy('tipo_suelo')->map->count()->sortDesc();

        return [
            'conteo' => $predios->count(),
            'area_total' => round((float) $predios->sum('area_terreno'), 2),
            'destinos' => $destinos,
        ];
    }
}
