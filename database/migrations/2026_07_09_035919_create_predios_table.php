<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('predios', function (Blueprint $table) {
            $table->id();
            $table->string('codigo_catastral', 50)->unique();
            $table->string('direccion')->nullable();
            $table->string('vereda_sector')->nullable();
            $table->string('tipo_suelo')->nullable();
            $table->string('cadena_datos_crudos')->nullable();
            $table->decimal('area_terreno', 12, 2)->default(0);
            $table->decimal('avaluo_catastral', 15, 2)->default(0);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('predios');
    }
};
