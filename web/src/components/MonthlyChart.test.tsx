import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MonthlyChart } from './MonthlyChart'

const data = [
  { month: '2026-10', moneyIn: 2450, moneyOut: 1830.5 },
  { month: '2026-11', moneyIn: 2450, moneyOut: 2610 },
  { month: '2026-12', moneyIn: 0, moneyOut: 140.2 },
]

describe('MonthlyChart', () => {
  it('desenha uma barra por valor positivo, com legenda e meses', () => {
    const { container } = render(<MonthlyChart data={data} />)
    expect(container.querySelectorAll('path')).toHaveLength(5)
    expect(screen.getByText('Entradas')).toBeInTheDocument()
    expect(screen.getByText('Saídas')).toBeInTheDocument()
    expect(screen.getByText('out')).toBeInTheDocument()
  })

  it('mostra os valores do mês ao passar o rato', () => {
    const { container } = render(<MonthlyChart data={data} />)
    fireEvent.mouseEnter(container.querySelectorAll('rect')[1]!)
    const tooltip = container.querySelector('.chart-tooltip')!
    expect(tooltip).toHaveTextContent(/novembro de 2026/)
    expect(tooltip).toHaveTextContent(/€\s2\.610,00/)
    expect(tooltip).toHaveTextContent(/-€\s160,00/)
  })
})
