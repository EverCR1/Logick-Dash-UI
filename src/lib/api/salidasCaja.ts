import { apiClient } from './client'
import type { Paginado } from '@/types/producto'
import type {
  SalidaCaja, StoreSalidaPayload, StoreTraspasoPayload, Traspaso,
} from '@/types/caja'

export const salidasCajaApi = {
  listar: async (filtros: { caja_id?: number; tipo?: string; desde?: string; hasta?: string } = {}) => {
    const { data } = await apiClient.get<{ success: boolean; salidas: Paginado<SalidaCaja> }>(
      '/salidas-caja', { params: filtros },
    )
    return data.salidas
  },

  registrar: async (payload: StoreSalidaPayload): Promise<SalidaCaja> => {
    const { data } = await apiClient.post<{ success: boolean; salida: SalidaCaja }>('/salidas-caja', payload)
    return data.salida
  },

  // ── Traspasos ──────────────────────────────────────────────────────────────

  traspasos: async (filtros: { caja_id?: number } = {}) => {
    const { data } = await apiClient.get<{ success: boolean; traspasos: Paginado<Traspaso> }>(
      '/traspasos-caja', { params: filtros },
    )
    return data.traspasos
  },

  enviar: async (payload: StoreTraspasoPayload): Promise<Traspaso> => {
    const { data } = await apiClient.post<{ success: boolean; traspaso: Traspaso }>('/traspasos-caja', payload)
    return data.traspaso
  },

  /** Confirma la llegada: hasta aquí el dinero no estaba en ninguna caja. */
  recibir: async (id: number, denominaciones?: { denominacion: number; cantidad: number }[]) => {
    const { data } = await apiClient.post<{ success: boolean; traspaso: Traspaso }>(
      `/traspasos-caja/${id}/recibir`, { denominaciones },
    )
    return data.traspaso
  },

  /** Devuelve el dinero a su origen. El motivo es obligatorio. */
  rechazar: async (id: number, motivo: string) => {
    const { data } = await apiClient.post<{ success: boolean; traspaso: Traspaso }>(
      `/traspasos-caja/${id}/rechazar`, { motivo },
    )
    return data.traspaso
  },
}
