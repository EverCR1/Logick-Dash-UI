/**
 * `principal` es la del mostrador: abre y cierra por turno.
 * `fuerte` guarda el efectivo del día y surte cambio a la principal; no tiene
 * turnos, es un saldo continuo que solo ven los administradores.
 */
export type TipoCaja = 'principal' | 'fuerte'

export interface SesionAbiertaResumida {
  id: number
  abierta_en: string
  fondo_inicial: number
  abierta_por: { id: number; nombres: string; apellidos: string } | null
}

export interface Caja {
  id: number
  nombre: string
  tipo: TipoCaja
  estado: 'activa' | 'inactiva'
  sucursal: { id: number; nombre: string } | null
  usa_sesiones: boolean
  sesion_abierta: SesionAbiertaResumida | null
  /** Solo para cajas fuertes: lo que el libro dice que guardan. Null en las principales. */
  efectivo: number | null
}

/**
 * Corte X: la foto del turno sin cerrarlo.
 *
 * Entradas y salidas van por separado porque un neto de Q0 puede esconder
 * Q5,000 que entraron y Q5,000 que salieron, y no es lo mismo para quien revisa.
 */
export interface ResumenSesion {
  sesion: { id: number; caja_id: number; estado: string; abierta_en: string; cerrada_en: string | null }
  caja: { id: number; nombre: string; tipo: TipoCaja } | null
  /** Tarjeta y transferencia: se declaran para cuadrar contra banco, fuera del conteo físico. */
  otros_metodos: Record<string, number>
  movimientos: number
  sin_desglose: number
  operadores: { id: number; nombres: string; apellidos: string }[]
  /**
   * Las cifras de efectivo vienen recortadas porque quien consulta no es
   * administrador. Si un vendedor las viera no contaría el cajón al cerrar:
   * escribiría el número que el sistema espera, y el arqueo ciego quedaría en
   * adorno. Por eso los cinco campos de abajo son opcionales.
   */
  efectivo_oculto: boolean
  fondo_inicial?: number
  efectivo_entradas?: number
  efectivo_salidas?: number
  efectivo_neto?: number
  efectivo_esperado?: number
}

export interface MiSesionResponse {
  sesion: ResumenSesion | null
  /** Cuando no hay turno: las que esta persona puede abrir, para ofrecerlo ahí mismo. */
  cajas_disponibles: { id: number; nombre: string }[]
}

/**
 * Un conteo físico del dinero: el del cierre de un turno o uno espontáneo.
 *
 * `esperado` y `contado` son fotos del momento y no se recalculan nunca. Si se
 * recalcularan, un movimiento registrado tarde borraría hacia atrás la prueba
 * de que faltó dinero.
 */
export interface Arqueo {
  id: number
  caja_id: number
  caja_sesion_id: number | null
  tipo: 'cierre' | 'espontaneo'
  esperado: string | number
  contado: string | number
  diferencia: string | number
  /** Si quien contó no veía el esperado. Un conteo no ciego vale menos como control. */
  fue_ciego: boolean
  observaciones: string | null
  created_at: string
  usuario?: { id: number; nombres: string; apellidos: string } | null
}

export interface ArqueoPayload {
  /** El total, cuando no se cuenta por billete. */
  contado?: number
  /** Conteo por denominación. Si viene, fija el total y evita dedazos. */
  denominaciones?: { denominacion: number; cantidad: number }[]
  observaciones?: string | null
}

export interface StoreCajaPayload {
  sucursal_id: number
  nombre: string
  tipo: TipoCaja
}

/**
 * Con qué quedó la caja del mostrador al cerrar su último turno.
 *
 * Es lo que se contó, no lo que el sistema esperaba. Sirve para precargar la
 * apertura: casi siempre se abre con lo mismo que se cerró.
 */
export interface UltimoCierre {
  fecha: string
  cerrada_por: { id: number; nombres: string; apellidos: string } | null
  contado: number
  /** Lo que entró con la caja ya cerrada, como un traspaso devuelto. */
  posteriores: { cantidad: number; monto: number }
  /** `contado` más `posteriores`: lo que debería haber en el cajón al abrir. */
  fondo: number
  denominaciones: { denominacion: number; cantidad: number }[]
  /** Si los billetes explican todo el fondo. Si no, hay que contar. */
  completo: boolean
}

export interface AbrirCajaPayload {
  fondo_inicial: number
  /** Quien abre se agrega solo, así que puede ir vacío cuando trabaja una sola persona. */
  operadores?: number[]
  observaciones?: string | null
  /**
   * Desglose del fondo por billete. Opcional, como todos: sin él se sabe cuánto
   * hay pero no de qué está hecho, y las sugerencias de cambio salen peor.
   * Aquí siempre va en positivo: se cuenta lo que hay, no se mueve dinero.
   */
  denominaciones?: { denominacion: number; cantidad: number }[] | null
}

/**
 * Cobro en efectivo al que le falta el desglose por billete.
 *
 * Son los que se registraron con prisa. El total ya cuadra; esto solo mejora el
 * inventario, así que se puede llenar cuando baje la cola.
 */
export interface MovimientoPendiente {
  id: number
  monto: number
  fecha: string
  creado_en: string
  concepto: string | null
  origen: string
  referencia: string | null
}

/**
 * Billetes y monedas de una caja, con qué tan confiable es el dato.
 *
 * El inventario solo suma los cobros que alguien desglosó. `completo` dice si
 * todo está declarado y cuadra con el libro; si no, es lo último que el sistema
 * recuerda y el resto de campos explica qué le falta.
 */
export interface DesgloseCaja {
  /** Una principal sin turno no tiene nada en el cajón que atribuir. */
  abierta: boolean
  sesion_id: number | null
  inventario: Record<string, number>
  total_desglosado: number
  efectivo_esperado: number
  /** Lo que el libro espera y los billetes no explican. */
  diferencia: number
  punto_partida: {
    tipo: 'conteo' | 'apertura' | 'ninguno'
    fecha: string | null
    monto: number
    con_desglose: boolean
  } | null
  sin_desglose: { cantidad: number; monto: number }
  completo: boolean
}

// ── Salidas de caja ──────────────────────────────────────────────────────────

/**
 * `gasto` es del negocio y es un costo. `retiro` es dinero del dueño: saca
 * efectivo del cajón pero no baja la utilidad. Mezclarlos daría cifras falsas.
 */
export type TipoSalida = 'gasto' | 'retiro'

export interface SalidaCaja {
  id: number
  caja_id: number
  tipo: TipoSalida
  concepto: string
  categoria: string | null
  monto: string | number
  comprobante: string | null
  fecha: string
  created_at: string
  caja?: { id: number; nombre: string } | null
  usuario?: { id: number; nombres: string; apellidos: string } | null
}

export interface StoreSalidaPayload {
  caja_id: number
  tipo: TipoSalida
  concepto: string
  categoria?: string | null
  monto: number
  /** Nº de factura o recibo. Por ahora es texto, no un archivo. */
  comprobante?: string | null
  fecha?: string | null
  /** Billetes que se apartan, en positivo: el signo lo pone el servidor. */
  denominaciones?: { denominacion: number; cantidad: number }[] | null
}

// ── Traspasos entre cajas ────────────────────────────────────────────────────

/**
 * `enviado` es dinero en camino: salió del origen y todavía no entra al
 * destino, así que no cuenta en ninguna de las dos. Es la verdad, y es el tramo
 * donde el dinero se pierde si nadie confirma.
 */
export type EstadoTraspaso = 'enviado' | 'recibido' | 'rechazado'

export interface Traspaso {
  id: number
  origen_caja_id: number
  destino_caja_id: number
  monto: string | number
  estado: EstadoTraspaso
  enviado_en: string
  resuelto_en: string | null
  observaciones: string | null
  origen?: { id: number; nombre: string } | null
  destino?: { id: number; nombre: string } | null
  envia?: { id: number; nombres: string; apellidos: string } | null
  recibe?: { id: number; nombres: string; apellidos: string } | null
}

export interface StoreTraspasoPayload {
  origen_caja_id: number
  destino_caja_id: number
  monto: number
  observaciones?: string | null
  denominaciones?: { denominacion: number; cantidad: number }[] | null
}

// ── Reporte de caja ──────────────────────────────────────────────────────────

/**
 * Qué pasó con el dinero en un periodo.
 *
 * No repite el reporte de ingresos: aquí no interesa cuánto se ganó sino cuánto
 * se movió, cuánto se descuadró y quién estaba cuando pasó.
 */
export interface ReporteCaja {
  periodo: { desde: string; hasta: string }
  /** Entradas y salidas por separado: un neto de Q0 puede esconder dos errores. */
  efectivo: { entradas: number; salidas: number; neto: number }
  /** Tarjeta y transferencia, para cuadrar contra banco y datáfono. */
  otros: Record<string, number>
  diferencias: {
    conteos: number
    cuadrados: number
    faltantes: number
    total_faltante: number
    sobrantes: number
    total_sobrante: number
    /** Conteos hechos por alguien que podía ver el esperado: valen menos como control. */
    no_ciegos: number
  }
  por_persona: {
    id: number
    nombre: string
    conteos: number
    neto: number
    faltante: number
    sobrante: number
  }[]
  salidas: {
    gastos: number
    gastos_conteo: number
    retiros: number
    retiros_conteo: number
    por_categoria: { categoria: string; total: number }[]
  }
}
