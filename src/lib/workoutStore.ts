export interface WorkoutSet {
  weight: number
  reps: number
  done: boolean
}

export interface WorkoutTemplate {
  id: string
  name: string
  exerciseIds: string[]
  createdAt: string
}

export interface SessionExerciseLog {
  exerciseId: string
  sets: Array<{ weight: number; reps: number }>
}

export interface WorkoutSession {
  id: string
  date: string // ISO string
  title: string
  durationSec: number
  totalVolume: number
  totalSets: number
  exercises: SessionExerciseLog[]
}

export interface WorkoutStateSnapshot {
  version: 1
  setsByExercise: Record<string, WorkoutSet[]>
  templates: WorkoutTemplate[]
  history: WorkoutSession[]
  defaultRestSec: number
}

export const WORKOUT_STATE_KEY = 'exercise-wiki-workout-state-v1'

export const STARTER_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'starter-chest-triceps',
    name: '经典推力日 · 胸肩三头',
    exerciseIds: ['0025', '0314', '0290', '0334', '0200'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'starter-back-biceps',
    name: '经典拉力日 · 背部二头',
    exerciseIds: ['0651', '0027', '0160', '0294', '0090'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'starter-legs-core',
    name: '下肢与核心强化',
    exerciseIds: ['0032', '0039', '0414', '0507', '0003'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
]

export function createDefaultSets(count = 3, weight = 0, reps = 10): WorkoutSet[] {
  return Array.from({ length: count }, () => ({ weight, reps, done: false }))
}

export function emptyWorkoutState(): WorkoutStateSnapshot {
  return {
    version: 1,
    setsByExercise: {},
    templates: [],
    history: [],
    defaultRestSec: 90,
  }
}

export function readWorkoutState(storage: Pick<Storage, 'getItem'>): WorkoutStateSnapshot {
  try {
    const raw = storage.getItem(WORKOUT_STATE_KEY)
    if (!raw) return emptyWorkoutState()
    const parsed = JSON.parse(raw) as Partial<WorkoutStateSnapshot>
    return {
      version: 1,
      setsByExercise: parsed.setsByExercise && typeof parsed.setsByExercise === 'object' ? parsed.setsByExercise : {},
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      defaultRestSec: typeof parsed.defaultRestSec === 'number' && parsed.defaultRestSec >= 15 ? parsed.defaultRestSec : 90,
    }
  } catch {
    return emptyWorkoutState()
  }
}

export function writeWorkoutState(storage: Pick<Storage, 'setItem'>, state: WorkoutStateSnapshot): void {
  try {
    storage.setItem(WORKOUT_STATE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function computeSessionStats(
  exerciseIds: string[],
  setsByExercise: Record<string, WorkoutSet[]>,
): { totalSets: number; totalVolume: number; exercises: SessionExerciseLog[] } {
  let totalSets = 0
  let totalVolume = 0
  const exercises: SessionExerciseLog[] = []

  for (const exerciseId of exerciseIds) {
    const rawSets = setsByExercise[exerciseId] ?? []
    const completed = rawSets.filter((s) => s.done && s.reps > 0)
    const effective = completed.length > 0 ? completed : rawSets.filter((s) => s.reps > 0)
    if (effective.length === 0) continue

    const cleanSets = effective.map((s) => ({
      weight: Math.max(0, Number(s.weight) || 0),
      reps: Math.max(1, Math.round(Number(s.reps) || 0)),
    }))
    totalSets += cleanSets.length
    for (const s of cleanSets) {
      totalVolume += s.weight * s.reps
    }
    exercises.push({ exerciseId, sets: cleanSets })
  }

  return {
    totalSets,
    totalVolume: Number(totalVolume.toFixed(1)),
    exercises,
  }
}

export interface LastExercisePerformance {
  date: string
  bestWeight: number
  bestReps: number
  setsCount: number
  suggestion: string
}

export function getLastExercisePerformance(
  history: WorkoutSession[],
  exerciseId: string,
): LastExercisePerformance | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const session = history[i]
    const found = session.exercises.find((e) => e.exerciseId === exerciseId)
    if (!found || found.sets.length === 0) continue

    let bestWeight = 0
    let bestReps = 0
    for (const set of found.sets) {
      if (set.weight > bestWeight || (set.weight === bestWeight && set.reps > bestReps)) {
        bestWeight = set.weight
        bestReps = set.reps
      }
    }

    const suggestion =
      bestWeight > 0
        ? `下次可尝试 ${bestWeight + 2.5}kg × ${bestReps} 次，或保持 ${bestWeight}kg 冲 ${bestReps + 1} 次`
        : `下次可尝试每组多做 1~2 次（当前 ${bestReps} 次）`

    return {
      date: session.date,
      bestWeight,
      bestReps,
      setsCount: found.sets.length,
      suggestion,
    }
  }
  return null
}

export function exportWorkoutBackup(trainingIds: string[], state: WorkoutStateSnapshot): string {
  return JSON.stringify(
    {
      app: 'fitness.xingshuwen.com',
      exportedAt: new Date().toISOString(),
      trainingIds,
      state,
    },
    null,
    2,
  )
}

export function parseWorkoutBackup(
  raw: string,
  validExerciseIds?: Set<string>,
): { trainingIds: string[]; state: WorkoutStateSnapshot } | null {
  try {
    const parsed = JSON.parse(raw) as {
      trainingIds?: unknown
      state?: Partial<WorkoutStateSnapshot>
    }
    if (!parsed || typeof parsed !== 'object') return null

    const rawIds = Array.isArray(parsed.trainingIds) ? parsed.trainingIds.filter((id): id is string => typeof id === 'string') : []
    const trainingIds = validExerciseIds ? rawIds.filter((id) => validExerciseIds.has(id)) : rawIds

    const s = parsed.state ?? {}
    const state: WorkoutStateSnapshot = {
      version: 1,
      setsByExercise: s.setsByExercise && typeof s.setsByExercise === 'object' ? s.setsByExercise : {},
      templates: Array.isArray(s.templates) ? s.templates : [],
      history: Array.isArray(s.history) ? s.history : [],
      defaultRestSec: typeof s.defaultRestSec === 'number' ? s.defaultRestSec : 90,
    }
    return { trainingIds: [...new Set(trainingIds)], state }
  } catch {
    return null
  }
}
