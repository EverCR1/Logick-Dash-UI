import { useState } from 'react'
import { Banknote, CreditCard, Landmark, Plus, X } from 'lucide-react'
import { q } from '@/lib/format'
import { faltantePara } from '@/lib/pagos'
import type { Inventario } from '@/lib/denominaciones'
import { CobroEfectivo } from '../caja/CobroEfectivo'
import { METODOS_COBRO, type LineaPagoPayload, type MetodoCobro } from '@/types/venta'

const ICONO: Record<MetodoCobro, React.ComponentType<{ size?: number }>> = {
  efectivo: Banknote,
  tarjeta: CreditCard,
  transferencia: Landmark,
}

const ETIQUETA: Record<MetodoCobro, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transf.',
}

interface Props {
  /** Lo que estas líneas tienen que sumar. */
  total: number
  lineas: LineaPagoPayload[]
  onChange: (lineas: LineaPagoPayload[]) => void
  /** Texto bajo el desglose cuando cuadra. Útil para aclarar qué se está cobrando. */
  nota?: string
  /**
   * Habilita detallar los billetes de la parte en efectivo. Se omite donde no
   * hay caja de por medio.
   */
  inventario?: Inventario
}

/**
 * Reparte un cobro entre varias formas de pago.
 *
 * Lo usa tanto el cobro de una venta mixta como el adelanto de una a crédito,
 * que piden lo mismo.
 *
 * Está pensado para ir rápido con cola en el mostrador: al agregar una línea se
 * rellena sola con lo que falta y con el primer método que todavía no se haya
 * usado, de modo que partir un pago en dos son dos clics.
 */
export function DesglosePago({ total, lineas, onChange, nota, inventario }: Props) {
  // Qué línea tiene abierto el detalle por billete. Solo una a la vez: en la
  // práctica el efectivo es una sola línea del reparto.
  const [detallando, setDetallando] = useState<number | null>(null)

  const falta = faltantePara(lineas, total)
  const cuadra = Math.abs(falta) < 0.01
  const usados = new Set(lineas.map((l) => l.metodo))
  const disponibles = METODOS_COBRO.filter((m) => !usados.has(m))

  const actualizar = (i: number, cambios: Partial<LineaPagoPayload>) => {
    onChange(lineas.map((l, j) => (j === i ? { ...l, ...cambios } : l)))
  }

  const agregar = () => {
    // Lo que falta, con el primer método libre: el reparto más común es
    // "una parte en efectivo y el resto en otra cosa".
    onChange([...lineas, { metodo: disponibles[0] ?? 'efectivo', monto: Math.max(0, falta) }])
  }

  const quitar = (i: number) => {
    const quedan = lineas.filter((_, j) => j !== i)
    // Nunca se queda sin ninguna: sin líneas no habría nada que cobrar.
    onChange(quedan.length ? quedan : [{ metodo: 'efectivo', monto: total }])
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {lineas.map((linea, i) => {
        return (
          <div key={i} style={{ display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div className="metodo-grid" style={{ flex: 1, gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                {METODOS_COBRO.map((m) => {
                  const Ic = ICONO[m]
                  // Un método no se repite en dos líneas: sumarlo dos veces es
                  // el mismo dato partido y complica el cuadre sin aportar nada.
                  const ocupado = m !== linea.metodo && usados.has(m)

                  return (
                    <button
                      key={m}
                      type="button"
                      className="metodo-pill"
                      data-on={linea.metodo === m}
                      disabled={ocupado}
                      style={{ padding: '6px 4px', fontSize: 11.5, opacity: ocupado ? 0.35 : undefined }}
                      onClick={() => actualizar(i, { metodo: m })}
                    >
                      <Ic size={14} />
                      <span>{ETIQUETA[m]}</span>
                    </button>
                  )
                })}
              </div>

              {lineas.length > 1 && (
                <button type="button" className="icon-btn" title="Quitar esta forma de pago" onClick={() => quitar(i)}>
                  <X size={14} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                className="form-input tnum"
                style={{ flex: 1 }}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={linea.monto === 0 ? '' : linea.monto}
                placeholder="0.00"
                onChange={(e) => actualizar(i, { monto: Math.max(0, Number(e.target.value) || 0) })}
              />
              {linea.metodo !== 'efectivo' && (
                <input
                  className="form-input"
                  style={{ flex: 1 }}
                  maxLength={100}
                  placeholder={linea.metodo === 'tarjeta' ? 'Últimos 4 (opcional)' : 'Referencia (opcional)'}
                  value={linea.referencia ?? ''}
                  onChange={(e) => actualizar(i, { referencia: e.target.value || null })}
                />
              )}
            </div>

            {/* Solo la parte en efectivo pasa por el cajón, así que es la única
                que tiene billetes que detallar. */}
            {inventario !== undefined && linea.metodo === 'efectivo' && linea.monto > 0 && (
              <>
                <label className="form-check" style={{ fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={detallando === i}
                    onChange={(e) => {
                      setDetallando(e.target.checked ? i : null)
                      if (!e.target.checked) actualizar(i, { denominaciones: null })
                    }}
                  />
                  Detallar billetes <span className="muted" style={{ fontSize: 11 }}>· opcional</span>
                </label>

                {detallando === i && (
                  <CobroEfectivo
                    monto={linea.monto}
                    inventario={inventario}
                    onChange={(d) => actualizar(i, { denominaciones: d })}
                  />
                )}
              </>
            )}
          </div>
        )
      })}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        {disponibles.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={agregar}>
            <Plus size={13} /> Otra forma de pago
          </button>
        )}

        <span
          className="tnum"
          style={{
            fontSize: 12,
            fontWeight: 600,
            marginLeft: 'auto',
            color: cuadra ? 'var(--text-muted)' : 'var(--neg)',
          }}
        >
          {cuadra
            ? `Cuadra · ${q(total)}`
            : falta > 0
              ? `Faltan ${q(falta)}`
              : `Sobran ${q(Math.abs(falta))}`}
        </span>
      </div>

      {cuadra && nota && (
        <span className="muted" style={{ fontSize: 11.5, lineHeight: 1.5 }}>{nota}</span>
      )}
    </div>
  )
}
