import type { LineaPagoPayload } from '@/types/venta'

/** Redondeo a centavos, para que comparar contra un total no falle por binario. */
export const centavos = (n: number) => Math.round(n * 100) / 100

export function sumaDe(lineas: LineaPagoPayload[]): number {
  return centavos(lineas.reduce((s, l) => s + (Number(l.monto) || 0), 0))
}

/** Cuánto falta por cubrir. Negativo significa que el reparto se pasó. */
export function faltantePara(lineas: LineaPagoPayload[], total: number): number {
  return centavos(total - sumaDe(lineas))
}

export function cuadra(lineas: LineaPagoPayload[], total: number): boolean {
  return Math.abs(faltantePara(lineas, total)) < 0.01
}
