import { useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { PRESENTACIONES, mensajeErrorMedicamento } from '@/lib/medicamentos'

const initialForm = {
  nombre: '',
  droga: '',
  presentacion: '',
  presentacion_detalle: '',
  concentracion: '',
}

// `onDesactivar` es opcional: solo lo pasa la tabla principal de /medicamentos. "Desactivar
// medicamento" vive acá (y no en cada fila) a propósito: antes era "Dar de baja" a la vista en
// la tabla y los profesionales lo usaban creyendo que descartaban un lote vencido. Antes de
// desactivar se muestra un aviso, y si hay lotes vencidos con stock se ofrece descartarlos.
export default function MedicamentoFormModal({
  medicamento,
  onClose,
  onSaved,
  onDesactivar,
  onVerLotes,
  stockTotal = 0,
  lotesVencidos = 0,
}) {
  const esEdicion = Boolean(medicamento)
  const [confirmandoDesactivar, setConfirmandoDesactivar] = useState(false)
  const [form, setForm] = useState(() =>
    esEdicion
      ? Object.fromEntries(
          Object.keys(initialForm).map((key) => [key, medicamento[key] ?? ''])
        )
      : initialForm
  )
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function handleChange(field) {
    return (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const esOtra = form.presentacion === 'Otra'

    const payload = {
      nombre: form.nombre,
      droga: form.droga || null,
      presentacion: form.presentacion || null,
      presentacion_detalle: esOtra ? form.presentacion_detalle : null,
      concentracion: form.concentracion || null,
    }

    const query = esEdicion
      ? supabase.from('medicamentos').update(payload).eq('id', medicamento.id)
      : supabase.from('medicamentos').insert(payload)

    const { data, error } = await query.select().single()

    setLoading(false)

    if (error) {
      setError(mensajeErrorMedicamento(error))
      return
    }

    onSaved(data)
  }

  async function handleDesactivar() {
    setError('')
    setLoading(true)
    const mensaje = await onDesactivar(medicamento)
    setLoading(false)
    if (mensaje) setError(mensaje)
  }

  if (confirmandoDesactivar) {
    return (
      <div className="fixed inset-0 bg-text-primary/40 flex items-center justify-center p-4 z-50">
        <div className="bg-surface rounded-lg border border-border shadow-sm w-full max-w-md">
          <div className="px-4 sm:px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text-primary">Desactivar medicamento</h2>
            <p className="text-sm text-text-secondary">{medicamento.nombre}</p>
          </div>

          <div className="p-4 sm:p-6 space-y-3 text-base text-text-primary">
            {lotesVencidos > 0 && (
              <div className="bg-alert/10 border border-alert rounded-lg p-3 space-y-2">
                <p className="font-semibold">
                  {lotesVencidos === 1
                    ? 'Este medicamento tiene un lote vencido con stock.'
                    : `Este medicamento tiene ${lotesVencidos} lotes vencidos con stock.`}
                </p>
                <p>
                  Si lo que querés es sacar del stock lo vencido, no desactives el medicamento:
                  descartá el lote vencido.
                </p>
                <button type="button" onClick={() => onVerLotes(medicamento)} className="btn-secondary w-full">
                  Descartar lote vencido
                </button>
              </div>
            )}
            {lotesVencidos === 0 && stockTotal > 0 && (
              <p className="bg-alert/10 border border-alert rounded-lg p-3">
                Todavía quedan {stockTotal} unidades en stock.
              </p>
            )}
            <p>
              Desactivar lo saca del catálogo: no se va a poder elegir para nuevas entradas de stock
              y pasa a "Medicamentos desactivados". No borra su historial y se puede reactivar.
            </p>
          </div>

          {error && <p className="px-4 sm:px-6 text-base text-text-primary -mt-2 pb-2">{error}</p>}

          <div className="px-4 sm:px-6 py-4 border-t border-border flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => setConfirmandoDesactivar(false)} className="btn-secondary">
              Volver
            </button>
            <button
              type="button"
              onClick={handleDesactivar}
              disabled={loading}
              className="btn-secondary border-alert"
            >
              {loading ? 'Desactivando...' : 'Desactivar igual'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 bg-text-primary/40 flex items-center justify-center p-4 z-50">
      <div className="bg-surface rounded-lg border border-border shadow-sm w-full max-w-md">
        <form onSubmit={handleSubmit}>
          <div className="px-4 sm:px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text-primary">
              {esEdicion ? 'Editar medicamento' : 'Nuevo medicamento'}
            </h2>
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            <Field label="Marca Comercial" required>
              <input
                required
                value={form.nombre}
                onChange={handleChange('nombre')}
                className="input"
              />
            </Field>

            <Field label="Droga">
              <textarea
                value={form.droga}
                onChange={handleChange('droga')}
                placeholder="Ej: Ibuprofeno"
                className="input"
                rows={2}
              />
            </Field>

            <Field label="Presentación">
              <select value={form.presentacion} onChange={handleChange('presentacion')} className="input">
                <option value="">Sin especificar</option>
                {PRESENTACIONES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>

            {form.presentacion === 'Otra' && (
              <Field label="Especificar presentación" required>
                <input
                  required
                  value={form.presentacion_detalle}
                  onChange={handleChange('presentacion_detalle')}
                  placeholder="Ej: Óvulos"
                  className="input"
                />
              </Field>
            )}

            <Field label="Concentración">
              <input
                value={form.concentracion}
                onChange={handleChange('concentracion')}
                placeholder="Ej: 500 mg"
                className="input"
              />
            </Field>
          </div>

          {error && <p className="px-4 sm:px-6 text-base text-text-primary -mt-2 pb-2">{error}</p>}

          <div className="px-4 sm:px-6 py-4 border-t border-border flex flex-wrap items-center gap-3">
            {esEdicion && onDesactivar && (
              <button
                type="button"
                onClick={() => setConfirmandoDesactivar(true)}
                className="min-h-11 text-sm text-text-primary underline mr-auto"
              >
                Desactivar medicamento
              </button>
            )}
            <div className="flex gap-3 ml-auto">
              <button type="button" onClick={onClose} className="btn-secondary">
                Cancelar
              </button>
              <button type="submit" disabled={loading} className="btn-primary">
                {loading ? 'Guardando...' : esEdicion ? 'Guardar cambios' : 'Guardar medicamento'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

function Field({ label, required, children }) {
  return (
    <div className="space-y-1">
      <label className="text-sm text-text-secondary">
        {label}
        {required && <span className="text-text-primary"> *</span>}
      </label>
      {children}
    </div>
  )
}
