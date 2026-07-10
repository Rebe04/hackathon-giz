<?php

use App\Http\Controllers\AptitudController;
use App\Http\Controllers\InformeController;
use App\Http\Controllers\PredioController;
use App\Http\Controllers\ProfileController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', [AptitudController::class, 'home'])->name('home');
Route::get('/api/vereda/{codigoVer}', [AptitudController::class, 'vereda'])->name('aptitud.vereda');
Route::get('/api/predio/{termino}', [AptitudController::class, 'predio'])->name('aptitud.predio');
Route::post('/informe', [InformeController::class, 'generar'])->name('informe.generar');

Route::get('/buscar', [PredioController::class, 'index'])->name('predios.index');
Route::get('/predios/{predio}', [PredioController::class, 'show'])->name('predios.show');
Route::post('/predios/{predio}/consultar-ia', [PredioController::class, 'consultarIA'])
    ->name('predios.consultar-ia');

Route::get('/dashboard', function () {
    return Inertia::render('Dashboard');
})->middleware(['auth', 'verified'])->name('dashboard');

Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');
});

require __DIR__.'/auth.php';
