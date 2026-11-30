import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { ArrowRight, Check, Loader2, Truck, X } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { cajasApi, salidasCajaApi } from '@/lib/api'
import { q, fmtFecha } from '@/lib/format'
import { totalDe } from '@/lib/denominaciones'
import { PanelDenominaciones } from './PanelDenominaciones'
import type { Traspaso } from '@/types/caja'
import type { DenominacionPayload } from '@/types/venta'

/** Refresca todo lo que cambia cuando el dinero se mueve entre cajas. */
function refrescar(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [['cajas'], ['mi-sesion'], ['caja-inventario'], ['caja-resumen'], ['traspasos']]) {
    queryClient.invalidateQueries({ queryKey: key })
  }
}

/**
 * Mandar dinero de una caja a otra.
 *
 * Al enviarlo sale del origen y queda **en camino**: no entra al destino hasta
 * que alguien de allá lo confirme. Ese tramo es justo donde el dinero se
 * pierde, y sin la confirmación un faltante en el mostrador se disfraza de "ya
 * lo mandé a la fuerte".
 */
export function EnviarTraspaso({ open, onClose, origen }: {
  open: boolean
  onClose: () => void
  origen: { id: number; nombre: string } | null
}) {
  const queryClient = useQueryClient()
  const [destinoId, setDestinoId] = useState('')
  const [monto, setMonto] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [detallar, setDetallar] = useState(false)
  const [billetes, setBilletes] = useState<DenominacionPayload[]>([])
  const [error, setError] = useState('')

  const importe = detallar ? totalDe(billetes) : Number(monto) || 0

  const { data: cajas = [] } = useQuery({
    queryKey: ['cajas'], queryFn: cajasApi.listar, enabled: open,
  })

  const destinos = cajas.filter((c) => c.id !== origen?.id && c.estado === 'activa')

  useEffect(() => {
    if (open) {
      setDestinoId(''); setMonto(''); setObservaciones('')
      setDetallar(false); setBilletes([]); setError('')
    }
  }, [open])

  const enviar = useMutation({
    mutationFn: () => salidasCajaApi.enviar({
      origen_caja_id: origen!.id,
      destino_caja_id: Number(destinoId),
      monto: importe,
      observaciones: observaciones.trim() || null,
      denominaciones: detallar && billetes.length > 0 ? billetes : null,
    }),
    onSuccess: () => {
      toast.success('Dinero enviado. Queda en camino hasta que lo confirmen.')
      refrescar(queryClient)
      onClose()
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        setError(err.response.data?.message ?? 'No se pudo enviar')
      } else toast.error('No se pudo enviar el dinero')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!destinoId) { setError('Elige a qué caja va'); return }
    if (importe <= 0) { setError('El monto tiene que ser mayor a Q0.00'); return }
    enviar.mutate()
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} size="md"
      title="Enviar dinero a otra caja" description={origen?.nombre}
      footer={<>
        <button type="button" className="btn" onClick={onClose} disabled={enviar.isPending}>Cancelar</button>
        <button type="submit" form="traspaso-form" className="btn btn-primary" disabled={enviar.isPending}>
          {enviar.isPending && <Loader2 size={14} className="spin" />}
          Enviar {importe > 0 ? q(importe) : ''}
        </button>
      </>}>
      <form id="traspaso-form" onSubmit={onSubmit} className="form-grid">
        <div className="form-field col-2">
          <label>¿A qué caja? <span className="req">*</span></label>
          <Select value={destinoId} onValueChange={(v) => { setDestinoId(v); setError('') }}
            placeholder="Elige una"
            options={destinos.map((c) => ({
              value: String(c.id),
              label: `${c.nombre}${c.tipo === 'fuerte' ? ' · caja fuerte' : ''}`,
            }))} />
        </div>

        <div className="form-field col-2">
          <label>Monto <span className="req">*</span></label>
          <div className="input-prefix" aria-disabled={detallar}>
            <span className="ip-prefix">Q</span>
            <input type="number" min="0.01" step="0.01" placeholder="0.00"
              value={detallar ? importe.toFixed(2) : monto} readOnly={detallar}
              onChange={(e) => { setMonto(e.target.value); setError('') }} />
          </div>
        </div>

        <div className="form-field col-2">
          <label className="form-check">
            <input type="checkbox" checked={detallar}
              onChange={(e) => { setDetallar(e.target.checked); setBilletes([]); setError('') }} />
            Detallar los billetes <span className="muted" style={{ fontSize: 11 }}>· opcional</span>
          </label>
          {detallar && (
            <div style={{ marginTop: 10 }}>
              <PanelDenominaciones valor={billetes} onChange={setBilletes} />
            </div>
          )}
        </div>

        <div className="form-field col-2">
          <label>Observaciones</label>
          <input className="form-input" maxLength={500} value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)} placeholder="Opcional" />
        </div>

        <div className="form-field col-2 venta-credito-aviso">
          <Truck size={15} />
          <span style={{ fontSize: 11.5, lineHeight: 1.6 }}>
            El dinero sale de <b>{origen?.nombre}</b> ahora y <b>no entra</b> a la otra caja hasta
            que alguien de allá confirme que llegó.
          </span>
        </div>

        {error && <div className="form-field col-2"><span className="form-error">{error}</span></div>}
      </form>
    </Modal>
  )
}

/** Traspasos de una caja, con los que están en camino arriba. */
export function ListaTraspasos({ cajaId, onClose }: { cajaId: number | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [rechazando, setRechazando] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')

  const { data: pagina, isLoading } = useQuery({
    queryKey: ['traspasos', cajaId],
    queryFn: () => salidasCajaApi.traspasos({ caja_id: cajaId! }),
    enabled: cajaId !== null,
  })

  const recibir = useMutation({
    mutationFn: (id: number) => salidasCajaApi.recibir(id),
    onSuccess: () => { toast.success('Traspaso confirmado'); refrescar(queryClient) },
    onError: (err) => {
      toast.error(isAxiosError(err) && err.response?.status === 422
        ? err.response.data?.message ?? 'No se pudo confirmar'
        : 'No se pudo confirmar')
    },
  })

  const rechazar = useMutation({
    mutationFn: (id: number) => salidasCajaApi.rechazar(id, motivo.trim()),
    onSuccess: () => {
      toast.success('Devuelto a su caja de origen')
      setRechazando(null); setMotivo('')
      refrescar(queryClient)
    },
    onError: () => toast.error('No se pudo devolver'),
  })

  const traspasos = pagina?.data ?? []

  return (
    <Modal open={cajaId !== null} onOpenChange={(o) => !o && onClose()} size="lg"
      title="Traspasos"
      footer={<button type="button" className="btn" onClick={onClose}>Cerrar</button>}>
      {isLoading ? (
        <div className="empty" style={{ padding: 50 }}><Loader2 size={22} className="spin" /></div>
      ) : traspasos.length === 0 ? (
        <div className="empty" style={{ padding: 40 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>Esta caja no ha movido dinero a ninguna otra.</span>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {traspasos.map((t) => (
            <FilaTraspaso key={t.id} traspaso={t}
              puedeRecibir={t.estado === 'enviado' && t.destino_caja_id === cajaId}
              rechazando={rechazando === t.id}
              motivo={motivo}
              onMotivo={setMotivo}
              onAbrirRechazo={() => { setRechazando(t.id); setMotivo('') }}
              onCancelarRechazo={() => setRechazando(null)}
              onRecibir={() => recibir.mutate(t.id)}
              onRechazar={() => rechazar.mutate(t.id)}
              ocupado={recibir.isPending || rechazar.isPending} />
          ))}
        </div>
      )}
    </Modal>
  )
}

function FilaTraspaso({
  traspaso: t, puedeRecibir, rechazando, motivo, onMotivo,
  onAbrirRechazo, onCancelarRechazo, onRecibir, onRechazar, ocupado,
}: {
  traspaso: Traspaso
  puedeRecibir: boolean
  rechazando: boolean
  motivo: string
  onMotivo: (v: string) => void
  onAbrirRechazo: () => void
  onCancelarRechazo: () => void
  onRecibir: () => void
  onRechazar: () => void
  ocupado: boolean
}) {
  const tono = t.estado === 'enviado' ? 'warn' : t.estado === 'recibido' ? 'pos' : 'neg'
  const etiqueta = t.estado === 'enviado' ? 'En camino' : t.estado === 'recibido' ? 'Recibido' : 'Devuelto'

  return (
    <div className="card" style={{ padding: 12, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tnum" style={{ fontWeight: 600, fontSize: 13 }}>{q(Number(t.monto))}</div>
          <div className="muted" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
            {t.origen?.nombre} <ArrowRight size={11} /> {t.destino?.nombre}
            {' · '}{fmtFecha(t.enviado_en, true)}
          </div>
        </div>

        <span className="badge" data-tone={tono}><span className="b-dot" />{etiqueta}</span>

        {puedeRecibir && !rechazando && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={onAbrirRechazo} disabled={ocupado}>
              <X size={13} /> Devolver
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRecibir} disabled={ocupado}>
              <Check size={13} /> Recibí
            </button>
          </div>
        )}
      </div>

      {rechazando && (
        <div style={{ display: 'grid', gap: 6 }}>
          <input className="form-input" autoFocus maxLength={500} value={motivo}
            onChange={(e) => onMotivo(e.target.value)}
            placeholder="¿Por qué se devuelve? Ej: venían Q50 de menos" />
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-sm" onClick={onCancelarRechazo}>Cancelar</button>
            <button type="button" className="btn btn-primary btn-sm"
              disabled={!motivo.trim() || ocupado} onClick={onRechazar}>
              Devolver a {t.origen?.nombre}
            </button>
          </div>
        </div>
      )}

      {t.observaciones && !rechazando && (
        <span className="muted" style={{ fontSize: 11, lineHeight: 1.5 }}>{t.observaciones}</span>
      )}
    </div>
  )
}
