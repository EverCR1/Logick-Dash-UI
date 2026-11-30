import { useQuery } from '@tanstack/react-query'
import { EyeOff, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { cajasApi } from '@/lib/api'
import { q, fmtFecha } from '@/lib/format'
import type { Arqueo } from '@/types/caja'

/**
 * Los conteos de una caja, del más reciente al más antiguo.
 *
 * Es el historial de diferencias. Mirarlo seguido es la mitad del valor del
 * módulo: un faltante aislado es un error de vuelto, pero el mismo faltante
 * cada martes es otra cosa.
 */
export function HistorialArqueos({ cajaId, onClose }: { cajaId: number | null; onClose: () => void }) {
  const { data: arqueos = [], isLoading } = useQuery({
    queryKey: ['caja-arqueos', cajaId],
    queryFn: () => cajasApi.arqueos(cajaId!),
    enabled: cajaId !== null,
  })

  return (
    <Modal open={cajaId !== null} onOpenChange={(o) => !o && onClose()} size="lg"
      title="Historial de conteos"
      footer={<button type="button" className="btn" onClick={onClose}>Cerrar</button>}>

      {isLoading ? (
        <div className="empty" style={{ padding: 50 }}>
          <Loader2 size={22} className="spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : arqueos.length === 0 ? (
        <div className="empty" style={{ padding: 40 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>Todavía no se ha contado esta caja.</span>
        </div>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Tipo</th>
              <th className="num">Esperado</th>
              <th className="num">Contado</th>
              <th className="num">Diferencia</th>
              <th>Quién</th>
            </tr>
          </thead>
          <tbody>
            {arqueos.map((a) => <Fila key={a.id} arqueo={a} />)}
          </tbody>
        </table>
      )}
    </Modal>
  )
}

function Fila({ arqueo }: { arqueo: Arqueo }) {
  const diferencia = Number(arqueo.diferencia)
  const cuadra = Math.abs(diferencia) < 0.01
  const color = cuadra ? undefined : diferencia < 0 ? 'var(--neg)' : 'var(--warn)'

  return (
    <tr>
      <td className="muted" style={{ fontSize: 12 }}>{fmtFecha(arqueo.created_at, true)}</td>
      <td>
        <span className="badge">
          <span className="b-dot" />
          {arqueo.tipo === 'cierre' ? 'Cierre' : 'Arqueo'}
        </span>
        {/* Un conteo no ciego vale menos como control, y el historial debe poder
            distinguirlo de uno hecho sin ver el esperado. */}
        {arqueo.fue_ciego && (
          <span title="Conteo a ciegas" style={{ marginLeft: 6, verticalAlign: 'middle' }}>
            <EyeOff size={13} style={{ color: 'var(--text-faint)' }} />
          </span>
        )}
      </td>
      <td className="num tnum">{q(Number(arqueo.esperado))}</td>
      <td className="num tnum">{q(Number(arqueo.contado))}</td>
      <td className="num tnum" style={{ fontWeight: 600, color }}>
        {cuadra ? '—' : q(diferencia)}
      </td>
      <td className="muted" style={{ fontSize: 12 }}>
        {arqueo.usuario ? `${arqueo.usuario.nombres} ${arqueo.usuario.apellidos}` : '—'}
        {arqueo.observaciones && (
          <div style={{ fontSize: 11, marginTop: 2 }}>{arqueo.observaciones}</div>
        )}
      </td>
    </tr>
  )
}
