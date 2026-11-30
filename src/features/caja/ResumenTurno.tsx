import { useQuery } from '@tanstack/react-query'
import { EyeOff, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi } from '@/lib/api'
import { q, fmtFecha } from '@/lib/format'
import { METODO_LABEL } from '../ventas/venta-estados'
import { PendientesDesglose } from './PendientesDesglose'
import type { MetodoPago } from '@/types/venta'

/**
 * Corte X: la foto del turno sin cerrarlo.
 *
 * Se puede pedir las veces que haga falta y no toca nada. Eso sí: quien lo mira
 * ya conoce el efectivo esperado, así que su arqueo de cierre deja de ser ciego
 * —y el reporte lo dirá—.
 */
export function ResumenTurno({ sesionId, onClose }: { sesionId: number | null; onClose: () => void }) {
  const { data: resumen, isLoading } = useQuery({
    queryKey: ['caja-resumen', sesionId],
    queryFn: () => cajasApi.resumen(sesionId!),
    enabled: sesionId !== null,
    // Es una foto del momento: conviene que sea reciente cada vez que se abre.
    staleTime: 0,
  })

  const otros = Object.entries(resumen?.otros_metodos ?? {}).filter(([, v]) => Math.abs(v) > 0.001)

  return (
    <Modal open={sesionId !== null} onOpenChange={(o) => !o && onClose()} size="md"
      title="Corte del turno"
      description={resumen?.caja?.nombre}
      footer={<button type="button" className="btn" onClick={onClose}>Cerrar</button>}>
      {isLoading || !resumen ? (
        <div className="empty" style={{ padding: 50 }}>
          <Loader2 size={22} className="spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {resumen.efectivo_oculto ? (
            <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
              <EyeOff size={15} />
              <span>
                Las cifras de efectivo no se muestran para que tu conteo al cerrar sea a ciegas.
                Si las vieras, no contarías el cajón: escribirías el número que el sistema espera.
              </span>
            </div>
          ) : (
            <div>
              <div className="pos-meta-label" style={{ marginBottom: 8 }}>Efectivo — se cuenta al cerrar</div>
              <div className="sum-rows">
                <div className="sum-row"><span>Fondo inicial</span><span className="sv tnum">{q(resumen.fondo_inicial ?? 0)}</span></div>
                <div className="sum-row"><span>Entradas</span><span className="sv tnum">{q(resumen.efectivo_entradas ?? 0)}</span></div>
                <div className="sum-row">
                  <span>Salidas</span>
                  <span className="sv tnum" style={{ color: (resumen.efectivo_salidas ?? 0) < 0 ? 'var(--neg)' : undefined }}>
                    {q(resumen.efectivo_salidas ?? 0)}
                  </span>
                </div>
                <div className="sum-row total">
                  <span>Debería haber</span>
                  <span className="sv tnum">{q(resumen.efectivo_esperado ?? 0)}</span>
                </div>
              </div>
            </div>
          )}

          {otros.length > 0 && (
            <div>
              <div className="pos-meta-label" style={{ marginBottom: 8 }}>Otros métodos — solo para cuadrar</div>
              <div className="sum-rows">
                {otros.map(([metodo, monto]) => (
                  <div className="sum-row" key={metodo}>
                    <span>{METODO_LABEL[metodo as MetodoPago] ?? metodo}</span>
                    <span className="sv tnum">{q(monto)}</span>
                  </div>
                ))}
              </div>
              <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6, display: 'block', marginTop: 6 }}>
                Este dinero nunca pasó por el cajón. Sirve para contrastar contra el voucher del
                datáfono y el estado de cuenta, pero no entra en el conteo.
              </span>
            </div>
          )}

          <div>
            <div className="pos-meta-label" style={{ marginBottom: 8 }}>El turno</div>
            <div className="sum-rows">
              <div className="sum-row"><span>Abierta</span><span className="sv" style={{ fontSize: 12 }}>{fmtFecha(resumen.sesion.abierta_en, true)}</span></div>
              <div className="sum-row"><span>Movimientos</span><span className="sv tnum">{resumen.movimientos}</span></div>
              {resumen.sin_desglose > 0 && (
                <div className="sum-row">
                  <span>Sin desglose por billete</span>
                  <span className="sv tnum">{resumen.sin_desglose}</span>
                </div>
              )}
              <div className="sum-row">
                <span>Operadores</span>
                <span className="sv" style={{ fontSize: 12, textAlign: 'right' }}>
                  {resumen.operadores.map((o) => `${o.nombres} ${o.apellidos}`).join(', ') || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Los cobros que se registraron con prisa. Llenarlos afina el
              inventario; no hacerlo no descuadra nada. */}
          {resumen.sin_desglose > 0 && (
            <div>
              <div className="pos-meta-label" style={{ marginBottom: 8 }}>
                Pendientes de desglosar · {resumen.sin_desglose}
              </div>
              <PendientesDesglose sesionId={resumen.sesion.id} cajaId={resumen.caja?.id} />
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
