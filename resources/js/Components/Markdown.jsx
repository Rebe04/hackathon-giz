import { parseMarkdown } from '@/lib/markdown';

function Spans({ spans }) {
    return spans.map((s, i) => (s.bold ? <strong key={i}>{s.text}</strong> : <span key={i}>{s.text}</span>));
}

/**
 * Renderiza el informe (markdown) que devuelve la IA como HTML con estilo,
 * en lugar de mostrar los asteriscos crudos. Mismo parser que usa el PDF.
 */
export default function Markdown({ text, className = '' }) {
    const bloques = parseMarkdown(text);
    return (
        <div className={className}>
            {bloques.map((b, i) => {
                if (b.type === 'heading') {
                    return (
                        <h4 key={i} className="mb-1 mt-3 font-semibold text-gray-900 first:mt-0">
                            <Spans spans={b.spans} />
                        </h4>
                    );
                }
                if (b.type === 'ordered' || b.type === 'bullet') {
                    return (
                        <div key={i} className="mb-1 flex gap-2">
                            <span className="shrink-0 text-gray-400">{b.marker}</span>
                            <span><Spans spans={b.spans} /></span>
                        </div>
                    );
                }
                return (
                    <p key={i} className="mb-2 leading-relaxed">
                        <Spans spans={b.spans} />
                    </p>
                );
            })}
        </div>
    );
}
