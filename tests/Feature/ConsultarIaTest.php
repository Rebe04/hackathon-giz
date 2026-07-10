<?php

use App\Models\Predio;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

function crearPredio(): Predio
{
    return Predio::create([
        'codigo_catastral' => '50-680-00-00-0001-0001',
        'direccion' => 'Calle 5 # 4-32',
        'vereda_sector' => 'Alto de Cumaral',
        'tipo_suelo' => 'Residencial',
        'cadena_datos_crudos' => 'RAW;50680;0001;0001',
        'area_terreno' => 320.50,
        'avaluo_catastral' => 85000000,
    ]);
}

it('rechaza un rol inválido con 422', function () {
    $predio = crearPredio();

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'alcalde',
        'chat' => [],
        'mensaje_actual' => 'Hola',
    ])->assertStatus(422)->assertJsonValidationErrorFor('rol');
});

it('devuelve la respuesta de Ollama en el camino feliz', function () {
    $predio = crearPredio();

    Http::fake([
        '*/api/generate' => Http::response(['response' => 'Este predio es residencial...'], 200),
    ]);

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'ciudadano',
        'chat' => [],
        'mensaje_actual' => '¿Qué significa este predio?',
    ])->assertOk()->assertJson(['respuesta' => 'Este predio es residencial...']);

    Http::assertSent(function ($request) use ($predio) {
        return str_contains($request->url(), '/api/generate')
            && $request['model'] === config('services.ollama.model')
            && $request['stream'] === false
            && str_contains($request['prompt'], $predio->direccion);
    });
});

it('genera un análisis inicial cuando mensaje_actual viene vacío', function () {
    $predio = crearPredio();

    Http::fake([
        '*/api/generate' => Http::response(['response' => 'Análisis inicial...'], 200),
    ]);

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'ciudadano',
        'chat' => [],
        'mensaje_actual' => '',
    ])->assertOk();

    Http::assertSent(fn ($request) => str_contains($request['prompt'], 'análisis inicial'));
});

it('devuelve 503 cuando Ollama no está disponible', function () {
    $predio = crearPredio();

    Http::fake(function () {
        throw new ConnectionException('Connection refused');
    });

    $this->postJson(route('predios.consultar-ia', $predio), [
        'rol' => 'tesoreria',
        'chat' => [],
        'mensaje_actual' => '¿Cuánto pago de predial?',
    ])->assertStatus(503)->assertJsonStructure(['error']);
});
