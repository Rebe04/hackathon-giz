<?php

namespace App\Console\Commands;

use App\Models\Predio;
use App\Support\VeredaNormalizer;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

final class NormalizarVeredas extends Command
{
    protected $signature = 'predios:normalizar-veredas';

    protected $description = 'Asigna cada predio rural a una vereda DANE (vereda_normalizada + codigo_ver).';

    public function handle(): int
    {
        // Nota: en Laravel 13 el disco 'local' apunta a storage/app/private;
        // el geojson generado por el pipeline de precómputo vive en
        // storage/app/public/geo, que es la raíz del disco 'public'.
        $ruta = 'geo/veredas_sanmartin.geojson';
        if (! Storage::disk('public')->exists($ruta)) {
            $this->error("Falta storage/app/public/{$ruta}. Corre primero: node scripts/geo/extraer-veredas.mjs");

            return self::FAILURE;
        }

        $fc = json_decode((string) Storage::disk('public')->get($ruta), true);
        $canonicos = array_map(fn ($f) => [
            'nombre_ver' => $f['properties']['nombre_ver'],
            'codigo_ver' => $f['properties']['codigo_ver'],
        ], $fc['features']);

        $asignados = 0;
        $sinMatch = 0;

        Predio::query()->where('zona_predial', 'rural')->chunkById(500, function ($predios) use ($canonicos, &$asignados, &$sinMatch): void {
            foreach ($predios as $predio) {
                $m = VeredaNormalizer::emparejar((string) $predio->direccion, $canonicos);
                if ($m !== null) {
                    $predio->vereda_normalizada = $m['nombre'];
                    $predio->codigo_ver = $m['codigo_ver'];
                    $asignados++;
                } else {
                    $nombre = trim((string) $predio->direccion);
                    $predio->vereda_normalizada = $nombre !== '' ? "Sector Rural – {$nombre}" : 'Sector Rural – (sin nombre)';
                    $predio->codigo_ver = null;
                    $sinMatch++;
                }
                $predio->save();
            }
        });

        $this->info("Veredas asignadas: {$asignados}. Sin match (Sector Rural): {$sinMatch}.");

        return self::SUCCESS;
    }
}
