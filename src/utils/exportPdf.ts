import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { formatDateISO } from './formatters';

/**
 * Exports the dedicated RTL A4 <PdfReportTemplate /> sections to a crisp multi-page PDF.
 * Never calls jsPDF.text() on Hebrew strings, guaranteeing 100% accurate Hebrew BiDi rendering.
 */
export async function exportReportToPdf(container: HTMLElement): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const pageElements = Array.from(
    container.querySelectorAll<HTMLElement>('[data-pdf-page]')
  );

  if (pageElements.length === 0) {
    throw new Error('לא נמצאו עמודים לייצוא בדוח ה-PDF');
  }

  // Temporarily make container renderable off-screen at full opacity for clean capture
  const prevStyle = container.getAttribute('style') ?? '';
  const prevClass = container.className;

  container.className = 'fixed top-0 left-0 z-[-1] pointer-events-none';
  container.style.opacity = '1';
  container.style.visibility = 'visible';

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = 210;
    const pageHeightMm = 297;

    for (let i = 0; i < pageElements.length; i++) {
      const el = pageElements[i];
      const dataUrl = await toPng(el, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: true,
      });

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }

      const imgProps = pdf.getImageProperties(dataUrl);
      const imgRatio = imgProps.width / imgProps.height;
      let renderW = pageWidthMm;
      let renderH = renderW / imgRatio;

      if (renderH > pageHeightMm) {
        renderH = pageHeightMm;
        renderW = renderH * imgRatio;
      }

      const xOffset = (pageWidthMm - renderW) / 2;
      pdf.addImage(dataUrl, 'PNG', xOffset, 0, renderW, renderH, undefined, 'FAST');
    }

    pdf.save(`financial-report-${formatDateISO()}.pdf`);
  } finally {
    container.className = prevClass;
    container.setAttribute('style', prevStyle);
  }
}
