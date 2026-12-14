/** Builds the PDF summary. Text stays selectable; charts and maps are embedded as images. */
const INK = [23, 36, 47];
const MUTED = [95, 111, 124];
const M = 18;
const WIDTH = 210 - 2 * M;

/** The built-in PDF fonts cover Latin-1 only, so a few symbols need plain equivalents. */
const plain = (s) => String(s ?? '').replace(/[−‑]/g, '-').replace(/∞/g, 'inf').replace(/→/g, ' -> ').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[^\x20-\x7e\xa0-\xff–—…\n]/g, '?');

const imageSize = (url) => new Promise((resolve, reject) => {
  const i = new Image();
  i.onload = () => resolve({ w: i.naturalWidth, h: i.naturalHeight });
  i.onerror = () => reject(new Error('A report image could not be read.'));
  i.src = url;
});

/**
 * report: { title, author, studyArea, findings, isSample, results: [[label, value, source]], datasets: [[...]], log: [[...]],
 *           methods: [[title, text]], limitations: [text], images: [{ title, url, caption }] }
 */
export async function buildPdf(report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setProperties({ title: plain(report.title), author: plain(report.author) });
  let y = M;

  const room = (h) => { if (y + h > 297 - M) { doc.addPage(); y = M; } };
  const text = (s, { size = 10, style = 'normal', color = INK, gap = 2, indent = 0 } = {}) => {
    doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
    const lh = size * 0.46;
    for (const line of doc.splitTextToSize(plain(s), WIDTH - indent)) { room(lh); doc.text(line, M + indent, y + lh * 0.75); y += lh; }
    y += gap;
  };
  const heading = (s) => { room(18); y += 4; text(s, { size: 13, style: 'bold', gap: 2 }); };
  const table = (head, body) => {
    autoTable(doc, { startY: y, margin: { left: M, right: M, top: M, bottom: M }, head: [head.map(plain)], body: body.map((r) => r.map(plain)), rowPageBreak: 'avoid', columnStyles: head[0] === 'Date' ? { 0: { cellWidth: 22 } } : {}, styles: { fontSize: 8, cellPadding: 1.6, textColor: INK, overflow: 'linebreak' }, headStyles: { fillColor: [20, 32, 43], textColor: 255 }, alternateRowStyles: { fillColor: [245, 247, 249] } });
    y = doc.lastAutoTable.finalY + 4;
  };

  text(report.title, { size: 17, style: 'bold', gap: 3 });
  text(`Study area: ${report.studyArea}`, { color: MUTED, gap: 0.5 });
  text(`${report.author ? `Prepared by ${report.author}. ` : ''}Generated on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`, { color: MUTED, gap: 3 });
  if (report.isSample) text('SAMPLE: at least one dataset is marked as sample data. This is not a research result.', { style: 'bold', color: [148, 37, 28] });

  heading('Results');
  table(['Figure', 'Value', 'Source'], report.results);
  if (report.findings) { text('Interpretation by the author', { style: 'bold', gap: 1 }); text(report.findings); }
  text('Overlap between mining and tree-cover loss is spatial coincidence, and shared trends are correlation. Neither shows that mining caused the loss.', { style: 'italic' });

  for (const img of report.images) {
    const { w, h } = await imageSize(img.url);
    const scale = Math.min(WIDTH / w, 115 / h);
    room(h * scale + 12);
    text(img.title, { style: 'bold', gap: 1 });
    doc.addImage(img.url, 'PNG', M, y, w * scale, h * scale, undefined, 'FAST');
    y += h * scale + 2;
    text(img.caption || ' ', { size: 8, color: MUTED, gap: 3 });
  }

  heading('Datasets');
  if (report.datasets.length) table(['Name', 'Represents', 'Year', 'Source'], report.datasets); else text('No datasets were loaded.');
  heading('Processing methods');
  report.methods.forEach(([t, d]) => { text(t, { style: 'bold', gap: 0.3 }); text(d); });
  if (report.log.length) { room(30); text('Analyses run in this workspace', { style: 'bold', gap: 1 }); table(['Date', 'Operation', 'Inputs', 'Settings', 'Outcome'], report.log); }
  heading('Limitations');
  report.limitations.forEach((l) => text(`–  ${l}`, { gap: 1 }));

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED);
    doc.text(`Page ${i} of ${pages}`, 210 - M, 297 - 9, { align: 'right' });
  }
  return doc.output('blob');
}
