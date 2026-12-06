import { useMemo, useState } from 'react'
import { calculatePlates, estimateOneRepMax, getPercentageTable } from '../lib/plateMath'

const PLATE_COLORS: Record<number, string> = {
  25: 'plate-chip--red',
  20: 'plate-chip--blue',
  15: 'plate-chip--yellow',
  10: 'plate-chip--green',
  5: 'plate-chip--dark',
  2.5: 'plate-chip--light',
  1.25: 'plate-chip--light',
}

export default function PlateMathTool() {
  const [targetWeight, setTargetWeight] = useState(60)
  const [barWeight, setBarWeight] = useState(20)

  const [rmWeight, setRmWeight] = useState(60)
  const [rmReps, setRmReps] = useState(8)

  const plateResult = useMemo(
    () => calculatePlates(targetWeight, barWeight),
    [targetWeight, barWeight],
  )

  const oneRepMax = useMemo(
    () => estimateOneRepMax(rmWeight, rmReps),
    [rmWeight, rmReps],
  )
  const pctTable = useMemo(() => getPercentageTable(oneRepMax), [oneRepMax])

  return (
    <div className="tools-stack">
      <section className="tool-card">
        <div className="tool-card__head">
          <p className="mono-label">PLATE MATH</p>
          <h3>杠铃配重计算器</h3>
        </div>
        <div className="tool-form-row">
          <label className="tool-field">
            <span>目标总重 (kg)</span>
            <input
              type="number"
              min={0}
              max={500}
              step={2.5}
              value={targetWeight}
              onChange={(e) => setTargetWeight(Number(e.target.value) || 0)}
            />
          </label>
          <label className="tool-field">
            <span>杠铃杆重</span>
            <select value={barWeight} onChange={(e) => setBarWeight(Number(e.target.value))}>
              <option value={20}>20 kg (标准男杆)</option>
              <option value={15}>15 kg (标准女杆)</option>
              <option value={10}>10 kg (轻型/曲杆)</option>
              <option value={0}>0 kg (仅算片)</option>
            </select>
          </label>
        </div>

        <div className="plate-visual">
          {plateResult.platesPerSide.length === 0 ? (
            <p className="tool-muted">
              {targetWeight <= barWeight ? '空杆即可，无需额外加片' : '暂无匹配杠铃片'}
            </p>
          ) : (
            <>
              <p className="plate-visual__summary">
                每侧挂片（共 {plateResult.perSideTarget} kg / 侧，实际总重 <strong>{plateResult.actualTotal} kg</strong>）：
              </p>
              <div className="plate-visual__chips">
                {plateResult.platesPerSide.map((p) => (
                  <span key={p.weight} className={`plate-chip ${PLATE_COLORS[p.weight] ?? 'plate-chip--dark'}`}>
                    {p.weight}kg × {p.count}
                  </span>
                ))}
              </div>
              {plateResult.remainder > 0 && (
                <p className="tool-muted">与目标相差 {plateResult.remainder} kg（最小片 1.25kg）</p>
              )}
            </>
          )}
        </div>
      </section>

      <section className="tool-card">
        <div className="tool-card__head">
          <p className="mono-label">1RM ESTIMATOR</p>
          <h3>1RM 最大重量估算</h3>
        </div>
        <div className="tool-form-row">
          <label className="tool-field">
            <span>训练重量 (kg)</span>
            <input
              type="number"
              min={1}
              max={500}
              step={2.5}
              value={rmWeight}
              onChange={(e) => setRmWeight(Number(e.target.value) || 0)}
            />
          </label>
          <label className="tool-field">
            <span>完成次数 (reps)</span>
            <input
              type="number"
              min={1}
              max={30}
              step={1}
              value={rmReps}
              onChange={(e) => setRmReps(Number(e.target.value) || 1)}
            />
          </label>
        </div>
        <p className="orm-highlight">
          估算 1RM：<strong>{oneRepMax} kg</strong>
        </p>
        <div className="orm-grid">
          {pctTable.map((row) => (
            <div key={row.percent} className="orm-cell">
              <span className="mono-label">{row.percent}%</span>
              <strong>{row.weight}kg</strong>
              <small>{row.repsHint}</small>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
