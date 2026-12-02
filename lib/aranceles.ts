/**
 * Helpers compartidos para selección de reglas y cálculo de honorarios arancelarios.
 */

export function seleccionarRegla(arancel: any, monto: number, cantidadActos: number) {
  const reglas = arancel?.reglas || [];
  if (reglas.length === 0) return null;

  if (monto === 0) {
    const r = reglas.find((r: any) => r.tipo === 'EXENTO');
    if (r) return r;
  }
  if (cantidadActos > 1) {
    const r = reglas.find((r: any) => r.tipo === 'COMBINADO');
    if (r) return r;
  }
  const r = reglas.find((r: any) => r.tipo === 'INDIVIDUAL');
  return r || null;
}

export function calcularHonorarioConRegla(
  monto: number,
  arancel: any,
  cantidadActos: number = 1,
  cantidadAdicionales: number = 0
): number {
  if (!arancel) return 0;

  const regla = seleccionarRegla(arancel, monto, cantidadActos);
  const params = regla || arancel;
  const minimo = params.minimo || 0;
  const maximo = params.maximo || 0;
  const porcentaje1 = params.porcentaje1 || 0;
  const porcentaje2 = params.porcentaje2 || 0;
  const porcentaje3 = params.porcentaje3 || 0;
  const adicional = params.adicional || 0;
  const tc = params.tipoCalculo || 'NORMAL';

  if (tc === 'PORCENTAJE_SOBRE_TOTAL') return 0;

  let honorario = 0;
  if (maximo > 0 && monto > maximo && porcentaje2 > 0) {
    const base = porcentaje1 > 0 ? maximo * (porcentaje1 / 100) : minimo;
    const excedente = monto - maximo;
    const extra = porcentaje2 > 0 ? excedente * (porcentaje2 / 100) : 0;
    honorario = base + extra;
  } else {
    honorario = porcentaje1 > 0 ? monto * (porcentaje1 / 100) : 0;
    // Cuando porcentaje2 == 0, maximo actúa como tope máximo del honorario
    if (maximo > 0 && porcentaje2 === 0 && maximo >= minimo && honorario > maximo) {
      honorario = maximo;
    }
  }

  if (minimo > 0 && honorario < minimo) {
    honorario = minimo;
  }

  if (cantidadAdicionales > 0) {
    honorario += adicional * cantidadAdicionales;
  }

  if (porcentaje3 > 0) {
    honorario += (porcentaje3 / 100) * honorario;
  }

  return Math.round(honorario * 100) / 100;
}

export function calcularPorcentajeSobreTotal(
  arancel: any,
  monto: number,
  subtotalNormal: number,
  cantidadActos: number
): number {
  const regla = seleccionarRegla(arancel, monto, cantidadActos);
  const params = regla || arancel;
  const tc = params?.tipoCalculo || 'NORMAL';
  if (tc !== 'PORCENTAJE_SOBRE_TOTAL') return 0;
  const porcentaje3 = params.porcentaje3 || 0;
  return subtotalNormal * (porcentaje3 / 100);
}
