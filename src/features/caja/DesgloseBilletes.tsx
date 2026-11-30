import { useQuery } from '@tanstack/react-query'
import { CircleCheck, Loader2, TriangleAlert } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi } from '@/lib/api'
import { BILLETES, MONEDAS, clave, etiqueta } from '@/lib/denominaciones'
import { q, fmtFecha } from '@/lib/format'
import { PendientesDesglose } from './PendientesDesglose'
import type { DesgloseCaja } from '@/types/caja'

/**
 * Cuántos billetes y monedas hay de cada uno en una caja.
 *
 * El total de la caja siempre es confiable; el desglose no necesariamente: solo
 * suma los cobros que alguien detalló. Por eso no se muestra a secas, sino con
 * su estado —exacto, o lo último que el sistema recuerda— y, cuando falta algo,
 * qué falta y cómo completarlo.
 *
 * Solo para administradores: a quien opera la caja le diría qué contar al
 * cerrar a ciegas.
 */
export function DesgloseBilletes({ caja, onClose }: {
  caja: { id: number; nombre: string } | null
  onClose: () => void
}) {
  const { data: d, isLoading } = useQuery({
    queryKey: ['caja-desglose', caja?.id],
    queryFn: () => cajasApi.desglose(caja!.id),
    enabled: caja !== null,
    // Cambia con cada cobro: siempre se pide fresco al abrir.
    staleTime: 0,
  })

  return (
    <Modal open={caja !== null} onOpenChange={(o) => !o && onClose()} size="lg"
      title="Billetes y monedas" description={caja?.nombre}
      footer={<button type="button" className="btn" onClick={onClose}>Cerrar</button>}>

      {isLoading || !d ? (
        <div className="empty" style={{ padding: 50 }}>
          <Loader2 size={22} className="spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : !d.abierta ? (
        <div className="empty" style={{ padding: 40 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>
            Sin turno abierto: no hay dinero en el cajón que desglosar.
          </span>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          <Estado d={d} />

          <div style={{ display: 'grid', gap: 8 }}>
            <div className="pos-meta-label">Billetes</div>
            <div className="den-fichas">{BILLETES.map((v) => <Ficha key={v} valor={v} d={d} />)}</div>
            <div className="pos-meta-label" style={{ marginTop: 6 }}>Monedas</div>
            <div className="den-fichas">{MONEDAS.map((v) => <Ficha key={v} valor={v} d={d} />)}</div>
          </div>

          <div className="sum-rows">
            <div className="sum-row">
              <span>Según el libro</span>
              <span className="sv tnum">{q(d.efectivo_esperado)}</span>
            </div>
            {Math.abs(d.diferencia) >= 0.01 && (
              <div className="sum-row">
                <span>Sin detallar por billete</span>
                <span className="sv tnum" style={{ color: 'var(--warn)' }}>{q(d.diferencia)}</span>
              </div>
            )}
            <div className="sum-row total">
              <span>En billetes y monedas</span>
              <span className="sv tnum">{q(d.total_desglosado)}</span>
            </div>
          </div>

          {/* Lo que falta se completa aquí mismo. Los de la caja fuerte no van
              por turno, así que se resuelven contándola. */}
          {d.sin_desglose.cantidad > 0 && (
            d.sesion_id ? (
              <div>
                <div className="pos-meta-label" style={{ marginBottom: 8 }}>
                  Pendientes de desglosar · {d.sin_desglose.cantidad}
                </div>
                <PendientesDesglose sesionId={d.sesion_id} cajaId={caja?.id} />
              </div>
            ) : (
              <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
                Para ponerla al día, usa <b>Ajustar efectivo</b> contando por billete: ese conteo pasa a
                ser el nuevo punto de partida.
              </span>
            )
          )}
        </div>
      )}
    </Modal>
  )
}

/** Exacto, o lo último que se recuerda y por qué. */
function Estado({ d }: { d: DesgloseCaja }) {
  const partida = d.punto_partida
  const desde = partida?.tipo === 'conteo'
    ? `el conteo del ${fmtFecha(partida.fecha, true)}`
    : partida?.tipo === 'apertura'
      ? `la apertura del turno (${fmtFecha(partida.fecha, true)})`
      : 'que se creó la caja'

  if (d.completo) {
    return (
      <div className="aviso-inline" data-tono="pos">
        <CircleCheck size={13} />
        <span>
          <b>Exacto.</b> Todo lo que se ha movido desde {desde} dice con qué billetes, y la suma cuadra
          con el libro.
        </span>
      </div>
    )
  }

  const motivos: string[] = []

  if (partida && !partida.con_desglose) {
    motivos.push(`El fondo de apertura (${q(partida.monto)}) no se detalló por billete.`)
  }
  if (d.sin_desglose.cantidad > 0) {
    motivos.push(d.sin_desglose.cantidad === 1
      ? `Un movimiento en efectivo (${q(d.sin_desglose.monto)}) no dijo con qué billetes.`
      : `${d.sin_desglose.cantidad} movimientos en efectivo (${q(d.sin_desglose.monto)} en neto) no dijeron con qué billetes.`)
  }
  // Si nada de lo anterior lo explica, igual se avisa: el total manda.
  if (motivos.length === 0) {
    motivos.push(`Los billetes no explican ${q(d.diferencia)} de lo que espera el libro.`)
  }

  return (
    <div className="aviso-inline" data-tono="warn">
      <TriangleAlert size={13} />
      <span style={{ display: 'grid', gap: 4 }}>
        <span>
          <b>Aproximado.</b> Es lo último que el sistema recuerda desde {desde}. El total de la caja
          sí es confiable; el reparto por billete no.
        </span>
        {motivos.map((m) => <span key={m}>· {m}</span>)}
      </span>
    </div>
  )
}

function Ficha({ valor, d }: { valor: number; d: DesgloseCaja }) {
  const cantidad = d.inventario[clave(valor)] ?? 0
  // En negativo cuando se dio de cambio un billete que nunca se registró que
  // entrara. No es un error: es la señal de que falta desglosar algo.
  const negativa = cantidad < 0

  return (
    <div className="den-ficha" data-den={String(valor)} data-vacia={cantidad === 0} data-negativa={negativa}
      title={negativa ? 'Salieron más de los que se registró que entraron: falta desglosar algún cobro' : undefined}>
      <span className="den-ficha-valor">{etiqueta(valor)}</span>
      <span className="den-ficha-cantidad tnum">{cantidad}</span>
      <span className="den-ficha-total tnum">{q(cantidad * valor)}</span>
    </div>
  )
}
