import type { CambioLinea } from './cotizacion'
import type { OpcionCatalogo, Paginado } from './producto'

export type VentaEstado = 'completada' | 'pendiente' | 'cancelada'
export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'mixto' | 'credito' | 'saldo'
/** Solo dos: una línea escrita a mano sigue siendo un producto o un servicio.
 *  Lo que la distingue es no tener producto_id ni servicio_id. */
export type ItemTipo = 'producto' | 'servicio'

export interface VentaDetalle {
  id: number
  venta_id: number
  tipo: ItemTipo
  cantidad: number
  descripcion: string
  precio_unitario: number
  descuento: number
  subtotal: number
  total: number
  producto_id: number | null
  servicio_id: number | null
  referencia: string | null
  producto?: { id: number; nombre: string; sku: string } | null
  servicio?: { id: number; nombre: string } | null
}

export interface Venta {
  id: number
  numero_venta: string
  cliente_id: number | null
  usuario_id: number | null
  sucursal_id: number | null
  estado: VentaEstado
  metodo_pago: MetodoPago
  subtotal: number
  descuento_total: number
  total: number
  observaciones: string | null
  created_at: string
  cliente: { id: number; nombre: string; nit: string | null } | null
  usuario: { id: number; nombres: string; apellidos: string } | null
  detalles: VentaDetalle[]
  /**
   * Derivados de las devoluciones que referencian a esta venta. La venta no se
   * modifica al devolver —`total` sigue siendo lo facturado—, así que estos
   * campos son lo que permite ver que algo volvió.
   */
  total_devuelto: number
  total_neto: number
  esta_devuelta: boolean
  /**
   * Parte del total cubierta con el saldo a favor del cliente. Cuando el saldo
   * cubre todo, `metodo_pago` ya es 'saldo'; esto importa en los pagos parciales,
   * donde el método solo nombra cómo se pagó el resto.
   */
  saldo_aplicado: number
  /**
   * Con qué se cubrió el total, una línea por forma de pago.
   *
   * `metodo_pago` dice "mixto" y ahí se acaba la información; esto dice cuánto
   * entró por cada vía. Llega vacío en los listados —no se carga la relación
   * para no hacer una consulta por fila— y relleno en la ficha y el comprobante.
   */
  desglose_pago: { metodo: MetodoPago; monto: number; referencia: string | null }[]
  /** Solo en el detalle: las devoluciones con sus líneas. */
  devoluciones?: VentaDevolucion[]
}

/** Una devolución vista desde la venta que la originó. */
export interface VentaDevolucion {
  id: number
  numero_devolucion: string
  fecha: string
  motivo: string
  total: number
  aplicado_a_deuda: number
  reembolsado: number
  aplicado_a_saldo: number
  metodo_reembolso: string | null
  usuario?: { id: number; nombres: string; apellidos: string } | null
  detalles?: { id: number; descripcion: string; cantidad: number; total: number; vuelve_a_inventario: boolean }[]
}

export interface VentaEstadisticas {
  total_monto: number
  count: number
  completadas: number
  pendientes: number
  canceladas: number
  totales: {
    hoy: { ventas: number; total: number }
    semana: { ventas: number; total: number }
    mes: { ventas: number; total: number }
  }
}

export interface VentaFiltros {
  search?: string
  estado?: string
  metodo_pago?: string
  fecha_inicio?: string
  fecha_fin?: string
  monto_min?: number
  monto_max?: number
  sucursal_id?: number
  vendedor_id?: number
  /** Solo las ventas de las que volvió algo. */
  con_devoluciones?: boolean
  sort?: 'fecha_desc' | 'fecha_asc' | 'total_desc' | 'total_asc'
  page?: number
  per_page?: number
}

/** Opciones para los selects de sucursal y vendedor, que vienen con el listado. */
export interface VentaCatalogos {
  sucursales: OpcionCatalogo[]
  vendedores: OpcionCatalogo[]
}

export interface VentasResponse {
  success: boolean
  ventas: Paginado<Venta>
  estadisticas: VentaEstadisticas
  catalogos: VentaCatalogos
}

// ── POS ──────────────────────────────────────────────────────────────────
export interface ResultadoBusqueda {
  id: number
  nombre: string
  nombre_completo?: string
  precio: number
  tipo: 'producto' | 'servicio'
  sku?: string
  codigo?: string
  marca?: string | null
  stock?: number
  imagen?: string | null
  ubicacion?: string | null
  precio_regular?: number
  en_oferta?: boolean
  vendidos?: number
}

/** Lo que devuelve escanear un código en la venta. */
export interface ProductoEscaneado {
  producto: ResultadoBusqueda
  /** Si se puede agregar al carrito. */
  disponible: boolean
  /** Por qué no, cuando no se puede. */
  motivo: 'inactivo' | 'sin_stock' | null
}

export interface ClienteBusqueda {
  id: number
  nombre: string
  nit: string | null
  email: string | null
  telefono: string | null
  /** Saldo a favor del cliente, para poder ofrecerlo en el punto de venta. */
  saldo_favor?: number | null
}

export interface VentaItemPayload {
  tipo: ItemTipo
  cantidad: number
  descripcion: string
  precio_unitario: number
  costo?: number | null
  descuento?: number
  producto_id?: number | null
  servicio_id?: number | null
  referencia?: string | null
}

/**
 * Lo que el cliente puede entregar de verdad.
 *
 * No incluye `credito` ni `saldo`: esos no los elige quien cobra, los deduce el
 * backend según si la venta quedó fiada y cuánto cubrió el saldo a favor.
 */
export type MetodoCobro = 'efectivo' | 'tarjeta' | 'transferencia'

export const METODOS_COBRO: MetodoCobro[] = ['efectivo', 'tarjeta', 'transferencia']

/** Cuántos billetes o monedas de una denominación entraron (+) o salieron (−). */
export interface DenominacionPayload {
  denominacion: number
  cantidad: number
}

/**
 * Una forma de pago usada en un cobro.
 *
 * Varias líneas = pago mixto. Es lo que permite saber cuánto efectivo entró de
 * verdad: antes la palabra "mixto" no decía nada del reparto.
 */
export interface LineaPagoPayload {
  metodo: MetodoCobro
  monto: number
  /** Nº de boleta, últimos 4 de la tarjeta, referencia de la transferencia. */
  referencia?: string | null
  denominaciones?: DenominacionPayload[] | null
}

export interface StoreVentaPayload {
  items: VentaItemPayload[]
  cliente_id?: number | null
  metodo_pago: MetodoPago
  observaciones?: string | null
  nombre_cliente_credito?: string | null
  sucursal_id?: number | null
  /** Origen: la cotización queda marcada como convertida al guardarse la venta. */
  cotizacion_id?: number | null
  /**
   * Saldo a favor del cliente que paga esta venta. El backend lo topa al total y
   * rechaza la venta si el saldo no alcanza.
   */
  saldo_aplicado?: number | null
  /**
   * Desglose del cobro. Sus líneas deben sumar lo que el cliente entregó —el
   * total menos el saldo aplicado—, o el backend rechaza la venta entera.
   * Si se omite, el backend deduce una sola línea por el total.
   */
  pagos?: LineaPagoPayload[] | null
  /**
   * Lo que dejó pagado al llevarse una venta a crédito. El capital del crédito
   * sigue siendo el total: esto entra como abono del primer día.
   */
  adelanto?: { monto: number; pagos?: LineaPagoPayload[] | null } | null
}

// ── Repetir una venta ────────────────────────────────────────────────────────

/**
 * Prellenado para volver a registrar una venta.
 *
 * A diferencia de una cotización, el precio que viaja en `precio_unitario` es el
 * DE HOY, no el de aquella venta: una venta pasada no promete nada sobre una
 * futura. `precio_anterior` viaja solo para poder mostrar la diferencia.
 */
export interface LineaParaRepetir {
  tipo: 'producto' | 'servicio'
  cantidad: number
  descripcion: string
  /** Precio vigente. En una línea manual, el de la venta original: no hay catálogo. */
  precio_unitario: number
  precio_anterior: number
  costo: number | null
  /** Siempre 0: un descuento fue una concesión de aquella venta, no de esta. */
  descuento: number
  /** El que llevaba la venta original, para poder volver a aplicarlo a mano. */
  descuento_previo: number
  producto_id: number | null
  servicio_id: number | null
  stock: number | null
  disponible: boolean
  cambios: CambioLinea[]
}

export interface ParaRepetirResponse {
  success: boolean
  venta: {
    id: number
    numero_venta: string
    estado: VentaEstado
    cliente_id: number | null
    cliente: ClienteBusqueda | null
    sucursal_id: number | null
    metodo_pago: MetodoPago
    observaciones: string | null
    created_at: string
  }
  items: LineaParaRepetir[]
  avisos: { precio: number; stock: number; no_disponible: number }
}
