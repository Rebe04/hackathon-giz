<?php

use App\Models\Predio;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('public');
    Storage::disk('public')->put('geo/aptitud_cacao_por_vereda.json', json_encode([
        '50689001' => ['nombre_ver' => 'Piñalito', 'total_ha' => 10,
            'clases' => ['Aptitud alta' => ['ha' => 6, 'pct' => 60]], 'dominante' => 'Aptitud alta'],
    ]));
});

it('devuelve aptitud + agregados catastrales de una vereda', function () {
    Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'LAS MILPAS VDA PINALITO', 'zona_predial' => 'rural',
        'vereda_normalizada' => 'Piñalito', 'codigo_ver' => '50689001',
        'tipo_suelo' => 'Agropecuario', 'area_terreno' => 50000, 'avaluo_catastral' => 1000,
    ]);

    $this->getJson('/api/vereda/50689001?actividad=cacao')
        ->assertOk()
        ->assertJsonPath('nombre_ver', 'Piñalito')
        ->assertJsonPath('aptitud.dominante', 'Aptitud alta')
        ->assertJsonPath('catastro.conteo', 1);
});

it('rechaza actividad inválida con 422', function () {
    $this->getJson('/api/vereda/50689001?actividad=cafe')->assertStatus(422);
});

it('devuelve un predio con su vereda', function () {
    $p = Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'LAS MILPAS VDA PINALITO', 'zona_predial' => 'rural',
        'vereda_normalizada' => 'Piñalito', 'codigo_ver' => '50689001',
        'tipo_suelo' => 'Agropecuario', 'area_terreno' => 50000, 'avaluo_catastral' => 1000,
        'latitud' => 3.7586770, 'longitud' => -73.6685636,
    ]);

    $this->getJson("/api/predio/{$p->id}?actividad=cacao")
        ->assertOk()
        ->assertJsonPath('predio.vereda_normalizada', 'Piñalito')
        ->assertJsonPath('predio.latitud', 3.758677)
        ->assertJsonPath('predio.longitud', -73.6685636)
        ->assertJsonPath('vereda.codigo_ver', '50689001');
});

it('encuentra un predio por su código catastral (no por el id interno)', function () {
    Predio::create([
        'codigo_catastral' => '5068900020000000602130000000001001001',
        'direccion' => 'ALEJANDRIA VDA ALTO RUBIANO', 'zona_predial' => 'rural',
        'vereda_normalizada' => 'Piñalito', 'codigo_ver' => '50689001',
        'tipo_suelo' => 'Agropecuario', 'area_terreno' => 80000, 'avaluo_catastral' => 2000,
    ]);

    $this->getJson('/api/predio/5068900020000000602130000000001001001?actividad=cacao')
        ->assertOk()
        ->assertJsonPath('predio.codigo_catastral', '5068900020000000602130000000001001001')
        ->assertJsonPath('vereda.codigo_ver', '50689001');
});

it('devuelve 404 json cuando el código catastral no existe', function () {
    $this->getJson('/api/predio/9999999999999999999999999999999999999?actividad=cacao')
        ->assertStatus(404)
        ->assertJsonPath('error', 'No se encontró ningún predio con ese código catastral.');
});
