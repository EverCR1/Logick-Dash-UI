import { useEffect, useRef, useState } from 'react'

/**
 * Lector de código de barras.
 *
 * Un lector de mostrador se presenta como un teclado: escribe el código muy
 * rápido y presiona Enter. No necesita driver ni integración; lo único que hay
 * que hacer es escuchar ese "tecleo" y tratarlo como un código, no como texto.
 *
 * El modo escáner se enciende a mano y no está activo siempre: muchas veces se
 * busca por nombre o SKU, y ahí la búsqueda por texto es la que sirve.
 */


/**
 * Si el modo escáner está encendido en una pantalla. Se recuerda por pantalla:
 * quien cobra escaneando lo deja encendido y no tiene que activarlo cada venta.
 */
export function useModoEscaner(pantalla: string): [boolean, (activo: boolean) => void] {
  const clave = `escaner_${pantalla}`
  const [activo, setActivo] = useState(() => {
    try { return localStorage.getItem(clave) === '1' } catch { return false }
  })

  const cambiar = (valor: boolean) => {
    setActivo(valor)
    try { localStorage.setItem(clave, valor ? '1' : '0') } catch { /* sin almacenamiento: solo dura la visita */ }
  }

  return [activo, cambiar]
}

/** Más de esto entre dos teclas ya es una persona, no el lector. */
const PAUSA_HUMANA_MS = 60
/**
 * Por debajo de esto no se toma como código: dos o tres teclas rápidas por
 * accidente no deben buscar nada. El código real más corto (EAN-8) tiene ocho.
 */
const MINIMO_CARACTERES = 4

const esEditable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

/**
 * Escucha el lector aunque el cursor no esté en ningún campo, por ejemplo
 * después de tocar un botón del carrito.
 *
 * Se distingue del teclado por la velocidad: el lector escribe todo el código
 * en milisegundos, una persona no. Cuando el foco está en un campo se le deja
 * a ese campo —ahí puede estar escribiéndose cualquier cosa— y lo mismo dentro
 * de un modal, que tiene su propio trabajo.
 *
 * El Enter del lector se anula: si el foco quedó en un botón, ese Enter lo
 * presionaría.
 */
export function useEscanerGlobal(activo: boolean, onEscanear: (codigo: string) => void) {
  const callback = useRef(onEscanear)
  useEffect(() => { callback.current = onEscanear })

  useEffect(() => {
    if (!activo) return

    let buffer = ''
    let ultima = 0

    const escuchar = (e: KeyboardEvent) => {
      if (esEditable(e.target)) return
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return

      const ahora = performance.now()
      if (ahora - ultima > PAUSA_HUMANA_MS) buffer = ''
      ultima = ahora

      if (e.key === 'Enter') {
        if (buffer.length >= MINIMO_CARACTERES) {
          e.preventDefault()
          e.stopPropagation()
          callback.current(buffer)
        }
        buffer = ''
        return
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) buffer += e.key
    }

    window.addEventListener('keydown', escuchar, true)
    return () => window.removeEventListener('keydown', escuchar, true)
  }, [activo])
}
