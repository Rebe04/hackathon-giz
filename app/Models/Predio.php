<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

final class Predio extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'codigo_catastral',
        'direccion',
        'vereda_sector',
        'tipo_suelo',
        'cadena_datos_crudos',
        'area_terreno',
        'avaluo_catastral',
        'zona_predial',
        'vereda_normalizada',
        'codigo_ver',
        'latitud',
        'longitud',
    ];

    /**
     * The attributes that should be cast.
     *
     * @var array<string, string>
     */
    protected $casts = [
        'area_terreno' => 'decimal:2',
        'avaluo_catastral' => 'decimal:2',
        'latitud' => 'decimal:7',
        'longitud' => 'decimal:7',
    ];

    /**
     * Decodifica la clasificación urbano/rural desde el dígito de zona
     * del código catastral (substr posición 5, largo 2): '01' = urbano.
     */
    public static function zonaDesdeCodigo(string $codigo): string
    {
        return substr($codigo, 5, 2) === '01' ? 'urbano' : 'rural';
    }
}
