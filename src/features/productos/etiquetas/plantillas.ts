/** Una etiqueta ya lista para imprimir; si se piden 5 de un producto, van 5. */
export interface Etiqueta {
  nombre: string
  sku: string
  codigo: string
}

export type FormatoEtiqueta = 'normal' | 'pequena'

export const MM = 72 / 25.4
/** Hoja carta en puntos. */
const ANCHO_HOJA = 612
const ALTO_HOJA = 792

export interface Plantilla {
  columnas: number
  filas: number
  ancho: number
  alto: number
  separacionX: number
  margenX: number
  margenY: number
  padding: number
  altoBarras: number
  tamNombre: number
  lineasNombre: number
  tamTexto: number
}

/**
 * Las dos plantillas de hoja carta.
 *
 * La normal coincide con las hojas adhesivas precortadas más comunes (3 × 10,
 * 2.625" × 1"), así que sirve tanto para esas como para cortar a mano. La
 * pequeña es para productos chicos y se corta a mano con las guías.
 */
export const PLANTILLAS: Record<FormatoEtiqueta, Plantilla> = {
  normal: {
    columnas: 3, filas: 10,
    ancho: 189, alto: 72, separacionX: 9,
    margenX: 13.5, margenY: 36,
    padding: 5, altoBarras: 22, tamNombre: 7, lineasNombre: 2, tamTexto: 6.5,
  },
  pequena: {
    columnas: 5, filas: 13,
    ancho: 38 * MM, alto: 20 * MM, separacionX: 2.5 * MM,
    margenX: (ANCHO_HOJA - (5 * 38 + 4 * 2.5) * MM) / 2,
    margenY: (ALTO_HOJA - 13 * 20 * MM) / 2,
    padding: 3, altoBarras: 19, tamNombre: 5.5, lineasNombre: 1, tamTexto: 5,
  },
}

export const porHoja = (formato: FormatoEtiqueta) => PLANTILLAS[formato].columnas * PLANTILLAS[formato].filas
