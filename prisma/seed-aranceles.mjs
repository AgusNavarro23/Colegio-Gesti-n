import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDryRun = process.argv.includes('--dry-run');

function resolveArancelesDir() {
  const candidates = [
    path.resolve(__dirname, '../../Aranceles'),
    path.resolve(__dirname, '../Aranceles'),
    path.resolve(process.cwd(), 'Aranceles'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Acto.json'))) {
      return dir;
    }
  }
  throw new Error(
    `No se encontró la carpeta Aranceles en: ${candidates.join(', ')}`
  );
}

function readJson(dir, fileName) {
  return JSON.parse(fs.readFileSync(path.join(dir, fileName), 'utf8'));
}

function normalizeDesc(text) {
  return String(text || '').trim().toLowerCase();
}

async function main() {
  const arancelesDir = resolveArancelesDir();
  const actos = readJson(arancelesDir, 'Acto.json');
  const aranceles = readJson(arancelesDir, 'Arancel.json');
  const configs = readJson(arancelesDir, 'ArancelConfig.json');
  const reglas = readJson(arancelesDir, 'ArancelRegla.json');

  const actoById = new Map(actos.map((a) => [a.id, a]));
  const configByActoId = new Map(configs.map((c) => [c.actoId, c]));
  const reglasByConfigId = new Map();
  for (const r of reglas) {
    const list = reglasByConfigId.get(r.arancelConfigId) || [];
    list.push(r);
    reglasByConfigId.set(r.arancelConfigId, list);
  }

  // Solo la vigencia actual (fechaFin === null)
  const vigentes = aranceles
    .filter((ar) => ar.fechaFin === null)
    .sort((a, b) => {
      const actA = actoById.get(a.actoId);
      const actB = actoById.get(b.actoId);
      return (actA?.codigoActo ?? 0) - (actB?.codigoActo ?? 0);
    });

  console.log(`Origen: ${arancelesDir}`);
  console.log(`Registros vigentes encontrados (fechaFin === null): ${vigentes.length}`);
  if (isDryRun) {
    console.log('Modo --dry-run activo: no se modificará la base de datos.');
  }

  const prisma = new PrismaClient();

  try {
    const existentes = await prisma.arancel.findMany({
      select: { id: true, codigoRenta: true, descripcion: true },
    });

    const byId = new Map(existentes.map((e) => [e.id, e]));
    const byDesc = new Map(
      existentes.map((e) => [normalizeDesc(e.descripcion), e])
    );
    const byCorruptedCodigo = new Map(
      existentes
        .filter((e) => e.descripcion && e.descripcion.includes('?'))
        .map((e) => [e.codigoRenta, e])
    );

    let created = 0;
    let updated = 0;
    let reglasSynced = 0;

    for (const ar of vigentes) {
      const acto = actoById.get(ar.actoId);
      if (!acto) continue;

      const codigoRenta = String(acto.codigoActo).padStart(4, '0');
      const descripcion = acto.descripcion.trim();
      const cfg = configByActoId.get(acto.id);
      const tipoCalculo = cfg?.tipoCalculo || 'NORMAL';

      const obsParts = [];
      if (cfg?.observaciones) obsParts.push(cfg.observaciones);
      if (ar.adicional2 !== null && ar.adicional2 !== undefined) {
        obsParts.push(`adicional2: ${ar.adicional2}`);
      }
      const observaciones = obsParts.length > 0 ? obsParts.join(' | ') : null;

      const payload = {
        codigoRenta,
        descripcion,
        tipoCalculo,
        minimo: Number(ar.minimo) || 0,
        maximo: Number(ar.maximo) || 0,
        porcentaje1: Number(ar.porcentaje1) || 0,
        porcentaje2: Number(ar.porcentaje2) || 0,
        porcentaje3: Number(ar.porcentaje3) || 0,
        adicional: Number(ar.adicional) || 0,
        observaciones,
      };

      const match =
        byDesc.get(normalizeDesc(descripcion)) ||
        byId.get(acto.id) ||
        byCorruptedCodigo.get(codigoRenta);
      const actoReglas = cfg ? reglasByConfigId.get(cfg.id) || [] : [];

      if (isDryRun) {
        if (match) updated++;
        else created++;
        reglasSynced += actoReglas.length;
        continue;
      }

      await prisma.$transaction(async (tx) => {
        let arancelId;
        if (match) {
          await tx.arancel.update({
            where: { id: match.id },
            data: payload,
          });
          arancelId = match.id;
          updated++;
        } else {
          const nuevo = await tx.arancel.create({
            data: {
              id: acto.id,
              ...payload,
            },
          });
          arancelId = nuevo.id;
          created++;
        }

        if (actoReglas.length > 0) {
          const ruleIds = actoReglas.map((r) => r.id);
          await tx.arancelRegla.deleteMany({
            where: {
              OR: [{ arancelId }, { id: { in: ruleIds } }],
            },
          });
          await tx.arancelRegla.createMany({
            data: actoReglas.map((r) => ({
              id: r.id,
              tipo: r.tipo,
              tipoCalculo: 'NORMAL',
              minimo: Number(r.minimo) || 0,
              maximo: Number(r.maximo) || 0,
              porcentaje1: Number(r.porcentaje1) || 0,
              porcentaje2: Number(r.porcentaje2) || 0,
              porcentaje3: Number(r.porcentaje3) || 0,
              adicional: Number(r.adicional) || 0,
              observaciones: r.observaciones || null,
              arancelId,
            })),
          });
          reglasSynced += actoReglas.length;
        }
      });
    }

    console.log(
      `Resumen -> Creados: ${created}, Actualizados: ${updated}, Reglas sincronizadas: ${reglasSynced}`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Error al importar aranceles:', err);
  process.exit(1);
});
