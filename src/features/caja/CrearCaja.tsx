import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { cajasApi, catalogosApi } from '@/lib/api'
import type { TipoCaja } from '@/types/caja'

export function CrearCaja({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<TipoCaja>('principal')
  const [sucursalId, setSucursalId] = useState('')
  const [error, setError] = useState('')

  const { data: sucursales = [] } = useQuery({
    queryKey: ['sucursales-activas'],
    queryFn: catalogosApi.sucursalesActivas,
    enabled: open,
    staleTime: 1000 * 60 * 10,
  })

  useEffect(() => {
    if (open) { setNombre(''); setTipo('principal'); setSucursalId(''); setError('') }
  }, [open])

  // Con una sola sucursal no tiene sentido preguntar cuál. Se deriva en vez de
  // fijarlo con un efecto: así no hay un estado que pueda quedar desfasado de
  // la lista que lo origina.
  const sucursalElegida = sucursalId || (sucursales.length === 1 ? String(sucursales[0].id) : '')

  const crear = useMutation({
    mutationFn: () => cajasApi.crear({ sucursal_id: Number(sucursalElegida), nombre: nombre.trim(), tipo }),
    onSuccess: () => {
      toast.success('Caja creada')
      queryClient.invalidateQueries({ queryKey: ['cajas'] })
      onClose()
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 422) {
        const errores = err.response.data?.errors
        setError(errores?.nombre?.[0] ?? err.response.data?.message ?? 'No se pudo crear')
      } else toast.error('No se pudo crear la caja')
    },
  })

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!nombre.trim()) { setError('Ponle un nombre'); return }
    if (!sucursalElegida) { setError('Elige la sucursal'); return }
    crear.mutate()
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Nueva caja" size="md"
      footer={<>
        <button type="button" className="btn" onClick={onClose} disabled={crear.isPending}>Cancelar</button>
        <button type="submit" form="crear-caja-form" className="btn btn-primary" disabled={crear.isPending}>
          {crear.isPending && <Loader2 size={14} className="spin" />}Crear
        </button>
      </>}>
      <form id="crear-caja-form" onSubmit={onSubmit} className="form-grid">
        <div className="form-field col-2">
          <label>Nombre <span className="req">*</span></label>
          <input className="form-input" autoFocus maxLength={100} value={nombre}
            onChange={(e) => { setNombre(e.target.value); setError('') }} placeholder="Mostrador, Caja 1…" />
        </div>

        <div className="form-field col-2">
          <label>Sucursal <span className="req">*</span></label>
          <Select value={sucursalElegida} onValueChange={setSucursalId} placeholder="Elige una"
            options={sucursales.map((s) => ({ value: String(s.id), label: s.nombre }))} />
        </div>

        <div className="form-field col-2">
          <label>Tipo <span className="req">*</span></label>
          <div className="metodo-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <button type="button" className="metodo-pill" data-on={tipo === 'principal'} onClick={() => setTipo('principal')}>
              <span>Del mostrador</span>
            </button>
            <button type="button" className="metodo-pill" data-on={tipo === 'fuerte'} onClick={() => setTipo('fuerte')}>
              <span>Caja fuerte</span>
            </button>
          </div>
          <span className="muted" style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.6 }}>
            {tipo === 'principal'
              ? 'Abre y cierra por turno. Es donde se cobra, y al cerrarla se cuenta el efectivo.'
              : 'Sin turnos: guarda el efectivo del día y surte cambio al mostrador. Solo la ven los administradores, y se arquea cuando quieras.'}
          </span>
          <span className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
            El tipo no se puede cambiar después.
          </span>
        </div>

        {error && <div className="form-field col-2"><span className="form-error">{error}</span></div>}
      </form>
    </Modal>
  )
}
