import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi, usuariosApi } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { q } from '@/lib/format'
import { totalDe } from '@/lib/denominaciones'
import { PanelDenominaciones } from './PanelDenominaciones'
import type { DenominacionPayload } from '@/types/venta'

interface Props {
  open: boolean
  onClose: () => void
  caja: { id: number; nombre: string } | null
  /** Para volver a cobrar en cuanto la caja quede abierta. */
  onAbierta?: () => void
}

/**
 * Apertura de turno.
 *
 * Pide dos cosas: con cuánto cambio arranca y quiénes van a manejar el efectivo.
 * Lo segundo no es burocracia — es lo único que permite señalar a alguien si al
 * cerrar falta dinero, y por eso se guardan las personas y no un "hoy hay
 * vendedores".
 */
export function AbrirCaja({ open, onClose, caja, onAbierta }: Props) {
  const queryClient = useQueryClient()
  const { usuario } = useAuth()
  const [fondo, setFondo] = useState('')
  const [operadores, setOperadores] = useState<number[]>([])
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState('')
  // Contar el cajón en vez de teclear el monto: el fondo sale de la suma y, de
  // paso, queda el punto de partida del inventario por denominación.
  const [contando, setContando] = useState(false)
  const [billetes, setBilletes] = useState<DenominacionPayload[]>([])

  const totalContado = totalDe(billetes)
  const fondoFinal = contando ? totalContado : Number(fondo) || 0

  useEffect(() => {
    if (open) {
      setFondo(''); setOperadores([]); setObservaciones(''); setError('')
      setContando(false); setBilletes([])
    }
  }, [open])

  // Para elegir a quién más se le entrega la caja hoy. Si solo trabaja una
  // persona, la lista se deja vacía y queda ella sola.
  const { data: usuarios = [] } = useQuery({
    queryKey: ['usuarios-activos-caja'],
    queryFn: () => usuariosApi.listar({ estado: 'activo', per_page: 100 }),
    enabled: open,
    staleTime: 1000 * 60 * 5,
    // Fuera quien abre (se agrega solo en el backend) y los analistas, que no
    // tocan dinero.
    select: (r) => r.users.data.filter((u) => u.id !== usuario?.id && u.rol !== 'analista'),
  })

  const abrir = useMutation({
    mutationFn: () => cajasApi.abrir(caja!.id, {
      fondo_inicial: fondoFinal,
      operadores,
      observaciones: observaciones.trim() || null,
      denominaciones: contando && billetes.length > 0 ? billetes : null,
    }),
    onSuccess: () => {
      toast.success(`${caja?.nombre} abierta`)
      queryClient.invalidateQueries({ queryKey: ['cajas'] })
      queryClient.invalidateQueries({ queryKey: ['mi-sesion'] })
      onClose()
      onAbierta?.()
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        setError(err.response.data?.message ?? 'No se pudo abrir la caja')
      } else toast.error('No se pudo abrir la caja')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!contando && fondo.trim() === '') { setError('Declara el fondo, aunque sea Q0.00'); return }
    if (fondoFinal < 0) { setError('El fondo no puede ser negativo'); return }
    abrir.mutate()
  }

  const alternar = (id: number) => {
    setOperadores((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Abrir caja" size="md"
      description={caja?.nombre}
      footer={<>
        <button type="button" className="btn" onClick={onClose} disabled={abrir.isPending}>Cancelar</button>
        <button type="submit" form="abrir-caja-form" className="btn btn-primary" disabled={abrir.isPending}>
          {abrir.isPending && <Loader2 size={14} className="spin" />}Abrir caja
        </button>
      </>}>
      <form id="abrir-caja-form" onSubmit={onSubmit} className="form-grid">
        <div className="form-field col-2">
          <label>Fondo inicial <span className="req">*</span></label>
          <div className="input-prefix" aria-disabled={contando}>
            <span className="ip-prefix">Q</span>
            <input type="number" min="0" step="0.01" placeholder="0.00" autoFocus
              value={contando ? totalContado.toFixed(2) : fondo}
              readOnly={contando}
              onChange={(e) => { setFondo(e.target.value); setError('') }}
              aria-invalid={!!error} />
          </div>
          <span className="muted" style={{ fontSize: 11.5, marginTop: 4, lineHeight: 1.5 }}>
            El cambio con que arranca el turno. De aquí parte el efectivo que se espera encontrar al
            cerrar, así que vale la pena contarlo.
          </span>
        </div>

        {/* Contar los billetes además fija el fondo: se cuenta el cajón y el
            monto sale solo, en vez de teclearlo y arriesgar un dedazo. También
            da el punto de partida del inventario por denominación. */}
        <div className="form-field col-2">
          <label className="form-check">
            <input type="checkbox" checked={contando}
              onChange={(e) => { setContando(e.target.checked); setBilletes([]); setError('') }} />
            Contar los billetes <span className="muted" style={{ fontSize: 11 }}>· opcional</span>
          </label>

          {contando && (
            <div style={{ marginTop: 10 }}>
              <PanelDenominaciones valor={billetes} onChange={setBilletes} />
            </div>
          )}
        </div>

        <div className="form-field col-2">
          <label>¿Quién más va a manejar esta caja hoy?</label>
          {usuarios.length === 0 ? (
            <span className="muted" style={{ fontSize: 11.5 }}>
              No hay nadie más disponible. El turno queda a tu nombre.
            </span>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {usuarios.map((u) => (
                <label key={u.id} className="form-check">
                  <input type="checkbox" checked={operadores.includes(u.id)} onChange={() => alternar(u.id)} />
                  {u.nombres} {u.apellidos}
                  <span className="muted" style={{ fontSize: 11 }}> · {u.rol}</span>
                </label>
              ))}
            </div>
          )}
          <span className="muted" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.5 }}>
            Tú quedas incluido siempre. Si al cerrar falta dinero, esta lista dice quiénes
            tuvieron acceso a él.
          </span>
        </div>

        <div className="form-field col-2">
          <label>Observaciones</label>
          <input className="form-input" value={observaciones} maxLength={500}
            onChange={(e) => setObservaciones(e.target.value)} placeholder="Opcional" />
        </div>

        {fondoFinal > 0 && (
          <div className="form-field col-2 venta-credito-aviso">
            <span style={{ fontSize: 12 }}>
              La caja arranca con <strong>{q(fondoFinal)}</strong> en efectivo
              {contando && <> y su desglose queda registrado</>}.
            </span>
          </div>
        )}

        {error && <div className="form-field col-2"><span className="form-error">{error}</span></div>}
      </form>
    </Modal>
  )
}
