export interface PlateCount {
  weight: number
  count: number
}

export interface PlateCalculation {
  targetWeight: number
  barWeight: number
  perSideTarget: number
  platesPerSide: PlateCount[]
  actualTotal: number
  remainder: number
}

export const STANDARD_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const

/**
 * 计算杠铃单侧所需配重片（单位：kg）。
 */
export function calculatePlates(
  targetWeight: number,
  barWeight = 20,
  availablePlates: readonly number[] = STANDARD_PLATES_KG,
): PlateCalculation {
  const safeTarget = Number.isFinite(targetWeight) ? Math.max(0, targetWeight) : 0
  const safeBar = Number.isFinite(barWeight) ? Math.max(0, barWeight) : 20

  if (safeTarget <= safeBar) {
    return {
      targetWeight: safeTarget,
      barWeight: safeBar,
      perSideTarget: 0,
      platesPerSide: [],
      actualTotal: safeBar,
      remainder: Math.max(0, safeBar - safeTarget),
    }
  }

  let remainingPerSide = (safeTarget - safeBar) / 2
  const sorted = [...availablePlates].sort((a, b) => b - a)
  const platesPerSide: PlateCount[] = []

  for (const plate of sorted) {
    if (plate <= 0) continue
    // Avoid floating point drift like 2.4999999
    const count = Math.floor((remainingPerSide + 1e-6) / plate)
    if (count > 0) {
      platesPerSide.push({ weight: plate, count })
      remainingPerSide = Math.max(0, Number((remainingPerSide - count * plate).toFixed(4)))
    }
  }

  const loadedPerSide = platesPerSide.reduce((sum, item) => sum + item.weight * item.count, 0)
  const actualTotal = Number((safeBar + loadedPerSide * 2).toFixed(2))
  const remainder = Number(Math.abs(safeTarget - actualTotal).toFixed(2))

  return {
    targetWeight: safeTarget,
    barWeight: safeBar,
    perSideTarget: Number(((safeTarget - safeBar) / 2).toFixed(2)),
    platesPerSide,
    actualTotal,
    remainder,
  }
}

/**
 * Epley 公式估算 1RM（单次最大重量）。
 */
export function estimateOneRepMax(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return 0
  if (reps === 1) return Number(weight.toFixed(1))
  return Number((weight * (1 + reps / 30)).toFixed(1))
}

export function getPercentageTable(oneRepMax: number): Array<{ percent: number; weight: number; repsHint: string }> {
  if (oneRepMax <= 0) return []
  const rows = [
    { percent: 95, repsHint: '1~2 次' },
    { percent: 90, repsHint: '3~4 次' },
    { percent: 85, repsHint: '5~6 次' },
    { percent: 80, repsHint: '7~8 次' },
    { percent: 75, repsHint: '9~10 次' },
    { percent: 70, repsHint: '11~12 次' },
    { percent: 60, repsHint: '15+ 次' },
  ]
  return rows.map((row) => ({
    ...row,
    weight: Number(((oneRepMax * row.percent) / 100).toFixed(1)),
  }))
}
