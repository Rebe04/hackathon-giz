<?php

use App\Models\Predio;

it('decodifica zona urbana del código catastral', function () {
    // dígito de zona (substr 5,2) = '01' => urbano
    expect(Predio::zonaDesdeCodigo('5068901000000010001000000000100100104'))->toBe('urbano');
});

it('decodifica zona rural del código catastral', function () {
    // dígito de zona (substr 5,2) = '00' => rural
    expect(Predio::zonaDesdeCodigo('5068900020000000100010000000001001001'))->toBe('rural');
});

it('trata códigos no urbanos como rural por defecto', function () {
    expect(Predio::zonaDesdeCodigo('50689'))->toBe('rural');
});
