import { ACTIVIDADES } from '@/lib/aptitud';

export default function SelectorActividad({ actividad, onCambiar }) {
    return (
        <div className="flex gap-2">
            {ACTIVIDADES.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    onClick={() => onCambiar(a.id)}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                        actividad === a.id
                            ? 'bg-green-700 text-white'
                            : 'bg-white text-gray-700 ring-1 ring-gray-300 hover:bg-gray-50'
                    }`}
                >
                    <span className="mr-1">{a.emoji}</span>{a.label}
                </button>
            ))}
        </div>
    );
}
