import { NextRequest, NextResponse } from 'next/server';
import { db as prisma } from '@/lib/db';
import { requireAuth } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  const auth = requireAuth(request, ['ADMIN', 'EMPLOYEE']);
  if ('error' in auth) return auth.error;
  try {
    const user = auth.user;
    const escribanos = await request.json();

    if (!Array.isArray(escribanos) || escribanos.length === 0) {
      return NextResponse.json({ error: 'Formato de datos inválido o vacío' }, { status: 400 });
    }

    let agregados = 0;
    let omitidos = 0;

    for (const esc of escribanos) {
      try {
        let registroValido = null;
        if (esc.registroId) {
          const regExistente = await prisma.registro.findUnique({
            where: { numero: esc.registroId.toString() }
          });
          if (regExistente) registroValido = regExistente.numero;
        }

        await prisma.escribano.create({
          data: {
            nombre: esc.nombre,
            dni: esc.dni,
            matricula: esc.matricula.toString(),
            condicion: esc.condicion || 'Titular',
            estado: esc.estado || 'Activo',
            registroId: registroValido,
            createdById: user?.userId ?? null,
          },
        });
        agregados++;
        
      } catch (error: any) {
        if (error.code === 'P2002') {
          omitidos++;
        } else {
          console.error(`Error al guardar al escribano [${esc.nombre}]:`, error.message);
          omitidos++;
        }
      }
    }

    return NextResponse.json({ 
      message: 'Importación finalizada', 
      agregados, 
      omitidos 
    }, { status: 200 });

  } catch (error) {
    console.error('Error crítico en bulk import:', error);
    return NextResponse.json({ error: 'Error interno del servidor al procesar el Excel' }, { status: 500 });
  }
}
