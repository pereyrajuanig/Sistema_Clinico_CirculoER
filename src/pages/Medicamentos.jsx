import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import MedicamentoFormModal from '@/components/MedicamentoFormModal'
import EntradaStockModal from '@/components/EntradaStockModal'
import SalidaStockModal from '@/components/SalidaStockModal'
import LotesMedicamentoModal from '@/components/LotesMedicamentoModal'
import DarDeBajaLoteModal from '@/components/DarDeBajaLoteModal'
import Header from '@/components/Header'
import { formatearPresentacion, identificarMedicamento } from '@/lib/medicamentos'
import { hoyLocalISO, sumarDiasISO, loteVencido } from '@/lib/stock'

function formatFecha(value) {
  if (!value) return ''
  return new Date(value + 'T00:00:00').toLocaleDateString('es-AR', { dateStyle: 'medium' })
}

export default function Medicamentos() {
  const [medicamentos, setMedicamentos] = useState([])
  const [stockPorMedicamento, setStockPorMedicamento] = useState({})
  const [lotesPorVencer, setLotesPorVencer] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showMedicamentoModal, setShowMedicamentoModal] = useState(false)
  const [showEntradaModal, setShowEntradaModal] = useState(false)
  const [showSalidaModal, setShowSalidaModal] = useState(false)
  const [editingMedicamento, setEditingMedicamento] = useState(null)
  const [medicamentoParaLotes, setMedicamentoParaLotes] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [loteParaDescartar, setLoteParaDescartar] = useState(null)

  async function fetchTodo() {
    setLoading(true)
    setError('')

    const [medsRes, stockRes, lotesRes] = await Promise.all([
      supabase
        .from('medicamentos')
        .select('id, nombre, droga, concentracion, presentacion, presentacion_detalle, activo')
        .order('nombre'),
      supabase.from('stock_por_medicamento').select('medicamento_id, stock_total'),
      supabase
        .from('stock_por_lote')
        .select('lote_id, medicamento_id, numero_lote, fecha_vencimiento, stock_actual')
        .gt('stock_actual', 0)
        .lte('fecha_vencimiento', sumarDiasISO(hoyLocalISO(), 30))
        .order('fecha_vencimiento', { ascending: true }),
    ])

    setLoading(false)

    const primerError = medsRes.error || stockRes.error || lotesRes.error
    if (primerError) {
      setError(primerError.message)
      return
    }

    const stockMap = Object.fromEntries(
      stockRes.data.map((s) => [s.medicamento_id, Number(s.stock_total)])
    )

    setMedicamentos(medsRes.data)
    setStockPorMedicamento(stockMap)
    setLotesPorVencer(lotesRes.data)
  }

  useEffect(() => {
    fetchTodo()
  }, [])

  const medicamentosActivos = medicamentos.filter((m) => m.activo !== false)

  // "Vencido" y "por vencer" son estados excluyentes — antes se mostraban mezclados en una
  // sola lista bajo el título "Lotes a 30 días o menos de vencer", así que un lote YA vencido
  // (con stock todavía cargado) se leía con el mismo aviso suave que uno que recién está por
  // vencer. `lotesRes` ya viene acotado a fecha_vencimiento <= hoy + 30 días, así que separar
  // acá alcanza con loteVencido() — todo lo que no está vencido, por construcción, está dentro
  // de esa ventana de 30 días.
  const lotesVencidos = lotesPorVencer.filter((l) => loteVencido(l.fecha_vencimiento))
  const lotesProximosAVencer = lotesPorVencer.filter((l) => !loteVencido(l.fecha_vencimiento))
  const hayAlertas = lotesPorVencer.length > 0

  // Cuántos lotes vencidos con stock tiene cada medicamento: etiqueta "Lote vencido" en su fila
  // y aviso al intentar desactivarlo.
  const vencidosPorMedicamento = useMemo(() => {
    const conteo = {}
    for (const l of lotesVencidos) conteo[l.medicamento_id] = (conteo[l.medicamento_id] || 0) + 1
    return conteo
  }, [lotesVencidos])

  // Busca por marca comercial (nombre) o droga — las alertas de arriba siguen mirando
  // TODOS los medicamentos, esto solo filtra lo que se ve en la tabla. La tabla principal
  // solo muestra medicamentos activos — los dados de baja viven en /medicamentos/inactivos
  // (ver MedicamentosInactivos.jsx) para no ensuciar el listado del día a día.
  const medicamentosFiltrados = useMemo(() => {
    const query = busqueda.trim().toLowerCase()
    if (!query) return medicamentosActivos

    return medicamentosActivos.filter(
      (m) => m.nombre?.toLowerCase().includes(query) || m.droga?.toLowerCase().includes(query)
    )
  }, [medicamentosActivos, busqueda])

  function nombreMedicamento(medicamentoId) {
    return identificarMedicamento(medicamentos.find((m) => m.id === medicamentoId)) || 'Medicamento'
  }

  function handleMedicamentoGuardado(guardado) {
    setMedicamentos((prev) =>
      prev
        .map((m) => (m.id === guardado.id ? guardado : m))
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
    )
    setShowMedicamentoModal(false)
    setEditingMedicamento(null)
  }

  // "Desactivar medicamento" (antes "Dar de baja"): ya no está en la fila, se llega desde
  // Editar, que confirma y avisa si quedan stock o lotes vencidos. Devuelve un mensaje de error
  // para mostrarlo en el modal, o nada si salió bien.
  async function handleDesactivar(medicamento) {
    const { data, error } = await supabase
      .from('medicamentos')
      .update({ activo: false })
      .eq('id', medicamento.id)
      .select('id, nombre, droga, concentracion, presentacion, presentacion_detalle, activo')
      .single()

    if (error) return error.message

    setMedicamentos((prev) => prev.map((m) => (m.id === data.id ? data : m)))
    setShowMedicamentoModal(false)
    setEditingMedicamento(null)
  }

  function abrirLotesDesdeEdicion(medicamento) {
    setShowMedicamentoModal(false)
    setEditingMedicamento(null)
    setMedicamentoParaLotes(medicamento)
  }

  function handleMovimientoRegistrado(cerrarModal) {
    cerrarModal(false)
    fetchTodo()
  }

  return (
    <div className="min-h-screen bg-background">
      <Header
        title="Medicamentos"
        navLink={{
          label: 'Historial de movimientos',
          to: '/medicamentos/historial',
          variant: 'accent',
        }}
        actions={[
          { label: 'Medicamentos desactivados', to: '/medicamentos/inactivos', variant: 'secondary' },
          { label: '← Volver a pacientes', to: '/', variant: 'secondary' },
        ]}
      />

      <main className="p-4 sm:p-6 max-w-7xl mx-auto">
        <div
          className={
            'lg:grid lg:gap-6 lg:items-start ' + (hayAlertas ? 'lg:grid-cols-[280px_1fr]' : '')
          }
        >
          {/* Columna izquierda, sticky — pedido explícito del cliente ("las alertas de
              medicamentos del lado izquierdo, que sigan el scroll, como en el detalle de
              pacientes"), mismo criterio que el cartel de alergias + datos del paciente en
              HistoriaClinica.jsx. Se reserva la columna solo si hay algo que mostrar — sin
              alertas, la tabla ocupa el ancho completo en vez de dejar un hueco vacío a la
              izquierda (mismo criterio que `mostrarResumen` en HistoriaClinica.jsx). La
              columna derecha queda pendiente para otro panel a definir — se dejó `max-w-7xl`
              (en vez del `max-w-4xl` que tenía antes) pensando en agregarla después sin tener
              que volver a ensanchar el contenedor. */}
          {hayAlertas && (
            <aside className="lg:sticky lg:top-4 bg-alert/10 border border-alert rounded-lg p-4 space-y-3">
              {lotesVencidos.length > 0 && (
                <div>
                  <p className="font-semibold text-text-primary">Lotes vencidos — descartar del stock</p>
                  {/* Cada lote tiene su propio botón: antes el aviso no llevaba a ningún lado y
                      los profesionales terminaban usando "Dar de baja" del catálogo. */}
                  <ul className="text-text-primary text-base space-y-3 mt-2">
                    {lotesVencidos.map((l) => (
                      <li key={l.lote_id} className="space-y-1">
                        <p>
                          {nombreMedicamento(l.medicamento_id)}
                          {l.numero_lote ? ` — Lote ${l.numero_lote}` : ' — sin número de lote'} — venció{' '}
                          {formatFecha(l.fecha_vencimiento)} — {l.stock_actual} unidades
                        </p>
                        <button
                          type="button"
                          onClick={() => setLoteParaDescartar(l)}
                          className="btn-secondary w-full"
                        >
                          Descartar vencido
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {lotesProximosAVencer.length > 0 && (
                <div>
                  <p className="font-semibold text-text-primary">Lotes a 30 días o menos de vencer</p>
                  <ul className="text-text-primary text-base list-disc list-inside">
                    {lotesProximosAVencer.map((l) => (
                      <li key={l.lote_id}>
                        {nombreMedicamento(l.medicamento_id)}
                        {l.numero_lote ? ` — Lote ${l.numero_lote}` : ' — sin número de lote'} — vence{' '}
                        {formatFecha(l.fecha_vencimiento)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          )}

          <div className={'space-y-6 ' + (hayAlertas ? 'mt-6 lg:mt-0' : '')}>
            {error && <p className="text-base text-text-primary">{error}</p>}

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <input
                type="text"
                placeholder="Buscar por marca comercial o droga..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="input sm:max-w-xs"
              />
              <div className="flex flex-wrap gap-3">
                <button onClick={() => setShowEntradaModal(true)} className="btn-primary">
                  + Nuevo medicamento
                </button>
                <button onClick={() => setShowSalidaModal(true)} className="btn-secondary">
                  + Registrar salida
                </button>
              </div>
            </div>

            <div className="bg-surface border border-border rounded-lg overflow-hidden">
              {loading ? (
                <p className="p-10 text-center text-text-secondary text-base">Cargando...</p>
              ) : medicamentosFiltrados.length === 0 ? (
                <p className="p-10 text-center text-text-secondary text-base">
                  {medicamentosActivos.length === 0
                    ? 'Todavía no hay medicamentos cargados.'
                    : 'No se encontraron medicamentos con esa búsqueda.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-base">
                    <thead>
                      <tr className="border-b border-border text-left text-text-secondary">
                        <th className="px-4 py-3 font-medium">Marca Comercial</th>
                        <th className="px-4 py-3 font-medium">Concentración</th>
                        <th className="px-4 py-3 font-medium">Droga</th>
                        <th className="px-4 py-3 font-medium">Presentación</th>
                        <th className="px-4 py-3 font-medium">Stock total</th>
                        <th className="px-4 py-3 font-medium">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {medicamentosFiltrados.map((m) => {
                        const stock = stockPorMedicamento[m.id] || 0

                        return (
                          <tr key={m.id} className="border-b border-border last:border-0">
                            <td className="px-4 py-3 text-text-primary">
                              {m.nombre}
                              {vencidosPorMedicamento[m.id] > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setMedicamentoParaLotes(m)}
                                  className="ml-2 inline-block text-sm font-semibold bg-alert/10 border border-alert rounded px-2 py-0.5 whitespace-nowrap"
                                >
                                  Lote vencido
                                </button>
                              )}
                            </td>
                            <td className="px-4 py-3 text-text-primary">{m.concentracion || '—'}</td>
                            <td className="px-4 py-3 text-text-primary">{m.droga || '—'}</td>
                            <td className="px-4 py-3 text-text-primary">{formatearPresentacion(m) || '—'}</td>
                            <td className="px-4 py-3">
                              <span className="text-text-primary">{stock}</span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-3">
                                <button
                                  onClick={() => setMedicamentoParaLotes(m)}
                                  className="text-sm text-text-primary underline whitespace-nowrap"
                                >
                                  Lotes y vencimientos
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingMedicamento(m)
                                    setShowMedicamentoModal(true)
                                  }}
                                  className="text-sm text-text-secondary hover:text-text-primary underline"
                                >
                                  Editar
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {showMedicamentoModal && (
        <MedicamentoFormModal
          medicamento={editingMedicamento}
          onClose={() => {
            setShowMedicamentoModal(false)
            setEditingMedicamento(null)
          }}
          onSaved={handleMedicamentoGuardado}
          onDesactivar={handleDesactivar}
          onVerLotes={abrirLotesDesdeEdicion}
          stockTotal={editingMedicamento ? stockPorMedicamento[editingMedicamento.id] || 0 : 0}
          lotesVencidos={editingMedicamento ? vencidosPorMedicamento[editingMedicamento.id] || 0 : 0}
        />
      )}

      {loteParaDescartar && (
        <DarDeBajaLoteModal
          lote={loteParaDescartar}
          medicamentoNombre={nombreMedicamento(loteParaDescartar.medicamento_id)}
          onClose={() => setLoteParaDescartar(null)}
          onRegistrado={() => {
            setLoteParaDescartar(null)
            fetchTodo()
          }}
        />
      )}

      {medicamentoParaLotes && (
        <LotesMedicamentoModal
          medicamentoId={medicamentoParaLotes.id}
          medicamentoNombre={identificarMedicamento(medicamentoParaLotes)}
          onClose={() => setMedicamentoParaLotes(null)}
          onCambio={fetchTodo}
        />
      )}

      {showEntradaModal && (
        <EntradaStockModal
          medicamentos={medicamentosActivos}
          onClose={() => setShowEntradaModal(false)}
          onRegistrado={() => handleMovimientoRegistrado(setShowEntradaModal)}
        />
      )}

      {showSalidaModal && (
        <SalidaStockModal
          medicamentos={medicamentos}
          onClose={() => setShowSalidaModal(false)}
          onRegistrado={() => handleMovimientoRegistrado(setShowSalidaModal)}
        />
      )}
    </div>
  )
}
