import { nearestCity } from './cities'
import { t } from './i18n'

// Tempo atual via Open-Meteo (sem chave de API). Se o browser não partilhar a localização,
// mostra o Porto. Nenhum dado é enviado para os servidores do Atlas.

export const PORTO = { latitude: 41.1496, longitude: -8.611, city: 'Porto' }

export interface Weather {
  city: string
  temperature: number
  code: number
  isDay: boolean
}

interface Condition {
  label: string
  icon: string
}

/** Códigos WMO usados pelo Open-Meteo. */
export function describe(code: number, isDay = true): Condition {
  if (code === 0) return { label: t('Céu limpo', 'Clear sky'), icon: isDay ? '☀' : '☾' }
  if (code <= 2) return { label: t('Pouco nublado', 'Partly cloudy'), icon: isDay ? '⛅' : '☾' }
  if (code === 3) return { label: t('Nublado', 'Cloudy'), icon: '☁' }
  if (code === 45 || code === 48) return { label: t('Nevoeiro', 'Fog'), icon: '≋' }
  if (code >= 51 && code <= 57) return { label: t('Chuvisco', 'Drizzle'), icon: '☂' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: t('Chuva', 'Rain'), icon: '☂' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: t('Neve', 'Snow'), icon: '❄' }
  if (code >= 95) return { label: t('Trovoada', 'Thunderstorm'), icon: 'ϟ' }
  return { label: t('Sem dados', 'No data'), icon: '·' }
}

type Coords = { latitude: number; longitude: number }

function locate(timeoutMs = 6000): Promise<Coords | null> {
  if (!('geolocation' in navigator)) return Promise.resolve(null)
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude })
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
      { maximumAge: 30 * 60 * 1000, timeout: timeoutMs },
    )
  })
}

export async function currentWeather(): Promise<Weather> {
  const coords = await locate()
  const where = coords ?? PORTO
  const city = coords ? nearestCity(coords.latitude, coords.longitude) : PORTO.city
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${where.latitude.toFixed(3)}` +
    `&longitude=${where.longitude.toFixed(3)}&current=temperature_2m,weather_code,is_day&timezone=auto`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`open-meteo ${res.status}`)
  const data = (await res.json()) as { current: { temperature_2m: number; weather_code: number; is_day: number } }
  return {
    city,
    temperature: Math.round(data.current.temperature_2m),
    code: data.current.weather_code,
    isDay: data.current.is_day === 1,
  }
}
