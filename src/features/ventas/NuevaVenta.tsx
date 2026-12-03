import { useState, useMemo, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import {
  Loader2, Plus, Minus, Trash2, X, Search, ShoppingCart, ChevronsLeft, ChevronUp,
  Banknote, CreditCard, Landmark, Shuffle, Clock, User, Receipt, Package, Boxes, AlertCircle, MapPin, Percent, Store,
} from 'lucide-react'
import { Select } from '@/components/ui/Select'
import { Pagination } from '@/components/ui/Pagination'
import { BotonEscaner, CampoEscaner } from '@/components/ui/Escaner'
import { useEscanerGlobal, useModoEscaner } from '@/lib/escaner'
import { CrearClienteRapido } from './CrearClienteRapido'
import { useAuth } from '@/lib/auth'
import { ventasApi, catalogosApi, cotizacionesApi, cajasApi } from '@/lib/api'
import { AbrirCaja } from '../caja/AbrirCaja'
import { CobroEfectivo } from '../caja/CobroEfectivo'
import { DiferenciasCotizacion } from '../cotizaciones/DiferenciasCotizacion'
import { DiferenciasRepetir } from './DiferenciasRepetir'
import { useDebounce, usePaginacionLocal, useAutoPageSize } from '@/lib/hooks'
import { CATALOGO_POS, invalidarProductos } from '@/lib/cache'
import { q } from '@/lib/format'
import { METODO_LABEL } from './venta-estados'
import { DesglosePago } from './DesglosePago'
import { faltantePara } from '@/lib/pagos'
import type {
  ClienteBusqueda, DenominacionPayload, LineaPagoPayload, MetodoPago, ResultadoBusqueda, VentaItemPayload,
} from '@/types/venta'

interface CartItem {
  key: string
  tipo: 'producto' | 'servicio'
  descripcion: string
  precio_unitario: number
  cantidad: number
  descuento: number
  producto_id?: number
  servicio_id?: number
  stock?: number
  custom?: boolean   // línea manual: descripción/tipo/costo editables
  costo?: number     // costo unitario (solo líneas manuales); undefined = sin registrar
}

/** Campo vacío = sin costo registrado (undefined), distinto de un 0 escrito a propósito. */
function costoDeInput(valor: string): number | undefined {
  if (valor.trim() === '') return undefined
  return Math.max(0, Number(valor) || 0)
}

type Vista = 'terminal' | 'formulario'
type TabCat = 'todos' | 'producto' | 'servicio'

const METODOS: { value: MetodoPago; icon: React.ComponentType<{ size?: number }> }[] = [
  { value: 'efectivo', icon: Banknote },
  { value: 'tarjeta', icon: CreditCard },
  { value: 'transferencia', icon: Landmark },
  { value: 'mixto', icon: Shuffle },
  { value: 'credito', icon: Clock },
]

// Catálogo cargado de una vez; la paginación es en cliente
const CATALOGO_LIMIT = 300

let _seq = 0
const nuevaKey = () => `it-${++_seq}-${Date.now()}`

export default function NuevaVenta() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { usuario } = useAuth()

  // Venta que nace de una cotización: /ventas/nueva?cotizacion=ID
  const [params] = useSearchParams()
  const cotizacionId = params.get('cotizacion') ? Number(params.get('cotizacion')) : null
  // Venta que repite otra: /ventas/nueva?repetir=ID. A diferencia de la
  // cotización no marca nada en el origen — es solo un prellenado.
  const repetirId = params.get('repetir') ? Number(params.get('repetir')) : null
  const [avisoDif, setAvisoDif] = useState(true)

  const [vista, setVista] = useState<Vista>(() => (localStorage.getItem('ventas_nueva_vista') as Vista) || 'terminal')
  useEffect(() => { localStorage.setItem('ventas_nueva_vista', vista) }, [vista])

  const [tab, setTab] = useState<'producto' | 'servicio'>('producto') // vista formulario
  const [tabCat, setTabCat] = useState<TabCat>('todos')                // vista terminal
  const [query, setQuery] = useState('')
  const queryDebounced = useDebounce(query)
  const [cart, setCart] = useState<CartItem[]>([])
  const [dctoAbierto, setDctoAbierto] = useState<Set<string>>(new Set())  // líneas con el campo de descuento visible
  const [cliente, setCliente] = useState<ClienteBusqueda | null>(null)
  const [clienteQuery, setClienteQuery] = useState('')
  const clienteQueryDebounced = useDebounce(clienteQuery)
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo')
  const [sucursalId, setSucursalId] = useState(() => usuario?.sucursal_id ? String(usuario.sucursal_id) : 'default')
  const [observaciones, setObservaciones] = useState('')
  const [crearCliente, setCrearCliente] = useState(false)
  // Se apaga solo al cambiar de cliente: el saldo es de quien estaba antes
  const [usarSaldo, setUsarSaldo] = useState(false)
  const [ticketAbierto, setTicketAbierto] = useState(false) // drawer del ticket en móvil
  // Reparto del cobro cuando el método es mixto. Con un solo método no hace
  // falta: el backend deduce la línea por el total.
  const [lineasPago, setLineasPago] = useState<LineaPagoPayload[]>([])
  // Lo que el cliente deja pagado al llevarse una venta a crédito. Antes había
  // que registrar la venta y luego ir a créditos a meter el abono a mano.
  const [adelanto, setAdelanto] = useState(0)
  const [lineasAdelanto, setLineasAdelanto] = useState<LineaPagoPayload[]>([])
  // Caja que se ofrece abrir cuando el cobro en efectivo se bloquea por no
  // haber turno. Null = el diálogo está cerrado.
  const [abrirCaja, setAbrirCaja] = useState<{ id: number; nombre: string } | null>(null)
  // Desglose por billete del cobro en efectivo simple. Opcional: si se deja
  // sin detallar, el total de la caja cuadra igual.
  const [detallarEfectivo, setDetallarEfectivo] = useState(false)
  const [billetesEfectivo, setBilletesEfectivo] = useState<DenominacionPayload[] | null>(null)

  /**
   * Turno de caja al que irían estos cobros.
   *
   * Se consulta para avisar antes de cobrar en vez de dejar que la venta falle.
   * Mientras no exista ninguna caja creada no devuelve nada y no estorba: el
   * módulo no se activa hasta que se crea la primera.
   */
  const miSesion = useQuery({
    queryKey: ['mi-sesion'],
    queryFn: cajasApi.miSesion,
    staleTime: 1000 * 60,
    // Un 409 aquí significa que opera varias cajas abiertas; no vale reintentar.
    retry: false,
  })

  /**
   * Qué billetes hay en la caja del turno.
   *
   * Solo sirve para sugerir un cambio que se pueda dar de verdad y para avisar
   * si se entrega más de lo que debería haber. Nunca bloquea: el desglose es
   * opcional, así que el inventario puede ir corto y eso no es un error.
   */
  const cajaId = miSesion.data?.sesion?.caja?.id
  const inventarioQuery = useQuery({
    queryKey: ['caja-inventario', cajaId],
    queryFn: () => cajasApi.inventario(cajaId!),
    enabled: !!cajaId,
    staleTime: 1000 * 30,
  })

  /**
   * Inventario con el que trabajan los paneles de billetes.
   *
   * `undefined` apaga la opción de detallar: sin turno abierto, un desglose se
   * guardaría colgando de ningún cajón y ningún inventario lo leería. Con turno
   * pero sin datos todavía, un objeto vacío deja detallar igual y simplemente
   * no sugiere nada.
   */
  const inventario = cajaId ? (inventarioQuery.data ?? {}) : undefined

  const { data: sucursales = [] } = useQuery({
    queryKey: ['sucursales-activas'], queryFn: catalogosApi.sucursalesActivas, staleTime: 1000 * 60 * 10,
  })

  useEffect(() => {
    if (usuario?.sucursal_id && sucursalId === 'default') setSucursalId(String(usuario.sucursal_id))
  }, [usuario]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Precarga desde una cotización ────────────────────────────────────────────
  const desdeCotizacion = useQuery({
    queryKey: ['cotizacion-para-venta', cotizacionId],
    queryFn: () => cotizacionesApi.paraVenta(cotizacionId!),
    enabled: cotizacionId !== null,
    // Una sola vez: si el vendedor ya ajustó precios a mano, un refetch se los
    // pisaría con los de la cotización.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    const d = desdeCotizacion.data
    if (!d) return
    setCart(d.items.map((it) => ({
      key: nuevaKey(),
      tipo: it.tipo,
      descripcion: it.descripcion,
      // El precio cotizado, no el de hoy: es lo que se le prometió al cliente.
      // La diferencia se avisa arriba y se puede corregir a mano.
      precio_unitario: Number(it.precio_unitario) || 0,
      cantidad: it.cantidad,
      descuento: Number(it.descuento) || 0,
      producto_id: it.producto_id ?? undefined,
      servicio_id: it.servicio_id ?? undefined,
      stock: it.stock ?? undefined,
      custom: it.producto_id == null && it.servicio_id == null,
      costo: it.costo ?? undefined,
    })))
    if (d.cotizacion.cliente) setCliente(d.cotizacion.cliente)
    if (d.cotizacion.sucursal_id) setSucursalId(String(d.cotizacion.sucursal_id))
    if (d.cotizacion.observaciones) setObservaciones(d.cotizacion.observaciones)
  }, [desdeCotizacion.data])

  useEffect(() => {
    if (desdeCotizacion.isError) toast.error('No se pudo cargar la cotización')
  }, [desdeCotizacion.isError])

  // El saldo es de un cliente concreto: al cambiarlo o quitarlo, la casilla se
  // apaga sola para no aplicar el saldo de quien ya no está seleccionado.
  useEffect(() => { setUsarSaldo(false) }, [cliente?.id])

  // ── Precarga repitiendo otra venta ───────────────────────────────────────────
  const desdeVenta = useQuery({
    queryKey: ['venta-para-repetir', repetirId],
    queryFn: () => ventasApi.paraRepetir(repetirId!),
    enabled: repetirId !== null,
    // Igual que con la cotización: una sola vez, para no pisar ajustes a mano.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    const d = desdeVenta.data
    if (!d) return
    setCart(d.items.map((it) => ({
      key: nuevaKey(),
      tipo: it.tipo,
      descripcion: it.descripcion,
      // El precio de hoy, no el de aquella venta: no se le prometió nada al
      // cliente. La diferencia se avisa arriba por si conviene ajustarla.
      precio_unitario: Number(it.precio_unitario) || 0,
      cantidad: it.cantidad,
      descuento: 0,
      producto_id: it.producto_id ?? undefined,
      servicio_id: it.servicio_id ?? undefined,
      stock: it.stock ?? undefined,
      custom: it.producto_id == null && it.servicio_id == null,
      costo: it.costo ?? undefined,
    })))
    if (d.venta.cliente) setCliente(d.venta.cliente)
    if (d.venta.sucursal_id) setSucursalId(String(d.venta.sucursal_id))
    if (d.venta.observaciones) setObservaciones(d.venta.observaciones)
    // El método sí se hereda: es la forma de pago habitual de ese cliente, y
    // cambiarlo cuesta un clic.
    if (d.venta.metodo_pago) setMetodo(d.venta.metodo_pago)
  }, [desdeVenta.data])

  useEffect(() => {
    if (desdeVenta.isError) toast.error('No se pudo cargar la venta a repetir')
  }, [desdeVenta.isError])

  // ── Búsqueda vista Formulario (dropdown flotante) ────────────────────────────
  const habilitarBusqueda = queryDebounced.trim().length >= 1
  const mostrarResultados = query.trim().length >= 1
  const busqueda = useQuery({
    queryKey: [CATALOGO_POS, 'buscar', tab, queryDebounced],
    queryFn: () => tab === 'producto' ? ventasApi.buscarProductos(queryDebounced) : ventasApi.buscarServicios(queryDebounced),
    enabled: vista === 'formulario' && habilitarBusqueda,
    placeholderData: keepPreviousData,
  })

  // ── Catálogo vista Terminal (grid paginado) ──────────────────────────────────
  // En la terminal cargamos ambos catálogos de una vez (query vacía = catálogo completo);
  // el filtro por pestaña (Todos/Productos/Servicios) es en cliente.
  const enTerminal = vista === 'terminal'
  const catProductos = useQuery({
    queryKey: [CATALOGO_POS, 'productos', queryDebounced],
    queryFn: () => ventasApi.buscarProductos(queryDebounced, CATALOGO_LIMIT),
    enabled: enTerminal,
    placeholderData: keepPreviousData,
  })
  const catServicios = useQuery({
    queryKey: [CATALOGO_POS, 'servicios', queryDebounced],
    queryFn: () => ventasApi.buscarServicios(queryDebounced, CATALOGO_LIMIT),
    enabled: enTerminal,
    placeholderData: keepPreviousData,
  })

  const catalogo = useMemo<ResultadoBusqueda[]>(() => {
    const prod = catProductos.data ?? []
    const serv = catServicios.data ?? []
    if (tabCat === 'producto') return prod
    if (tabCat === 'servicio') return serv
    // "Todos": cada lista ya viene ordenada por más vendido, pero concatenarlas
    // dejaría todos los productos antes que cualquier servicio sin importar ventas
    // reales. Se mezclan y reordenan por "vendidos" para que compitan entre sí.
    return [...prod, ...serv].sort((a, b) =>
      (b.vendidos ?? 0) - (a.vendidos ?? 0) || a.nombre.localeCompare(b.nombre, 'es'))
  }, [catProductos.data, catServicios.data, tabCat])

  // Spinner solo mientras no haya NADA que mostrar todavía
  const cargandoCatalogo = (catProductos.isLoading || catServicios.isLoading) && catalogo.length === 0
  const errorCatalogo = catProductos.isError || catServicios.isError
  const recargarCatalogo = () => { catProductos.refetch(); catServicios.refetch() }
  const { ref: catGridRef, perPage: autoPerPage } = useAutoPageSize({ rows: 4 })
  const { slice: catalogoPagina, meta, page, setPage } = usePaginacionLocal(catalogo, autoPerPage)

  // ── Clientes ─────────────────────────────────────────────────────────────────
  const clientesBusqueda = useQuery({
    queryKey: ['venta-clientes', clienteQueryDebounced],
    queryFn: () => ventasApi.buscarClientes(clienteQueryDebounced),
    enabled: clienteQueryDebounced.trim().length >= 1 && !cliente,
    placeholderData: keepPreviousData,
  })

  // ── Carrito ──────────────────────────────────────────────────────────────────
  const agregar = (r: ResultadoBusqueda) => {
    setCart((prev) => {
      const idKey = r.tipo === 'producto' ? 'producto_id' : 'servicio_id'
      const existente = prev.find((c) => c[idKey] === r.id && c.tipo === r.tipo)
      if (existente) {
        if (r.tipo === 'producto' && existente.stock != null && existente.cantidad >= existente.stock) {
          toast.error(`Sin más stock de "${r.nombre}"`)
          return prev
        }
        return prev.map((c) => c === existente ? { ...c, cantidad: c.cantidad + 1 } : c)
      }
      return [...prev, {
        key: nuevaKey(), tipo: r.tipo, descripcion: r.tipo === 'producto' ? (r.nombre_completo || r.nombre) : r.nombre, precio_unitario: Number(r.precio) || 0,
        cantidad: 1, descuento: 0,
        ...(r.tipo === 'producto' ? { producto_id: r.id, stock: r.stock } : { servicio_id: r.id }),
      }]
    })
  }

  // El costo nace vacío, no en 0: un 0 se guardaría como "costo real de 0" y la
  // línea aparecería en reportes con 100% de margen sin ningún aviso.
  const agregarCustom = () => setCart((prev) => [...prev, { key: nuevaKey(), tipo: 'producto', custom: true, descripcion: '', precio_unitario: 0, cantidad: 1, descuento: 0 }])
  const actualizar = (key: string, patch: Partial<CartItem>) => setCart((prev) => prev.map((c) => c.key === key ? { ...c, ...patch } : c))
  const quitar = (key: string) => setCart((prev) => prev.filter((c) => c.key !== key))
  const cambiarCantidad = (c: CartItem, delta: number) => {
    let n = c.cantidad + delta
    if (n < 1) n = 1
    if (c.stock != null && n > c.stock) { n = c.stock; toast.error(`Stock máximo: ${c.stock}`) }
    actualizar(c.key, { cantidad: n })
  }

  const abrirDcto = (key: string) => setDctoAbierto((s) => new Set(s).add(key))
  const cerrarDcto = (c: CartItem) => {
    actualizar(c.key, { descuento: 0 })
    setDctoAbierto((s) => { const n = new Set(s); n.delete(c.key); return n })
  }

  // Cantidad ya en el ticket para un ítem del catálogo (badge de la card)
  const cantEnCarrito = (r: ResultadoBusqueda) => {
    const idKey = r.tipo === 'producto' ? 'producto_id' : 'servicio_id'
    return cart.find((c) => c[idKey] === r.id && c.tipo === r.tipo)?.cantidad ?? 0
  }

  // ── Escáner ──────────────────────────────────────────────────────────────────
  // Se enciende a mano: muchas veces se busca por nombre o SKU, y ahí sirve la
  // búsqueda por texto. Encendido, cada código escaneado entra directo al ticket.
  const [escaner, setEscaner] = useModoEscaner('venta')
  const [escaneando, setEscaneando] = useState(false)

  const cambiarEscaner = (activo: boolean) => { setEscaner(activo); setQuery('') }

  const escanear = async (codigo: string) => {
    setEscaneando(true)
    try {
      const r = await ventasApi.buscarPorCodigo(codigo)
      if (!r) { toast.error(`Ningún producto tiene el código ${codigo}`); return }
      if (!r.disponible) {
        toast.error(r.motivo === 'sin_stock'
          ? `"${r.producto.nombre}" no tiene stock`
          : `"${r.producto.nombre}" está inactivo`)
        return
      }
      // Quien escanea mira el producto y no la pantalla: el aviso confirma que
      // entró y cuántos van. Si ya no hay más stock, `agregar` avisa por su cuenta.
      const ya = cantEnCarrito(r.producto)
      const lleno = r.producto.stock != null && ya >= r.producto.stock
      agregar(r.producto)
      if (!lleno) toast.success(r.producto.nombre, { description: ya > 0 ? `Van ${ya + 1}` : 'Agregado', duration: 1500 })
    } catch {
      toast.error('No se pudo buscar el código')
    } finally {
      setEscaneando(false)
    }
  }

  // Por si el foco quedó fuera del campo, p. ej. tras tocar un botón del ticket.
  useEscanerGlobal(escaner, escanear)

  // Controles extra de una línea manual: clasificación (producto/servicio) y costo
  const customMeta = (c: CartItem) => (
    <div className="custom-meta">
      <div className="custom-tipo-toggle">
        <button type="button" data-tipo="producto" data-active={c.tipo === 'producto'} onClick={() => actualizar(c.key, { tipo: 'producto' })}>Producto</button>
        <button type="button" data-tipo="servicio" data-active={c.tipo === 'servicio'} onClick={() => actualizar(c.key, { tipo: 'servicio' })}>Servicio</button>
      </div>
      <label className="custom-costo" title="Lo que te costó cada unidad, no el total de la línea">Costo c/u Q
        <input type="number" min="0" step="0.01" placeholder="—" value={c.costo ?? ''}
          onChange={(e) => actualizar(c.key, { costo: costoDeInput(e.target.value) })} />
      </label>
    </div>
  )

  const totales = useMemo(() => {
    const subtotal = cart.reduce((s, c) => s + c.precio_unitario * c.cantidad, 0)
    const descuento = cart.reduce((s, c) => s + (c.descuento || 0), 0)
    const unidades = cart.reduce((s, c) => s + c.cantidad, 0)
    return { subtotal, descuento, total: subtotal - descuento, unidades }
  }, [cart])

  const guardar = useMutation({
    mutationFn: () => {
      const items: VentaItemPayload[] = cart.map((c) => ({
        tipo: c.tipo, cantidad: c.cantidad, descripcion: c.descripcion.trim(),
        precio_unitario: c.precio_unitario, descuento: c.descuento || 0,
        // El costo solo aplica a líneas manuales; en las del catálogo se deriva en el
        // reporte. Vacío viaja como null = "sin costo registrado", que el reporte marca.
        costo: c.custom ? (c.costo ?? null) : null,
        producto_id: c.producto_id ?? null, servicio_id: c.servicio_id ?? null,
      }))
      return ventasApi.crear({
        items, cliente_id: cliente?.id ?? null, metodo_pago: metodo,
        sucursal_id: sucursalId !== 'default' ? Number(sucursalId) : null,
        observaciones: observaciones.trim() || null,
        // El backend marca la cotización como convertida solo si la venta se guarda
        cotizacion_id: cotizacionId,
        // El backend lo topa al total y valida que el saldo alcance
        saldo_aplicado: usarSaldo && saldoAplicable > 0 ? saldoAplicable : null,
        // Solo cuando el cobro se reparte, o cuando se detallaron los billetes
        // de un cobro en efectivo. Con un método único y sin desglose el backend
        // deduce la línea por el total y no hace falta mandar nada.
        pagos: metodo === 'mixto'
          ? lineasPago
          : metodo === 'efectivo' && billetesEfectivo
            ? [{ metodo: 'efectivo' as const, monto: porCobrar, denominaciones: billetesEfectivo }]
            : null,
        adelanto: metodo === 'credito' && adelanto > 0
          ? { monto: adelanto, pagos: lineasAdelanto }
          : null,
      })
    },
    onSuccess: (venta) => {
      toast.success(`Venta ${venta.numero_venta} registrada`)
      // Refresca todo lo que muestra ingreso/ganancia reconocidos
      for (const key of [['ventas'], ['dashboard'], ['dashboard-serie'], ['rep-resumen'], ['rep-ganancias']]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      // La venta acaba de descontar stock: el catálogo del POS quedó viejo y es
      // justo lo primero que se vuelve a ver si se registra otra venta seguida.
      invalidarProductos(queryClient)
      // Y el cajón cambió: el inventario de billetes alimenta la sugerencia de
      // cambio de la venta siguiente, que suele ser inmediata.
      queryClient.invalidateQueries({ queryKey: ['caja-inventario'] })
      queryClient.invalidateQueries({ queryKey: ['mi-sesion'] })
      // La cotización acaba de quedar convertida
      if (cotizacionId) queryClient.invalidateQueries({ queryKey: ['cotizaciones'] })
      navigate('/ventas')
    },
    onError: (err) => {
      if (!isAxiosError(err)) { toast.error('No se pudo registrar la venta'); return }

      // No hay turno de caja abierto. El backend manda cuáles puede abrir esta
      // persona para ofrecerlo aquí mismo: mandarla a buscar el módulo con un
      // cliente delante sería el peor momento posible.
      if (err.response?.status === 409 && err.response.data?.codigo === 'caja_cerrada') {
        const cajas = err.response.data?.cajas_disponibles ?? []
        setAbrirCaja(cajas[0] ?? null)
        toast.error(err.response.data?.message ?? 'No hay una caja abierta')
        return
      }

      if (err.response?.status === 422) toast.error(err.response.data?.message ?? 'Revisa los items de la venta')
      else toast.error('No se pudo registrar la venta')
    },
  })

  const submit = () => {
    if (cart.length === 0) { toast.error('Agrega al menos un item'); return }
    for (const c of cart) {
      if (!c.descripcion.trim()) { toast.error('Todos los items necesitan descripción'); return }
      if (c.precio_unitario < 0 || c.cantidad < 1) { toast.error('Revisa precios y cantidades'); return }
      if (c.descuento > c.precio_unitario * c.cantidad) { toast.error(`El descuento de "${c.descripcion}" supera su subtotal`); return }
    }
    if (metodo === 'credito' && !cliente) { toast.error('Selecciona o crea un cliente para registrar el crédito'); return }

    // Se avisa aquí y no en el backend porque allá el rechazo tira la venta
    // entera: mejor que no salga a que salga y vuelva con error.
    if (metodo === 'mixto' && Math.abs(faltaCobro) >= 0.01) {
      toast.error(faltaCobro > 0
        ? `Faltan ${q(faltaCobro)} por repartir entre las formas de pago`
        : `El reparto se pasa ${q(Math.abs(faltaCobro))} del total a cobrar`)
      return
    }

    if (metodo === 'credito' && adelanto > 0) {
      if (adelanto > adelantoMaximo) {
        toast.error('El adelanto no puede cubrir todo lo que se fía')
        return
      }
      if (Math.abs(faltaAdelanto) >= 0.01) {
        toast.error('Indica con qué se pagó el adelanto')
        return
      }
    }

    guardar.mutate()
  }

  const resultados = busqueda.data ?? []

  // ── Bloques reutilizables ────────────────────────────────────────────────────
  /**
   * Saldo a favor del cliente elegido, si lo tiene.
   *
   * Se ofrece topado al total: aplicar más dejaría al cliente pagando de más.
   * Retirar el resto es un reembolso desde su ficha, no parte de esta venta.
   */
  const saldoDisponible = Math.max(0, Number(cliente?.saldo_favor ?? 0))
  const saldoAplicable = Math.min(saldoDisponible, totales.total)
  const saldoUsado = usarSaldo && saldoAplicable > 0 ? saldoAplicable : 0

  /** Lo que el cliente entrega de verdad: el total menos lo que cubrió su saldo. */
  const porCobrar = Math.round((totales.total - saldoUsado) * 100) / 100
  const faltaCobro = faltantePara(lineasPago, porCobrar)
  const faltaAdelanto = faltantePara(lineasAdelanto, adelanto)
  /** Tope del adelanto: dejarlo llegar al total convertiría el crédito en una venta de contado. */
  const adelantoMaximo = Math.max(0, Math.round((porCobrar - 0.01) * 100) / 100)

  /**
   * El desglose solo existe mientras el método sea mixto, y el adelanto mientras
   * sea crédito. Se limpia aquí y no en un efecto porque es consecuencia directa
   * del clic: cambiar de método con las líneas puestas mandaría un reparto que
   * ya no corresponde a lo que se cobra.
   */
  const cambiarMetodo = (nuevo: MetodoPago) => {
    setMetodo(nuevo)
    if (nuevo !== 'mixto') setLineasPago([])
    if (nuevo !== 'credito') { setAdelanto(0); setLineasAdelanto([]) }
  }

  /**
   * Con una sola línea el reparto todavía no se ha hecho, así que sigue al total
   * mientras cambia el carrito. En cuanto hay dos o más son cifras que alguien
   * escribió: no se tocan, y si dejan de cuadrar se avisa en lugar de corregirlas
   * por su cuenta.
   */
  useEffect(() => {
    if (metodo !== 'mixto') return
    setLineasPago((prev) => (
      prev.length <= 1 ? [{ metodo: prev[0]?.metodo ?? 'efectivo', monto: porCobrar }] : prev
    ))
  }, [metodo, porCobrar])

  useEffect(() => {
    if (adelanto <= 0) { setLineasAdelanto([]); return }
    setLineasAdelanto((prev) => (
      prev.length <= 1 ? [{ metodo: prev[0]?.metodo ?? 'efectivo', monto: adelanto }] : prev
    ))
  }, [adelanto])

  const bloqueSaldo = saldoDisponible > 0 && (
    <div className="venta-credito-aviso" style={{ display: 'grid', gap: 6 }}>
      <label className="form-check">
        <input type="checkbox" checked={usarSaldo} onChange={(e) => setUsarSaldo(e.target.checked)} />
        Usar su saldo a favor ({q(saldoDisponible)})
      </label>
      {usarSaldo && (
        <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
          Se aplicarán {q(saldoAplicable)}
          {saldoAplicable < totales.total && <> y quedan {q(totales.total - saldoAplicable)} por cobrar</>}
          {saldoDisponible > totales.total && <>. Le sobrarán {q(saldoDisponible - totales.total)} a favor</>}.
        </span>
      )}
    </div>
  )

  /**
   * Reparto del cobro mixto.
   *
   * Es lo que antes se perdía: la venta guardaba la palabra "mixto" y nadie
   * podía saber después cuánto de ese dinero fue efectivo.
   */
  const bloqueCobro = metodo === 'mixto' && porCobrar > 0 && (
    <div className="venta-credito-aviso" style={{ display: 'grid', gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 600 }}>
        ¿Cómo paga los {q(porCobrar)}?
        {saldoUsado > 0 && <span className="muted" style={{ fontWeight: 400 }}> · {q(saldoUsado)} los cubre su saldo</span>}
      </span>
      <DesglosePago total={porCobrar} lineas={lineasPago} onChange={setLineasPago} inventario={inventario} />
    </div>
  )

  /**
   * Adelanto de una venta a crédito.
   *
   * Evita el camino de antes: registrar la venta, ir al módulo de créditos y
   * meter el abono a mano. El capital del crédito sigue siendo el total y esto
   * entra como abono del primer día.
   */
  const bloqueAdelanto = metodo === 'credito' && cliente && totales.total > 0 && (
    <div className="venta-credito-aviso" style={{ display: 'grid', gap: 8 }}>
      <label className="form-check">
        <input
          type="checkbox"
          checked={adelanto > 0}
          onChange={(e) => setAdelanto(e.target.checked ? Math.min(adelantoMaximo, Math.round(porCobrar / 2)) : 0)}
        />
        ¿Dejó un adelanto?
      </label>

      {adelanto > 0 && (
        <>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>Adelanto</span>
            <input
              className="form-input tnum"
              style={{ flex: 1 }}
              type="number"
              min={0}
              max={adelantoMaximo}
              step="0.01"
              inputMode="decimal"
              value={adelanto}
              onChange={(e) => setAdelanto(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>

          {adelanto > adelantoMaximo ? (
            <span style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--neg)' }}>
              El adelanto no puede cubrir todo lo que se fía. Si ya pagó completo, cobra la venta con su
              forma de pago en vez de como crédito.
            </span>
          ) : (
            <DesglosePago
              total={adelanto}
              lineas={lineasAdelanto}
              onChange={setLineasAdelanto}
              nota={`Quedará un crédito de ${q(totales.total)} con ${q(adelanto)} ya abonados: ${q(porCobrar - adelanto)} por cobrar.`}
            />
          )}
        </>
      )}
    </div>
  )

  /**
   * Aviso de caja cerrada.
   *
   * Solo aparece cuando ya existe alguna caja —es decir, cuando el módulo está
   * en uso— y no hay turno abierto. Se muestra antes de cobrar, no después de
   * que falle, y trae el botón para abrirla sin salir de la pantalla.
   */
  const sinCaja = !miSesion.data?.sesion && (miSesion.data?.cajas_disponibles.length ?? 0) > 0

  // Opera más de una caja abierta a la vez: el backend no adivina a cuál imputar
  // el dinero, porque equivocarse descuadra las dos. Hasta que la pantalla
  // permita elegir, lo que toca es cerrar la que no se esté usando.
  const cajaAmbigua = isAxiosError(miSesion.error) && miSesion.error.response?.status === 409

  const bloqueCaja = cajaAmbigua ? (
    <div className="venta-credito-aviso">
      <AlertCircle size={15} />
      <span style={{ flex: 1 }}>
        Tienes <b>más de una caja abierta</b> y no se puede saber en cuál estás cobrando.
        Cierra la que no estés usando desde <b>Caja</b>.
      </span>
    </div>
  ) : sinCaja && (
    <div className="venta-credito-aviso">
      <AlertCircle size={15} />
      <span style={{ flex: 1 }}>
        No hay caja abierta. Los cobros en <b>efectivo</b> no se van a poder registrar.
      </span>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => setAbrirCaja(miSesion.data!.cajas_disponibles[0])}
      >
        Abrir caja
      </button>
    </div>
  )

  /**
   * Detalle por billete de un cobro en efectivo simple.
   *
   * Va plegado por defecto. El caso de "hay cola y no da tiempo" es el normal, y
   * el total de la caja no depende de esto: lo que no se detalle queda en la
   * lista de pendientes del turno y se puede llenar después.
   */
  const bloqueBilletes = metodo === 'efectivo' && porCobrar > 0 && inventario !== undefined && (
    <div style={{ display: 'grid', gap: 8 }}>
      <label className="form-check">
        <input
          type="checkbox"
          checked={detallarEfectivo}
          onChange={(e) => { setDetallarEfectivo(e.target.checked); if (!e.target.checked) setBilletesEfectivo(null) }}
        />
        Detallar billetes <span className="muted" style={{ fontSize: 11 }}>· opcional</span>
      </label>

      {detallarEfectivo && (
        <div className="venta-credito-aviso" style={{ display: 'grid', gap: 10 }}>
          <CobroEfectivo monto={porCobrar} onChange={setBilletesEfectivo} inventario={inventario} />
        </div>
      )}
    </div>
  )

  const bloqueCliente = (
    cliente ? (
      <div className="venta-cliente-chip">
        <User size={14} />
        <span style={{ flex: 1 }}>{cliente.nombre}{cliente.nit ? <span className="muted"> · {cliente.nit}</span> : ''}</span>
        <button type="button" className="icon-btn" title="Quitar" onClick={() => { setCliente(null); setClienteQuery('') }}><X size={14} /></button>
      </div>
    ) : (
      <div style={{ position: 'relative' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="form-input" style={{ flex: 1 }} placeholder="Consumidor final — buscar cliente…" value={clienteQuery} onChange={(e) => setClienteQuery(e.target.value)} />
          <button type="button" className="btn" title="Crear cliente" onClick={() => setCrearCliente(true)}><Plus size={14} /> Nuevo</button>
        </div>
        {clienteQueryDebounced.trim().length >= 1 && (clientesBusqueda.data?.length ?? 0) > 0 && (
          <div className="venta-dropdown">
            {clientesBusqueda.data!.map((cl) => (
              <button key={cl.id} type="button" className="venta-dropdown-item" onClick={() => { setCliente(cl); setClienteQuery('') }}>
                <span style={{ flex: 1 }}>{cl.nombre}</span>
                {cl.nit && <span className="muted" style={{ fontSize: 11.5 }}>{cl.nit}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  )

  const bloqueMetodos = (
    <div className="metodo-grid pos-metodos">
      {METODOS.map(({ value, icon: Icon }) => (
        <button type="button" key={value} className="metodo-pill" data-on={metodo === value} onClick={() => cambiarMetodo(value)}>
          <Icon size={16} />
          <span>{METODO_LABEL[value]}</span>
        </button>
      ))}
    </div>
  )

  return (
    <>
      <div className="page-head" style={{ alignItems: 'center' }}>
        <button className="back-link" onClick={() => navigate('/ventas')}><ChevronsLeft /> Ventas</button>
        <div style={{ fontWeight: 600, fontSize: 16 }}>
          {cotizacionId
            ? `Venta desde ${desdeCotizacion.data?.cotizacion.numero_cotizacion ?? 'cotización'}`
            : repetirId
              ? `Repitiendo ${desdeVenta.data?.venta.numero_venta ?? 'venta'}`
              : 'Nueva venta'}
        </div>
        <div className="pos-view-toggle" style={{ marginLeft: 'auto' }}>
          <button className="pos-view-btn" data-on={vista === 'formulario'} onClick={() => setVista('formulario')}>Formulario</button>
          <button className="pos-view-btn" data-on={vista === 'terminal'} onClick={() => setVista('terminal')}>Terminal POS</button>
        </div>
      </div>

      {avisoDif && desdeCotizacion.data && (
        <DiferenciasCotizacion datos={desdeCotizacion.data} onCerrar={() => setAvisoDif(false)} />
      )}
      {avisoDif && desdeVenta.data && (
        <DiferenciasRepetir datos={desdeVenta.data} onCerrar={() => setAvisoDif(false)} />
      )}

      {vista === 'terminal' ? (
        // ══════════════ VISTA TERMINAL POS ══════════════
        <div className="pos" data-ticket={ticketAbierto ? 'open' : 'closed'}>
          {/* Catálogo */}
          <div className="pos-catalog">
            <div className="pos-toolbar">
              <div className="tabs">
                <button className="tab" data-active={tabCat === 'todos'} onClick={() => setTabCat('todos')}>Todos</button>
                <button className="tab" data-active={tabCat === 'producto'} onClick={() => setTabCat('producto')}>Productos</button>
                <button className="tab" data-active={tabCat === 'servicio'} onClick={() => setTabCat('servicio')}>Servicios</button>
              </div>
              {escaner ? (
                <CampoEscaner onEscanear={escanear} cargando={escaneando} />
              ) : (
                <div className="toolbar-search" style={{ flex: 1, minWidth: 180 }}>
                  <Search size={15} />
                  <input placeholder="Buscar por nombre, SKU o código…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
                  {(catProductos.isFetching || catServicios.isFetching) && <Loader2 size={14} className="spin" style={{ color: 'var(--text-faint)' }} />}
                  {query && <button type="button" className="ts-clear" onClick={() => setQuery('')} aria-label="Limpiar"><X size={14} /></button>}
                </div>
              )}
              <BotonEscaner activo={escaner} onCambiar={cambiarEscaner} />
              <button className="btn" onClick={agregarCustom}><Plus size={14} /> Personalizado</button>
            </div>

            {cargandoCatalogo ? (
              <div className="empty" style={{ padding: 60 }}><Loader2 size={24} className="spin" style={{ color: 'var(--accent)' }} /></div>
            ) : errorCatalogo ? (
              <div className="empty" style={{ padding: 60 }}><AlertCircle size={26} />
                <div style={{ fontSize: 12.5 }}>No se pudo cargar el catálogo</div>
                <button className="btn" style={{ marginTop: 10 }} onClick={recargarCatalogo}>Reintentar</button></div>
            ) : catalogo.length === 0 ? (
              <div className="empty" style={{ padding: 60 }}><Package size={26} />
                <div style={{ fontSize: 12.5 }}>{query.trim() ? 'Sin coincidencias' : 'El catálogo está vacío'}</div></div>
            ) : (
              <>
                <div className="pos-grid" ref={catGridRef}>
                  {catalogoPagina.map((r) => {
                    const cant = cantEnCarrito(r)
                    const dscto = r.en_oferta && r.precio_regular ? Math.round((1 - r.precio / r.precio_regular) * 100) : 0
                    return (
                      <button key={`${r.tipo}-${r.id}`} type="button" className="pos-card" data-tipo={r.tipo} data-on={cant > 0} onClick={() => agregar(r)} title={r.tipo === 'producto' ? (r.nombre_completo || r.nombre) : r.nombre}>
                        {cant > 0 && <span className="pos-card-badge">{cant}</span>}
                        {dscto > 0 && <span className="pos-card-oferta">-{dscto}%</span>}
                        <span className="pos-card-icon">
                          {r.imagen ? <img src={r.imagen} alt="" /> : (r.tipo === 'producto' ? <Package size={18} /> : <Boxes size={18} />)}
                        </span>
                        <div className="pos-card-name">{r.tipo === 'producto' ? (r.nombre_completo || r.nombre) : r.nombre}</div>
                        <div className="pos-card-tags">
                          <span className="pos-tag" data-tipo={r.tipo}>{r.tipo === 'producto' ? 'Producto' : 'Servicio'}</span>
                          {r.tipo === 'producto' && r.stock != null && <span className="pos-tag pos-tag-stock">stock {r.stock}</span>}
                        </div>
                        <div className="pos-card-meta">
                          <span className="mono">{r.sku ?? r.codigo}</span>
                          {r.ubicacion && <span className="pos-card-ubic"><MapPin size={11} /> {r.ubicacion}</span>}
                        </div>
                        <div className="pos-card-precio">
                          {dscto > 0 && r.precio_regular && <span className="pos-card-precio-old">{q(r.precio_regular)}</span>}
                          <span className="pos-card-price">{q(r.precio)}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
                <Pagination meta={meta} page={page} setPage={setPage} />
              </>
            )}
          </div>

          {/* Ticket */}
          <aside className="pos-ticket">
            <div className="card">
              <div className="card-header" style={{ justifyContent: 'space-between' }}>
                <div className="card-title"><Receipt size={15} style={{ color: 'var(--text-muted)' }} />Ticket</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {cart.length > 0 && <button className="icon-action" data-variant="delete" title="Vaciar ticket" onClick={() => setCart([])}><Trash2 /></button>}
                  <button className="pos-ticket-close" title="Cerrar" onClick={() => setTicketAbierto(false)}><X size={16} /></button>
                </div>
              </div>

              <div className="pos-ticket-body">
                {/* Sucursal + Cliente */}
                <div className="pos-meta">
                  <div className="pos-meta-field">
                    <label className="pos-meta-label"><Store size={11} /> Sucursal</label>
                    <Select value={sucursalId} onValueChange={setSucursalId} placeholder="Mi sucursal"
                      options={[{ value: 'default', label: 'Mi sucursal (por defecto)' }, ...sucursales.map((s) => ({ value: String(s.id), label: s.nombre }))]} />
                  </div>
                  <div className="pos-meta-field">
                    <label className="pos-meta-label"><User size={11} /> Cliente</label>
                    {cliente ? (
                      <div className="pos-client-chip">
                        <User size={13} />
                        <span>{cliente.nombre}</span>
                        <button className="cx" title="Quitar cliente" onClick={() => { setCliente(null); setClienteQuery('') }}><X size={13} /></button>
                      </div>
                    ) : (
                      <div className="ac-wrap">
                        <div className="pos-client-search">
                          <Search size={13} />
                          <input placeholder="Consumidor final…" value={clienteQuery} onChange={(e) => setClienteQuery(e.target.value)} />
                          {clienteQuery && (
                            <button className="pos-client-clear" title="Limpiar búsqueda" onClick={() => setClienteQuery('')}><X size={13} /></button>
                          )}
                          <button className="pos-client-add" title="Crear cliente" onClick={() => setCrearCliente(true)}><Plus size={13} /></button>
                        </div>
                        {clienteQueryDebounced.trim().length >= 1 && (clientesBusqueda.data?.length ?? 0) > 0 && (
                          <div className="venta-dropdown">
                            {clientesBusqueda.data!.map((cl) => (
                              <button key={cl.id} type="button" className="venta-dropdown-item" onClick={() => { setCliente(cl); setClienteQuery('') }}>
                                <span style={{ flex: 1 }}>{cl.nombre}</span>
                                {cl.nit && <span className="muted" style={{ fontSize: 11.5 }}>{cl.nit}</span>}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Líneas del ticket */}
                {cart.length === 0 ? (
                  <div className="pos-ticket-empty">
                    <ShoppingCart size={26} />
                    <div style={{ fontWeight: 600, fontSize: 13 }}>Ticket vacío</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>Toca un producto del catálogo para agregarlo.</div>
                  </div>
                ) : (
                  <div className="pos-items">
                    {cart.map((c) => {
                      const mostrarDcto = dctoAbierto.has(c.key) || c.descuento > 0
                      const stepper = (
                        <div className="qty-stepper">
                          <button type="button" title={c.cantidad <= 1 ? 'Quitar' : 'Restar'} data-del={c.cantidad <= 1}
                            onClick={() => c.cantidad <= 1 ? quitar(c.key) : cambiarCantidad(c, -1)}>
                            {c.cantidad <= 1 ? <Trash2 size={12} /> : <Minus size={12} />}
                          </button>
                          <input type="number" min="1" max={c.stock} value={c.cantidad}
                            onChange={(e) => { let n = Math.max(1, Math.floor(Number(e.target.value) || 1)); if (c.stock != null && n > c.stock) { n = c.stock; toast.error(`Stock máximo: ${c.stock}`) } actualizar(c.key, { cantidad: n }) }} />
                          <button type="button" title="Sumar" onClick={() => cambiarCantidad(c, 1)}><Plus size={12} /></button>
                        </div>
                      )
                      const controls = (
                        <div className="tk-controls">
                          {stepper}
                          <div className="tk-price">
                            <span className="tk-price-pre">Q</span>
                            <input className="li-input" type="number" min="0" step="0.01" value={c.precio_unitario}
                              onChange={(e) => actualizar(c.key, { precio_unitario: Math.max(0, Number(e.target.value) || 0) })} />
                          </div>
                          <div className="tk-total tnum">{q(c.precio_unitario * c.cantidad - (c.descuento || 0))}</div>
                        </div>
                      )
                      const descuentoBloque = mostrarDcto ? (
                        <div className="tk-discount">
                          <Percent size={11} />
                          <span>Descuento</span>
                          <span className="tk-price-pre">Q</span>
                          <input className="li-input small" type="number" min="0" step="0.01" value={c.descuento}
                            onChange={(e) => actualizar(c.key, { descuento: Math.max(0, Number(e.target.value) || 0) })} />
                          <button className="cx" title="Quitar descuento" onClick={() => cerrarDcto(c)}><X size={11} /></button>
                        </div>
                      ) : (
                        <button className="tk-add-discount" onClick={() => abrirDcto(c.key)}><Percent size={11} /> Agregar descuento</button>
                      )

                      return (
                        <div key={c.key} className="tk-row">
                          <div className="tk-top">
                            {c.custom
                              ? <input className="li-input tk-name-input" placeholder="Descripción del item" value={c.descripcion} onChange={(e) => actualizar(c.key, { descripcion: e.target.value })} />
                              : <div className="tk-name">{c.descripcion}{c.tipo === 'servicio' && <span className="li-kind">Servicio</span>}</div>}
                            <button className="tk-remove" title="Quitar" onClick={() => quitar(c.key)}><X size={13} /></button>
                          </div>

                          {c.custom && (
                            <div className="custom-tipo-toggle">
                              <button type="button" data-tipo="producto" data-active={c.tipo === 'producto'} onClick={() => actualizar(c.key, { tipo: 'producto' })}>Producto</button>
                              <button type="button" data-tipo="servicio" data-active={c.tipo === 'servicio'} onClick={() => actualizar(c.key, { tipo: 'servicio' })}>Servicio</button>
                            </div>
                          )}

                          {controls}

                          {c.custom && (
                            <label className="tk-costo" title="Lo que te costó cada unidad, no el total de la línea">Costo c/u <span className="tk-price-pre">Q</span>
                              <input className="li-input small" type="number" min="0" step="0.01" placeholder="—" value={c.costo ?? ''}
                                onChange={(e) => actualizar(c.key, { costo: costoDeInput(e.target.value) })} />
                            </label>
                          )}

                          <div className="tk-bottom">{descuentoBloque}</div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Pie: método de pago + observaciones + totales */}
                <div className="pos-foot">
                  <div className="pos-foot-field">
                    <label className="pos-meta-label">Método de pago</label>
                    {bloqueMetodos}
                  </div>
                  {metodo === 'credito' && !cliente && (
                    <div className="venta-credito-aviso">
                      <AlertCircle size={15} />
                      <span>El crédito se registra a nombre del cliente. <b>Selecciona o crea uno</b> arriba.</span>
                    </div>
                  )}

                  {/* Antes que nada: si no hay turno abierto, el efectivo no se
                      va a poder cobrar y conviene saberlo ya, no al confirmar. */}
                  {bloqueCaja}

                  {/* Debajo del método de pago: el saldo es una forma de cubrir
                      parte del total, y aquí es donde se decide cómo se paga. */}
                  {bloqueSaldo}

                  {/* Después del saldo: lo que el cliente entrega es el total
                      menos lo que su saldo ya cubrió. */}
                  {bloqueCobro}
                  {bloqueBilletes}
                  {bloqueAdelanto}

                  <textarea className="form-textarea" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Observaciones (opcional)…" />

                  <div className="sum-rows">
                    <div className="sum-row"><span>Subtotal</span><span className="sv tnum">{q(totales.subtotal)}</span></div>
                    {totales.descuento > 0 && (
                      <div className="sum-row"><span>Descuento</span><span className="sv discount tnum">− {q(totales.descuento)}</span></div>
                    )}
                    <div className="sum-row total">
                      <span>Total <span className="sum-uds">· {totales.unidades} uds</span></span>
                      <span className="sv tnum">{q(totales.total)}</span>
                    </div>
                  </div>

                  <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', height: 44, fontSize: 14 }} onClick={submit} disabled={guardar.isPending || cart.length === 0}>
                    {guardar.isPending ? <Loader2 size={16} className="spin" /> : <ShoppingCart size={16} />} Cobrar {totales.total > 0 ? q(totales.total) : ''}
                  </button>
                </div>
              </div>
            </div>
          </aside>

          {/* Fondo oscuro al abrir el ticket en móvil */}
          <div className="pos-ticket-backdrop" onClick={() => setTicketAbierto(false)} />

          {/* Barra fija inferior (solo móvil): resumen + abrir ticket + cobrar */}
          <div className="pos-mobile-bar">
            <button type="button" className="pos-mobile-summary" onClick={() => setTicketAbierto(true)}>
              <ShoppingCart size={18} />
              <span className="pos-mobile-count">{totales.unidades}</span>
              <span className="pos-mobile-total tnum">{q(totales.total)}</span>
              <ChevronUp size={16} style={{ color: 'var(--text-faint)' }} />
            </button>
            <button type="button" className="btn btn-primary pos-mobile-cobrar" onClick={submit} disabled={guardar.isPending || cart.length === 0}>
              {guardar.isPending ? <Loader2 size={16} className="spin" /> : 'Cobrar'}
            </button>
          </div>
        </div>
      ) : (
        // ══════════════ VISTA FORMULARIO ══════════════
        <div className="venta-create-grid">
          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <div className="card">
              <div className="card-header"><div className="card-title"><User size={15} style={{ color: 'var(--text-muted)' }} />Información general</div></div>
              <div className="form-grid" style={{ padding: 16 }}>
                <div className="form-field col-2" style={{ position: 'relative' }}>
                  <label>Cliente <span className="muted" style={{ fontWeight: 400 }}>· opcional</span></label>
                  {bloqueCliente}
                  {!cliente && <span className="muted" style={{ fontSize: 11, marginTop: 4 }}>Deja vacío para cliente ocasional.</span>}
                </div>

                <div className="form-field col-2">
                  <label>Método de pago</label>
                  {bloqueMetodos}
                </div>

                <div className="form-field">
                  <label>Sucursal</label>
                  <Select value={sucursalId} onValueChange={setSucursalId} placeholder="Mi sucursal"
                    options={[{ value: 'default', label: 'Mi sucursal (por defecto)' }, ...sucursales.map((s) => ({ value: String(s.id), label: s.nombre }))]} />
                </div>

                {metodo === 'credito' && !cliente && (
                  <div className="form-field col-2 venta-credito-aviso">
                    <AlertCircle size={15} />
                    <span>El crédito se registra a nombre del cliente. <b>Selecciona o crea un cliente</b> arriba.</span>
                  </div>
                )}
              </div>
            </div>

            <div className="card venta-card-prod">
              <div className="card-header" style={{ justifyContent: 'space-between' }}>
                <div className="card-title"><ShoppingCart size={15} style={{ color: 'var(--text-muted)' }} />Productos y servicios</div>
                {cart.length > 0 && <button className="btn btn-sm" onClick={() => setCart([])}><Trash2 size={13} /> Vaciar</button>}
              </div>
              <div style={{ padding: 16, display: 'grid', gap: 12 }}>
                <div className="venta-buscador">
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <div className="tabs">
                      <button className="tab" data-active={tab === 'producto'} onClick={() => setTab('producto')}>Productos</button>
                      <button className="tab" data-active={tab === 'servicio'} onClick={() => setTab('servicio')}>Servicios</button>
                    </div>
                    {escaner ? (
                      <CampoEscaner onEscanear={escanear} cargando={escaneando} />
                    ) : (
                      <div className="toolbar-search" style={{ flex: 1, minWidth: 200 }}>
                        <Search size={15} />
                        <input placeholder={`Buscar ${tab === 'producto' ? 'productos' : 'servicios'}…`} value={query} onChange={(e) => setQuery(e.target.value)} />
                        {busqueda.isFetching && <Loader2 size={14} className="spin" style={{ color: 'var(--text-faint)' }} />}
                        {query && <button type="button" className="ts-clear" onClick={() => setQuery('')} aria-label="Limpiar búsqueda"><X size={14} /></button>}
                      </div>
                    )}
                    <BotonEscaner activo={escaner} onCambiar={cambiarEscaner} />
                    <button className="btn" onClick={agregarCustom}><Plus size={14} /> Personalizado</button>
                  </div>

                  {mostrarResultados && (
                    <div className="venta-resultados">
                      {!habilitarBusqueda || busqueda.isFetching ? (
                        <div className="muted" style={{ fontSize: 12.5, padding: '10px 4px' }}>Buscando…</div>
                      ) : resultados.length === 0 ? (
                        <div className="muted" style={{ fontSize: 12.5, padding: '10px 4px' }}>Sin resultados.</div>
                      ) : resultados.map((r) => (
                        <button key={`${r.tipo}-${r.id}`} type="button" className="venta-resultado" onClick={() => { agregar(r); setQuery('') }}>
                          <span className="vr-thumb">
                            {r.imagen ? <img src={r.imagen} alt="" /> : (r.tipo === 'producto' ? <Package size={16} /> : <Boxes size={16} />)}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="vr-nombre">{r.tipo === 'producto' ? (r.nombre_completo || r.nombre) : r.nombre}</div>
                            <div className="muted" style={{ fontSize: 11 }}>{r.sku ?? r.codigo}{r.tipo === 'producto' && r.stock != null ? ` · stock ${r.stock}` : ''}</div>
                          </div>
                          <span style={{ fontWeight: 600, fontSize: 12.5 }}>{q(r.precio)}</span>
                          <Plus size={15} style={{ color: 'var(--accent)' }} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="empty" style={{ padding: 36 }}><ShoppingCart size={26} /><div style={{ fontSize: 12.5 }}>No hay items agregados</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>Busca productos o servicios arriba para agregarlos.</div></div>
                ) : (
                  <table className="tbl venta-items">
                    <thead><tr><th>Descripción</th><th className="num" style={{ width: 130 }}>Precio</th><th style={{ width: 116 }}>Cant.</th><th className="num" style={{ width: 100 }}>Desc.</th><th className="num" style={{ width: 120 }}>Subtotal</th><th style={{ width: 40 }} /></tr></thead>
                    <tbody>
                      {cart.map((c) => (
                        <tr key={c.key}>
                          <td>
                            {c.custom
                              ? <>
                                  <input className="form-input" placeholder="Descripción" value={c.descripcion} onChange={(e) => actualizar(c.key, { descripcion: e.target.value })} />
                                  {customMeta(c)}
                                </>
                              : <span style={{ fontWeight: 500 }}>{c.descripcion}</span>}
                          </td>
                          <td className="num">
                            <input className="form-input ta-r" type="number" min="0" step="0.01" value={c.precio_unitario}
                              onChange={(e) => actualizar(c.key, { precio_unitario: Math.max(0, Number(e.target.value) || 0) })} />
                          </td>
                          <td>
                            <div className="qty-stepper">
                              <button type="button" onClick={() => cambiarCantidad(c, -1)} disabled={c.cantidad <= 1}><Minus size={13} /></button>
                              <input type="number" min="1" max={c.stock} value={c.cantidad}
                                onChange={(e) => { let n = Math.max(1, Math.floor(Number(e.target.value) || 1)); if (c.stock != null && n > c.stock) { n = c.stock; toast.error(`Stock máximo: ${c.stock}`) } actualizar(c.key, { cantidad: n }) }} />
                              <button type="button" onClick={() => cambiarCantidad(c, 1)}><Plus size={13} /></button>
                            </div>
                          </td>
                          <td className="num">
                            <input className="form-input ta-r" type="number" min="0" step="0.01" value={c.descuento}
                              onChange={(e) => actualizar(c.key, { descuento: Math.max(0, Number(e.target.value) || 0) })} />
                          </td>
                          <td className="num tnum" style={{ fontWeight: 600 }}>{q(c.precio_unitario * c.cantidad - (c.descuento || 0))}</td>
                          <td><button className="icon-action" data-variant="delete" title="Quitar" onClick={() => quitar(c.key)}><Trash2 /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-header"><div className="card-title"><Receipt size={15} style={{ color: 'var(--text-muted)' }} />Observaciones</div></div>
              <div style={{ padding: 16 }}>
                <textarea className="form-textarea" rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Notas de la venta (opcional)…" />
              </div>
            </div>
          </div>

          <div className="venta-resumen">
            <div className="card">
              <div className="card-header"><div className="card-title">Resumen</div></div>
              <div style={{ padding: 16, display: 'grid', gap: 10 }}>
                <div className="resumen-row"><span className="muted">Items</span><span className="tnum">{cart.length} · {totales.unidades} uds</span></div>
                <div className="resumen-row"><span className="muted">Subtotal</span><span className="tnum">{q(totales.subtotal)}</span></div>
                {totales.descuento > 0 && <div className="resumen-row"><span className="muted">Descuento</span><span className="tnum" style={{ color: 'var(--neg)' }}>− {q(totales.descuento)}</span></div>}
                <div className="resumen-total"><span>Total</span><span className="tnum">{q(totales.total)}</span></div>
                <div className="resumen-row"><span className="muted">Método</span><span className="badge"><span className="b-dot" />{METODO_LABEL[metodo]}</span></div>
                {metodo === 'credito' && <div className="muted" style={{ fontSize: 11, lineHeight: 1.5 }}>La venta quedará <strong>pendiente</strong> y se creará un crédito por el total.</div>}
                {bloqueCaja}

                {bloqueSaldo}
                {bloqueCobro}
                {bloqueBilletes}
                {bloqueAdelanto}

                <button className="btn btn-primary" style={{ marginTop: 4, height: 42 }} onClick={submit} disabled={guardar.isPending || cart.length === 0}>
                  {guardar.isPending ? <Loader2 size={15} className="spin" /> : <ShoppingCart size={15} />} Registrar venta
                </button>
                <button className="btn" onClick={() => navigate('/ventas')} disabled={guardar.isPending}>Cancelar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <CrearClienteRapido open={crearCliente} onClose={() => setCrearCliente(false)} onCreated={(c) => { setCliente(c); setClienteQuery('') }} />

      {/* Al abrir la caja se reintenta el cobro solo: el cliente sigue ahí y el
          carrito no se tocó. */}
      <AbrirCaja
        open={abrirCaja !== null}
        onClose={() => setAbrirCaja(null)}
        caja={abrirCaja}
        onAbierta={() => { if (cart.length > 0) guardar.mutate() }}
      />
    </>
  )
}
