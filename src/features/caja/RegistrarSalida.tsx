import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Loader2, Receipt, Wallet } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { salidasCajaApi } from '@/lib/api'
import { q } from '@/lib/format'
import { totalDe } from '@/lib/denominaciones'
import { PanelDenominaciones } from './PanelDenominaciones'
import type { TipoSalida } from '@/types/caja'
import type { DenominacionPayload } from '@/types/venta'

/**
 * Sacar dinero del cajón: un gasto del negocio o un retiro del dueño.
 *
 * Se pregunta cuál de los dos aunque para la caja el efecto sea idéntico,
 * porque contablemente son opuestos: un gasto es costo y un retiro no. Dar por
 * hecho cualquiera de los dos acabaría falseando la utilidad.
 */
export function RegistrarSalida({ open, onClose, caja }: {
  open: boolean
  onClose: () => void
  caja: { id: number; nombre: string } | null
}) {
  const queryClient = useQueryClient()
  const [tipo, setTipo] = useState<TipoSalida>('gasto')
  const [concepto, setConcepto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [monto, setMonto] = useState('')
  const [comprobante, setComprobante] = useState('')
  const [detallar, setDetallar] = useState(false)
  const [billetes, setBilletes] = useState<DenominacionPayload[]>([])
  const [error, setError] = useState('')

  const importe = detallar ? totalDe(billetes) : Number(monto) || 0

  useEffect(() => {
    if (open) {
      setTipo('gasto'); setConcepto(''); setCategoria(''); setMonto('')
      setComprobante(''); setDetallar(false); setBilletes([]); setError('')
    }
  }, [open])

  const registrar = useMutation({
    mutationFn: () => salidasCajaApi.registrar({
      caja_id: caja!.id,
      tipo,
      concepto: concepto.trim(),
      categoria: categoria.trim() || null,
      monto: importe,
      comprobante: comprobante.trim() || null,
      denominaciones: detallar && billetes.length > 0 ? billetes : null,
    }),
    onSuccess: () => {
      toast.success(tipo === 'retiro' ? 'Retiro registrado' : 'Gasto registrado')
      for (const key of [['cajas'], ['mi-sesion'], ['caja-inventario'], ['caja-resumen'], ['salidas-caja']]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      onClose()
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        setError(err.response.data?.message ?? 'No se pudo registrar')
      } else toast.error('No se pudo registrar la salida')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!concepto.trim()) { setError('Escribe para qué salió el dinero'); return }
    if (importe <= 0) { setError('El monto tiene que ser mayor a Q0.00'); return }
    registrar.mutate()
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} size="md"
      title="Sacar dinero de la caja" description={caja?.nombre}
      footer={<>
        <button type="button" className="btn" onClick={onClose} disabled={registrar.isPending}>Cancelar</button>
        <button type="submit" form="salida-form" className="btn btn-primary" disabled={registrar.isPending}>
          {registrar.isPending && <Loader2 size={14} className="spin" />}
          Registrar {importe > 0 ? q(importe) : ''}
        </button>
      </>}>
      <form id="salida-form" onSubmit={onSubmit} className="form-grid">
        <div className="form-field col-2">
          <label>¿Qué es? <span className="req">*</span></label>
          <div className="metodo-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <button type="button" className="metodo-pill" data-on={tipo === 'gasto'} onClick={() => setTipo('gasto')}>
              <Receipt size={15} /> <span>Gasto del negocio</span>
            </button>
            <button type="button" className="metodo-pill" data-on={tipo === 'retiro'} onClick={() => setTipo('retiro')}>
              <Wallet size={15} /> <span>Retiro mío</span>
            </button>
          </div>
          <span className="muted" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.6 }}>
            {tipo === 'gasto'
              ? 'Gasolina, mensajería, un repuesto. Es un costo del negocio.'
              : 'Dinero tuyo que sacas del cajón. Baja el efectivo, pero no es un costo y no toca tus ganancias.'}
          </span>
        </div>

        <div className="form-field col-2">
          <label>¿Para qué? <span className="req">*</span></label>
          <input className="form-input" autoFocus maxLength={255} value={concepto}
            onChange={(e) => { setConcepto(e.target.value); setError('') }}
            placeholder={tipo === 'gasto' ? 'Gasolina del repartidor' : 'Tomé por falta de efectivo'} />
        </div>

        <div className="form-field">
          <label>Categoría</label>
          <input className="form-input" maxLength={100} value={categoria}
            onChange={(e) => setCategoria(e.target.value)} placeholder="Opcional" />
        </div>

        <div className="form-field">
          <label>Nº de factura o recibo</label>
          <input className="form-input" maxLength={255} value={comprobante}
            onChange={(e) => setComprobante(e.target.value)} placeholder="Opcional" />
        </div>

        <div className="form-field col-2">
          <label>Monto <span className="req">*</span></label>
          <div className="input-prefix" aria-disabled={detallar}>
            <span className="ip-prefix">Q</span>
            <input type="number" min="0.01" step="0.01" placeholder="0.00"
              value={detallar ? importe.toFixed(2) : monto} readOnly={detallar}
              onChange={(e) => { setMonto(e.target.value); setError('') }} />
          </div>
        </div>

        <div className="form-field col-2">
          <label className="form-check">
            <input type="checkbox" checked={detallar}
              onChange={(e) => { setDetallar(e.target.checked); setBilletes([]); setError('') }} />
            Detallar los billetes que saco <span className="muted" style={{ fontSize: 11 }}>· opcional</span>
          </label>
          {detallar && (
            <div style={{ marginTop: 10 }}>
              <PanelDenominaciones valor={billetes} onChange={setBilletes} />
            </div>
          )}
        </div>

        {error && <div className="form-field col-2"><span className="form-error">{error}</span></div>}
      </form>
    </Modal>
  )
}
