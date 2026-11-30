import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeftRight, Banknote, History, Loader2, Lock, LockOpen, Plus, Receipt, Scale, Truck, Vault, Wallet,
} from 'lucide-react'
import { cajasApi } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { q, fmtFecha } from '@/lib/format'
import { AbrirCaja } from './AbrirCaja'
import { CerrarCaja } from './CerrarCaja'
import { CrearCaja } from './CrearCaja'
import { DesgloseBilletes } from './DesgloseBilletes'
import { HistorialArqueos } from './HistorialArqueos'
import { RegistrarSalida } from './RegistrarSalida'
import { ReporteCaja } from './ReporteCaja'
import { ResumenTurno } from './ResumenTurno'
import { EnviarTraspaso, ListaTraspasos } from './Traspasos'
import type { Caja } from '@/types/caja'

export default function CajasPage() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'administrador'

  const [abrirEn, setAbrirEn] = useState<{ id: number; nombre: string } | null>(null)
  const [crear, setCrear] = useState(false)
  const [verTurno, setVerTurno] = useState<number | null>(null)
  // Cerrar un turno o arquear la fuerte: el mismo conteo, distinto destino.
  const [contar, setContar] = useState<Destino | null>(null)
  const [historial, setHistorial] = useState<number | null>(null)
  const [sacarDe, setSacarDe] = useState<{ id: number; nombre: string } | null>(null)
  const [enviarDe, setEnviarDe] = useState<{ id: number; nombre: string } | null>(null)
  const [verTraspasos, setVerTraspasos] = useState<number | null>(null)
  const [verBilletes, setVerBilletes] = useState<RefCaja | null>(null)
  const [vista, setVista] = useState<'cajas' | 'reporte'>('cajas')

  const { data: cajas = [], isLoading } = useQuery({
    queryKey: ['cajas'],
    queryFn: cajasApi.listar,
    staleTime: 1000 * 30,
  })

  const principales = cajas.filter((c) => c.tipo === 'principal')
  const fuertes = cajas.filter((c) => c.tipo === 'fuerte')

  return (
    <>
      <div className="page-head" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 600, fontSize: 16 }}>Cajas</div>
        {esAdmin && (
          <button className="btn btn-primary" onClick={() => setCrear(true)}>
            <Plus size={15} /> Nueva caja
          </button>
        )}
      </div>

      {/* El reporte es solo de administrador: dice quién descuadró y cuánto. */}
      {esAdmin && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <button className="tab" data-active={vista === 'cajas'} onClick={() => setVista('cajas')}>Cajas</button>
          <button className="tab" data-active={vista === 'reporte'} onClick={() => setVista('reporte')}>Reporte</button>
        </div>
      )}

      {vista === 'reporte' ? <ReporteCaja /> : isLoading ? (
        <div className="empty" style={{ padding: 80 }}>
          <Loader2 size={24} className="spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : cajas.length === 0 ? (
        <div className="empty" style={{ padding: 60, display: 'grid', gap: 10, justifyItems: 'center' }}>
          <Wallet size={28} style={{ color: 'var(--text-faint)' }} />
          <div style={{ fontWeight: 600 }}>Todavía no hay cajas</div>
          <p className="muted" style={{ fontSize: 12.5, maxWidth: 440, textAlign: 'center', lineHeight: 1.6 }}>
            Mientras no exista ninguna, el sistema funciona igual que siempre y nada te va a pedir
            abrir turno. En cuanto crees la primera, los cobros en efectivo empezarán a exigirla.
          </p>
          {esAdmin && <button className="btn btn-primary" onClick={() => setCrear(true)}><Plus size={15} /> Crear la primera</button>}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          {principales.length > 0 && (
            <section style={{ display: 'grid', gap: 10 }}>
              <div className="pos-meta-label">Del mostrador</div>
              <div className="kpi-grid kpi-grid-auto">
                {principales.map((caja) => (
                  <TarjetaCaja key={caja.id} caja={caja} esAdmin={esAdmin}
                    onAbrir={() => setAbrirEn({ id: caja.id, nombre: caja.nombre })}
                    onVerTurno={(id) => setVerTurno(id)}
                    onContar={setContar}
                    onVerHistorial={setHistorial}
                    onSacar={setSacarDe}
                    onEnviar={setEnviarDe}
                    onVerTraspasos={setVerTraspasos}
                    onVerBilletes={setVerBilletes} />
                ))}
              </div>
            </section>
          )}

          {fuertes.length > 0 && (
            <section style={{ display: 'grid', gap: 10 }}>
              <div className="pos-meta-label">Caja fuerte</div>
              <div className="kpi-grid kpi-grid-auto">
                {fuertes.map((caja) => (
                  <TarjetaCaja key={caja.id} caja={caja} esAdmin={esAdmin} onContar={setContar} onVerHistorial={setHistorial}
                    onSacar={setSacarDe} onEnviar={setEnviarDe} onVerTraspasos={setVerTraspasos}
                    onVerBilletes={setVerBilletes} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <AbrirCaja open={!!abrirEn} onClose={() => setAbrirEn(null)} caja={abrirEn} />
      <CrearCaja open={crear} onClose={() => setCrear(false)} />
      <ResumenTurno sesionId={verTurno} onClose={() => setVerTurno(null)} />
      <CerrarCaja open={contar !== null} onClose={() => setContar(null)} destino={contar} />
      <HistorialArqueos cajaId={historial} onClose={() => setHistorial(null)} />
      <RegistrarSalida open={sacarDe !== null} onClose={() => setSacarDe(null)} caja={sacarDe} />
      <EnviarTraspaso open={enviarDe !== null} onClose={() => setEnviarDe(null)} origen={enviarDe} />
      <ListaTraspasos cajaId={verTraspasos} onClose={() => setVerTraspasos(null)} />
      <DesgloseBilletes caja={verBilletes} onClose={() => setVerBilletes(null)} />
    </>
  )
}

type Destino = { tipo: 'sesion' | 'caja'; id: number; nombre: string }

type RefCaja = { id: number; nombre: string }

function TarjetaCaja({
  caja, esAdmin, onAbrir, onVerTurno, onContar, onVerHistorial, onSacar, onEnviar, onVerTraspasos, onVerBilletes,
}: {
  caja: Caja
  esAdmin: boolean
  onAbrir?: () => void
  onVerTurno?: (sesionId: number) => void
  onContar?: (destino: Destino) => void
  onVerHistorial?: (cajaId: number) => void
  onSacar?: (caja: RefCaja) => void
  onEnviar?: (caja: RefCaja) => void
  onVerTraspasos?: (cajaId: number) => void
  /** Solo administradores: a quien opera la caja le diría qué contar al cerrar a ciegas. */
  onVerBilletes?: (caja: RefCaja) => void
}) {
  const sesion = caja.sesion_abierta
  const Icono = caja.tipo === 'fuerte' ? Vault : Wallet

  return (
    <div className="card" style={{ padding: 16, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icono size={17} style={{ color: 'var(--text-muted)' }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{caja.nombre}</div>
          {caja.sucursal && <div className="muted" style={{ fontSize: 11.5 }}>{caja.sucursal.nombre}</div>}
        </div>
        {caja.usa_sesiones && (
          <span className="badge" data-tone={sesion ? 'pos' : undefined}>
            <span className="b-dot" />
            {sesion ? 'Abierta' : 'Cerrada'}
          </span>
        )}
      </div>

      {/* Una caja fuerte no tiene turno: lo único que se puede decir de ella es
          cuánto dice el libro que guarda. */}
      {caja.tipo === 'fuerte' ? (
        <>
          <div className="sum-rows">
            <div className="sum-row total">
              <span>Según el libro</span>
              <span className="sv tnum">{q(caja.efectivo ?? 0)}</span>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => onSacar?.({ id: caja.id, nombre: caja.nombre })}>
              <Receipt size={13} /> Sacar dinero
            </button>
            <button className="btn btn-sm" onClick={() => onEnviar?.({ id: caja.id, nombre: caja.nombre })}>
              <Truck size={13} /> Traspasar
            </button>
            <button className="btn btn-sm" onClick={() => onVerTraspasos?.(caja.id)}>
              <ArrowLeftRight size={13} /> Traspasos
            </button>
            <button className="btn btn-primary btn-sm"
              onClick={() => onContar?.({ tipo: 'caja', id: caja.id, nombre: caja.nombre })}>
              <Scale size={13} /> Ajustar efectivo
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => onVerHistorial?.(caja.id)}>
              <History size={13} /> Conteos
            </button>
            <button className="btn btn-sm" onClick={() => onVerBilletes?.({ id: caja.id, nombre: caja.nombre })}>
              <Banknote size={13} /> Billetes
            </button>
          </div>
        </>
      ) : sesion ? (
        <>
          <div className="sum-rows">
            <div className="sum-row">
              <span>Fondo inicial</span>
              <span className="sv tnum">{q(sesion.fondo_inicial)}</span>
            </div>
            <div className="sum-row">
              <span>Abierta</span>
              <span className="sv" style={{ fontSize: 12 }}>{fmtFecha(sesion.abierta_en, true)}</span>
            </div>
            {sesion.abierta_por && (
              <div className="sum-row">
                <span>Por</span>
                <span className="sv" style={{ fontSize: 12 }}>
                  {sesion.abierta_por.nombres} {sesion.abierta_por.apellidos}
                </span>
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => onVerTurno?.(sesion.id)}>
              <LockOpen size={13} /> Ver corte
            </button>
            <button className="btn btn-sm" onClick={() => onSacar?.({ id: caja.id, nombre: caja.nombre })}>
              <Receipt size={13} /> Sacar dinero
            </button>
            <button className="btn btn-sm" onClick={() => onEnviar?.({ id: caja.id, nombre: caja.nombre })}>
              <Truck size={13} /> Traspasar
            </button>
            <button className="btn btn-primary btn-sm"
              onClick={() => onContar?.({ tipo: 'sesion', id: sesion.id, nombre: caja.nombre })}>
              <Lock size={13} /> Cerrar caja
            </button>
          </div>

          {/* Poner la caja al día sin cerrar el turno. Solo administradores:
              fija cuánto dinero dice el sistema que existe, y si lo hiciera
              quien la opera su propio cierre cuadraría siempre. */}
          {esAdmin && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
              <button className="btn btn-sm"
                onClick={() => onContar?.({ tipo: 'caja', id: caja.id, nombre: caja.nombre })}>
                <Scale size={13} /> Ajustar efectivo
              </button>
              <button className="btn btn-sm" onClick={() => onVerBilletes?.({ id: caja.id, nombre: caja.nombre })}>
                <Banknote size={13} /> Billetes
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 11.5, lineHeight: 1.6, margin: 0 }}>
            Sin turno abierto. Los cobros en efectivo no se pueden registrar hasta abrirla.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <button className="btn btn-sm" onClick={() => onVerHistorial?.(caja.id)}>
              <History size={13} /> Conteos
            </button>
            <button className="btn btn-sm" onClick={() => onVerTraspasos?.(caja.id)}>
              <ArrowLeftRight size={13} /> Traspasos
            </button>
          </div>
          <button className="btn btn-primary btn-sm" onClick={onAbrir}>
            <LockOpen size={13} /> Abrir caja
          </button>
        </>
      )}
    </div>
  )
}
