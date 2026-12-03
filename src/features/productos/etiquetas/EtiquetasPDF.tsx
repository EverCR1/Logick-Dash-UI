import { Document, Page, Rect, StyleSheet, Svg, Text, View } from '@react-pdf/renderer'
import { modulosDe } from './codigo-barras'
import { MM, PLANTILLAS, porHoja, type Etiqueta, type FormatoEtiqueta, type Plantilla } from './plantillas'

/**
 * Ancho de una barra mínima: 0.33 mm es el tamaño nominal de EAN-13. Más ancho
 * no lee mejor y se sale de la etiqueta; si el código es largo (Code 128) se
 * angosta hasta caber.
 */
const MODULO_NOMINAL = 0.33 * MM
/** Blanco a cada lado que el lector necesita para saber dónde empieza el código. */
const MARGEN_SILENCIOSO = 9

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', color: '#18181b' },
  etiqueta: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  guia: { borderWidth: 0.5, borderStyle: 'dashed', borderColor: '#d4d4d8' },
  nombre: { fontFamily: 'Helvetica-Bold', textAlign: 'center' },
  codigo: { letterSpacing: 0.6, textAlign: 'center' },
  sku: { color: '#52525b', textAlign: 'center' },
})

function Barras({ modulos, ancho, alto }: { modulos: string; ancho: number; alto: number }) {
  const modulo = Math.min(MODULO_NOMINAL, ancho / (modulos.length + 2 * MARGEN_SILENCIOSO))
  const anchoBarras = modulo * modulos.length

  // Barras contiguas en un solo rectángulo: menos figuras y sin líneas finas
  // entre ellas al imprimir.
  const rects: { x: number; w: number }[] = []
  for (let i = 0; i < modulos.length; i++) {
    if (modulos[i] !== '1') continue
    let j = i
    while (modulos[j + 1] === '1') j++
    rects.push({ x: i * modulo, w: (j - i + 1) * modulo })
    i = j
  }

  return (
    <Svg width={anchoBarras} height={alto} viewBox={`0 0 ${anchoBarras} ${alto}`}>
      {rects.map((r, k) => <Rect key={k} x={r.x} y={0} width={r.w} height={alto} fill="#000000" />)}
    </Svg>
  )
}

function UnaEtiqueta({ e, p, x, y, guias }: { e: Etiqueta; p: Plantilla; x: number; y: number; guias: boolean }) {
  const modulos = modulosDe(e.codigo)
  const interior = p.ancho - 2 * p.padding

  return (
    <View style={[s.etiqueta, guias ? s.guia : {}, { left: x, top: y, width: p.ancho, height: p.alto, padding: p.padding }]}>
      {/* Un nombre largo se corta con "…" en vez de empujar las barras fuera
          de la etiqueta: el código es lo que tiene que caber siempre. */}
      <Text style={[s.nombre, { fontSize: p.tamNombre, width: interior, marginBottom: 1.5, maxLines: p.lineasNombre, textOverflow: 'ellipsis' }]}>
        {e.nombre}
      </Text>
      {modulos
        ? <Barras modulos={modulos} ancho={interior} alto={p.altoBarras} />
        : <Text style={{ fontSize: p.tamTexto, color: '#dc2626' }}>Código no imprimible</Text>}
      <Text style={[s.codigo, { fontSize: p.tamTexto, marginTop: 1 }]}>{e.codigo}</Text>
      <Text style={[s.sku, { fontSize: p.tamTexto - 0.5 }]}>SKU {e.sku}</Text>
    </View>
  )
}

interface Props {
  etiquetas: Etiqueta[]
  formato: FormatoEtiqueta
  /** Posiciones ya usadas al inicio de la primera hoja, para aprovechar hojas adhesivas a medias. */
  saltar: number
  /** Líneas punteadas para cortar a mano. En hojas precortadas se apagan. */
  guias: boolean
}

/** Hojas carta con las etiquetas en cuadrícula, listas para imprimir al 100 %. */
export function EtiquetasPDF({ etiquetas, formato, saltar, guias }: Props) {
  const p = PLANTILLAS[formato]
  const n = porHoja(formato)
  const posiciones = [...Array<null>(saltar).fill(null), ...etiquetas]

  const hojas: (Etiqueta | null)[][] = []
  for (let i = 0; i < posiciones.length; i += n) hojas.push(posiciones.slice(i, i + n))

  return (
    <Document title="Etiquetas de código de barras">
      {hojas.map((hoja, h) => (
        <Page key={h} size="LETTER" style={s.page}>
          {hoja.map((e, i) => {
            if (!e) return null
            const col = i % p.columnas
            const fila = Math.floor(i / p.columnas)
            return (
              <UnaEtiqueta key={i} e={e} p={p} guias={guias}
                x={p.margenX + col * (p.ancho + p.separacionX)}
                y={p.margenY + fila * p.alto} />
            )
          })}
        </Page>
      ))}
    </Document>
  )
}
