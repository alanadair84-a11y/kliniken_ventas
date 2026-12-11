// Genera los PDF de reportes en el mismo teléfono (sin servidor) y los comparte o descarga.
import { prettyDate } from './reports';
import { mapsLink } from './utils';

const TEAL: [number, number, number] = [54, 123, 138];
const GRAY: [number, number, number] = [107, 114, 128];
const DARK: [number, number, number] = [17, 24, 39];

// La fuente estándar del PDF no trae emojis ni flechas: los quitamos para que no salgan símbolos raros
const clean = (s: any) => String(s ?? '')
  .replace(/[➜→]/g, '>').replace(/[✔✓]/g, '').replace(/[✖✕]/g, 'x').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-')
  .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '').replace(/[ \t]+/g, ' ').trim();

async function newDoc(orientation: 'portrait' | 'landscape') {
  const { jsPDF } = await import('jspdf');
  return new jsPDF({ orientation, unit: 'mm', format: 'letter' });
}

export async function deliver(doc: any, fileName: string) {
  const blob: Blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  const nav: any = navigator;
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try { await nav.share({ files: [file], title: fileName }); return 'shared'; }
    catch (e: any) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  doc.save(fileName);
  return 'saved';
}

// ---------- Reporte del día ----------
export async function dayReportPdf(data: any, opts: { title: string; vendorsLabel: string; showLocations: boolean; multiVendor: boolean }) {
  const doc = await newDoc('portrait');
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14;
  let y = 0;
  const ensure = (h: number) => { if (y + h > H - 14) { footer(); doc.addPage(); y = 16; } };
  const footer = () => {
    doc.setFontSize(8); doc.setTextColor(...GRAY);
    doc.text(`Kliniken · ${clean(opts.title)} · generado ${new Date().toLocaleString('es-MX')}`, M, H - 7);
    doc.text(`Página ${doc.getNumberOfPages()}`, W - M, H - 7, { align: 'right' });
  };

  // Encabezado
  doc.setFillColor(...TEAL); doc.rect(0, 0, W, 30, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('REPORTE DEL DÍA', M, 13);
  doc.setFontSize(11); doc.setFont('helvetica', 'normal');
  doc.text(clean(prettyDate(data.date)), M, 20);
  doc.text(clean(opts.vendorsLabel), M, 26);
  y = 38;

  // Resumen
  const s = data.summary;
  const boxes = [['Programadas', s.total, DARK], ['Realizadas', s.completed, [22, 163, 74]], ['Perdidas', s.missed, [220, 38, 38]], ['Pendientes', s.pending, [37, 99, 235]]];
  const bw = (W - 2 * M - 3 * 4) / 4;
  boxes.forEach(([label, n, color]: any, i) => {
    const x = M + i * (bw + 4);
    doc.setDrawColor(229, 231, 235); doc.setFillColor(249, 250, 251); doc.roundedRect(x, y, bw, 20, 2, 2, 'FD');
    doc.setTextColor(...color); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(String(n), x + bw / 2, y + 10, { align: 'center' });
    doc.setTextColor(...GRAY); doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.text(label.toUpperCase(), x + bw / 2, y + 16, { align: 'center' });
  });
  y += 26;
  doc.setFontSize(10); doc.setTextColor(...DARK);
  doc.text(`Visitas: ${s.visits}   ·   Llamadas: ${s.calls}   ·   Tareas: ${s.tasks}   ·   Seguimientos agendados: ${s.followUps}   ·   Clientes nuevos: ${s.newClients}`, M, y);
  y += 8;

  // Detalle por hora
  const section = (t: string) => { ensure(12); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...TEAL); doc.text(t, M, y); doc.setDrawColor(...TEAL); doc.line(M, y + 1.5, W - M, y + 1.5); y += 7; };
  section('Detalle del día');
  if (!data.rows.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(...GRAY); doc.text('Sin actividades en este día.', M, y); y += 8; }
  const statusColor = { completed: [22, 163, 74], missed: [220, 38, 38], scheduled: [37, 99, 235] };
  for (const r of data.rows) {
    ensure(16);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(...DARK);
    doc.text(clean(`${r.time || '--:--'}  ${r.type} · ${r.client}`), M, y, { maxWidth: W - 2 * M - 30 });
    doc.setTextColor(...(statusColor[r.statusKey] || GRAY)); doc.text(clean(r.status).toUpperCase(), W - M, y, { align: 'right' });
    y += 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    if (opts.multiVendor && r.vendor) { doc.setTextColor(...GRAY); doc.text(clean(`Responsable: ${r.vendor}`), M + 4, y); y += 4.5; }
    for (const n of r.notes) {
      const prefix = `${n.time ? n.time + ' ' : ''}${n.kind === 'plan' ? 'Objetivo' : n.kind === 'close' ? 'Cierre' : 'Nota'}${n.name ? ' (' + n.name + ')' : ''}: `;
      const lines = doc.splitTextToSize(clean(prefix + n.text), W - 2 * M - 6);
      ensure(lines.length * 4.2 + 1);
      doc.setTextColor(...DARK); doc.text(lines, M + 4, y); y += lines.length * 4.2;
      if (opts.showLocations && n.loc && (n.loc.lat !== undefined || n.loc.url)) {
        const url = n.loc.url || mapsLink(Number(n.loc.lat).toFixed(6), Number(n.loc.lng).toFixed(6));
        doc.setTextColor(234, 88, 12); doc.textWithLink(`Ubicación${n.loc.acc ? ' ±' + n.loc.acc + ' m' : ''} (abrir mapa)`, M + 8, y, { url }); y += 4.2;
      } else if (opts.showLocations && n.loc?.error) {
        doc.setTextColor(217, 119, 6); doc.text(clean(`Sin GPS: ${n.loc.error}`), M + 8, y); y += 4.2;
      }
    }
    for (const f of r.followUps) { ensure(5); doc.setTextColor(...TEAL); doc.text(clean(`> Seguimiento: ${f}`), M + 4, y); y += 4.5; }
    doc.setDrawColor(229, 231, 235); doc.line(M, y, W - M, y); y += 5;
  }

  // Pendientes de mañana
  section(`Agenda de mañana (${clean(prettyDate(data.tomorrow))})`);
  if (!data.next.length) { doc.setFont('helvetica', 'italic'); doc.setFontSize(10); doc.setTextColor(...GRAY); doc.text('Nada agendado todavía.', M, y); y += 6; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  for (const n of data.next) {
    const lines = doc.splitTextToSize(clean(`${n.time || '--:--'}  ${n.type} · ${n.client}${opts.multiVendor && n.vendor ? ' · ' + n.vendor : ''}${n.plan ? ' — ' + n.plan : ''}`), W - 2 * M - 4);
    ensure(lines.length * 4.4 + 1); doc.setTextColor(...DARK); doc.text(lines, M + 2, y); y += lines.length * 4.4 + 1;
  }
  footer();
  return doc;
}

// ---------- Foco de mañana: tarjeta táctica, 2 por hoja (media carta) ----------
function focusHalf(doc: any, x0: number, card: any | null) {
  const H = doc.internal.pageSize.getHeight();
  const w = doc.internal.pageSize.getWidth() / 2 - 16, x = x0 + 8;
  let y = 12;
  const [Y, Mo, D] = card ? card.date.split('-') : ['', '', ''];
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...DARK); doc.text('FOCO DIARIO', x, y);
  doc.setFontSize(7); doc.setTextColor(...GRAY); doc.text('[TARJETA TÁCTICA]', x + 37, y);
  doc.setFontSize(8); doc.setTextColor(...DARK);
  doc.text(`Día: ${D || '____'}   Mes: ${Mo || '____'}   ${card ? clean(card.vendor) : 'Nombre: __________'}`, x + w, y, { align: 'right' });
  doc.setDrawColor(...DARK); doc.setLineWidth(0.6); doc.line(x, y + 2, x + w, y + 2); doc.setLineWidth(0.2);
  y += 6;

  const box = (title: string, hint: string, h: number, fill: [number, number, number], stroke: [number, number, number], color: [number, number, number]) => {
    doc.setFillColor(...fill); doc.setDrawColor(...stroke); doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...color); doc.text(title, x + 3, y + 5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.text(hint, x + w - 3, y + 5, { align: 'right' });
    doc.setDrawColor(...stroke); doc.line(x, y + 7, x + w, y + 7);
  };

  // 3 innegociables
  box('LAS 3 TAREAS INNEGOCIABLES', 'Si completo estas, gané el día', 30, [254, 242, 242], [252, 165, 165], [153, 27, 27]);
  for (let i = 0; i < 3; i++) {
    const ry = y + 13 + i * 7;
    doc.setDrawColor(153, 27, 27); doc.roundedRect(x + 3, ry - 3.2, 3.6, 3.6, 0.6, 0.6);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(153, 27, 27); doc.text(String(i + 1), x + 8.5, ry);
    const t = card?.top[i];
    doc.setDrawColor(209, 213, 219); doc.line(x + 12, ry + 1, x + w - 3, ry + 1);
    if (t) {
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK); doc.setFontSize(7.5);
      doc.text(clean(t.label), x + 12, ry - 0.3, { maxWidth: w - 16 });
      if (t.why?.length) { doc.setFontSize(5.5); doc.setTextColor(...GRAY); doc.text(clean(t.why.join(' · ')), x + w - 3, ry + 3.3, { align: 'right' }); }
    }
  }
  y += 33;

  // Bloques
  box('BLOQUES DE TRABAJO PROFUNDO', 'Ciclos 35-45 min sin pantalla ajena', 7 + 4 * 7.5 + 2, [239, 246, 255], [147, 197, 253], [30, 64, 175]);
  (card?.blocks || [['09:00', '10:30'], ['11:00', '12:30'], ['14:30', '16:00'], ['16:30', '18:00']].map(([from, to]) => ({ from, to, items: [] }))).forEach((b: any, i: number) => {
    const ry = y + 12 + i * 7.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(37, 99, 235); doc.text(`${b.from} - ${b.to}`, x + 3, ry);
    doc.setDrawColor(191, 219, 254); doc.line(x + 24, ry - 4.5, x + 24, ry + 2.5); doc.line(x, ry + 2.5, x + w, ry + 2.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...DARK);
    if (b.items.length) doc.text(clean(b.items.join(' | ')), x + 26, ry, { maxWidth: w - 38 });
    doc.setDrawColor(156, 163, 175); doc.circle(x + w - 8, ry - 1, 1.3); doc.circle(x + w - 4, ry - 1, 1.3);
  });
  y += 7 + 4 * 7.5 + 5;

  // Ideas
  const closeH = 16;
  const ideasH = H - 10 - closeH - 4 - y;
  box('DESCARGA DE IDEAS DIFUSAS & DISTRACCIONES', 'Escribe aquí y NO cambies de ventana', ideasH, [250, 245, 255], [216, 180, 254], [107, 33, 168]);
  let iy = y + 13;
  if (card?.outside?.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...GRAY);
    doc.text(clean('Fuera de bloque: ' + card.outside.join(' | ')), x + 3, iy, { maxWidth: w - 6 }); iy += 8;
  }
  doc.setDrawColor(216, 180, 254); doc.setLineDashPattern([1, 1], 0);
  for (let ly = iy + 6; ly < y + ideasH - 3; ly += 9) doc.line(x + 2, ly, x + w - 2, ly);
  doc.setLineDashPattern([], 0);
  y += ideasH + 4;

  // Cierre
  box('CIERRE Y RENDICIÓN DE CUENTAS', 'Al vaciar la hoja en digital', closeH, [240, 253, 244], [134, 239, 172], [22, 101, 52]);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...DARK);
  doc.text('Foco:', x + 3, y + 12.5);
  for (let i = 1; i <= 5; i++) { doc.setDrawColor(22, 163, 74); doc.rect(x + 10 + (i - 1) * 5, y + 9.6, 4, 4); doc.setTextColor(22, 101, 52); doc.text(String(i), x + 11.3 + (i - 1) * 5, y + 12.7); }
  if (card) {
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK);
    doc.text(clean(`Día anterior: ${card.closing.done} de ${card.closing.total} realizadas · ${card.closing.carried} por pasar`), x + w - 3, y + 12.5, { align: 'right' });
  }
}

export async function focusPdf(cards: any[]) {
  const doc = await newDoc('landscape');
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const list = cards.length % 2 ? [...cards, null] : cards; // la mitad sobrante queda como tarjeta en blanco
  for (let i = 0; i < list.length; i += 2) {
    if (i) doc.addPage();
    focusHalf(doc, 0, list[i]);
    focusHalf(doc, W / 2, list[i + 1]);
    doc.setDrawColor(203, 213, 225); doc.setLineDashPattern([2, 2], 0); doc.line(W / 2, 6, W / 2, H - 6); doc.setLineDashPattern([], 0);
    doc.setFontSize(6.5); doc.setTextColor(...GRAY); doc.text('Cortar o doblar aquí', W / 2 + 1.5, H / 2, { angle: 90 });
  }
  return doc;
}
