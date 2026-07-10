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

it('incluye datos del predio en el prompt', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'EL PLACER', 'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 1000,
    ]);
    Http::fake(['*/api/generate' => Http::response(['response' => 'ok'], 200)]);

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'predio', 'id' => (string) $p->id])->assertOk();

    Http::assertSent(fn ($r) => str_contains($r['prompt'], $p->codigo_catastral));
});

it('devuelve 503 cuando Ollama no responde', function () {
    Http::fake(fn () => throw new ConnectionException('refused'));

    $this->postJson('/informe', ['actividad' => 'cacao', 'nivel' => 'municipio'])
        ->assertStatus(503)->assertJsonStructure(['error']);
});
