import { useRef, useState } from 'react'
import { Loader2, ScanBarcode, X } from 'lucide-react'

/** Botón y campo del modo escáner. Los hooks que escuchan al lector están en `@/lib/escaner`. */

/** Interruptor del modo escáner, para poner junto al buscador. */
export function BotonEscaner({ activo, onCambiar }: { activo: boolean; onCambiar: (activo: boolean) => void }) {
  return (
    <button type="button" className="btn" data-on={activo || undefined} onClick={() => onCambiar(!activo)}
      title={activo ? 'Volver a buscar por texto' : 'Buscar con el lector de código de barras'}
      aria-pressed={activo}>
      <ScanBarcode size={15} /> {activo ? 'Escaneando' : 'Escanear'}
    </button>
  )
}

interface CampoEscanerProps {
  onEscanear: (codigo: string) => void
  cargando?: boolean
  placeholder?: string
}

/**
 * Campo que recibe el código del lector. Ocupa el lugar del buscador mientras
 * el modo escáner está encendido.
 *
 * No busca mientras se escribe: espera al Enter que manda el lector al final.
 * Así un código a medio llegar no dispara búsquedas, y también se puede teclear
 * un código a mano y confirmarlo con Enter.
 */
export function CampoEscaner({ onEscanear, cargando, placeholder = 'Escanea un código de barras…' }: CampoEscanerProps) {
  const [valor, setValor] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  return (
    <div className="toolbar-search escaner-campo" style={{ flex: 1, minWidth: 180 }}>
      <ScanBarcode />
      <input
        ref={ref}
        autoFocus
        placeholder={placeholder}
        value={valor}
        inputMode="none"
        autoComplete="off"
        onChange={(e) => setValor(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            const codigo = valor.trim()
            if (codigo) onEscanear(codigo)
            // Se vacía al instante para que el siguiente escaneo no se pegue a
            // este, y el foco se queda para seguir escaneando.
            setValor('')
          } else if (e.key === 'Escape' && valor) {
            e.preventDefault()
            setValor('')
          }
        }}
        data-escaner
      />
      {cargando && <Loader2 size={14} className="spin" style={{ color: 'var(--text-faint)' }} />}
      {valor && (
        <button type="button" className="ts-clear" onClick={() => { setValor(''); ref.current?.focus() }} aria-label="Limpiar">
          <X size={14} />
        </button>
      )}
    </div>
  )
}
