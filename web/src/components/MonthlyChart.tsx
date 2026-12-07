import { useState } from 'react'
import type { MonthTotals } from '../lib/api'
import { eur, eurRound, monthLong, monthShort } from '../lib/format'
import { t } from '../lib/i18n'

const W = 640
const H = 220
const PAD = { top: 12, right: 8, bottom: 26, left: 56 }
const IN = '#14284b'
const OUT = '#a8844b'

function niceMax(value: number) {
  if (value <= 0) return 100
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude >= value / 4)! * magnitude
  return Math.ceil(value / step) * step
}

/** Barra com os cantos de cima arredondados (4 px), assente na linha de base. */
function bar(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

export function MonthlyChart({ data }: { data: MonthTotals[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = niceMax(Math.max(...data.flatMap((d) => [d.moneyIn, d.moneyOut]), 0))
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const slot = plotW / Math.max(data.length, 1)
  const barW = Math.min(22, slot * 0.28)
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max)
  const active = hover === null ? null : data[hover]

  return (
    <figure className="chart">
      <div className="chart-legend" aria-hidden="true">
        <span><i style={{ background: IN }} />{t('Entradas', 'Money in')}</span>
        <span><i style={{ background: OUT }} />{t('Saídas', 'Money out')}</span>
      </div>
      <div className="chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Entradas e saídas por mês', 'Money in and out by month')}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={PAD.left - 8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
                {eurRound(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = PAD.left + slot * i + slot / 2
            return (
              <g key={d.month} className={hover !== null && hover !== i ? 'dim' : undefined}>
                {d.moneyIn > 0 && <path d={bar(cx - barW - 1, y(d.moneyIn), barW, y(0) - y(d.moneyIn))} fill={IN} />}
                {d.moneyOut > 0 && <path d={bar(cx + 1, y(d.moneyOut), barW, y(0) - y(d.moneyOut))} fill={OUT} />}
                <text x={cx} y={H - 8} className="axis" textAnchor="middle">
                  {monthShort(d.month)}
                </text>
                <rect
                  x={cx - slot / 2}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${monthLong(d.month)}: ${t('entradas', 'in')} ${eur(d.moneyIn)}, ${t('saídas', 'out')} ${eur(d.moneyOut)}`}</title>
                </rect>
              </g>
            )
          })}
          <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="baseline" />
        </svg>
        {active && hover !== null && (
          <div
            className="chart-tooltip"
            style={{ left: `${((PAD.left + slot * hover + slot / 2) / W) * 100}%` }}
            role="presentation"
          >
            <strong>{monthLong(active.month)}</strong>
            <span><i style={{ background: IN }} />{t('Entradas', 'Money in')} <b>{eur(active.moneyIn)}</b></span>
            <span><i style={{ background: OUT }} />{t('Saídas', 'Money out')} <b>{eur(active.moneyOut)}</b></span>
            <span className="net">{t('Saldo do mês', 'Net for the month')} <b>{eur(active.moneyIn - active.moneyOut)}</b></span>
          </div>
        )}
      </div>
    </figure>
  )
}
