// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

vi.mock('@/lib/supabaseClient', () => ({ supabase: {} }))

import MedicamentoFormModal from './MedicamentoFormModal'

const medicamento = { id: 'm1', nombre: 'Ixacor', droga: '', presentacion: '', presentacion_detalle: '', concentracion: '10 mg' }

afterEach(cleanup)

describe('Desactivar medicamento', () => {
  it('con lotes vencidos ofrece descartarlos en vez de desactivar', () => {
    const onVerLotes = vi.fn()
    const onDesactivar = vi.fn()
    render(
      <MedicamentoFormModal
        medicamento={medicamento}
        onClose={() => {}}
        onSaved={() => {}}
        onDesactivar={onDesactivar}
        onVerLotes={onVerLotes}
        stockTotal={27}
        lotesVencidos={1}
      />
    )
    fireEvent.click(screen.getByText('Desactivar medicamento'))
    expect(screen.getByText('Este medicamento tiene un lote vencido con stock.')).toBeTruthy()
    fireEvent.click(screen.getByText('Descartar lote vencido'))
    expect(onVerLotes).toHaveBeenCalledWith(medicamento)
    expect(onDesactivar).not.toHaveBeenCalled()
  })

  it('sin onDesactivar no muestra la opción (pantalla de desactivados)', () => {
    render(<MedicamentoFormModal medicamento={medicamento} onClose={() => {}} onSaved={() => {}} />)
    expect(screen.queryByText('Desactivar medicamento')).toBeNull()
  })

  it('"Desactivar igual" llama a onDesactivar', async () => {
    const onDesactivar = vi.fn().mockResolvedValue(undefined)
    render(
      <MedicamentoFormModal medicamento={medicamento} onClose={() => {}} onSaved={() => {}} onDesactivar={onDesactivar} onVerLotes={() => {}} />
    )
    fireEvent.click(screen.getByText('Desactivar medicamento'))
    fireEvent.click(screen.getByText('Desactivar igual'))
    expect(onDesactivar).toHaveBeenCalledWith(medicamento)
  })
})
