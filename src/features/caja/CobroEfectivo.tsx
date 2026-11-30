import { useMemo, useState } from 'react'
import { AlertTriangle, Wand2 } from 'lucide-react'
import { PanelDenominaciones } from './PanelDenominaciones'
import { fusionar, sugerirCambio, totalDe, type Inventario } from '@/lib/denominaciones'
import { q } from '@/lib/format'
import type { DenominacionPayload } from '@/types/venta'

interface Props {
  /** Lo que se está cobrando en efectivo. */
  monto: number
  /** Desglose con signo que se enviará: recibido en positivo, cambio en negativo. */
  onChange: (denominaciones: DenominacionPayload[] | null) => void
  inventario?: Inventario
}

/**
 * Detalle de un cobro en efectivo: qué entregó el cliente y qué se le devolvió.
 *
 * Las dos partes importan. Si solo se anotara lo recibido, el inventario estaría
 * mal desde el primer cobro: Q73 pagados con un Q100 hacen que el cajón gane un
 * billete de Q100 y pierda Q27 en billetes chicos.
 *
 * Todo esto es opcional. Con cola en el mostrador se salta y el total de la caja
 * cuadra igual; lo único que se degrada es la precisión de las sugerencias, y el
 * arqueo del cierre vuelve a poner el inventario en su sitio.
 */
export function CobroEfectivo({ monto, onChange, inventario }: Props) {
  const [recibido, setRecibido] = useState<DenominacionPayload[]>([])
  const [cambio, setCambio] = useState<DenominacionPayload[]>([])

  const totalRecibido = totalDe(recibido)
  const vuelto = Math.round((totalRecibido - monto) * 100) / 100
  const totalCambio = totalDe(cambio)

  // Lo que se devolvería según lo que hay en la caja. No se aplica solo: quien
  // cobra decide, y a veces da dos de Q10 donde el sistema propone un Q20.
  const sugerido = useMemo(
    () => sugerirCambio(Math.max(0, vuelto), inventario),
    [vuelto, inventario],
  )

  const emitir = (nuevoRecibido: DenominacionPayload[], nuevoCambio: DenominacionPayload[]) => {
    setRecibido(nuevoRecibido)
    setCambio(nuevoCambio)

    const neto = fusionar(nuevoRecibido, nuevoCambio)
    const suma = totalDe(neto)

    // Solo se manda cuando cuadra con lo cobrado: un desglose a medias lo
    // rechazaría el backend y tiraría la venta entera.
    onChange(Math.abs(suma - monto) < 0.01 && neto.length > 0 ? neto : null)
  }

  const aplicarSugerido = () => emitir(recibido, sugerido.lineas)

  const cuadra = Math.abs(totalRecibido - totalCambio - monto) < 0.01
  const faltaPorRecibir = Math.round((monto - totalRecibido) * 100) / 100

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div>
        <div className="pos-meta-label" style={{ marginBottom: 6 }}>¿Con qué pagó?</div>
        <PanelDenominaciones valor={recibido} onChange={(v) => emitir(v, cambio)} />
      </div>

      {totalRecibido > 0 && faltaPorRecibir > 0.005 && (
        <span className="muted tnum" style={{ fontSize: 11.5 }}>
          Faltan {q(faltaPorRecibir)} por cubrir {q(monto)}.
        </span>
      )}

      {vuelto > 0.005 && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="pos-meta-label" style={{ flex: 1 }}>
              Cambio a devolver · <span className="tnum">{q(vuelto)}</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={aplicarSugerido}>
              <Wand2 size={13} /> Sugerir
            </button>
          </div>

          {!sugerido.exacto && (
            <div className="venta-credito-aviso" style={{ fontSize: 11.5, lineHeight: 1.55 }}>
              <AlertTriangle size={14} />
              <span>
                Con lo que hay en caja no se puede dar el cambio exacto: faltan{' '}
                <b>{q(sugerido.faltante)}</b> en billetes chicos.
              </span>
            </div>
          )}

          <PanelDenominaciones valor={cambio} onChange={(v) => emitir(recibido, v)} inventario={inventario} />

          {!cuadra && totalCambio > 0 && (
            <span className="tnum" style={{ fontSize: 11.5, color: 'var(--neg)' }}>
              El cambio marcado es {q(totalCambio)} y deberían ser {q(vuelto)}.
            </span>
          )}
        </div>
      )}

      {cuadra && recibido.length > 0 && (
        <span className="muted" style={{ fontSize: 11.5 }}>
          Queda registrado qué entró y qué salió del cajón.
        </span>
      )}
    </div>
  )
}
