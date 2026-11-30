import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Check, Loader2 } from 'lucide-react'
import { cajasApi } from '@/lib/api'
import { q, fmtHora } from '@/lib/format'
import { totalDe } from '@/lib/denominaciones'
import { CobroEfectivo } from './CobroEfectivo'
import type { DenominacionPayload } from '@/types/venta'

/**
 * Cobros del turno a los que les falta decir con qué billetes se pagaron.
 *
 * Es el caso de "hay cola y no da tiempo": el total de la caja ya cuadra y esto
 * solo afina el inventario, así que se llena cuando se puede. El arqueo del
 * cierre lo resincroniza igual, de modo que dejarlos sin llenar tampoco rompe
 * nada — solo empeora las sugerencias de cambio hasta entonces.
 */
export function PendientesDesglose({ sesionId, cajaId }: { sesionId: number; cajaId?: number }) {
  const queryClient = useQueryClient()
  const [editando, setEditando] = useState<number | null>(null)
  const [billetes, setBilletes] = useState<DenominacionPayload[]>([])

  const { data: pendientes = [], isLoading } = useQuery({
    queryKey: ['caja-sin-desglose', sesionId],
    queryFn: () => cajasApi.sinDesglose(sesionId),
    staleTime: 0,
  })

  const guardar = useMutation({
    mutationFn: (id: number) => cajasApi.guardarDenominaciones(id, billetes),
    onSuccess: () => {
      toast.success('Desglose guardado')
      setEditando(null)
      setBilletes([])
      queryClient.invalidateQueries({ queryKey: ['caja-sin-desglose', sesionId] })
      queryClient.invalidateQueries({ queryKey: ['caja-resumen', sesionId] })
      if (cajaId) {
        queryClient.invalidateQueries({ queryKey: ['caja-inventario', cajaId] })
        // Al completarse el último pendiente, el desglose pasa a exacto.
        queryClient.invalidateQueries({ queryKey: ['caja-desglose', cajaId] })
      }
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        toast.error(err.response.data?.message ?? 'El desglose no cuadra')
      } else toast.error('No se pudo guardar')
    },
  })

  if (isLoading) {
    return <div className="empty" style={{ padding: 30 }}><Loader2 size={18} className="spin" /></div>
  }

  if (pendientes.length === 0) {
    return (
      <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
        Todos los cobros en efectivo del turno tienen su desglose.
      </span>
    )
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {pendientes.map((m) => {
        const abierto = editando === m.id
        const cuadra = Math.abs(totalDe(billetes) - m.monto) < 0.01

        return (
          <div key={m.id} className="card" style={{ padding: 12, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }} className="tnum">{q(m.monto)}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {fmtHora(m.creado_en)}
                  {m.referencia && <> · {m.referencia}</>}
                </div>
              </div>

              {abierto ? (
                <button type="button" className="btn btn-sm btn-primary"
                  disabled={!cuadra || guardar.isPending}
                  onClick={() => guardar.mutate(m.id)}>
                  {guardar.isPending ? <Loader2 size={13} className="spin" /> : <Check size={13} />} Guardar
                </button>
              ) : (
                <button type="button" className="btn btn-sm"
                  onClick={() => { setEditando(m.id); setBilletes([]) }}>
                  Detallar
                </button>
              )}
            </div>

            {abierto && (
              // El mismo flujo del mostrador: qué entregó el cliente y qué se le
              // devolvió. Pedir "el neto" a secas obligaría a hacer la resta a
              // mano, que es justo lo que no hay tiempo de hacer.
              <CobroEfectivo monto={m.monto} onChange={(d) => setBilletes(d ?? [])} />
            )}
          </div>
        )
      })}
    </div>
  )
}
