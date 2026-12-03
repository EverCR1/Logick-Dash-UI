import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { AlertTriangle, Loader2, ScanBarcode, Wand2 } from 'lucide-react'
import { useEscanerGlobal } from '@/lib/escaner'
import { productosApi } from '@/lib/api'
import { invalidarProductos } from '@/lib/cache'
import type { Producto } from '@/types/producto'

interface Props {
  value: string
  onChange: (codigo: string) => void
  /** El producto que se edita, para no avisar que el código es "de otro" cuando es el suyo. */
  productoId?: number
  invalido?: boolean
}

/**
 * Código de barras del producto, para escribirlo o leerlo con el lector.
 *
 * El lector termina cada código con Enter, y en un formulario eso lo enviaría a
 * medio llenar. Aquí el Enter solo confirma el código.
 *
 * Al confirmarlo se revisa si ya es de otro producto. La API también lo
 * rechazaría al guardar, pero saberlo al escanear evita llenar todo el
 * formulario para enterarse al final, y dice de cuál es.
 */
export function CampoCodigoBarras({ value, onChange, productoId, invalido }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()
  // Encendido con el botón: el siguiente código que llegue va a este campo,
  // aunque el foco se haya ido a otro lado. Se apaga solo al recibirlo.
  const [escuchando, setEscuchando] = useState(false)
  const [duenio, setDuenio] = useState<Producto | null>(null)

  const verificar = async (codigo: string) => {
    const limpio = codigo.trim()
    if (!limpio) { setDuenio(null); return }
    try {
      const p = await productosApi.porCodigo(limpio)
      setDuenio(p && p.id !== productoId ? p : null)
    } catch {
      // Si no se pudo revisar, lo dirá la API al guardar.
      setDuenio(null)
    }
  }

  const recibir = (codigo: string) => {
    onChange(codigo)
    setEscuchando(false)
    verificar(codigo)
  }

  useEscanerGlobal(escuchando, recibir)

  // Se guarda en el momento, no al guardar el formulario: el código sale del
  // id y tiene que reservarse ya para que nadie más lo tome.
  const [generando, setGenerando] = useState(false)
  const generar = async () => {
    if (!productoId) return
    setGenerando(true)
    try {
      onChange(await productosApi.generarCodigo(productoId))
      setDuenio(null)
      invalidarProductos(queryClient)
      queryClient.invalidateQueries({ queryKey: ['producto'] })
      toast.success('Código de barras creado')
    } catch (err) {
      toast.error(isAxiosError(err) && err.response?.status === 422
        ? (err.response.data?.message ?? 'Este producto ya tiene código')
        : 'No se pudo crear el código')
    } finally {
      setGenerando(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          ref={ref}
          className="form-input"
          style={{ flex: 1 }}
          value={value}
          placeholder={escuchando ? 'Escanea el código ahora…' : undefined}
          aria-invalid={invalido || !!duenio}
          data-escuchando={escuchando || undefined}
          autoComplete="off"
          onChange={(e) => { onChange(e.target.value); setDuenio(null) }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            setEscuchando(false)
            verificar(value)
          }}
          onBlur={() => verificar(value)}
        />
        <button type="button" className="btn" data-on={escuchando || undefined}
          title="Leer el código con el lector"
          onClick={() => { setEscuchando(true); ref.current?.focus(); ref.current?.select() }}>
          <ScanBarcode size={14} /> Escanear
        </button>
        {productoId && !value.trim() && (
          <button type="button" className="btn" onClick={generar} disabled={generando}
            title="Crear un código interno para imprimir su etiqueta">
            {generando ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />} Generar
          </button>
        )}
      </div>

      {/* Al crear todavía no hay id del que sacar el código; no hace falta un
          paso aparte: se crea solo al imprimir su etiqueta. */}
      {!productoId && !value.trim() && (
        <span className="muted" style={{ fontSize: 11 }}>
          ¿No trae código? Déjalo vacío: se le crea uno al imprimir su etiqueta.
        </span>
      )}

      {duenio && (
        <div className="aviso-inline" data-tono="warn">
          <AlertTriangle size={13} />
          <span>
            Este código ya es de{' '}
            <Link to={`/productos/${duenio.id}`} target="_blank" rel="noreferrer"><b>{duenio.nombre_completo ?? duenio.nombre}</b></Link>
            {' '}({duenio.sku}). Un código solo puede ser de un producto.
          </span>
        </div>
      )}
    </div>
  )
}
