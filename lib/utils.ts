import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Total de la liquidación: usa el "Total General a Depositar" extraído del PDF.
 * Si viene en 0 (el regex del PDF no lo encontró), calcula A+B+C+D.
 */
export function totalLiquidacion(
  total: number | null | undefined,
  rubroA: number | null | undefined,
  rubroB: number | null | undefined,
  rubroC: number | null | undefined,
  rubroD: number | null | undefined
): number {
  if (total && total > 0) return total;
  return (rubroA || 0) + (rubroB || 0) + (rubroC || 0) + (rubroD || 0);
}
