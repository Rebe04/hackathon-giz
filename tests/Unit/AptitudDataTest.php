<?php

use App\Support\AptitudData;
use Illuminate\Support\Facades\Storage;

// Este test necesita el contenedor de Laravel (Storage::fake) — la config por
// defecto de Pest.php sólo enlaza Tests\TestCase a la carpeta Feature.
uses(Tests\TestCase::class);

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_resumen.json', json_encode([
        'actividad' => 'cacao', 'total_ha' => 100,
        'clases' => ['Aptitud alta' => ['ha' => 30, 'pct' => 30]],
    ]));
    Storage::disk('public')->put('geo/aptitud_cacao_por_vereda.json', json_encode([
        '50689001' => ['nombre_ver' => 'Piñalito', 'total_ha' => 10, 'clases' => [], 'dominante' => 'Aptitud alta'],
    ]));
});

it('lista actividades válidas', function () {
    expect(AptitudData::actividades())->toContain('cacao', 'platano', 'cerdos');
    expect(AptitudData::esActividadValida('cacao'))->toBeTrue();
    expect(AptitudData::esActividadValida('cafe'))->toBeFalse();
});

it('lee el resumen municipal', function () {
    expect(AptitudData::resumen('cacao')['total_ha'])->toBe(100);
});

it('lee la aptitud de una vereda', function () {
    expect(AptitudData::vereda('cacao', '50689001')['dominante'])->toBe('Aptitud alta');
    expect(AptitudData::vereda('cacao', 'nope'))->toBeNull();
});
