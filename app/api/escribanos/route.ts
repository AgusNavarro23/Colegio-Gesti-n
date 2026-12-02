import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const escribanos = await db.escribano.findMany({
      orderBy: { createdAt: 'desc' },
      include: { registro: true }
    });
    return NextResponse.json(escribanos);
  } catch (error) {
    return NextResponse.json({ error: 'Error al obtener datos' }, { status: 500 });
  }
}

function handlePrismaError(error: any, fallbackMessage: string) {
  console.error('Error en /api/escribanos:', error);
  if (error?.code === 'P2002') {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target || '');
    if (target.includes('dni')) {
      return NextResponse.json({ error: 'El DNI ya existe' }, { status: 400 });
    }
    return NextResponse.json({ error: 'La matrícula ya existe' }, { status: 400 });
  }
  if (error?.code === 'P2025') {
    return NextResponse.json({ error: 'El registro indicado no existe' }, { status: 400 });
  }
  if (error?.code === 'P2003') {
    return NextResponse.json({ error: 'Referencia inválida (registro o usuario inexistente)', detail: error?.message }, { status: 400 });
  }
  return NextResponse.json({ error: `${fallbackMessage}: ${error?.message || 'Error desconocido'}` }, { status: 500 });
}

async function resolveValidUserId(userId?: string | null): Promise<string | null> {
  if (!userId) return null;
  const exists = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
  return exists ? exists.id : null;
}

function parseOptionalDate(val: unknown): Date | null {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const parsed = new Date(val.trim());
  return isNaN(parsed.getTime()) ? null : parsed;
}

export async function POST(request: NextRequest) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const user = auth.user;
    const body = await request.json();
    const { nombre, matricula, condicion, estado, dni, cuit, fechaHabilitacion, registroId, categoria } = body;

    if (!nombre?.trim() || !matricula?.trim() || !dni?.trim()) {
      return NextResponse.json({ error: 'Nombre, Matrícula y DNI son obligatorios' }, { status: 400 });
    }

    const validUserId = await resolveValidUserId(user?.userId);
    const regNum = registroId?.toString().trim();

    const nuevo = await db.escribano.create({
      data: {
        nombre: nombre.trim(),
        matricula: matricula.trim(),
        condicion: condicion || 'Titular',
        estado: estado || 'Activo',
        dni: dni.trim(),
        cuit: cuit?.trim() || null,
        fechaHabilitacion: parseOptionalDate(fechaHabilitacion),
        categoria: categoria || 'D',
        ...(regNum ? { registro: { connect: { numero: regNum } } } : {}),
        ...(validUserId ? { createdBy: { connect: { id: validUserId } } } : {}),
      },
    });

    return NextResponse.json(nuevo, { status: 201 });
  } catch (error: any) {
    return handlePrismaError(error, 'Error interno');
  }
}

export async function PUT(request: NextRequest) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const user = auth.user;
    const body = await request.json();
    const { id, nombre, matricula, condicion, estado, dni, cuit, fechaHabilitacion, registroId, categoria } = body;

    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });

    const validUserId = await resolveValidUserId(user?.userId);
    const regNum = registroId?.toString().trim();

    const actualizado = await db.escribano.update({
      where: { id },
      data: {
        nombre: nombre?.trim(),
        matricula: matricula?.trim(),
        condicion,
        estado,
        ...(dni?.trim() ? { dni: dni.trim() } : {}),
        ...(cuit !== undefined ? { cuit: cuit?.trim() || null } : {}),
        ...(fechaHabilitacion !== undefined
          ? { fechaHabilitacion: parseOptionalDate(fechaHabilitacion) }
          : {}),
        categoria,
        ...(regNum
          ? { registro: { connect: { numero: regNum } } }
          : { registro: { disconnect: true } }),
        ...(validUserId ? { updatedBy: { connect: { id: validUserId } } } : {}),
      },
    });

    return NextResponse.json(actualizado);
  } catch (error: any) {
    return handlePrismaError(error, 'Error al actualizar');
  }
}

export async function DELETE(request: NextRequest) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });

    await db.escribano.delete({
      where: { id },
    });

    return NextResponse.json({ message: 'Eliminado correctamente' });
  } catch (error) {
    return NextResponse.json({ error: 'Error al eliminar' }, { status: 500 });
  }
}
