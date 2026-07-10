<?php

use App\Models\Predio;

it('el filtro urbano usa zona_predial, no vereda nula', function () {
    Predio::create([
        'codigo_catastral' => '5068901000000010001000000000100100104',
        'direccion' => 'CALLE 5 4-32', 'vereda_sector' => null,
        'zona_predial' => 'urbano', 'tipo_suelo' => 'Residencial',
        'area_terreno' => 300, 'avaluo_catastral' => 1000,
    ]);
    Predio::create([
        'codigo_catastral' => '5068900020000000100010000000001001001',
        'direccion' => 'EL PLACER', 'vereda_sector' => null,
        'zona_predial' => 'rural', 'tipo_suelo' => 'Agropecuario',
        'area_terreno' => 50000, 'avaluo_catastral' => 2000,
    ]);

    $this->get(route('predios.index', ['vereda_sector' => 'urbano']))
        ->assertInertia(fn ($page) => $page
            ->where('predios.total', 1)
            ->where('predios.data.0.zona_predial', 'urbano'));
});
