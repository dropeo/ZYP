import { useEffect, useState } from 'react'
import { clock } from '../lib/format'
import { currentWeather, describe, type Weather } from '../lib/weather'

const WEATHER_REFRESH_MS = 15 * 60 * 1000

/** Pequeno ecrã retro: luz vermelha a piscar, hora ao segundo e o tempo no local. */
export function LiveClock({ now: initial }: { now?: Date }) {
  const [now, setNow] = useState(() => initial ?? new Date())
  const [weather, setWeather] = useState<Weather | null>(null)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    let active = true
    const load = () =>
      currentWeather()
        .then((w) => active && setWeather(w))
        .catch(() => active && setWeather(null))
    load()
    const id = setInterval(load, WEATHER_REFRESH_MS)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [])

  const condition = weather ? describe(weather.code, weather.isDay) : null

  return (
    <div
      className="live"
      role="status"
      aria-label={
        weather && condition
          ? `${weather.city}, ${clock(now)}, ${weather.temperature} graus, ${condition.label}`
          : `Hora local ${clock(now)}`
      }
    >
      <span className="live-dot" aria-hidden="true" />
      <span className="live-tag" aria-hidden="true">
        LIVE
      </span>
      <time className="live-time" dateTime={now.toISOString()} aria-hidden="true">
        {clock(now)}
      </time>
      {weather && condition && (
        <span className="live-weather" title={`${weather.city} · ${condition.label}`} aria-hidden="true">
          <span className="live-sep">│</span>
          <span className="live-city">{weather.city}</span>
          <span className="live-temp">{weather.temperature}°</span>
          <span className="live-icon">{condition.icon}</span>
        </span>
      )}
    </div>
  )
}
