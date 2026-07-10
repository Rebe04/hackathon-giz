import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { AVISO_IA } from './aptitud';
import { parseMarkdown, spansAText } from './markdown';

const VERDE = [26, 122, 26];

/**
 * Genera y descarga un PDF profesional del informe: banda de encabezado,
 * datos de la entidad (predio o vereda), captura del mapa (con el punto,
 * la vereda resaltada y la tarjeta), los puntos a favor, el diagnóstico IA
 * y, en el pie de cada página, el aviso de uso de IA + numeración.
 */
export async function exportarInformePDF({
    titulo,
    subtitulo = '',
    metaLinea = '',
    ventajas = [],
    informeTexto = '',
    archivo = 'informe.pdf',
}) {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 40;
    const contentW = pageW - margin * 2;
    const limiteY = pageH - 54; // reserva para el pie

    let y = 92;
    const saltoSiHaceFalta = (alto) => {
        if (y + alto > limiteY) {
            doc.addPage();
            y = margin;
        }
    };

    // --- Encabezado (banda verde) ---
    doc.setFillColor(...VERDE);
    doc.rect(0, 0, pageW, 66, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Informe de Aptitud Productiva', margin, 32);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('San Martín de los Llanos (Meta)' + (metaLinea ? ' · ' + metaLinea : ''), margin, 50);

    // --- Título de la entidad ---
    doc.setTextColor(20, 20, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(titulo, margin, y);
    y += 18;
    if (subtitulo) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(90, 90, 90);
        doc.text(doc.splitTextToSize(subtitulo, contentW), margin, y);
        y += 16;
    }
    y += 6;

    // --- Mapa (captura del contenedor Leaflet) ---
    const mapEl = document.querySelector('.leaflet-container');
    if (mapEl) {
        try {
            const canvas = await html2canvas(mapEl, {
                useCORS: true,
                backgroundColor: '#e5e7eb',
                scale: 2,
                logging: false,
            });
            let imgW = contentW;
            let imgH = (canvas.height * imgW) / canvas.width;
            const maxH = 250;
            if (imgH > maxH) {
                imgH = maxH;
                imgW = (canvas.width * imgH) / canvas.height;
            }
            saltoSiHaceFalta(imgH + 12);
            doc.addImage(canvas.toDataURL('image/png'), 'PNG', margin, y, imgW, imgH);
            doc.setDrawColor(200);
            doc.rect(margin, y, imgW, imgH);
            y += imgH + 18;
        } catch (e) {
            // Si la captura falla (p. ej. un tile sin CORS), seguimos sin el mapa.
        }
    }

    // --- Puntos a favor ---
    if (ventajas.length) {
        saltoSiHaceFalta(24);
        doc.setTextColor(20, 20, 20);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('Puntos a favor', margin, y);
        y += 16;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(40, 40, 40);
        ventajas.forEach((v) => {
            const lineas = doc.splitTextToSize('•  ' + v, contentW - 8);
            saltoSiHaceFalta(lineas.length * 13 + 2);
            doc.text(lineas, margin + 4, y);
            y += lineas.length * 13 + 2;
        });
        y += 12;
    }

    // --- Diagnóstico generado por IA ---
    if (informeTexto) {
        saltoSiHaceFalta(24);
        doc.setTextColor(20, 20, 20);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text('Diagnóstico generado', margin, y);
        y += 16;
        doc.setTextColor(30, 30, 30);
        // Renderiza el markdown como bloques (encabezados en negrita, listas y
        // párrafos), igual que en pantalla, en vez de volcar los asteriscos crudos.
        parseMarkdown(informeTexto).forEach((b) => {
            const texto = spansAText(b.spans);
            if (texto === '') return;

            if (b.type === 'heading') {
                y += 4;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(11);
                doc.setTextColor(...VERDE);
                doc.splitTextToSize(texto, contentW).forEach((ln) => {
                    saltoSiHaceFalta(15);
                    doc.text(ln, margin, y);
                    y += 15;
                });
                doc.setTextColor(30, 30, 30);
                y += 2;
                return;
            }

            if (b.type === 'ordered' || b.type === 'bullet') {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(10.5);
                const marca = `${b.marker} `;
                const sangria = doc.getTextWidth(marca);
                doc.splitTextToSize(texto, contentW - sangria - 6).forEach((ln, idx) => {
                    saltoSiHaceFalta(14);
                    if (idx === 0) doc.text(marca, margin + 4, y);
                    doc.text(ln, margin + 4 + sangria, y);
                    y += 14;
                });
                y += 2;
                return;
            }

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10.5);
            doc.splitTextToSize(texto, contentW).forEach((ln) => {
                saltoSiHaceFalta(14);
                doc.text(ln, margin, y);
                y += 14;
            });
            y += 6;
        });
    }

    // --- Pie: aviso IA + numeración en todas las páginas ---
    const total = doc.getNumberOfPages();
    const avisoLineas = doc.splitTextToSize(AVISO_IA, contentW - 70);
    for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        doc.setDrawColor(220);
        doc.line(margin, pageH - 40, pageW - margin, pageH - 40);
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(avisoLineas, margin, pageH - 28);
        doc.setFont('helvetica', 'normal');
        doc.text(`Página ${i} de ${total}`, pageW - margin, pageH - 16, { align: 'right' });
    }

    doc.save(archivo);
}
