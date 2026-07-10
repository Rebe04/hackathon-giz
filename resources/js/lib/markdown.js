/**
 * Parser de markdown minimalista para el subconjunto que produce el informe de IA:
 * encabezados en negrita (**Título** o #), listas numeradas (`1.`) y viñetas
 * (`-`, `*`, `•`), párrafos y `**negrita**` en línea.
 *
 * Devuelve una lista de bloques normalizados que consumen tanto el componente
 * <Markdown> (pantalla) como el exportador de PDF, para renderizarlo igual en
 * ambos lados en vez de mostrar los asteriscos crudos.
 *
 * @typedef {{ text: string, bold: boolean }} Span
 * @typedef {{ type: 'heading'|'paragraph'|'ordered'|'bullet', spans: Span[], marker?: string }} Bloque
 */

/** Divide un texto en tramos normales y en negrita (`**...**`). */
export function parseInline(texto) {
    const spans = [];
    const re = /\*\*(.+?)\*\*/g;
    let ultimo = 0;
    let m;
    while ((m = re.exec(texto)) !== null) {
        if (m.index > ultimo) spans.push({ text: texto.slice(ultimo, m.index), bold: false });
        spans.push({ text: m[1], bold: true });
        ultimo = m.index + m[0].length;
    }
    if (ultimo < texto.length) spans.push({ text: texto.slice(ultimo), bold: false });
    return spans.length ? spans : [{ text: texto, bold: false }];
}

/**
 * @param {string} md
 * @returns {Bloque[]}
 */
export function parseMarkdown(md) {
    const lineas = String(md ?? '').replace(/\r\n/g, '\n').split('\n');
    const bloques = [];
    let parrafo = [];

    const cerrarParrafo = () => {
        if (parrafo.length) {
            bloques.push({ type: 'paragraph', spans: parseInline(parrafo.join(' ').trim()) });
            parrafo = [];
        }
    };

    for (const cruda of lineas) {
        const linea = cruda.trim();
        if (linea === '') { cerrarParrafo(); continue; }

        let m;
        // Encabezado markdown (#) o línea que es solo **negrita** (con : opcional).
        if ((m = linea.match(/^#{1,6}\s+(.*)$/))) {
            cerrarParrafo();
            bloques.push({ type: 'heading', spans: parseInline(m[1]) });
        } else if ((m = linea.match(/^\*\*(.+?)\*\*:?$/))) {
            cerrarParrafo();
            bloques.push({ type: 'heading', spans: parseInline(m[1]) });
        } else if ((m = linea.match(/^(\d+)[.)]\s+(.*)$/))) {
            cerrarParrafo();
            bloques.push({ type: 'ordered', marker: `${m[1]}.`, spans: parseInline(m[2]) });
        } else if ((m = linea.match(/^[-*•]\s+(.*)$/))) {
            cerrarParrafo();
            bloques.push({ type: 'bullet', marker: '•', spans: parseInline(m[1]) });
        } else {
            parrafo.push(linea);
        }
    }
    cerrarParrafo();
    return bloques;
}

/** Aplana los tramos de un bloque a texto plano (sin marcas de negrita). */
export function spansAText(spans) {
    return spans.map((s) => s.text).join('');
}
