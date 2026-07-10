<?php

namespace App\Support;

/**
 * Utilidades geométricas puras sobre coordenadas [lng, lat] (orden GeoJSON).
 * Sin dependencias externas: point-in-polygon por ray casting, bounding box,
 * envolvente convexa (monotone chain) y muestreo por rechazo de un punto
 * aleatorio dentro de un polígono.
 */
final class Geo
{
    /**
     * ¿El punto (x=lng, y=lat) cae dentro del anillo? Ray casting.
     *
     * @param  array<int, array{0: float, 1: float}>  $ring  lista de vértices [lng, lat]
     */
    public static function puntoEnAnillo(array $ring, float $x, float $y): bool
    {
        $dentro = false;
        $n = count($ring);
        for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
            $xi = (float) $ring[$i][0];
            $yi = (float) $ring[$i][1];
            $xj = (float) $ring[$j][0];
            $yj = (float) $ring[$j][1];

            $cruza = (($yi > $y) !== ($yj > $y))
                && ($x < ($xj - $xi) * ($y - $yi) / (($yj - $yi) ?: 1e-12) + $xi);
            if ($cruza) {
                $dentro = ! $dentro;
            }
        }

        return $dentro;
    }

    /**
     * ¿El punto cae dentro del polígono? Dentro del anillo exterior (índice 0)
     * y fuera de cualquier hueco (índices 1+).
     *
     * @param  array<int, array<int, array{0: float, 1: float}>>  $rings
     */
    public static function puntoEnPoligono(array $rings, float $x, float $y): bool
    {
        if ($rings === [] || ! self::puntoEnAnillo($rings[0], $x, $y)) {
            return false;
        }
        for ($k = 1, $m = count($rings); $k < $m; $k++) {
            if (self::puntoEnAnillo($rings[$k], $x, $y)) {
                return false; // dentro de un hueco
            }
        }

        return true;
    }

    /**
     * Bounding box [minLng, minLat, maxLng, maxLat] de un conjunto de vértices.
     *
     * @param  array<int, array{0: float, 1: float}>  $puntos
     * @return array{0: float, 1: float, 2: float, 3: float}
     */
    public static function bbox(array $puntos): array
    {
        $minX = INF;
        $minY = INF;
        $maxX = -INF;
        $maxY = -INF;
        foreach ($puntos as $p) {
            $x = (float) $p[0];
            $y = (float) $p[1];
            $minX = min($minX, $x);
            $minY = min($minY, $y);
            $maxX = max($maxX, $x);
            $maxY = max($maxY, $y);
        }

        return [$minX, $minY, $maxX, $maxY];
    }

    /**
     * Envolvente convexa (Andrew's monotone chain). Devuelve el anillo cerrado
     * de la envolvente como lista de [lng, lat]. Útil para aproximar el contorno
     * municipal a partir de los vértices de todas las veredas.
     *
     * @param  array<int, array{0: float, 1: float}>  $puntos
     * @return array<int, array{0: float, 1: float}>
     */
    public static function convexHull(array $puntos): array
    {
        $pts = array_values(array_map(fn ($p) => [(float) $p[0], (float) $p[1]], $puntos));
        $n = count($pts);
        if ($n < 3) {
            return $pts;
        }
        usort($pts, fn ($a, $b) => $a[0] <=> $b[0] ?: $a[1] <=> $b[1]);

        $cruz = fn ($o, $a, $b) => ($a[0] - $o[0]) * ($b[1] - $o[1]) - ($a[1] - $o[1]) * ($b[0] - $o[0]);

        $lower = [];
        foreach ($pts as $p) {
            while (count($lower) >= 2 && $cruz($lower[count($lower) - 2], $lower[count($lower) - 1], $p) <= 0) {
                array_pop($lower);
            }
            $lower[] = $p;
        }

        $upper = [];
        foreach (array_reverse($pts) as $p) {
            while (count($upper) >= 2 && $cruz($upper[count($upper) - 2], $upper[count($upper) - 1], $p) <= 0) {
                array_pop($upper);
            }
            $upper[] = $p;
        }

        array_pop($lower);
        array_pop($upper);

        return array_merge($lower, $upper);
    }

    /**
     * Muestreo por rechazo de un punto [lng, lat] dentro de alguno de los
     * polígonos dados. El generador $rand01 debe devolver un float en [0, 1)
     * (inyectable para pruebas deterministas). Devuelve null si no encuentra
     * un punto tras $intentos rechazos.
     *
     * @param  array<int, array<int, array<int, array{0: float, 1: float}>>>  $poligonos  lista de polígonos (cada uno: lista de anillos)
     * @param  callable(): float  $rand01
     * @return array{0: float, 1: float}|null
     */
    public static function puntoAleatorioEnPoligonos(array $poligonos, callable $rand01, int $intentos = 300): ?array
    {
        if ($poligonos === []) {
            return null;
        }

        $todos = [];
        foreach ($poligonos as $poly) {
            foreach ($poly[0] as $v) {
                $todos[] = $v;
            }
        }
        [$minX, $minY, $maxX, $maxY] = self::bbox($todos);

        for ($t = 0; $t < $intentos; $t++) {
            $x = $minX + ($maxX - $minX) * $rand01();
            $y = $minY + ($maxY - $minY) * $rand01();
            foreach ($poligonos as $poly) {
                if (self::puntoEnPoligono($poly, $x, $y)) {
                    return [round($x, 7), round($y, 7)];
                }
            }
        }

        return null;
    }
}
