import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { CheckCircle2, Eye, EyeOff, Loader2, TrendingDown, TrendingUp } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi } from '@/lib/api'
import { q } from '@/lib/format'
import { DENOMINACIONES, clave, totalDe } from '@/lib/denominaciones'
import { PanelDenominaciones } from './PanelDenominaciones'
import type { Arqueo, DesgloseCaja } from '@/types/caja'
import type { DenominacionPayload } from '@/types/venta'

interface Props {
  open: boolean
  onClose: () => void
  /**
   * `sesion` cierra el turno. `caja` solo ajusta su efectivo a lo que hay, sin
   * cerrar nada — es la vía para poner la caja al día la primera vez.
   */
  destino: { tipo: 'sesion'; id: number; nombre: string } | { tipo: 'caja'; id: number; nombre: string } | null
}

/**
 * Contar el dinero: corte Z de un turno, o arqueo suelto de la caja fuerte.
 *
 * Mientras se cuenta **no se muestra cuánto debería haber**. Es la regla que
 * hace que esto valga algo: si el número está a la vista, nadie cuenta — se
 * teclea lo que el sistema espera y el control queda en adorno. El esperado y
 * la diferencia aparecen después de confirmar.
 *
 * Quien necesite saber el esperado antes de cerrar lo tiene en el corte del
 * turno, a un clic. No se esconde: se saca de esta pantalla.
 */
export function CerrarCaja({ open, onClose, destino }: Props) {
  const queryClient = useQueryClient()
  const [porBillete, setPorBillete] = useState(true)
  const [billetes, setBilletes] = useState<DenominacionPayload[]>([])
  const [total, setTotal] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState('')
  const [resultado, setResultado] = useState<Arqueo | null>(null)

  const contado = porBillete ? totalDe(billetes) : Number(total) || 0
  const esAjuste = destino?.tipo === 'caja'

  // Ajustar es corregir lo que ya hay, no contar desde cero: se parte de los
  // billetes que el sistema conoce y se cambia solo lo que difiere. El cierre
  // de turno, en cambio, empieza vacío a propósito —es el conteo a ciegas—.
  const { data: actual, isFetching: cargandoActual } = useQuery({
    queryKey: ['caja-desglose', destino?.id],
    queryFn: () => cajasApi.desglose(destino!.id),
    enabled: open && esAjuste,
    staleTime: 0,
  })
  const precargado = useRef(false)

  useEffect(() => {
    if (open) {
      setPorBillete(true); setBilletes([]); setTotal('')
      setObservaciones(''); setError(''); setResultado(null)
      precargado.current = false
    }
  }, [open])

  useEffect(() => {
    // Se espera a la respuesta fresca: lo que hubiera en caché puede ser de
    // antes del último cobro.
    if (!open || !esAjuste || !actual || cargandoActual || precargado.current) return
    precargado.current = true
    setBilletes(lineasDe(actual))
  }, [open, esAjuste, actual, cargandoActual])

  const confirmar = useMutation({
    mutationFn: () => {
      const payload = {
        ...(porBillete ? { denominaciones: billetes } : { contado }),
        observaciones: observaciones.trim() || null,
      }
      return destino!.tipo === 'sesion'
        ? cajasApi.cerrar(destino!.id, payload)
        : cajasApi.arquear(destino!.id, payload)
    },
    onSuccess: (arqueo) => {
      setResultado(arqueo)
      for (const key of [['cajas'], ['mi-sesion'], ['caja-inventario'], ['caja-arqueos'], ['caja-desglose']]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        setError(err.response.data?.message ?? 'No se pudo registrar el conteo')
      } else toast.error('No se pudo registrar el conteo')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (porBillete && billetes.length === 0) { setError('Cuenta el dinero antes de confirmar'); return }
    if (!porBillete && total.trim() === '') { setError('Declara cuánto contaste'); return }
    confirmar.mutate()
  }

  const esCierre = destino?.tipo === 'sesion'

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} size="md"
      title={resultado ? 'Resultado del conteo' : esCierre ? 'Cerrar caja' : 'Ajustar efectivo'}
      description={destino?.nombre}
      footer={resultado ? (
        <button type="button" className="btn btn-primary" onClick={onClose}>Listo</button>
      ) : (
        <>
          <button type="button" className="btn" onClick={onClose} disabled={confirmar.isPending}>Cancelar</button>
          <button type="submit" form="cerrar-caja-form" className="btn btn-primary" disabled={confirmar.isPending}>
            {confirmar.isPending && <Loader2 size={14} className="spin" />}
            Confirmar {q(contado)}
          </button>
        </>
      )}>

      {resultado ? <Resultado arqueo={resultado} /> : (
        <form id="cerrar-caja-form" onSubmit={onSubmit} style={{ display: 'grid', gap: 14 }}>
          <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
            <EyeOff size={15} />
            <span>
              {esCierre ? (
                <>Cuenta el dinero <b>sin mirar</b> cuánto debería haber. El esperado y la
                diferencia aparecen al confirmar.</>
              ) : (
                <>Declara lo que <b>hay de verdad</b> en la caja. Lo que cuentes pasa a ser el punto
                de partida, y la diferencia con lo que decía el sistema queda registrada a tu
                nombre.</>
              )}
            </span>
          </div>

          <div className="metodo-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <button type="button" className="metodo-pill" data-on={porBillete}
              onClick={() => { setPorBillete(true); setError('') }}>
              <span>Contar billetes</span>
            </button>
            <button type="button" className="metodo-pill" data-on={!porBillete}
              onClick={() => { setPorBillete(false); setError('') }}>
              <span>Solo el total</span>
            </button>
          </div>

          {porBillete ? (
            <div style={{ display: 'grid', gap: 10 }}>
              {esAjuste && actual && (
                <AvisoPrecarga d={actual} onVaciar={() => setBilletes([])}
                  onRestaurar={() => setBilletes(lineasDe(actual))} />
              )}
              <PanelDenominaciones valor={billetes} onChange={(v) => { setBilletes(v); setError('') }} />
            </div>
          ) : (
            <div className="form-field">
              <label>Efectivo contado <span className="req">*</span></label>
              <div className="input-prefix">
                <span className="ip-prefix">Q</span>
                <input type="number" min="0" step="0.01" placeholder="0.00" autoFocus
                  value={total} onChange={(e) => { setTotal(e.target.value); setError('') }} />
              </div>
              <span className="muted" style={{ fontSize: 11.5, marginTop: 4, lineHeight: 1.5 }}>
                Contar por billete es preferible: el total sale de la suma y no de un número
                tecleado.
              </span>
            </div>
          )}

          <div className="form-field">
            <label>Observaciones</label>
            <input className="form-input" maxLength={1000} value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Si algo no cuadró, déjalo escrito aquí" />
          </div>

          {error && <span className="form-error">{error}</span>}
        </form>
      )}
    </Modal>
  )
}

/**
 * Las líneas de billetes que el sistema conoce, listas para editar.
 *
 * Los negativos se dejan en cero: no se puede tener −2 billetes en la mano, y
 * ese número solo dice que a algún cobro le falta desglose.
 */
function lineasDe(d: DesgloseCaja): DenominacionPayload[] {
  return DENOMINACIONES
    .map((v) => ({ denominacion: v, cantidad: Math.max(0, d.inventario[clave(v)] ?? 0) }))
    .filter((l) => l.cantidad > 0)
}

/** De dónde salen los billetes precargados, y si conviene fiarse de ellos. */
function AvisoPrecarga({ d, onVaciar, onRestaurar }: {
  d: DesgloseCaja
  onVaciar: () => void
  onRestaurar: () => void
}) {
  const acciones = (
    <span style={{ display: 'inline-flex', gap: 10, marginTop: 2 }}>
      <button type="button" className="link-btn" onClick={onRestaurar}>Volver a lo precargado</button>
      <button type="button" className="link-btn" onClick={onVaciar}>Empezar de cero</button>
    </span>
  )

  if (d.completo) {
    return (
      <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6, display: 'grid', gap: 2 }}>
        <span>Precargado con lo que hay según el sistema. Cambia solo lo que difiera.</span>
        {acciones}
      </span>
    )
  }

  return (
    <div className="aviso-inline" data-tono="warn">
      <Eye size={13} />
      <span style={{ display: 'grid', gap: 2 }}>
        <span>
          Precargado con lo último que el sistema recuerda, que suma {q(totalDe(lineasDe(d)))} cuando el libro
          dice {q(d.efectivo_esperado)}: hay efectivo que no se detalló por billete. Revísalo contra el cajón
          antes de confirmar; lo que confirmes queda como lo que hay.
        </span>
        {acciones}
      </span>
    </div>
  )
}

function Resultado({ arqueo }: { arqueo: Arqueo }) {
  const diferencia = Number(arqueo.diferencia)
  const cuadra = Math.abs(diferencia) < 0.01
  const falta = diferencia < 0

  const Icono = cuadra ? CheckCircle2 : falta ? TrendingDown : TrendingUp
  const color = cuadra ? 'var(--pos)' : falta ? 'var(--neg)' : 'var(--warn)'

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gap: 6, justifyItems: 'center', padding: '14px 0' }}>
        <Icono size={30} style={{ color }} />
        <div className="tnum" style={{ fontSize: 24, fontWeight: 700, color }}>
          {cuadra ? 'Cuadra' : `${falta ? '−' : '+'} ${q(Math.abs(diferencia))}`}
        </div>
        <div className="muted" style={{ fontSize: 12 }}>
          {cuadra ? 'Lo contado coincide con lo esperado' : falta ? 'Faltante' : 'Sobrante'}
        </div>
      </div>

      <div className="sum-rows">
        <div className="sum-row"><span>Debería haber</span><span className="sv tnum">{q(Number(arqueo.esperado))}</span></div>
        <div className="sum-row"><span>Contado</span><span className="sv tnum">{q(Number(arqueo.contado))}</span></div>
        <div className="sum-row total">
          <span>Diferencia</span>
          <span className="sv tnum" style={{ color: cuadra ? undefined : color }}>{q(diferencia)}</span>
        </div>
      </div>

      <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
        {arqueo.fue_ciego
          ? 'Conteo a ciegas: el esperado no estaba a la vista mientras se contaba.'
          : 'Este conteo queda marcado como no ciego, porque quien lo hizo podía consultar el esperado.'}
        {' '}Queda registrado tal cual y no se recalcula después, aunque llegue un movimiento tarde.
      </span>

      {!cuadra && (
        <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
          <Eye size={15} />
          <span>
            Una diferencia no se corrige borrándola. Si aparece el motivo, se registra como un
            movimiento aparte y este conteo se queda como prueba de lo que pasó.
          </span>
        </div>
      )}
    </div>
  )
}
