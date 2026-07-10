<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

final class PrediosCsvSeeder extends Seeder
{
    private const string CSV_FILENAME = '50689-San_Martin_R1.csv';

    private const int CHUNK_SIZE = 1000;

    private const string VIGENCIA_MARKER = '00001012026';

    /**
     * Destino económico lookup, keyed by the first character of the raw
     * catastral data string.
     *
     * @var array<string, string>
     */
    private const array DESTINO_ECONOMICO = [
        'A' => 'Residencial',
        'B' => 'Industrial',
        'C' => 'Comercial',
        'D' => 'Agropecuario',
        'E' => 'Agroindustrial',
        'F' => 'Minero',
        'G' => 'Cultural',
        'H' => 'Recreacional',
        'I' => 'Salubridad',
        'J' => 'Institucional',
        'K' => 'Educativo',
        'L' => 'Religioso',
        'M' => 'Servicios Especiales',
        'N' => 'Servicios Funerarios',
        'P' => 'Uso Público',
        'R' => 'Recreacional',
        'S' => 'Servicios',
        'T' => 'Transporte',
        'V' => 'Vías',
        'X' => 'Sin Definir',
    ];

    /**
     * Seed the predios table by streaming the catastral CSV export.
     */
    public function run(): void
    {
        $path = Storage::disk('local')->path(self::CSV_FILENAME);

        $handle = fopen($path, 'rb');

        if ($handle === false) {
            throw new RuntimeException("Unable to open CSV file: {$path}");
        }

        DB::table('predios')->truncate();

        $chunk = [];
        $inserted = 0;
        $isFirstRow = true;

        while (($row = fgetcsv($handle, 0, ';')) !== false) {
            if ($isFirstRow) {
                $row[0] = ltrim((string) ($row[0] ?? ''), "\xEF\xBB\xBF");
                $isFirstRow = false;
            }

            $record = $this->mapRow($row);

            if ($record === null) {
                continue;
            }

            $chunk[] = $record;

            if (count($chunk) >= self::CHUNK_SIZE) {
                DB::table('predios')->insert($chunk);
                $inserted += count($chunk);
                $chunk = [];
                $this->command?->info("Predios seeded: {$inserted}...");
            }
        }

        fclose($handle);

        if ($chunk !== []) {
            DB::table('predios')->insert($chunk);
            $inserted += count($chunk);
        }

        $this->command?->info("Predios seeding complete: {$inserted} rows inserted.");
    }

    /**
     * Map a raw CSV row (codigo, direccion, cadena_datos_crudos) into a
     * row array ready for insertion, or null if the row should be skipped.
     *
     * @param  array<int, string|null>  $row
     * @return array<string, mixed>|null
     */
    private function mapRow(array $row): ?array
    {
        $codigo = trim((string) ($row[0] ?? ''));

        if ($codigo === '') {
            return null;
        }

        $direccion = trim((string) ($row[1] ?? ''));
        $raw = trim((string) ($row[2] ?? ''));

        $veredaSector = null;

        if ($direccion !== '' && preg_match('/\bVDA\.?\s+(.+)$/i', $direccion, $matches) === 1) {
            $veredaSector = trim($matches[1]);
        }

        $tipoSuelo = null;
        $areaTerreno = 0.0;
        $avaluoCatastral = 0.0;

        if ($raw !== '') {
            $destino = strtoupper($raw[0]);
            $tipoSuelo = self::DESTINO_ECONOMICO[$destino] ?? "Otro ({$destino})";

            if (strlen($raw) >= 34 && substr($raw, 34, 11) === self::VIGENCIA_MARKER) {
                $areaTerreno = (float) substr($raw, 1, 15);
                $avaluoCatastral = (float) substr($raw, 25, 9);
            }
        }

        $now = now();
        $zonaPredial = \App\Models\Predio::zonaDesdeCodigo($codigo);

        return [
            'codigo_catastral' => $codigo,
            'direccion' => $direccion !== '' ? $direccion : null,
            'vereda_sector' => $veredaSector,
            'zona_predial' => $zonaPredial,
            'tipo_suelo' => $tipoSuelo,
            'cadena_datos_crudos' => $raw !== '' ? $raw : null,
            'area_terreno' => $areaTerreno,
            'avaluo_catastral' => $avaluoCatastral,
            'created_at' => $now,
            'updated_at' => $now,
        ];
    }
}
