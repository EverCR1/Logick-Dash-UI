import { pdf } from '@react-pdf/renderer'
import { createElement, type ComponentProps } from 'react'
import { EtiquetasPDF } from './EtiquetasPDF'

/**
 * Abre la hoja de etiquetas en una pestaña nueva, lista para imprimir.
 * `tab` debe abrirse en el clic para que el navegador no la bloquee.
 */
export async function abrirEtiquetas(props: ComponentProps<typeof EtiquetasPDF>, tab?: Window | null): Promise<boolean> {
  const ventana = tab ?? window.open('', '_blank')
  try {
    const doc = createElement(EtiquetasPDF, props) as unknown as Parameters<typeof pdf>[0]
    const blob = await pdf(doc).toBlob()
    const url = URL.createObjectURL(blob)
    if (ventana) { ventana.location.href = url } else { window.open(url, '_blank') }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return true
  } catch {
    ventana?.close()
    return false
  }
}
