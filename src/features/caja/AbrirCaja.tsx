import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Eye, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi, usuariosApi } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { fmtFecha, q } from '@/lib/format'
import { totalDe } from '@/lib/denominaciones'
import { PanelDenominaciones } from './PanelDenominaciones'
import type { UltimoCierre } from '@/types/caja'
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

  // Casi siempre el turno arranca con lo mismo que dejó el anterior: se parte
  // de lo que se contó al cerrar y solo se cambia lo que difiera.
  const { data: cierre, isFetching: cargandoCierre } = useQuery({
    queryKey: ['caja-ultimo-cierre', caja?.id],
    queryFn: () => cajasApi.ultimoCierre(caja!.id),
    enabled: open && !!caja,
    staleTime: 0,
  })
  const precargado = useRef(false)

  const partirDe = (c: UltimoCierre) => {
    setFondo(c.fondo.toFixed(2))
    setContando(c.denominaciones.length > 0)
    setBilletes(c.denominaciones)
    setError('')
  }

  useEffect(() => {
    if (open) {
      setFondo(''); setOperadores([]); setObservaciones(''); setError('')
      setContando(false); setBilletes([])
      precargado.current = false
    }
  }, [open])

  useEffect(() => {
    // Se espera a la respuesta fresca: la de caché puede ser de otro cierre.
    if (!open || !cierre || cargandoCierre || precargado.current) return
    precargado.current = true
    partirDe(cierre)
  }, [open, cierre, cargandoCierre])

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
        {cierre && (
          <div className="form-field col-2">
            <AvisoCierre c={cierre} onRestaurar={() => partirDe(cierre)}
              onVaciar={() => { setFondo(''); setContando(false); setBilletes([]) }} />
          </div>
        )}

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

/** De dónde sale lo precargado, y si conviene fiarse de ello. */
function AvisoCierre({ c, onRestaurar, onVaciar }: {
  c: UltimoCierre
  onRestaurar: () => void
  onVaciar: () => void
}) {
  const quien = c.cerrada_por ? ` por ${c.cerrada_por.nombres} ${c.cerrada_por.apellidos}` : ''
  const devuelto = c.posteriores.cantidad > 0
    ? <>, más {q(c.posteriores.monto)} que volvieron con la caja ya cerrada</>
    : null

  const acciones = (
    <span style={{ display: 'inline-flex', gap: 10, marginTop: 2 }}>
      <button type="button" className="link-btn" onClick={onRestaurar}>Volver a lo del cierre</button>
      <button type="button" className="link-btn" onClick={onVaciar}>Empezar de cero</button>
    </span>
  )

  if (c.completo) {
    return (
      <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6, display: 'grid', gap: 2 }}>
        <span>
          Precargado con el cierre del {fmtFecha(c.fecha, true)}{quien}: {q(c.contado)}{devuelto}.
          Si el cajón está igual, solo abre; si no, cambia lo que difiera.
        </span>
        {acciones}
      </span>
    )
  }

  // Sin billetes, o con parte del dinero sin detallar: el monto es fiable, el
  // desglose no, así que se pide contar.
  return (
    <div className="aviso-inline" data-tono="warn">
      <Eye size={13} />
      <span style={{ display: 'grid', gap: 2 }}>
        <span>
          Precargado con el cierre del {fmtFecha(c.fecha, true)}{quien}: {q(c.contado)}{devuelto}.
          {c.denominaciones.length === 0
            ? ' Ese cierre no se contó por billete; si quieres el desglose, cuenta el cajón.'
            : ` Los billetes conocidos suman ${q(totalDe(c.denominaciones))} de ${q(c.fondo)}: cuenta lo que falta.`}
        </span>
        {acciones}
      </span>
    </div>
  )
}
