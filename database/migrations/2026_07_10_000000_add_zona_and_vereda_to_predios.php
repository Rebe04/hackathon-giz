<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('predios', function (Blueprint $table) {
            $table->string('zona_predial', 10)->default('rural')->after('vereda_sector');
            $table->string('vereda_normalizada')->nullable()->after('zona_predial');
            $table->string('codigo_ver', 20)->nullable()->after('vereda_normalizada');
            $table->index('zona_predial');
            $table->index('vereda_normalizada');
        });
    }

    public function down(): void
    {
        Schema::table('predios', function (Blueprint $table) {
            $table->dropIndex(['zona_predial']);
            $table->dropIndex(['vereda_normalizada']);
            $table->dropColumn(['zona_predial', 'vereda_normalizada', 'codigo_ver']);
        });
    }
};
