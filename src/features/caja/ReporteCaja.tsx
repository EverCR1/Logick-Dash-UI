import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EyeOff, Loader2 } from 'lucide-react'
import { cajasApi } from '@/lib/api'
import { q, fechaLocal } from '@/lib/format'
import { METODO_LABEL } from '../ventas/venta-estados'
import type { MetodoPago } from '@/types/venta'

/** Primer día del mes en curso, que es el periodo que se mira por defecto. */
const inicioDeMes = () => {
  const hoy = new Date()
  return fechaLocal(new Date(hoy.getFullYear(), hoy.getMonth(), 1))
}

/**
 * Qué pasó con el dinero en un periodo.
 *
 * No repite el reporte de ingresos. Aquí no interesa cuánto se ganó sino cuánto
 * se movió, cuánto se descuadró y quién estaba cuando pasó.
 */
export function ReporteCaja() {
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(() => fechaLocal())

  const { data: reporte, isLoading } = useQuery({
    queryKey: ['reporte-caja', desde, hasta],
    queryFn: () => cajasApi.reporte({ desde, hasta }),
    staleTime: 1000 * 60,
  })

  const otros = Object.entries(reporte?.otros ?? {}).filter(([, v]) => Math.abs(v) > 0.001)

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="form-field">
          <label>Desde</label>
          <input className="form-input" type="date" value={desde} max={hasta}
            onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div className="form-field">
          <label>Hasta</label>
          <input className="form-input" type="date" value={hasta} min={desde} max={fechaLocal()}
            onChange={(e) => setHasta(e.target.value)} />
        </div>
      </div>

      {isLoading || !reporte ? (
        <div className="empty" style={{ padding: 60 }}>
          <Loader2 size={22} className="spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : (
        <>
          <div className="kpi-grid kpi-grid-auto">
            <Tarjeta titulo="Entró en efectivo" valor={q(reporte.efectivo.entradas)} />
            <Tarjeta titulo="Salió en efectivo" valor={q(reporte.efectivo.salidas)}
              color={reporte.efectivo.salidas < 0 ? 'var(--neg)' : undefined} />
            <Tarjeta titulo="Faltantes" valor={q(reporte.diferencias.total_faltante)}
              nota={`${reporte.diferencias.faltantes} de ${reporte.diferencias.conteos} conteos`}
              color={reporte.diferencias.faltantes > 0 ? 'var(--neg)' : undefined} />
            <Tarjeta titulo="Sobrantes" valor={q(reporte.diferencias.total_sobrante)}
              nota={`${reporte.diferencias.sobrantes} de ${reporte.diferencias.conteos} conteos`}
              color={reporte.diferencias.sobrantes > 0 ? 'var(--warn)' : undefined} />
          </div>

          {/* Faltantes y sobrantes no se compensan a propósito: un neto de cero
              escondería que hubo dos errores en vez de ninguno. */}
          {reporte.diferencias.no_ciegos > 0 && (
            <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
              <EyeOff size={15} />
              <span>
                <b>{reporte.diferencias.no_ciegos}</b> de {reporte.diferencias.conteos} conteos los
                hizo alguien que podía consultar el esperado. Esos valen menos como control.
              </span>
            </div>
          )}

          <div className="card">
            <div className="card-header"><div className="card-title">Diferencias por persona</div></div>
            {reporte.por_persona.length === 0 ? (
              <div className="empty" style={{ padding: 30 }}>
                <span className="muted" style={{ fontSize: 12.5 }}>Nadie ha contado una caja en este periodo.</span>
              </div>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Persona</th>
                    <th className="num">Conteos</th>
                    <th className="num">Faltante</th>
                    <th className="num">Sobrante</th>
                    <th className="num">Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {reporte.por_persona.map((p) => (
                    <tr key={p.id}>
                      <td>{p.nombre}</td>
                      <td className="num tnum">{p.conteos}</td>
                      <td className="num tnum" style={{ color: p.faltante < 0 ? 'var(--neg)' : undefined }}>
                        {p.faltante < 0 ? q(p.faltante) : '—'}
                      </td>
                      <td className="num tnum" style={{ color: p.sobrante > 0 ? 'var(--warn)' : undefined }}>
                        {p.sobrante > 0 ? q(p.sobrante) : '—'}
                      </td>
                      <td className="num tnum" style={{ fontWeight: 600 }}>{q(p.neto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ padding: '10px 16px' }}>
              <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
                Un faltante aislado suele ser un error de vuelto. El mismo faltante siempre con la
                misma persona es otra cosa.
              </span>
            </div>
          </div>

          <div className="kpi-grid kpi-grid-auto">
            <Tarjeta titulo="Gastos del negocio" valor={q(reporte.salidas.gastos)}
              nota={`${reporte.salidas.gastos_conteo} registros · sí son costo`} />
            <Tarjeta titulo="Retiros del dueño" valor={q(reporte.salidas.retiros)}
              nota={`${reporte.salidas.retiros_conteo} registros · no son costo`} />
          </div>

          {reporte.salidas.por_categoria.length > 0 && (
            <div className="card">
              <div className="card-header"><div className="card-title">Gastos por categoría</div></div>
              <table className="tbl">
                <thead><tr><th>Categoría</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {reporte.salidas.por_categoria.map((c) => (
                    <tr key={c.categoria}>
                      <td>{c.categoria}</td>
                      <td className="num tnum">{q(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {otros.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Para cuadrar contra banco y datáfono</div>
              </div>
              <table className="tbl">
                <thead><tr><th>Método</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {otros.map(([metodo, monto]) => (
                    <tr key={metodo}>
                      <td>{METODO_LABEL[metodo as MetodoPago] ?? metodo}</td>
                      <td className="num tnum">{q(monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ padding: '10px 16px' }}>
                <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.6 }}>
                  Este dinero nunca pasó por un cajón. Son las cifras que deberían coincidir con el
                  voucher del datáfono y el estado de cuenta.
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Tarjeta({ titulo, valor, nota, color }: {
  titulo: string
  valor: string
  nota?: string
  color?: string
}) {
  return (
    <div className="card" style={{ padding: 14, display: 'grid', gap: 4 }}>
      <span className="muted" style={{ fontSize: 11.5 }}>{titulo}</span>
      <span className="tnum" style={{ fontSize: 19, fontWeight: 700, color }}>{valor}</span>
      {nota && <span className="muted" style={{ fontSize: 11 }}>{nota}</span>}
    </div>
  )
}
