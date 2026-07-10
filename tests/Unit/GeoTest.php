<?php

use App\Support\Geo;

$cuadrado = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]];

it('detecta un punto dentro del anillo', function () use ($cuadrado) {
    expect(Geo::puntoEnPoligono($cuadrado, 5, 5))->toBeTrue();
});

it('detecta un punto fuera del anillo', function () use ($cuadrado) {
    expect(Geo::puntoEnPoligono($cuadrado, 15, 5))->toBeFalse();
});

it('excluye puntos que caen dentro de un hueco', function () {
    $conHueco = [
        [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],   // exterior
        [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]],       // hueco
    ];
    expect(Geo::puntoEnPoligono($conHueco, 5, 5))->toBeFalse();
    expect(Geo::puntoEnPoligono($conHueco, 1, 1))->toBeTrue();
});

it('genera un punto aleatorio que cae dentro del polígono', function () use ($cuadrado) {
    $secuencia = [0.5, 0.5];
    $i = 0;
    $rand01 = function () use (&$i, $secuencia) {
        return $secuencia[$i++ % count($secuencia)];
    };

    $punto = Geo::puntoAleatorioEnPoligonos([$cuadrado], $rand01);

    expect($punto)->not->toBeNull();
    expect(Geo::puntoEnPoligono($cuadrado, $punto[0], $punto[1]))->toBeTrue();
});

it('la envolvente convexa ignora un punto interior', function () {
    $puntos = [[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]];
    $hull = Geo::convexHull($puntos);

    expect($hull)->not->toContain([5, 5]);
    expect(count($hull))->toBe(4);
});
