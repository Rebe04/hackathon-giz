<?php

namespace App\Console\Commands;

use App\Models\Predio;
use App\Support\Geo;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

/**
 * Asigna coordenadas de geolocalización (fake, demostrativas) a cada predio
 * rural: si el predio tiene vereda DANE (codigo_ver), el punto cae dentro del
 * polígono real de esa vereda; si no la tiene, cae dentro del contorno
 * municipal aproximado (envolvente convexa de todas las veredas). El generador
 * se siembra con el id del predio, de modo que el resultado es reproducible.
 */
final class GeolocalizarPredios extends Command
{
    protected $signature = 'predios:geolocalizar {--force : Regenerar aunque el predio ya tenga coordenadas}';

    protected $description = 'Genera coordenadas fake por predio rural, dentro de su vereda (o del área municipal si no tiene vereda).';

    public function handle(): int
    {
        $ruta = 'geo/veredas_sanmartin.geojson';
        if (! Storage::disk('public')->exists($ruta)) {
            $this->error("Falta storage/app/public/{$ruta}. Corre primero: node scripts/geo/extraer-veredas.mjs");

            return self::FAILURE;
        }

        $fc = json_decode((string) Storage::disk('public')->get($ruta), true);

        /** @var array<string, array<int, array<int, array<int, array{0: float, 1: float}>>>> $poligonosPorVereda */
        $poligonosPorVereda = [];
        $todosLosVertices = [];
        foreach ($fc['features'] as $f) {
            $cod = (string) $f['properties']['codigo_ver'];
            $poligonos = $this->poligonosDeFeature($f['geometry']);
            $poligonosPorVereda[$cod] = $poligonos;
            foreach ($poligonos as $poly) {
                foreach ($poly[0] as $v) {
                    $todosLosVertices[] = [(float) $v[0], (float) $v[1]];
                }
            }
        }

        // Contorno municipal aproximado: un único polígono = envolvente convexa.
        $hull = Geo::convexHull($todosLosVertices);
        $poligonoMunicipal = [[$hull]];

        $force = (bool) $this->option('force');
        $enVereda = 0;
        $enMunicipio = 0;

        $query = Predio::query()->where('zona_predial', 'rural');
        if (! $force) {
            $query->whereNull('latitud');
        }

        $query->chunkById(500, function ($predios) use ($poligonosPorVereda, $poligonoMunicipal, &$enVereda, &$enMunicipio): void {
            foreach ($predios as $predio) {
                // Secuencia pseudoaleatoria reproducible por predio.
                mt_srand((int) $predio->id);
                $rand01 = fn (): float => mt_rand() / (mt_getrandmax() + 1);

                $cod = $predio->codigo_ver !== null ? (string) $predio->codigo_ver : null;
                if ($cod !== null && isset($poligonosPorVereda[$cod])) {
                    $poligonos = $poligonosPorVereda[$cod];
                    $enVereda++;
                } else {
                    $poligonos = $poligonoMunicipal;
                    $enMunicipio++;
                }

                $punto = Geo::puntoAleatorioEnPoligonos($poligonos, $rand01)
                    ?? $this->centroide($poligonos[0][0]);

                $predio->longitud = $punto[0];
                $predio->latitud = $punto[1];
                $predio->save();
            }
        });

        $this->info("Coordenadas asignadas — dentro de su vereda: {$enVereda}; en área municipal (sin vereda): {$enMunicipio}.");

        return self::SUCCESS;
    }

    /**
     * Normaliza la geometría GeoJSON a una lista de polígonos, donde cada
     * polígono es una lista de anillos y cada anillo una lista de [lng, lat].
     *
     * @param  array<string, mixed>  $geometry
     * @return array<int, array<int, array<int, array{0: float, 1: float}>>>
     */
    private function poligonosDeFeature(array $geometry): array
    {
        return $geometry['type'] === 'MultiPolygon'
            ? $geometry['coordinates']
            : [$geometry['coordinates']];
    }

    /**
     * Centroide simple (promedio de vértices) de un anillo, como red de
     * seguridad si el muestreo por rechazo no encuentra punto.
     *
     * @param  array<int, array{0: float, 1: float}>  $ring
     * @return array{0: float, 1: float}
     */
    private function centroide(array $ring): array
    {
        $sx = 0.0;
        $sy = 0.0;
        $n = max(count($ring), 1);
        foreach ($ring as $v) {
            $sx += (float) $v[0];
            $sy += (float) $v[1];
        }

        return [round($sx / $n, 7), round($sy / $n, 7)];
    }
}
