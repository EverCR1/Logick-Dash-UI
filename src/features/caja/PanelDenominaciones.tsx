import { Minus } from 'lucide-react'
import { BILLETES, MONEDAS, clave, etiqueta, totalDe, type Inventario } from '@/lib/denominaciones'
import { q } from '@/lib/format'
import type { DenominacionPayload } from '@/types/venta'

/**
 * Clave con la que el CSS elige el color de cada denominación.
 *
 * La paleta vive en la hoja de estilos y no aquí porque cada color necesita dos
 * versiones: sobre fondo claro y sobre fondo oscuro. Un café o un morado
 * profundos desaparecen en modo oscuro, así que allá se usan los mismos colores
 * aclarados.
 */
const claveColor = (valor: number) => String(valor)

interface Props {
  valor: DenominacionPayload[]
  onChange: (lineas: DenominacionPayload[]) => void
  /** Para avisar cuando se va a entregar más de lo que hay. Opcional. */
  inventario?: Inventario
  /** Muestra el total acumulado bajo la cuadrícula. */
  mostrarTotal?: boolean
}

/**
 * Cuadrícula para contar billetes y monedas a golpe de clic.
 *
 * Un clic suma uno; el botón pequeño resta. Pensado para ir rápido: tocar
 * "Q100" es menos trabajo que teclear 100, así que detallar un cobro no debería
 * costar más tiempo que no hacerlo.
 */
export function PanelDenominaciones({ valor, onChange, inventario, mostrarTotal = true }: Props) {
  const cantidadDe = (d: number) => valor.find((l) => l.denominacion === d)?.cantidad ?? 0

  const ajustar = (d: number, delta: number) => {
    const actual = cantidadDe(d)
    const nueva = Math.max(0, actual + delta)

    const sin = valor.filter((l) => l.denominacion !== d)
    onChange(nueva === 0 ? sin : [...sin, { denominacion: d, cantidad: nueva }])
  }

  const pieza = (d: number, tipo: 'billete' | 'moneda') => {
    const cantidad = cantidadDe(d)
    const hay = inventario?.[clave(d)]
    // Solo molesta cuando se está entregando más de lo que el sistema cree que
    // hay. Como el desglose es opcional, el inventario puede ir corto: es un
    // aviso, nunca un bloqueo.
    const excede = hay !== undefined && cantidad > Math.max(0, hay)

    return (
      <div key={d} className="den-item">
        <button
          type="button"
          className="den-pieza"
          data-tipo={tipo}
          data-den={claveColor(d)}
          data-activa={cantidad > 0}
          data-excede={excede}
          onClick={() => ajustar(d, 1)}
          title={hay !== undefined ? `Hay ${hay} en caja` : undefined}
        >
          <span className="den-valor">{etiqueta(d)}</span>
          {cantidad > 0 && <span className="den-cantidad tnum">{cantidad}</span>}
        </button>

        {cantidad > 0 && (
          <button type="button" className="den-menos" onClick={() => ajustar(d, -1)} aria-label={`Quitar un ${etiqueta(d)}`}>
            <Minus size={11} />
          </button>
        )}
      </div>
    )
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="den-grid">{BILLETES.map((d) => pieza(d, 'billete'))}</div>
      <div className="den-grid">{MONEDAS.map((d) => pieza(d, 'moneda'))}</div>

      {mostrarTotal && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="muted" style={{ fontSize: 11.5 }}>
            {valor.length === 0 ? 'Toca los billetes para contarlos' : 'Total contado'}
          </span>
          <span className="tnum" style={{ fontWeight: 700 }}>{q(totalDe(valor))}</span>
        </div>
      )}
    </div>
  )
}
