import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { withRole } from '@/lib/api-auth';

/**
 * O-02 / §4.5.4.4: Aísla automáticamente los falsos positivos resueltos por auditores
 * (trámites marcados en ROJO o AMARILLO que fueron aprobados) para retroalimentar el Golden Dataset.
 */
export const GET = withRole(['ADMIN', 'EMPLOYEE'])(async (request: NextRequest) => {
  try {
    const { searchParams } = new URL(request.url);
    const download = searchParams.get('download') === '1';

    const falsosPositivos = await db.declaracionVerificar.findMany({
      where: {
        nivelRiesgo: { in: ['ROJO', 'AMARILLO'] },
        estado: 'APROBADA',
      },
      orderBy: { updatedAt: 'desc' },
    });

    const entries = falsosPositivos.map((v) => ({
      verificacion_id: v.id,
      file: v.archivoOrigen,
      nro_registro: v.nro_registro,
      fecha_acto: v.fecha_acto,
      nivel_riesgo_inicial: v.nivelRiesgo,
      motivos_riesgo: v.motivos_riesgo,
      observaciones: v.observaciones || '',
      pln_result: v.observaciones_pln || null,
      arancel_tip: v.arancel_tip,
      arancel_calculado: v.arancel_calculado,
      golden_intencion: null,
      revisado_como_falso_positivo: true,
      approved_at: v.updatedAt.toISOString(),
    }));

    const payload = {
      generated_at: new Date().toISOString(),
      source: 'active_learning_local',
      total_candidates: entries.length,
      entries,
    };

    if (download) {
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="active_learning_golden_candidates.json"',
        },
      });
    }

    return NextResponse.json(payload);
  } catch (error) {
    console.error('Error en active-learning export:', error);
    return NextResponse.json({ error: 'Error al exportar candidatos de Active Learning' }, { status: 500 });
  }
});
