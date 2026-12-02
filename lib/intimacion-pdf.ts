import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const formatMoney = (val: number) =>
  `$${(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function generarIntimacionVerificacionPDF(v: {
  archivoOrigen: string;
  nombre_oficial: string;
  cuit_escribano: string;
  nro_registro: number;
  nro_escritura: number;
  codigo_dj: number;
  fecha_acto: string;
  fecha_vto: string | null;
  arancel_tip: number;
  arancel_calculado: number;
  nivelRiesgo: string;
  estado: string;
  motivos_riesgo: string;
  observacion: string | null;
}) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(119, 31, 63);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('COLEGIO DE ESCRIBANOS DE LA PROVINCIA DE SALTA', pageWidth / 2, 11, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Caja de Previsión Social — Notificación de Observación / Intimación Arancelaria', pageWidth / 2, 19, { align: 'center' });

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(10);
  const hoy = new Date().toLocaleDateString('es-AR');
  doc.text(`Salta, ${hoy}`, pageWidth - 15, 36, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text(`Escribano/a: ${v.nombre_oficial}`, 15, 44);
  doc.setFont('helvetica', 'normal');
  doc.text(`CUIT: ${v.cuit_escribano}   |   Registro Notarial N°: ${v.nro_registro}`, 15, 51);
  doc.text(`DJ N°: ${v.nro_escritura} / Código: ${v.codigo_dj}   |   Fecha de Acto: ${v.fecha_acto}`, 15, 58);
  doc.text(`Archivo Origen: ${v.archivoOrigen}`, 15, 65);

  const diferencia = Math.abs((v.arancel_tip || 0) - (v.arancel_calculado || 0));

  autoTable(doc, {
    startY: 73,
    head: [['Concepto', 'Importe / Valor']],
    body: [
      ['Arancel Declarado (PDF)', formatMoney(v.arancel_tip)],
      ['Arancel Teórico Calculado (Sistema)', formatMoney(v.arancel_calculado)],
      ['Diferencia Detectada', formatMoney(diferencia)],
      ['Nivel de Riesgo / Estado', `${v.nivelRiesgo} / ${v.estado}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [119, 31, 63], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  const afterTableY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 10 : 120;

  doc.setFont('helvetica', 'bold');
  doc.text('Detalle de Inconsistencias / Motivos de Auditoría:', 15, afterTableY);
  doc.setFont('helvetica', 'normal');

  const motivos = (v.motivos_riesgo || '').split(' | ').filter(Boolean);
  let cursorY = afterTableY + 7;
  motivos.forEach((m) => {
    const lines = doc.splitTextToSize(`• ${m}`, pageWidth - 30);
    doc.text(lines, 15, cursorY);
    cursorY += lines.length * 5 + 2;
  });

  if (v.observacion) {
    cursorY += 4;
    doc.setFont('helvetica', 'bold');
    doc.text('Observaciones del Auditor:', 15, cursorY);
    cursorY += 6;
    doc.setFont('helvetica', 'normal');
    const obsLines = doc.splitTextToSize(v.observacion, pageWidth - 30);
    doc.text(obsLines, 15, cursorY);
    cursorY += obsLines.length * 5 + 4;
  }

  cursorY += 8;
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  const notaPie = doc.splitTextToSize(
    'Se solicita regularizar la declaración jurada o presentar el descargo correspondiente ante la Caja de Previsión Social dentro de los 5 (cinco) días hábiles de recibida la presente notificación.',
    pageWidth - 30
  );
  doc.text(notaPie, 15, cursorY);

  doc.save(`Intimacion_Reg${v.nro_registro}_DJ${v.nro_escritura || 'SN'}.pdf`);
}

export function generarIntimacionAportePDF(
  e: {
    nombre: string;
    matricula: string;
    cuit: string | null;
    categoria: string;
    totalAportado: number;
    montoMinimo: number;
    diferencia: number;
    porcentajeCumplimiento: number;
    enMora: boolean;
    djsFueraDeTerminoCount?: number;
  },
  tipo: 'cumplimiento' | 'mora'
) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(119, 31, 63);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('COLEGIO DE ESCRIBANOS DE LA PROVINCIA DE SALTA', pageWidth / 2, 11, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(
    tipo === 'mora'
      ? 'Caja de Previsión Social — Intimación por Pagos Fuera de Término (Mora)'
      : 'Caja de Previsión Social — Notificación de Saldo Pendiente de Aporte Mínimo',
    pageWidth / 2,
    19,
    { align: 'center' }
  );

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(10);
  doc.text(`Salta, ${new Date().toLocaleDateString('es-AR')}`, pageWidth - 15, 36, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text(`Escribano/a: ${e.nombre}`, 15, 45);
  doc.setFont('helvetica', 'normal');
  doc.text(`Matrícula: ${e.matricula}   |   CUIT: ${e.cuit || 'S/D'}   |   Categoría: ${e.categoria}`, 15, 52);

  autoTable(doc, {
    startY: 62,
    head: [['Concepto Previsional', 'Valor']],
    body: [
      ['Mínimo Exigido (Categoría ' + e.categoria + ')', formatMoney(e.montoMinimo)],
      ['Total Aportado (Rubros B + C + D)', formatMoney(e.totalAportado)],
      ['Saldo Faltante', formatMoney(Math.abs(e.diferencia))],
      ['Porcentaje de Cumplimiento', `${e.porcentajeCumplimiento.toFixed(1)}%`],
      ['DJ Pagadas Fuera de Término (Pago > Vto.)', String(e.djsFueraDeTerminoCount ?? 0)],
      ['Situación', e.enMora ? 'MORA POR PAGO FUERA DE TÉRMINO' : 'PENDIENTE DE INTEGRACIÓN'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [119, 31, 63], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9, cellPadding: 3 },
  });

  const afterY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 12 : 120;
  doc.setFontSize(9.5);
  const texto = doc.splitTextToSize(
    'Por medio de la presente se le notifica el estado actual de su cuenta corriente previsional a fin de que integre el saldo pendiente dentro del plazo reglamentario vigente, evitando recargos o observaciones en futuras inspecciones de registro.',
    pageWidth - 30
  );
  doc.text(texto, 15, afterY);

  doc.save(`Intimacion_Aporte_Mat${e.matricula}.pdf`);
}
