<?php

use App\Support\VeredaNormalizer;

it('normaliza acentos, ñ y artículos', function () {
    expect(VeredaNormalizer::normalizar('La Castañeda'))->toBe('CASTANEDA');
    expect(VeredaNormalizer::normalizar('PIÑALITO'))->toBe('PINALITO');
    expect(VeredaNormalizer::normalizar('  El  Merey '))->toBe('MEREY');
});

$canonicos = [
    ['nombre_ver' => 'Piñalito', 'codigo_ver' => '50689001'],
    ['nombre_ver' => 'La Castañeda', 'codigo_ver' => '50689007'],
    ['nombre_ver' => 'Alto Rubiano', 'codigo_ver' => '50689003'],
];

it('empareja una dirección con VDA explícita', function () use ($canonicos) {
    $m = VeredaNormalizer::emparejar('LAS MILPAS VDA PINALITO', $canonicos);
    expect($m['nombre'])->toBe('Piñalito');
    expect($m['codigo_ver'])->toBe('50689001');
    expect($m['confianza'])->toBe(1.0);
});

it('empareja un nombre suelto con typo por similitud', function () use ($canonicos) {
    $m = VeredaNormalizer::emparejar('LA CASTANED', $canonicos); // truncado
    expect($m['nombre'])->toBe('La Castañeda');
    expect($m['confianza'])->toBeGreaterThan(0.8);
});

it('retorna null cuando no hay parecido suficiente', function () use ($canonicos) {
    expect(VeredaNormalizer::emparejar('ZONA INDUSTRIAL XYZ', $canonicos))->toBeNull();
});
