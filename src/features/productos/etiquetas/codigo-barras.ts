import JsBarcode from 'jsbarcode'

/**
 * Simbología según la forma del código.
 *
 * Los de fábrica casi siempre son EAN-13, UPC-A o EAN-8, y conviene imprimirlos
 * en su propio formato: es el que el lector espera y el más compacto. Cualquier
 * otra cosa (un código alfanumérico) va en Code 128, que acepta texto.
 */
function formatoDe(codigo: string): string {
  if (/^\d{13}$/.test(codigo)) return 'EAN13'
  if (/^\d{12}$/.test(codigo)) return 'UPC'
  if (/^\d{8}$/.test(codigo)) return 'EAN8'
  return 'CODE128'
}

function codificar(codigo: string, format: string): string | null {
  let valido = true
  const datos: { encodings?: { data: string }[] } = {}
  try {
    // El renderizador "objeto" de JsBarcode no dibuja nada: deja las barras
    // como texto ("1" barra, "0" espacio) para dibujarlas en el PDF como
    // vectores, que se imprimen nítidos a cualquier tamaño.
    JsBarcode(datos, codigo, { format, valid: (ok: boolean) => { valido = ok } })
  } catch {
    return null
  }
  if (!valido || !datos.encodings) return null
  // Se quitan los blancos de los extremos: el margen silencioso lo pone la etiqueta.
  return datos.encodings.map((e) => e.data).join('').replace(/^0+|0+$/g, '')
}

/**
 * Las barras de un código, como una cadena de módulos ("1" barra, "0" espacio).
 *
 * Si un código numérico no cuadra con su dígito verificador se imprime en
 * Code 128, que no lo exige: así la etiqueta sale igual y el lector lee
 * exactamente lo que está guardado. Null si no se puede codificar (por ejemplo,
 * con letras fuera de ASCII).
 */
export function modulosDe(codigo: string): string | null {
  const formato = formatoDe(codigo)
  return codificar(codigo, formato) ?? (formato === 'CODE128' ? null : codificar(codigo, 'CODE128'))
}
