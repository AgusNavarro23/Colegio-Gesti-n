import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/api-auth';
import { calcularHonorarioConRegla, calcularPorcentajeSobreTotal } from '@/lib/aranceles';

type DbClient = Prisma.TransactionClient | typeof db;

const FERIADOS = ['01-01-2026', '17-02-2026', '03-03-2026', '24-03-2026', '02-04-2026', '10-04-2026', '01-05-2026', '25-05-2026', '20-06-2026', '09-07-2026', '20-07-2026', '17-08-2026', '12-10-2026', '10-11-2026', '08-12-2026', '25-12-2026'];

function addBusinessDays(startDate: Date, days: number): Date {
  let current = new Date(startDate);
  let added = 0;
  while (added < days) {
    current.setDate(current.getDate() + 1);
    const day = String(current.getDate()).padStart(2, '0');
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const year = current.getFullYear();
    const formatted = `${day}-${month}-${year}`;
    const isWeekend = current.getDay() === 0 || current.getDay() === 6;
    const isHoliday = FERIADOS.includes(formatted);
    if (!isWeekend && !isHoliday) added++;
  }
  return current;
}

async function findArancelByDescripcion(client: DbClient, descripcion: string) {
  const aranceles = await client.arancel.findMany({ include: { reglas: true } });
  let bestMatch: any = null;
  let bestScore = 0;
  const descLower = descripcion.toLowerCase().trim();
  for (const a of aranceles) {
    const codigo = a.codigoRenta.toLowerCase().trim();
    const desc = a.descripcion.toLowerCase().trim();
    const contains = (codigo && descLower.includes(codigo)) || (desc && descLower.includes(desc)) ? 0.9 : 0;
    const words = descLower.split(' ').filter(w => w.length > 3);
    let matchCount = 0;
    for (const w of words) {
      if (desc.includes(w)) matchCount++;
    }
    const wordScore = words.length > 0 ? matchCount / words.length : 0;
    const score = Math.max(contains, wordScore);
    if (score > bestScore) { bestScore = score; bestMatch = a; }
  }
  return bestScore >= 0.3 ? bestMatch : null;
}

async function getNextNumeroDJ(client: DbClient, registroId: string, anio: number): Promise<string> {
  const existing = await client.declaracionJurada.findMany({ where: { registroId, anio }, orderBy: { numerodj: 'asc' }, select: { numerodj: true } });
  const nums = existing.map(e => parseInt(e.numerodj, 10)).filter(n => !isNaN(n));
  return (nums.length > 0 ? Math.max(...nums) + 1 : 1).toString();
}

async function calcularDetalles(client: DbClient, actos: any[]): Promise<any[]> {
  if (!Array.isArray(actos) || actos.length === 0) return [];

  const cantidadActos = actos.length;
  let subtotalNormal = 0;
  const tempDetalles: any[] = [];

  for (const acto of actos) {
    const descripcion = acto.descripcion || '';
    const monto = parseFloat(acto.monto || 0);
    if (descripcion) {
      const arancel = await findArancelByDescripcion(client, descripcion);
      if (arancel) {
        const honorario = calcularHonorarioConRegla(monto, arancel, cantidadActos);
        subtotalNormal += honorario;
        tempDetalles.push({ monto, arancel, honorario, descripcion });
      }
    }
  }

  const detallesCreate: any[] = [];
  for (const td of tempDetalles) {
    const porcentajeExtra = calcularPorcentajeSobreTotal(td.arancel, td.monto, subtotalNormal, cantidadActos);
    td.honorario += porcentajeExtra;
    detallesCreate.push({
      monto: td.monto,
      arancelCalculado: td.honorario,
      arancelId: td.arancel.id,
    });
  }

  return detallesCreate;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const user = auth.user;
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'ID requerido' }, { status: 400 });
    }

    const body = await request.json();
    const { estado, observacion, fecha_pago: bodyFechaPago, ...overrides } = body;
    const fecha_pago = overrides.fecha_pago || bodyFechaPago;

    console.log(`PATCH /api/verificaciones/${id}/estado - estado: ${estado}`);

    if (!estado || !['APROBADA', 'RECHAZADA', 'PENDIENTE_REVISION'].includes(estado)) {
      return NextResponse.json(
        { error: 'Estado invalido. Debe ser APROBADA, RECHAZADA o PENDIENTE_REVISION' },
        { status: 400 }
      );
    }

    const verificacion = await db.declaracionVerificar.findUnique({ where: { id } });
    if (!verificacion) {
      return NextResponse.json({ error: 'Verificacion no encontrada' }, { status: 404 });
    }

    const updated = await db.$transaction(async (tx) => {
      const upd = await tx.declaracionVerificar.update({
        where: { id },
        data: {
          estado,
          ...(observacion !== undefined && { observacion }),
          ...(overrides.fecha_vto !== undefined && { fecha_vto: overrides.fecha_vto || null }),
          ...(fecha_pago !== undefined && { fecha_pago: fecha_pago || null }),
          updatedById: user.userId ?? null,
        },
      });

      if (estado === 'APROBADA') {
        let registroId = overrides.registroId || verificacion.registroId;
        let registro = registroId
          ? await tx.registro.findUnique({ where: { numero: registroId } })
          : null;

        if (!registro) {
          registro = await tx.registro.findUnique({ where: { numero: (overrides.nro_registro || verificacion.nro_registro).toString() } });
        }

        let escribanoId = overrides.escribanoId || verificacion.escribanoId;
        let escribano = escribanoId
          ? await tx.escribano.findUnique({ where: { id: escribanoId } })
          : null;

        if (!escribano) {
          const cuit = overrides.cuit_escribano || verificacion.cuit_escribano;
          if (cuit && cuit !== 'No encontrado') {
            const partes = cuit.split('-');
            const dni = partes.length === 3 ? partes[1].replace(/^0+/, '') : cuit.replace(/\D/g, '').slice(2, -1).replace(/^0+/, '');
            escribano = await tx.escribano.findFirst({ where: { dni } });
          }
        }

        if (registro && escribano) {
          const fechaActoStr = overrides.fecha_acto || verificacion.fecha_acto;
          const fechaActoDate = fechaActoStr.includes('/')
            ? new Date(fechaActoStr.split('/').reverse().join('-') + 'T00:00:00')
            : new Date(fechaActoStr + 'T00:00:00');

          let fechaVtoDate: Date;
          if (overrides.fecha_vto) {
            fechaVtoDate = overrides.fecha_vto.includes('/')
              ? new Date(overrides.fecha_vto.split('/').reverse().join('-') + 'T00:00:00')
              : new Date(overrides.fecha_vto + 'T00:00:00');
          } else if (verificacion.fecha_vto && verificacion.fecha_vto !== 'No encontrado' && verificacion.fecha_vto.includes('/')) {
            fechaVtoDate = new Date(verificacion.fecha_vto.split('/').reverse().join('-') + 'T00:00:00');
          } else if (verificacion.fecha_vto && verificacion.fecha_vto !== 'No encontrado' && /^\d{4}-\d{2}-\d{2}/.test(verificacion.fecha_vto)) {
            fechaVtoDate = new Date(verificacion.fecha_vto.slice(0, 10) + 'T00:00:00');
          } else {
            fechaVtoDate = addBusinessDays(fechaActoDate, 15);
          }

          const anio = overrides.anio || verificacion.anio || fechaActoDate.getFullYear();
          const numerodj = overrides.numerodj || (verificacion.nro_escritura ? String(verificacion.nro_escritura) : await getNextNumeroDJ(tx, registro.numero, anio));
          const codigodj = overrides.codigodj || (verificacion.codigo_dj ? String(verificacion.codigo_dj) : `AUTO-${Date.now()}`);
          const fechaPagoRaw = fecha_pago || verificacion.fecha_pago;
          const fp = fechaPagoRaw
            ? new Date((fechaPagoRaw.includes('/') ? fechaPagoRaw.split('/').reverse().join('-') : fechaPagoRaw.slice(0, 10)) + 'T00:00:00')
            : new Date();

          const existingDJ = await tx.declaracionJurada.findFirst({
            where: { registroId: registro.numero, anio, numerodj, codigodj },
          });

          if (!existingDJ) {
            let actos = overrides.actos;
            if (!actos && verificacion.actos_resumen) {
              try { actos = JSON.parse(verificacion.actos_resumen); } catch { actos = []; }
            }

            const detallesCreate = await calcularDetalles(tx, actos || []);

            await tx.declaracionJurada.create({
              data: {
                numerodj,
                codigodj,
                observaciones: overrides.observaciones !== undefined ? overrides.observaciones : (verificacion as any).observaciones || null,
                fecha_acto: fechaActoDate,
                fecha_vto: fechaVtoDate,
                fecha_pago: fp,
                tipo_pago: overrides.tipo_pago || verificacion.tipo_pago || 'Banco',
                anio,
                aranceltip: overrides.aranceltip !== undefined ? overrides.aranceltip : verificacion.arancel_tip,
                rubroA: overrides.rubroA !== undefined ? overrides.rubroA : verificacion.rubroA,
                rubroB: overrides.rubroB !== undefined ? overrides.rubroB : verificacion.rubroB,
                rubroC: overrides.rubroC !== undefined ? overrides.rubroC : verificacion.rubroC,
                rubroD: overrides.rubroD !== undefined ? overrides.rubroD : verificacion.rubroD,
                total: overrides.total !== undefined ? overrides.total : verificacion.total_general,
                registroId: registro.numero,
                escribanoId: escribano.id,
                createdById: verificacion.createdById || user.userId,
                detalles: { create: detallesCreate },
              },
            });
          }
        }
      }

      return upd;
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error al actualizar estado:', error);
    return NextResponse.json(
      { error: 'Error al actualizar el estado', detail: error instanceof Error ? error.message : 'Unknown' },
      { status: 500 }
    );
  }
}
