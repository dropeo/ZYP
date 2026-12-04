import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveClock } from './LiveClock'

vi.mock('../lib/weather', async (original) => ({
  ...(await original<typeof import('../lib/weather')>()),
  currentWeather: vi.fn().mockResolvedValue({ city: 'Porto', temperature: 14, code: 3, isDay: true }),
}))

describe('LiveClock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 4, 9, 41, 7))
  })
  afterEach(() => vi.useRealTimers())

  it('mostra a hora ao segundo, a luz e o tempo no local', async () => {
    const { container } = render(<LiveClock />)
    expect(container.querySelector('.live-dot')).toBeInTheDocument()
    expect(screen.getByText('09:41:07')).toBeInTheDocument()

    expect(await screen.findByText('Porto')).toBeInTheDocument()
    expect(screen.getByText('14°')).toBeInTheDocument()
    expect(screen.getByText('☁')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAccessibleName('Porto, 09:41:07, 14 graus, Nublado')
  })

  it('avança todos os segundos', async () => {
    render(<LiveClock />)
    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByText('09:41:10')).toBeInTheDocument()
  })
})
