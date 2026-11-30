import type { DenominacionPayload } from '@/types/venta'

/** Billetes y monedas que circulan en el negocio, de mayor a menor. */
export const BILLETES = [100, 50, 20, 10, 5] as const
export const MONEDAS = [1, 0.5, 0.25] as const
export const DENOMINACIONES = [...BILLETES, ...MONEDAS] as number[]

/** Inventario tal como lo devuelve la API: { "100.00": 4, "50.00": 2, … } */
export type Inventario = Record<string, number>

/** Clave con la que la API indexa una denominación. */
export const clave = (valor: number) => valor.toFixed(2)

/** Todo en centavos enteros: comparar quetzales con decimales falla por binario. */
const cent = (n: number) => Math.round(n * 100)

export function totalDe(lineas: DenominacionPayload[]): number {
  return cent(lineas.reduce((s, l) => s + l.denominacion * l.cantidad, 0)) / 100
}

export interface Cambio {
  lineas: DenominacionPayload[]
  /** Si se pudo armar el monto exacto con lo que hay en la caja. */
  exacto: boolean
  /** Lo que no se pudo cubrir. Cero cuando `exacto`. */
  faltante: number
}

/**
 * Qué billetes dar de cambio, usando solo lo que hay en la caja.
 *
 * Va de mayor a menor tomando lo que alcance de cada denominación. Que mire el
 * inventario es justo el punto: proponer un Q20 cuando ya no quedan no sirve de
 * nada, y así sale solo la alternativa —dos de Q10, o cuatro de Q5—.
 *
 * Es una sugerencia, no una orden: quien cobra puede cambiarla entera. Y cuando
 * con lo que hay no se puede dar el monto exacto, lo dice en vez de inventar.
 *
 * @param inventario  Omitirlo asume existencias de sobra, que es lo correcto
 *                    cuando todavía no se ha registrado ningún desglose.
 */
export function sugerirCambio(monto: number, inventario?: Inventario): Cambio {
  let resto = cent(monto)
  const lineas: DenominacionPayload[] = []

  if (resto <= 0) return { lineas, exacto: true, faltante: 0 }

  for (const valor of DENOMINACIONES) {
    const unidad = cent(valor)
    if (unidad > resto) continue

    const hay = inventario ? Math.max(0, inventario[clave(valor)] ?? 0) : Infinity
    const cuantos = Math.min(Math.floor(resto / unidad), hay)

    if (cuantos > 0) {
      lineas.push({ denominacion: valor, cantidad: cuantos })
      resto -= cuantos * unidad
    }
  }

  return { lineas, exacto: resto === 0, faltante: resto / 100 }
}

/**
 * Funde lo recibido y lo devuelto en un solo desglose con signo.
 *
 * Un cobro mueve las dos direcciones a la vez: entra el billete que da el
 * cliente y sale el cambio. El resultado suma exactamente lo cobrado, que es lo
 * que el backend exige para guardarlo.
 */
export function fusionar(recibido: DenominacionPayload[], cambio: DenominacionPayload[]): DenominacionPayload[] {
  const neto = new Map<number, number>()

  for (const l of recibido) neto.set(l.denominacion, (neto.get(l.denominacion) ?? 0) + l.cantidad)
  for (const l of cambio) neto.set(l.denominacion, (neto.get(l.denominacion) ?? 0) - l.cantidad)

  return DENOMINACIONES
    .filter((d) => (neto.get(d) ?? 0) !== 0)
    .map((d) => ({ denominacion: d, cantidad: neto.get(d)! }))
}

/** Etiqueta corta para mostrar: Q100, Q0.50… */
export const etiqueta = (valor: number) => `Q${valor >= 1 ? valor : valor.toFixed(2)}`
