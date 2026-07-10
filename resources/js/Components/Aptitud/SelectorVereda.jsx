export default function SelectorVereda({ veredas, valor, onSeleccionar }) {
    return (
        <select
            value={valor || ''}
            onChange={(e) => {
                const cod = e.target.value;
                if (!cod) {
                    onSeleccionar(null);
                    return;
                }
                const v = veredas.find((x) => x.codigo_ver === cod);
                onSeleccionar(v ? { codigo_ver: v.codigo_ver, nombre_ver: v.nombre_ver } : null);
            }}
            className="w-full rounded border-gray-300 text-sm"
        >
            <option value="">— Elegir una vereda —</option>
            {veredas.map((v) => (
                <option key={v.codigo_ver} value={v.codigo_ver}>
                    {v.nombre_ver}
                </option>
            ))}
        </select>
    );
}
