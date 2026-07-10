<?php

namespace App\Support;

final class VeredaNormalizer
{
    private const float UMBRAL = 0.80;

    public static function normalizar(string $texto): string
    {
        $t = mb_strtoupper(trim($texto));
        $t = strtr($t, ['Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ñ' => 'N', 'Ü' => 'U']);
        $t = preg_replace('/\s+/', ' ', $t) ?? $t;
        $t = preg_replace('/^(LA|EL|LOS|LAS) /', '', $t) ?? $t;

        return trim($t);
    }

    /**
     * @param  array<int, array{nombre_ver: string, codigo_ver: string}>  $canonicos
     * @return array{nombre: string, codigo_ver: string, confianza: float}|null
     */
    public static function emparejar(string $rawDireccion, array $canonicos): ?array
    {
        $nombre = self::extraerNombre($rawDireccion);
        if ($nombre === '') {
            return null;
        }
        $objetivo = self::normalizar($nombre);

        $mejor = null;
        $mejorPct = 0.0;
        foreach ($canonicos as $c) {
            $cn = self::normalizar($c['nombre_ver']);
            if ($cn === $objetivo) {
                return ['nombre' => $c['nombre_ver'], 'codigo_ver' => $c['codigo_ver'], 'confianza' => 1.0];
            }
            similar_text($objetivo, $cn, $pct);
            if ($pct / 100 > $mejorPct) {
                $mejorPct = $pct / 100;
                $mejor = $c;
            }
        }

        if ($mejor !== null && $mejorPct >= self::UMBRAL) {
            return ['nombre' => $mejor['nombre_ver'], 'codigo_ver' => $mejor['codigo_ver'], 'confianza' => round($mejorPct, 2)];
        }

        return null;
    }

    private static function extraerNombre(string $direccion): string
    {
        if (preg_match('/\bVDA\.?\s+(.+)$/i', $direccion, $m) === 1) {
            return trim($m[1]);
        }

        return trim($direccion);
    }
}
