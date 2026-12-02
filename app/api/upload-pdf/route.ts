import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { withRole } from '@/lib/api-auth';

const MAX_PDF_BYTES = 50 * 1024 * 1024;

export const POST = withRole(['ADMIN', 'EMPLOYEE'])(async (request: NextRequest) => {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No se recibió el archivo' }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({ error: 'Solo se admiten archivos PDF' }, { status: 400 });
    }

    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json({ error: 'El archivo excede el límite de 50MB' }, { status: 413 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return NextResponse.json({ error: 'El archivo no tiene firma PDF válida' }, { status: 400 });
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'pdfs');
    await mkdir(uploadsDir, { recursive: true });

    const uniqueName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const filePath = path.join(uploadsDir, uniqueName);
    await writeFile(filePath, buffer);

    return NextResponse.json({ url: `/uploads/pdfs/${uniqueName}` });
  } catch (error) {
    console.error('Error al subir PDF:', error);
    return NextResponse.json({ error: 'Error al subir el archivo' }, { status: 500 });
  }
});
