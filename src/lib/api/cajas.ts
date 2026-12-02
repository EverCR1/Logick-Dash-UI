import { apiClient } from './client'
import type {
  AbrirCajaPayload, Arqueo, ArqueoPayload, Caja, DesgloseCaja, MiSesionResponse, MovimientoPendiente,
  ReporteCaja, ResumenSesion, SesionAbiertaResumida, StoreCajaPayload, UltimoCierre,
} from '@/types/caja'
import type { Inventario } from '@/lib/denominaciones'
import type { DenominacionPayload } from '@/types/venta'

export const cajasApi = {
  listar: async (): Promise<Caja[]> => {
    const { data } = await apiClient.get<{ success: boolean; cajas: Caja[] }>('/cajas')
    return data.cajas
  },

  /**
   * El turno al que irían los cobros de quien consulta.
   *
   * Lo pide el punto de venta para avisar antes de cobrar, en vez de dejar que
   * la venta falle con un cliente delante.
   */
  miSesion: async (): Promise<MiSesionResponse> => {
    const { data } = await apiClient.get<{ success: boolean } & MiSesionResponse>('/cajas/mi-sesion')
    return { sesion: data.sesion, cajas_disponibles: data.cajas_disponibles }
  },

  crear: async (payload: StoreCajaPayload): Promise<Caja> => {
    const { data } = await apiClient.post<{ success: boolean; caja: Caja }>('/cajas', payload)
    return data.caja
  },

  actualizar: async (id: number, payload: Partial<Pick<Caja, 'nombre' | 'estado'>>): Promise<Caja> => {
    const { data } = await apiClient.patch<{ success: boolean; caja: Caja }>(`/cajas/${id}`, payload)
    return data.caja
  },

  abrir: async (id: number, payload: AbrirCajaPayload): Promise<SesionAbiertaResumida> => {
    const { data } = await apiClient.post<{ success: boolean; sesion: SesionAbiertaResumida }>(
      `/cajas/${id}/abrir`, payload,
    )
    return data.sesion
  },

  /** Con qué quedó la caja al cerrar, para no contar de cero al abrir. Null si nunca cerró. */
  ultimoCierre: async (id: number): Promise<UltimoCierre | null> => {
    const { data } = await apiClient.get<{ success: boolean; ultimo_cierre: UltimoCierre | null }>(
      `/cajas/${id}/ultimo-cierre`,
    )
    return data.ultimo_cierre
  },

  /**
   * Qué billetes debería haber en la caja.
   *
   * Aproximado a propósito: el desglose de cada cobro es opcional, así que
   * refleja lo que se alcanzó a registrar. Sirve para sugerir cambio y ver qué
   * denominación se acaba, no como verdad contable.
   */
  inventario: async (cajaId: number): Promise<Inventario> => {
    const { data } = await apiClient.get<{ success: boolean; inventario: Inventario; abierta: boolean }>(
      `/cajas/${cajaId}/inventario`,
    )
    return data.inventario
  },

  /**
   * Cuántos billetes y monedas hay de cada uno, y si el dato es exacto.
   *
   * Solo administradores: a quien opera la caja le diría qué contar al cerrar
   * a ciegas.
   */
  desglose: async (cajaId: number): Promise<DesgloseCaja> => {
    const { data } = await apiClient.get<{ success: boolean; desglose: DesgloseCaja }>(
      `/cajas/${cajaId}/desglose`,
    )
    return data.desglose
  },

  /** Cobros del turno a los que les falta decir con qué billetes se pagaron. */
  sinDesglose: async (sesionId: number): Promise<MovimientoPendiente[]> => {
    const { data } = await apiClient.get<{ success: boolean; movimientos: MovimientoPendiente[] }>(
      `/caja-sesiones/${sesionId}/sin-desglose`,
    )
    return data.movimientos
  },

  /** Rellena o corrige el desglose de un movimiento ya registrado. */
  guardarDenominaciones: async (movimientoId: number, denominaciones: DenominacionPayload[]): Promise<void> => {
    await apiClient.put(`/movimientos-dinero/${movimientoId}/denominaciones`, { denominaciones })
  },

  /**
   * Corte Z: contar el dinero y cerrar el turno.
   *
   * No se le manda cuánto se esperaba ni si el conteo fue a ciegas — eso lo
   * decide el servidor. Dejarlo en manos del navegador convertiría el control
   * en una casilla que cualquiera desmarca.
   */
  cerrar: async (sesionId: number, payload: ArqueoPayload): Promise<Arqueo> => {
    const { data } = await apiClient.post<{ success: boolean; arqueo: Arqueo }>(
      `/caja-sesiones/${sesionId}/cerrar`, payload,
    )
    return data.arqueo
  },

  /** Conteo espontáneo de una caja fuerte, sin cerrar nada. */
  arquear: async (cajaId: number, payload: ArqueoPayload): Promise<Arqueo> => {
    const { data } = await apiClient.post<{ success: boolean; arqueo: Arqueo }>(
      `/cajas/${cajaId}/arquear`, payload,
    )
    return data.arqueo
  },

  /** Qué pasó con el dinero en un periodo. Solo administradores. */
  reporte: async (params: { desde: string; hasta: string; caja_id?: number }): Promise<ReporteCaja> => {
    const { data } = await apiClient.get<{ success: boolean; reporte: ReporteCaja }>(
      '/reporte-caja', { params },
    )
    return data.reporte
  },

  /** Historial de conteos de una caja, con sus diferencias. */
  arqueos: async (cajaId: number): Promise<Arqueo[]> => {
    const { data } = await apiClient.get<{ success: boolean; arqueos: Arqueo[] }>(
      `/cajas/${cajaId}/arqueos`,
    )
    return data.arqueos
  },

  /** Corte X. No cierra nada, se puede pedir las veces que haga falta. */
  resumen: async (sesionId: number): Promise<ResumenSesion> => {
    const { data } = await apiClient.get<{ success: boolean; resumen: ResumenSesion }>(
      `/caja-sesiones/${sesionId}/resumen`,
    )
    return data.resumen
  },
}
