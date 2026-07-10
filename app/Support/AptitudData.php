<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

final class AptitudData
{
    private const array ACTIVIDADES = ['cacao', 'platano', 'cerdos'];

    /** @return list<string> */
    public static function actividades(): array
    {
        return self::ACTIVIDADES;
    }

    public static function esActividadValida(string $act): bool
    {
        return in_array($act, self::ACTIVIDADES, true);
    }

    /** @return array<string, mixed>|null */
    public static function resumen(string $act): ?array
    {
        return self::leer("aptitud_{$act}_resumen.json");
    }

    /** @return array<string, mixed>|null */
    public static function vereda(string $act, string $codigoVer): ?array
    {
        $porVereda = self::leer("aptitud_{$act}_por_vereda.json");

        return $porVereda[$codigoVer] ?? null;
    }

    /** @return array<string, mixed>|null */
    private static function leer(string $archivo): ?array
    {
        $ruta = "geo/{$archivo}";
        if (! Storage::disk('public')->exists($ruta)) {
            return null;
        }

        return json_decode((string) Storage::disk('public')->get($ruta), true);
    }
}
