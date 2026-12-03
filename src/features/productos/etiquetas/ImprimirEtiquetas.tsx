import { useState } from 'react'
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Loader2, Package, Plus, Printer, Search, Wand2, X } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { BotonEscaner, CampoEscaner } from '@/components/ui/Escaner'
import { useEscanerGlobal, useModoEscaner } from '@/lib/escaner'
import { productosApi } from '@/lib/api'
import { invalidarProductos } from '@/lib/cache'
import { useDebounce } from '@/lib/hooks'
import { porHoja, type FormatoEtiqueta } from './plantillas'
import type { Producto } from '@/types/producto'

export type ProductoEtiqueta = Pick<Producto, 'id' | 'sku' | 'nombre_completo' | 'codigo_barras'>

interface Linea {
  producto: ProductoEtiqueta
  cantidad: number
}

interface Props {
  onClose: () => void
  /** Productos con que abre, p. ej. desde la ficha de uno. */
  iniciales?: ProductoEtiqueta[]
}

const MAX_POR_PRODUCTO = 500

/**
 * Hoja de etiquetas de código de barras para imprimir y pegar.
 *
 * A los productos sin código se les crea uno al imprimir: es el momento en que
 * de verdad hace falta, y así no hay un paso aparte de "generar" antes de
 * etiquetar. Se monta solo mientras está abierto, así que cada vez empieza con
 * la lista que le pasen.
 */
export function ImprimirEtiquetas({ onClose, iniciales = [] }: Props) {
  const queryClient = useQueryClient()
  const [lineas, setLineas] = useState<Linea[]>(() => iniciales.map((p) => ({ producto: p, cantidad: 1 })))
  const [formato, setFormato] = useState<FormatoEtiqueta>('normal')
  const [saltar, setSaltar] = useState(0)
  const [guias, setGuias] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const busquedaDebounced = useDebounce(busqueda)
  const [escaner, setEscaner] = useModoEscaner('etiquetas')
  const [trabajando, setTrabajando] = useState(false)
  const [cargandoSinCodigo, setCargandoSinCodigo] = useState(false)

  const resultados = useQuery({
    queryKey: ['etiquetas-buscar', busquedaDebounced],
    queryFn: () => productosApi.listar({ search: busquedaDebounced, per_page: 8 }),
    enabled: !escaner && busquedaDebounced.trim().length >= 2,
    placeholderData: keepPreviousData,
    select: (r) => r.productos.data,
  })

  const agregar = (p: ProductoEtiqueta, cantidad = 1) => {
    setLineas((prev) => {
      const existe = prev.find((l) => l.producto.id === p.id)
      if (existe) {
        return prev.map((l) => l === existe ? { ...l, cantidad: Math.min(MAX_POR_PRODUCTO, l.cantidad + cantidad) } : l)
      }
      return [...prev, { producto: p, cantidad }]
    })
  }

  const fijarCantidad = (id: number, valor: string) => {
    const n = Math.min(MAX_POR_PRODUCTO, Math.max(1, Math.trunc(Number(valor.replace(/\D/g, ''))) || 1))
    setLineas((prev) => prev.map((l) => l.producto.id === id ? { ...l, cantidad: n } : l))
  }

  const quitar = (id: number) => setLineas((prev) => prev.filter((l) => l.producto.id !== id))

  const escanear = async (codigo: string) => {
    try {
      const p = await productosApi.porCodigo(codigo)
      if (!p) { toast.error(`Ningún producto tiene el código ${codigo}`); return }
      agregar(p)
      toast.success(p.nombre_completo, { description: 'Agregado a las etiquetas', duration: 1500 })
    } catch {
      toast.error('No se pudo buscar el código')
    }
  }

  // El modal es un diálogo: el escáner global lo ignora a propósito, así que
  // aquí solo cuenta el campo. Se deja el hook por si el foco sale del modal.
  useEscanerGlobal(escaner, escanear)

  const agregarSinCodigo = async () => {
    setCargandoSinCodigo(true)
    try {
      const r = await productosApi.listar({ codigo_barras: 'sin', estado: 'activo', per_page: 200 })
      const nuevos = r.productos.data.filter((p) => !lineas.some((l) => l.producto.id === p.id))
      if (nuevos.length === 0) { toast.info('No hay productos activos sin código por agregar'); return }
      setLineas((prev) => [...prev, ...nuevos.map((p) => ({ producto: p, cantidad: 1 }))])
      toast.success(`${nuevos.length} productos sin código agregados`)
    } catch {
      toast.error('No se pudieron cargar los productos sin código')
    } finally {
      setCargandoSinCodigo(false)
    }
  }

  const total = lineas.reduce((s, l) => s + l.cantidad, 0)
  const hojas = total === 0 ? 0 : Math.ceil((saltar + total) / porHoja(formato))
  const sinCodigo = lineas.filter((l) => !l.producto.codigo_barras?.trim())

  const imprimir = async () => {
    if (lineas.length === 0) { toast.error('Agrega al menos un producto'); return }
    // La pestaña se abre en el clic: abierta después de esperar a la API, el
    // navegador la tomaría por una ventana emergente y la bloquearía.
    const tab = window.open('', '_blank')
    setTrabajando(true)
    try {
      let codigos = new Map(lineas.map((l) => [l.producto.id, l.producto.codigo_barras?.trim() ?? '']))

      if (sinCodigo.length > 0) {
        const creados = await productosApi.generarCodigos(sinCodigo.map((l) => l.producto.id))
        codigos = new Map([...codigos, ...creados.map((c) => [c.id, c.codigo_barras] as const)])
        setLineas((prev) => prev.map((l) => ({ ...l, producto: { ...l.producto, codigo_barras: codigos.get(l.producto.id) ?? null } })))
        invalidarProductos(queryClient)
        queryClient.invalidateQueries({ queryKey: ['producto-detalle'] })
        queryClient.invalidateQueries({ queryKey: ['producto'] })
      }

      const etiquetas = lineas.flatMap((l) => Array.from({ length: l.cantidad }, () => ({
        nombre: l.producto.nombre_completo,
        sku: l.producto.sku,
        codigo: codigos.get(l.producto.id) ?? '',
      }))).filter((e) => e.codigo)

      const { abrirEtiquetas } = await import('./etiquetas-pdf')
      if (!(await abrirEtiquetas({ etiquetas, formato, saltar, guias }, tab))) {
        toast.error('No se pudo generar la hoja de etiquetas')
      }
    } catch {
      tab?.close()
      toast.error('No se pudieron crear los códigos que faltaban')
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="lg"
      title="Imprimir etiquetas"
      description="Hoja carta con código de barras, nombre y SKU. Imprímela al 100 %, sin ajustar a la página."
      footer={<>
        <span className="muted" style={{ fontSize: 12, marginRight: 'auto' }}>
          {total} {total === 1 ? 'etiqueta' : 'etiquetas'} · {hojas} {hojas === 1 ? 'hoja' : 'hojas'}
        </span>
        <button type="button" className="btn" onClick={onClose} disabled={trabajando}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={imprimir} disabled={trabajando || lineas.length === 0}>
          {trabajando ? <Loader2 size={14} className="spin" /> : <Printer size={14} />} Imprimir
        </button>
      </>}>
      <div style={{ display: 'grid', gap: 14 }}>
        {/* Formato de la hoja */}
        <div className="metodo-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <button type="button" className="metodo-pill" data-on={formato === 'normal'} onClick={() => { setFormato('normal'); setSaltar(0) }}>
            <span>Normal · 30 por hoja</span>
          </button>
          <button type="button" className="metodo-pill" data-on={formato === 'pequena'} onClick={() => { setFormato('pequena'); setSaltar(0) }}>
            <span>Pequeña · 65 por hoja</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            Empezar en la etiqueta
            <input className="form-input tnum" style={{ width: 64, height: 30 }} inputMode="numeric"
              value={saltar + 1}
              onChange={(e) => setSaltar(Math.min(porHoja(formato) - 1, Math.max(0, (Number(e.target.value.replace(/\D/g, '')) || 1) - 1)))} />
            <span className="muted" style={{ fontSize: 11.5 }}>de {porHoja(formato)}, para aprovechar una hoja ya usada</span>
          </label>
          <label className="form-check">
            <input type="checkbox" checked={guias} onChange={(e) => setGuias(e.target.checked)} />
            Líneas de corte
          </label>
        </div>

        {/* Agregar productos */}
        <div className="venta-buscador">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {escaner ? (
              <CampoEscaner onEscanear={escanear} placeholder="Escanea un producto para agregarlo…" />
            ) : (
              <div className="toolbar-search" style={{ flex: 1, minWidth: 200 }}>
                <Search size={15} />
                <input placeholder="Buscar producto por nombre o SKU…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} autoFocus />
                {resultados.isFetching && <Loader2 size={14} className="spin" style={{ color: 'var(--text-faint)' }} />}
                {busqueda && <button type="button" className="ts-clear" onClick={() => setBusqueda('')} aria-label="Limpiar"><X size={14} /></button>}
              </div>
            )}
            <BotonEscaner activo={escaner} onCambiar={(v) => { setEscaner(v); setBusqueda('') }} />
            <button type="button" className="btn" onClick={agregarSinCodigo} disabled={cargandoSinCodigo}
              title="Agrega todos los productos activos que todavía no tienen código de barras">
              {cargandoSinCodigo ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />} Todos los sin código
            </button>
          </div>

          {!escaner && busqueda.trim().length >= 2 && (
            <div className="venta-resultados">
              {resultados.isLoading ? (
                <div className="muted" style={{ fontSize: 12.5, padding: '10px 4px' }}>Buscando…</div>
              ) : (resultados.data ?? []).length === 0 ? (
                <div className="muted" style={{ fontSize: 12.5, padding: '10px 4px' }}>Sin resultados.</div>
              ) : (resultados.data ?? []).map((p) => (
                <button key={p.id} type="button" className="venta-resultado" onClick={() => { agregar(p); setBusqueda('') }}>
                  <span className="vr-thumb"><Package size={16} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="vr-nombre">{p.nombre_completo}</div>
                    <div className="muted" style={{ fontSize: 11 }}>{p.sku} · {p.codigo_barras || 'sin código'}</div>
                  </div>
                  <Plus size={15} style={{ color: 'var(--accent)' }} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Lista */}
        {lineas.length === 0 ? (
          <div className="empty" style={{ padding: 30 }}>
            <Printer size={24} />
            <div style={{ fontSize: 12.5 }}>Agrega los productos a etiquetar</div>
            <div className="muted" style={{ fontSize: 11.5 }}>Búscalos, escanéalos o agrega de una vez todos los que no tienen código.</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
            {lineas.map((l) => (
              <div key={l.producto.id} className="etiqueta-linea">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="vr-nombre">{l.producto.nombre_completo}</div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    SKU {l.producto.sku} · {l.producto.codigo_barras?.trim()
                      ? <span className="tnum">{l.producto.codigo_barras}</span>
                      : <span style={{ color: 'var(--accent-text)' }}>se le creará un código al imprimir</span>}
                  </div>
                </div>
                <input className="form-input tnum" style={{ width: 64, height: 30, textAlign: 'center' }} inputMode="numeric"
                  aria-label={`Etiquetas de ${l.producto.nombre_completo}`}
                  value={l.cantidad} onChange={(e) => fijarCantidad(l.producto.id, e.target.value)}
                  onFocus={(e) => e.target.select()} />
                <button type="button" className="icon-btn danger" onClick={() => quitar(l.producto.id)} aria-label="Quitar"><X size={14} /></button>
              </div>
            ))}
          </div>
        )}

        {sinCodigo.length > 0 && (
          <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
            {sinCodigo.length === 1 ? 'Un producto no tiene' : `${sinCodigo.length} productos no tienen`} código de barras.
            Al imprimir se les crea uno interno (empieza con 2), que queda guardado en el producto.
          </span>
        )}
      </div>
    </Modal>
  )
}
