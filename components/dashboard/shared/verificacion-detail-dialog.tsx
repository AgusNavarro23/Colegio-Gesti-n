'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import Swal from 'sweetalert2';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  FileText, Calendar, DollarSign, ListChecks, AlertTriangle,
  X, CheckCircle, CheckCircle2, XCircle, XCircle as XCircleIcon, User,
  Scale, Hash, TrendingUp, TrendingDown, AlertCircle, Info, PanelRightClose, PanelRightOpen, Download
} from 'lucide-react';
import { totalLiquidacion } from '@/lib/utils';
import { ConfirmarAprobacionDialog } from './confirmar-aprobacion-dialog';
import { generarIntimacionVerificacionPDF } from '@/lib/intimacion-pdf';

interface UserBrief {
  id: string;
  name: string | null;
  email: string;
}

interface Verificacion {
  id: string;
  archivoOrigen: string;
  nro_registro: number;
  cuit_escribano: string;
  nombre_oficial: string;
  fecha_acto: string;
  fecha_vto: string | null;
  fecha_pago?: string | null;
  tipo_pago: string;
  anio: number;
  nro_escritura: number;
  codigo_dj: number;
  arancel_tip: number;
  arancel_calculado: number;
  total_general: number;
  rubroA: number;
  rubroB: number;
  rubroC: number;
  rubroD: number;
  prioridad: string;
  nivelRiesgo: string;
  motivos_riesgo: string;
  observacion: string | null;
  estado: string;
  actos_resumen: string | null;
  detalles_arancel: string | null;
  pdfPath: string | null;
  observaciones: string | null;
  observaciones_pln: any;
  registroId: string | null;
  escribanoId: string | null;
  createdAt: string;
  createdBy: UserBrief | null;
  updatedBy: UserBrief | null;
}

interface VerificacionDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedItem: Verificacion | null;
  onUpdateEstado: (id: string, nuevoEstado: string, observacion?: string) => void;
  onConfirmAprobacion: (id: string, datos: any) => Promise<void>;
  isUpdating: boolean;
}

const formatMoney = (val: number) =>
  `$${(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getDiferencia = (v: Verificacion) => {
  if (v.arancel_calculado === 0) return 0;
  return ((Math.abs(v.arancel_tip - v.arancel_calculado) / v.arancel_calculado) * 100);
};

const parseDetalles = (detallesJson: string | null) => {
  if (!detallesJson) return [];
  try { return JSON.parse(detallesJson); } catch { return []; }
};

const parsePln = (plnJson: any) => {
  if (!plnJson) return null;
  try {
    return typeof plnJson === 'string' ? JSON.parse(plnJson) : plnJson;
  } catch { return null; }
};

const getNivelBadge = (nivel: string) => {
  switch (nivel) {
    case 'ROJO': return <Badge className="bg-red-600 text-white">ROJO</Badge>;
    case 'AMARILLO': return <Badge className="bg-yellow-500 text-black">AMARILLO</Badge>;
    case 'VERDE': return <Badge className="bg-green-600 text-white">VERDE</Badge>;
    default: return <Badge variant="outline">{nivel}</Badge>;
  }
};

const getEstadoBadge = (estado: string) => {
  switch (estado) {
    case 'APROBADA': return <Badge className="bg-emerald-600"><CheckCircle className="w-3 h-3 mr-1" /> Aprobada</Badge>;
    case 'APROBADA_AUTO': return <Badge className="bg-emerald-500"><CheckCircle2 className="w-3 h-3 mr-1" /> Auto-Aprobada</Badge>;
    case 'RECHAZADA': return <Badge className="bg-red-600"><XCircle className="w-3 h-3 mr-1" /> Rechazada</Badge>;
    case 'PENDIENTE_REVISION': return <Badge variant="outline" className="text-orange-600 border-orange-300 bg-orange-50"><AlertTriangle className="w-3 h-3 mr-1" /> Pendiente</Badge>;
    default: return <Badge variant="outline">{estado}</Badge>;
  }
};

export function VerificacionDetailDialog({ open, onOpenChange, selectedItem, onUpdateEstado, onConfirmAprobacion, isUpdating }: VerificacionDetailDialogProps) {
  const detailScrollRef = useRef<HTMLDivElement>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [showEmbeddedPdf, setShowEmbeddedPdf] = useState(true);

  useEffect(() => {
    if (open && detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
      setShowEmbeddedPdf(true);
    }
  }, [open]);

  const handleReject = useCallback(async (id: string) => {
    const { value: observacion } = await Swal.fire({
      title: 'Rechazar Verificacion',
      html: `
        <div class="text-left">
          <label class="block text-sm font-medium text-ink mb-2">Indique el motivo del rechazo:</label>
          <textarea id="observacion-rechazo" class="w-full px-3 py-2 border border-border rounded-md shadow-sm focus:ring-red-500 focus:border-red-500" rows="4" placeholder="Describa las observaciones..."></textarea>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Confirmar Rechazo',
      confirmButtonColor: '#9c2941',
      cancelButtonText: 'Cancelar',
      allowOutsideClick: false,
      allowEscapeKey: false,
      // Radix (dialog de detalle) deja <body> con pointer-events: none y el
      // contenedor de Swal hereda ese valor: sin este estilo en línea los clics
      // del modal de rechazo no llegan hasta cerrar el detalle.
      didOpen: () => {
        const container = Swal.getContainer() as HTMLElement | null;
        if (container) container.style.pointerEvents = 'auto';
      },
      preConfirm: () => {
        const input = document.getElementById('observacion-rechazo') as HTMLTextAreaElement;
        if (!input || !input.value.trim()) {
          Swal.showValidationMessage('Debe ingresar una observacion');
          return false;
        }
        return input.value.trim();
      }
    });

    if (observacion) {
      onUpdateEstado(id, 'RECHAZADA', observacion);
      onOpenChange(false);
    }
  }, [onUpdateEstado, onOpenChange]);

  const hasPdfPreview = Boolean(selectedItem?.pdfPath && showEmbeddedPdf);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTitle className="sr-only">Detalle de Verificacion</DialogTitle>
      <DialogContent className={`w-[96vw] max-w-[96vw] sm:max-w-[95vw] ${hasPdfPreview ? 'lg:max-w-7xl' : 'lg:max-w-5xl'} h-[90vh] sm:h-[88vh] flex flex-col p-0 overflow-hidden bg-white gap-0 [&>button]:hidden`}>
        {/* Header */}
        <div className="flex justify-between items-center px-4 sm:px-6 py-3 sm:py-4 border-b bg-[#4c4c4e] flex-none">
          <h2 className="text-base sm:text-xl font-semibold text-white flex items-center gap-2">
            <FileText className="w-5 h-5" /> Detalle de Verificacion
          </h2>
          <div className="flex items-center gap-2">
            {selectedItem?.pdfPath && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowEmbeddedPdf(prev => !prev)}
                className="text-white hover:bg-white/10 text-xs hidden lg:inline-flex"
              >
                {showEmbeddedPdf ? <PanelRightClose className="w-4 h-4 mr-1.5" /> : <PanelRightOpen className="w-4 h-4 mr-1.5" />}
                {showEmbeddedPdf ? 'Ocultar Visor PDF' : 'Mostrar Visor PDF'}
              </Button>
            )}
            <button onClick={() => onOpenChange(false)} className="p-2 text-white hover:bg-white/10 rounded-full transition-colors">
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        {selectedItem && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <div ref={detailScrollRef} className={`${hasPdfPreview ? 'lg:w-7/12 lg:border-r' : 'w-full'} flex-1 overflow-y-auto p-4 sm:p-6 bg-muted/30`}>
            {/* Info Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <Card className="shadow-sm">
                <CardContent className="p-4">
                  <p className="text-xs text-ink/70 uppercase mb-1">Escribano</p>
                  <p className="font-bold text-foreground">{selectedItem.nombre_oficial}</p>
                  <p className="text-sm text-ink">CUIT: {selectedItem.cuit_escribano}</p>
                </CardContent>
              </Card>
              <Card className="shadow-sm">
                <CardContent className="p-4">
                  <p className="text-xs text-ink/70 uppercase mb-1">Registro / Fecha</p>
                  <p className="font-bold text-foreground">N° {selectedItem.nro_registro}</p>
                  <p className="text-sm text-ink flex items-center gap-1"><Calendar className="w-3 h-3" /> {selectedItem.fecha_acto}</p>
                  <p className="text-xs text-ink/70 mt-2">DJ N° {selectedItem.nro_escritura} | Codigo: {selectedItem.codigo_dj}</p>
                </CardContent>
              </Card>
              <Card className="shadow-sm">
                <CardContent className="p-4">
                  <p className="text-xs text-ink/70 uppercase mb-1">Estado / Riesgo</p>
                  <div className="flex gap-2 mt-1">
                    {getEstadoBadge(selectedItem.estado)}
                    {getNivelBadge(selectedItem.nivelRiesgo)}
                  </div>
                  <p className="text-xs text-ink/70 mt-2">Ano: {selectedItem.anio} | Pago: {selectedItem.tipo_pago}</p>
                  {selectedItem.fecha_vto && <p className="text-xs text-ink/70">Vto: {selectedItem.fecha_vto}</p>}
                </CardContent>
              </Card>
            </div>

            {/* Comparativa Arancelaria */}
            <Card className="shadow-sm mb-6">
              <CardContent className="p-5">
                <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                  <DollarSign className="w-4 h-4" /> Comparativa Arancelaria
                </h3>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div className="bg-wine/5 p-4 rounded-lg">
                    <p className="text-sm text-wine">Arancel Declarado (PDF)</p>
                    <p className="text-2xl font-bold text-wine">{formatMoney(selectedItem.arancel_tip)}</p>
                  </div>
                  <div className="bg-ink/5 p-4 rounded-lg">
                    <p className="text-sm text-ink">Arancel Calculado (Sistema)</p>
                    <p className="text-2xl font-bold text-ink">{formatMoney(selectedItem.arancel_calculado)}</p>
                  </div>
                  <div className={`p-4 rounded-lg ${selectedItem.nivelRiesgo === 'ROJO' ? 'bg-red-50' : selectedItem.nivelRiesgo === 'AMARILLO' ? 'bg-yellow-50' : 'bg-green-50'}`}>
                    <p className={`text-sm ${selectedItem.nivelRiesgo === 'ROJO' ? 'text-red-600' : selectedItem.nivelRiesgo === 'AMARILLO' ? 'text-yellow-600' : 'text-green-600'}`}>Diferencia</p>
                    <p className={`text-2xl font-bold ${selectedItem.nivelRiesgo === 'ROJO' ? 'text-red-800' : selectedItem.nivelRiesgo === 'AMARILLO' ? 'text-yellow-800' : 'text-green-800'}`}>
                      {getDiferencia(selectedItem).toFixed(1)}%
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Detalle de Actos */}
            <Card className="shadow-sm mb-6">
              <CardContent className="p-5">
                <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                  <ListChecks className="w-4 h-4" /> Detalle de Actos
                </h3>
                {parseDetalles(selectedItem.detalles_arancel).length > 0 ? (
                  <Table>
                    <TableHeader className="bg-secondary">
                      <TableRow>
                        <TableHead>Codigo</TableHead>
                        <TableHead>Descripcion del Tramite</TableHead>
                        <TableHead className="text-right">Monto Declarado</TableHead>
                        <TableHead className="text-right">Honorario Calc.</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {parseDetalles(selectedItem.detalles_arancel).map((d: any, index: number) => (
                        <TableRow key={index} className="bg-white">
                          <TableCell className="font-medium">{d.arancelCodigo || d.codigo}</TableCell>
                          <TableCell>{d.descripcion}</TableCell>
                          <TableCell className="text-right text-ink">{formatMoney(d.monto)}</TableCell>
                          <TableCell className="text-right font-semibold text-primary">{formatMoney(d.arancelCalculado)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <p className="text-sm text-ink/70 text-center py-4">Sin detalles de actos disponibles.</p>
                )}
              </CardContent>
            </Card>

            {/* Análisis PLN o Texto Plano */}
            {(() => {
              const pln = parsePln(selectedItem.observaciones_pln);
              if (pln) {
                return (
                  <Card className="shadow-sm mb-6">
                    <CardContent className="p-5">
                      <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                        <Scale className="w-4 h-4" /> Análisis de Observaciones
                      </h3>

                      {/* Etapa 1: Intención Jurídica */}
                      {pln.intencion_juridica?.intencion_detectada && (
                        <div className="mb-4 p-3 bg-ink/5 rounded-lg border border-ink/20">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-medium text-ink text-sm">Eje 1: Intención Jurídica</span>
                            <Badge className="bg-ink text-white text-xs">
                              {pln.intencion_juridica.intencion_detectada}
                            </Badge>
                            <Badge className="bg-wine text-white text-xs">
                              {(pln.intencion_juridica.confianza * 100).toFixed(0)}%
                            </Badge>
                          </div>
                          {pln.intencion_juridica.es_exencion_fiscal && (
                            <Badge className="bg-yellow-500 text-black text-xs">Exención Fiscal</Badge>
                          )}
                        </div>
                      )}

                      {/* Etapa 2: Moneda Extranjera */}
                      {pln.montos_moneda_extranjera?.length > 0 && (
                        <div className="mb-4 p-3 bg-green-50 rounded-lg border border-green-200">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="font-medium text-green-900 text-sm">Eje 2: Moneda Extranjera</span>
                          </div>
                          {pln.montos_moneda_extranjera.map((m: any, i: number) => (
                            <div key={i} className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                              <div>
                                <p className="text-xs text-green-600">Monto</p>
                                <p className="font-medium text-green-900">
                                  USD {m.monto_numerico?.toLocaleString('es-AR')}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-green-600">Tipo Cambio BNA</p>
                                <p className="font-medium text-green-900">
                                  {formatMoney(m.cotizacion_bna)}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-green-600">Escribano</p>
                                <p className="font-medium text-green-900">
                                  {m.cotizacion_escribano ? formatMoney(m.cotizacion_escribano) : '—'}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-green-600">Diferencia</p>
                                {m.diferencia_porcentual != null ? (
                                  <p className={`font-medium flex items-center gap-1 ${
                                    m.diferencia_porcentual > 0 ? 'text-red-600' : 'text-green-600'
                                  }`}>
                                    {m.diferencia_porcentual > 0
                                      ? <TrendingUp className="w-3 h-3" />
                                      : <TrendingDown className="w-3 h-3" />
                                    }
                                    {m.diferencia_porcentual > 0 ? '+' : ''}{m.diferencia_porcentual}%
                                  </p>
                                ) : <p className="text-ash">—</p>}
                              </div>
                              <div className="col-span-2 sm:col-span-4 border-t border-green-200 pt-2 mt-1">
                                <p className="text-xs text-green-600">Total en Pesos</p>
                                <p className="font-bold text-green-900 text-base">
                                  {formatMoney(m.monto_en_pesos)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Etapa 3: Multiplicadores */}
                      {pln.multiplicadores?.cantidad_extraida > 0 && (
                        <div className="p-3 bg-wine/5 rounded-lg border border-wine/20">
                          <div className="flex items-center gap-2">
                            <Hash className="w-4 h-4 text-wine" />
                            <span className="font-medium text-wine text-sm">Eje 3: Multiplicadores</span>
                          </div>
                          <p className="text-sm text-wine mt-1">
                            {pln.multiplicadores.entidad}: {pln.multiplicadores.fuente}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              }
              if (selectedItem.observaciones) {
                return (
                  <Card className="shadow-sm mb-6">
                    <CardContent className="p-5">
                      <h3 className="font-semibold text-foreground mb-2 flex items-center gap-2">
                        <FileText className="w-4 h-4" /> Observaciones
                      </h3>
                      <div className="bg-muted border border-border rounded-lg p-3">
                        <p className="text-sm text-ink whitespace-pre-wrap">{selectedItem.observaciones}</p>
                      </div>
                    </CardContent>
                  </Card>
                );
              }
              return null;
            })()}

            {/* Resumen de Liquidacion */}
            <div className="flex justify-end mb-6">
              <Card className="shadow-sm border-border md:w-96">
                <CardContent className="p-5 space-y-3">
                  <h4 className="font-semibold text-foreground border-b pb-2 mb-3">Resumen de Liquidacion</h4>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Arancel Tipificado:</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedItem.arancel_tip)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Total Rubro A:</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedItem.rubroA)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Aporte Col. (Rubro B 12%):</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedItem.rubroB)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Caja Jubilacion (Rubro C 7%):</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedItem.rubroC)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-ink">Fijo (Rubro D):</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedItem.rubroD)}</span>
                  </div>
                  <div className="h-px bg-ash/30 my-3"></div>
                  <div className="flex justify-between items-center">
                    <span className="text-lg font-bold text-foreground">Total:</span>
                    <span className="text-2xl font-black text-primary">{formatMoney(totalLiquidacion(selectedItem.total_general, selectedItem.rubroA, selectedItem.rubroB, selectedItem.rubroC, selectedItem.rubroD))}</span>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Motivos de Riesgo */}
            {selectedItem.motivos_riesgo && selectedItem.motivos_riesgo !== 'Validacion Exitosa' && (
              <Card className="shadow-sm border-red-200 mb-6">
                <CardContent className="p-5">
                  <h3 className="font-semibold text-red-800 mb-4 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" /> Motivos de Riesgo
                    <span className="text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full">
                      {selectedItem.motivos_riesgo.split(' | ').length}
                    </span>
                  </h3>
                  <ul className="space-y-3">
                    {selectedItem.motivos_riesgo.split(' | ').map((motivo, idx) => {
                      const lower = motivo.toLowerCase();
                      const tipo =
                        lower.includes('inconsistencia critica') || lower.includes('identidad no autorizada') || lower.includes('duplicidad')
                          ? 'critico'
                          : lower.includes('inconsistencia moderada') || lower.includes('sobre-aporte')
                            ? 'moderado'
                            : lower.includes('diferencia explicada')
                              ? 'info'
                              : 'critico';
                      const estilos = {
                        critico: {
                          caja: 'bg-red-50/70 border-red-200',
                          icono: 'text-red-600',
                          titulo: 'text-red-900',
                          badge: 'bg-red-100 text-red-700',
                          etiqueta: 'Critico',
                          Icono: AlertCircle,
                        },
                        moderado: {
                          caja: 'bg-amber-50/70 border-amber-200',
                          icono: 'text-amber-500',
                          titulo: 'text-amber-900',
                          badge: 'bg-amber-100 text-amber-700',
                          etiqueta: 'Moderado',
                          Icono: AlertTriangle,
                        },
                        info: {
                          caja: 'bg-wine/5 border-wine/20',
                          icono: 'text-wine',
                          titulo: 'text-wine',
                          badge: 'bg-wine/10 text-wine',
                          etiqueta: 'Info',
                          Icono: Info,
                        },
                      }[tipo];
                      // "Titulo (contexto): detalle..." -> titulo en negrita + detalle debajo
                      const sep = motivo.indexOf(':');
                      const titulo = sep > 0 ? motivo.slice(0, sep).trim() : motivo;
                      const detalle = sep > 0 ? motivo.slice(sep + 1).trim() : '';
                      return (
                        <li key={idx} className={`rounded-lg border p-3.5 flex gap-3 items-start ${estilos.caja}`}>
                          <estilos.Icono className={`w-4 h-4 mt-0.5 shrink-0 ${estilos.icono}`} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-sm font-semibold ${estilos.titulo}`}>{titulo}</span>
                              <span className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${estilos.badge}`}>
                                {estilos.etiqueta}
                              </span>
                            </div>
                            {detalle && <p className="text-sm text-ink/75 mt-1 leading-relaxed break-words">{detalle}</p>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            )}

            {/* Observacion (para rechazadas) */}
            {selectedItem.observacion && (
              <Card className="shadow-sm border-border mb-6 bg-muted">
                <CardContent className="p-5">
                  <h3 className="font-semibold text-ink mb-2 flex items-center gap-2">
                    <XCircleIcon className="w-4 h-4 text-red-500" /> Observaciones del Rechazo
                  </h3>
                  <div className="bg-white border border-border rounded-lg p-3">
                    <p className="text-sm text-ink whitespace-pre-wrap">{selectedItem.observacion}</p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Informacion de Auditoria (usuarios) */}
            <Card className="shadow-sm mb-6">
              <CardContent className="p-5">
                <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
                  <User className="w-4 h-4" /> Auditoria de Cambios
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {selectedItem.createdBy && (
                    <div className="bg-wine/5 p-3 rounded-lg">
                      <p className="text-xs text-wine uppercase font-medium mb-1">Creado por</p>
                      <p className="text-sm font-semibold text-foreground">{selectedItem.createdBy.name || selectedItem.createdBy.email}</p>
                      <p className="text-xs text-ink/70">{selectedItem.createdBy.email}</p>
                    </div>
                  )}
                  {selectedItem.updatedBy && (
                    <div className={`p-3 rounded-lg ${selectedItem.estado === 'RECHAZADA' ? 'bg-red-50' : 'bg-green-50'}`}>
                      <p className={`text-xs uppercase font-medium mb-1 ${selectedItem.estado === 'RECHAZADA' ? 'text-red-600' : 'text-green-600'}`}>
                        {selectedItem.estado === 'RECHAZADA' ? 'Rechazado por' : 'Aprobado por'}
                      </p>
                      <p className="text-sm font-semibold text-foreground">{selectedItem.updatedBy.name || selectedItem.updatedBy.email}</p>
                      <p className="text-xs text-ink/70">{selectedItem.updatedBy.email}</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Botones de Accion */}
            <div className="flex flex-wrap gap-3 justify-end">
              {(selectedItem.nivelRiesgo !== 'VERDE' || selectedItem.estado === 'RECHAZADA') && (
                <Button
                  variant="outline"
                  onClick={() => generarIntimacionVerificacionPDF(selectedItem)}
                  className="border-primary/40 text-primary hover:bg-primary/5"
                >
                  <Download className="w-4 h-4 mr-2" /> Generar Intimación (PDF)
                </Button>
              )}
              {selectedItem.estado === 'PENDIENTE_REVISION' && (
                <>
                  <Button variant="outline" onClick={() => handleReject(selectedItem.id)} disabled={isUpdating} className="border-red-300 text-red-600 hover:bg-red-50">
                    <XCircleIcon className="w-4 h-4 mr-2" /> Rechazar
                  </Button>
                  <Button onClick={() => setShowConfirmDialog(true)} disabled={isUpdating} className="bg-green-600 hover:bg-green-700">
                    <CheckCircle2 className="w-4 h-4 mr-2" /> Aprobar
                  </Button>
                </>
              )}
            </div>
          </div>

          {hasPdfPreview && selectedItem.pdfPath && (
            <div className="lg:w-5/12 h-72 lg:h-full flex flex-col bg-neutral-100 border-t lg:border-t-0">
              <div className="px-3 py-2 border-b bg-white flex items-center justify-between text-xs text-ink/80">
                <span className="font-medium truncate">Visor PDF Integrado: {selectedItem.archivoOrigen}</span>
                <button
                  type="button"
                  onClick={() => window.open(selectedItem.pdfPath!, '_blank')}
                  className="text-primary hover:underline shrink-0 ml-2"
                >
                  Nueva pestaña
                </button>
              </div>
              <iframe
                src={`${selectedItem.pdfPath}#toolbar=1`}
                title={`Visor PDF ${selectedItem.archivoOrigen}`}
                className="w-full flex-1 border-0 bg-white"
              />
            </div>
          )}
          </div>
        )}

        {/* Footer con info del PDF */}
        {selectedItem && (
          <div className="flex-none border-t bg-muted px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-red-500 shrink-0" />
              <span className="text-sm text-ink truncate">{selectedItem.archivoOrigen}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {selectedItem.pdfPath && (
                <Button variant="outline" size="sm" onClick={() => window.open(selectedItem.pdfPath!, '_blank')} className="text-red-600 border-red-300 hover:bg-red-50 text-xs h-8">
                  <FileText className="w-3.5 h-3.5 mr-1" /> Abrir PDF
                </Button>
              )}
              <span className="text-xs text-ash">{new Date(selectedItem.createdAt).toLocaleString('es-AR')}</span>
            </div>
          </div>
        )}

        {selectedItem && (
          <ConfirmarAprobacionDialog
            open={showConfirmDialog}
            onOpenChange={setShowConfirmDialog}
            verificacion={selectedItem}
            onConfirm={onConfirmAprobacion}
            isUpdating={isUpdating}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
