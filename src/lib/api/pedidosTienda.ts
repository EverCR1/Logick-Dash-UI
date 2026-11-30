import { apiClient } from './client'
import type { Pedido, PedidoEstado, PedidoFiltros, PedidosResponse } from '@/types/pedido'
import type { LineaPagoPayload } from '@/types/venta'

const BASE = '/pedidos-tienda'

export const pedidosTiendaApi = {
  listar: async (filtros: PedidoFiltros = {}): Promise<PedidosResponse> => {
    const { data } = await apiClient.get<PedidosResponse>(BASE, { params: filtros })
    return data
  },
  obtener: async (id: number): Promise<Pedido> => {
    const { data } = await apiClient.get<{ success: boolean; pedido: Pedido }>(`${BASE}/${id}`)
    return data.pedido
  },
  /**
   * Registra el cobro de un pedido entregado en mano.
   *
   * El dinero entra al mismo cajón que una venta, así que pasa por el mismo
   * libro. Si no se registrara, al cerrar la caja aparecería un sobrante del
   * tamaño del pedido y nadie sabría de dónde salió.
   */
  cobrar: async (id: number, pagos: LineaPagoPayload[]): Promise<void> => {
    await apiClient.post(`/pedidos-tienda/${id}/cobrar`, { pagos })
  },

  cambiarEstado: async (id: number, estado: PedidoEstado): Promise<void> => {
    await apiClient.patch(`${BASE}/${id}/estado`, { estado })
  },
}
