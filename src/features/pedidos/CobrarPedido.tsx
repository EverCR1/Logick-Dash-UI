import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi, pedidosTiendaApi } from '@/lib/api'
import { q } from '@/lib/format'
import { cuadra } from '@/lib/pagos'
import { DesglosePago } from '../ventas/DesglosePago'
import type { LineaPagoPayload } from '@/types/venta'

/**
 * Registrar el dinero de un pedido entregado en mano.
 *
 * Un pedido no es una venta —son flujos distintos y así siguen— pero el dinero
 * entra al mismo cajón. Sin registrarlo, al cerrar la caja aparecería un
 * sobrante del tamaño del pedido y nadie sabría de dónde salió.
 */
export function CobrarPedido({ open, onClose, pedido }: {
  open: boolean
  onClose: () => void
  pedido: { id: number; numero_pedido: string; total: number } | null
}) {
  const queryClient = useQueryClient()
  const [lineas, setLineas] = useState<LineaPagoPayload[]>([])
  const [error, setError] = useState('')

  const total = pedido?.total ?? 0

  const miSesion = useQuery({
    queryKey: ['mi-sesion'], queryFn: cajasApi.miSesion, enabled: open, retry: false,
  })

  const inventario = miSesion.data?.sesion?.caja?.id ? {} : undefined

  useEffect(() => {
    if (open) {
      setLineas([{ metodo: 'efectivo', monto: total }])
      setError('')
    }
  }, [open, total])

  const cobrar = useMutation({
    mutationFn: () => pedidosTiendaApi.cobrar(pedido!.id, lineas),
    onSuccess: () => {
      toast.success('Cobro registrado')
      for (const key of [['pedidos'], ['pedido'], ['mi-sesion'], ['caja-inventario'], ['cajas']]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      onClose()
    },
    onError: (err) => {
      if (!isAxiosError(err)) { toast.error('No se pudo registrar el cobro'); return }

      if (err.response?.status === 409 && err.response.data?.codigo === 'caja_cerrada') {
        setError('No hay caja abierta. Ábrela desde el módulo Caja antes de cobrar en efectivo.')
        return
      }

      setError(err.response?.data?.message ?? 'No se pudo registrar el cobro')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!cuadra(lineas, total)) { setError(`Las formas de pago tienen que sumar ${q(total)}`); return }
    cobrar.mutate()
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} size="md"
      title="Registrar cobro" description={pedido?.numero_pedido}
      footer={<>
        <button type="button" className="btn" onClick={onClose} disabled={cobrar.isPending}>Cancelar</button>
        <button type="submit" form="cobrar-pedido-form" className="btn btn-primary" disabled={cobrar.isPending}>
          {cobrar.isPending && <Loader2 size={14} className="spin" />}Registrar {q(total)}
        </button>
      </>}>
      <form id="cobrar-pedido-form" onSubmit={onSubmit} style={{ display: 'grid', gap: 12 }}>
        <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          <AlertCircle size={15} />
          <span>
            El método que eligió el cliente en la tienda era una intención. Aquí se registra
            <b> lo que entregó de verdad</b>, que es lo que tiene que cuadrar con el cajón.
          </span>
        </div>

        <div>
          <div className="pos-meta-label" style={{ marginBottom: 6 }}>¿Cómo pagó los {q(total)}?</div>
          <DesglosePago total={total} lineas={lineas} onChange={(l) => { setLineas(l); setError('') }}
            inventario={inventario} />
        </div>

        {error && <span className="form-error">{error}</span>}
      </form>
    </Modal>
  )
}
