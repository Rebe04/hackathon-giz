<?php

use App\Models\Predio;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_resumen.json', json_encode([
        'actividad' => 'cacao', 'total_ha' => 594541,
        'clases' => ['Aptitud alta' => ['ha' => 31463, 'pct' => 5.3]],
    ]));
    Storage::disk('public')->put('geo/aptitud_cacao_por_vereda.json', json_encode([
        '50689001' => [
            'nombre_ver' => 'ALTO RUBIANO', 'total_ha' => 2844.4,
            'clases' => [
                'Aptitud alta' => ['ha' => 1289.4, 'pct' => 45.3],
                'Aptitud media' => ['ha' => 725.9, 'pct' => 25.5],
            ],
            'dominante' => 'Aptitud alta',
        ],
    ]));
});

it('rechaza actividad inválida con 422', function () {
    $this->postJson('/informe', ['actividad' => 'cafe', 'nivel' => 'municipio'])
        ->assertStatus(422)->assertJsonValidationErrorFor('actividad');
});

it('genera el informe municipal (camino feliz)', function () {
    Http::fake(['*/api/generate' => Http::response(['response' => 'Vocación alta para cacao...'], 200)]);

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'municipio'])
        ->assertOk()->assertJson(['respuesta' => 'Vocación alta para cacao...']);

    Http::assertSent(fn ($r) => str_contains($r->url(), '/api/generate')
        && str_contains($r['prompt'], 'cacao')
        && str_contains($r['prompt'], 'San Martín'));
});

it('incluye datos del predio, sus coordenadas y el desglose de aptitud en el prompt', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'EL PLACER', 'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 1000,
        'codigo_ver' => '50689001', 'vereda_normalizada' => 'ALTO RUBIANO',
        'latitud' => 3.7586770, 'longitud' => -73.6685636,
    ]);
    Http::fake(['*/api/generate' => Http::response(['response' => 'ok'], 200)]);

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'predio', 'id' => (string) $p->id])->assertOk();

    Http::assertSent(fn ($r) => str_contains($r['prompt'], $p->codigo_catastral)
        && str_contains($r['prompt'], '45.3%')          // desglose de aptitud de la vereda
        && str_contains($r['prompt'], 'Área apta')       // % apta (alta + media)
        && str_contains($r['prompt'], '3.75868')         // coordenada del predio
        && str_contains($r['system'], 'georreferenciados')); // system ya no niega la geolocalización
});

it('adjunta la aptitud estimada del predio al prompt cuando se envía', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001002002',
        'direccion' => 'EL PLACER', 'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 1000,
        'codigo_ver' => '50689001', 'vereda_normalizada' => 'ALTO RUBIANO',
        'latitud' => 3.7586770, 'longitud' => -73.6685636,
    ]);
    Http::fake(['*/api/generate' => Http::response(['response' => 'ok'], 200)]);

    $this->postJson('/informe', [
        'actividad' => 'cacao', 'nivel' => 'predio', 'id' => (string) $p->id,
        'aptitud_estimada' => [
            'clases' => [
                'Aptitud alta' => ['pct' => 70, 'ha' => 3.5],
                'Aptitud media' => ['pct' => 30, 'ha' => 1.5],
            ],
            'dominante' => 'Aptitud alta',
            'area_ha' => 5,
        ],
    ])->assertOk();

    Http::assertSent(fn ($r) => str_contains($r['prompt'], 'Aptitud ESTIMADA del predio')
        && str_contains($r['prompt'], '(70%)')                                  // desglose estimado
        && str_contains($r['prompt'], 'pendiente la geometría catastral real del IGAC')
        && str_contains($r['system'], 'ESTIMADA del predio'));                  // system pide rotularla
});

it('devuelve 503 cuando Ollama no responde', function () {
    Http::fake(fn () => throw new ConnectionException('refused'));

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'municipio'])
        ->assertStatus(503)->assertJsonStructure(['error']);
});
