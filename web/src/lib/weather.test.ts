import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentWeather, describe as describeCode } from './weather'
import { nearestCity } from './cities'

describe('códigos de tempo WMO', () => {
  it.each([
    [0, true, 'Céu limpo', '☀'],
    [0, false, 'Céu limpo', '☾'],
    [3, true, 'Nublado', '☁'],
    [45, true, 'Nevoeiro', '≋'],
    [63, true, 'Chuva', '☂'],
    [81, true, 'Chuva', '☂'],
    [73, true, 'Neve', '❄'],
    [95, true, 'Trovoada', 'ϟ'],
  ])('%i (dia=%s) é %s', (code, isDay, label, icon) => {
    expect(describeCode(code, isDay)).toEqual({ label, icon })
  })
})

describe('currentWeather', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('usa o Porto quando o browser não partilha a localização', async () => {
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: (_ok: unknown, fail: () => void) => fail() },
    })
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ current: { temperature_2m: 14.6, weather_code: 3, is_day: 1 } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const w = await currentWeather()

    expect(w).toEqual({ city: 'Porto', temperature: 15, code: 3, isDay: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toContain('latitude=41.150')
  })

  it("usa a localização e a cidade mais próxima, sem serviços extra", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 38.73, longitude: -9.15 } }),
      },
    })
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ current: { temperature_2m: 18.2, weather_code: 0, is_day: 0 } }),
    })
    vi.stubGlobal("fetch", fetchMock)

    expect(await currentWeather()).toEqual({ city: "Lisboa", temperature: 18, code: 0, isDay: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("nearestCity devolve Local longe de qualquer cidade conhecida", () => {
    expect(nearestCity(41.16, -8.62)).toBe("Porto")
    expect(nearestCity(-22.9, -43.12)).toBe("Niterói")
    expect(nearestCity(0, 0)).toBe("Local")
  })
})
