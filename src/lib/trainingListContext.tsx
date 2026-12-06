import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import exercises from '../data/exercises.json'
import { readTrainingIds, toggleTrainingId, TRAINING_LIST_KEY } from './trainingList'
import type { Exercise } from './types'
import {
  computeSessionStats,
  createDefaultSets,
  emptyWorkoutState,
  readWorkoutState,
  writeWorkoutState,
  type WorkoutSession,
  type WorkoutSet,
  type WorkoutStateSnapshot,
  type WorkoutTemplate,
} from './workoutStore'

export type DrawerTab = 'workout' | 'stats' | 'tools'

interface TrainingListContextValue {
  ids: string[]
  count: number
  has: (id: string) => boolean
  toggle: (id: string) => void
  addMany: (newIds: string[], replace?: boolean) => void
  clear: () => void
  // 随身训练舱扩展能力
  drawerOpen: boolean
  setDrawerOpen: (open: boolean) => void
  activeTab: DrawerTab
  setActiveTab: (tab: DrawerTab) => void
  openDrawer: (tab?: DrawerTab) => void
  workoutState: WorkoutStateSnapshot
  getSets: (exerciseId: string) => WorkoutSet[]
  updateSet: (exerciseId: string, index: number, patch: Partial<WorkoutSet>) => void
  addSet: (exerciseId: string) => void
  removeSet: (exerciseId: string, index: number) => void
  setDefaultRestSec: (sec: number) => void
  saveTemplate: (name: string, exerciseIds?: string[]) => void
  deleteTemplate: (templateId: string) => void
  finishWorkout: (title: string, durationSec: number) => WorkoutSession | null
  importBackup: (trainingIds: string[], state: WorkoutStateSnapshot) => void
  // 组间休息倒计时
  restRemaining: number
  restTotal: number
  startRest: (sec?: number) => void
  stopRest: () => void
  adjustRest: (deltaSec: number) => void
}

const TrainingListContext = createContext<TrainingListContextValue | null>(null)
const DATA = exercises as Exercise[]
const VALID_ID_SET = new Set(DATA.map((e) => e.id))

function playRestDoneTone() {
  try {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    ;[0, 0.18].forEach((offset) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(880, now + offset)
      gain.gain.setValueAtTime(0.12, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.15)
    })
    if (navigator.vibrate) navigator.vibrate([120, 80, 120])
  } catch {
    // Ignore audio restrictions
  }
}

export function TrainingListProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : readTrainingIds(window.localStorage).filter((id) => VALID_ID_SET.has(id)),
  )
  const [workoutState, setWorkoutState] = useState<WorkoutStateSnapshot>(() =>
    typeof window === 'undefined' ? emptyWorkoutState() : readWorkoutState(window.localStorage),
  )
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<DrawerTab>('workout')
  const [restRemaining, setRestRemaining] = useState(0)
  const [restTotal, setRestTotal] = useState(0)

  useEffect(() => {
    try {
      const validIds = ids.filter((id) => VALID_ID_SET.has(id))
      window.localStorage.setItem(TRAINING_LIST_KEY, JSON.stringify(validIds))
    } catch {
      // Storage may be unavailable
    }
  }, [ids])

  useEffect(() => {
    if (typeof window === 'undefined') return
    writeWorkoutState(window.localStorage, workoutState)
  }, [workoutState])

  useEffect(() => {
    if (restRemaining <= 0) return
    const timer = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 1) {
          playRestDoneTone()
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [restRemaining > 0])

  const getSets = (exerciseId: string): WorkoutSet[] =>
    workoutState.setsByExercise[exerciseId] ?? createDefaultSets(3, 0, 10)

  const updateSet = (exerciseId: string, index: number, patch: Partial<WorkoutSet>) => {
    setWorkoutState((prev) => {
      const current = prev.setsByExercise[exerciseId] ?? createDefaultSets(3, 0, 10)
      const next = current.map((s, i) => (i === index ? { ...s, ...patch } : s))
      return {
        ...prev,
        setsByExercise: { ...prev.setsByExercise, [exerciseId]: next },
      }
    })
  }

  const addSet = (exerciseId: string) => {
    setWorkoutState((prev) => {
      const current = prev.setsByExercise[exerciseId] ?? createDefaultSets(3, 0, 10)
      const last = current[current.length - 1] ?? { weight: 0, reps: 10, done: false }
      return {
        ...prev,
        setsByExercise: {
          ...prev.setsByExercise,
          [exerciseId]: [...current, { weight: last.weight, reps: last.reps, done: false }],
        },
      }
    })
  }

  const removeSet = (exerciseId: string, index: number) => {
    setWorkoutState((prev) => {
      const current = prev.setsByExercise[exerciseId] ?? createDefaultSets(3, 0, 10)
      if (current.length <= 1) return prev
      return {
        ...prev,
        setsByExercise: {
          ...prev.setsByExercise,
          [exerciseId]: current.filter((_, i) => i !== index),
        },
      }
    })
  }

  const addMany = (newIds: string[], replace = false) => {
    const valid = newIds.filter((id) => VALID_ID_SET.has(id))
    if (valid.length === 0) return
    setIds((current) => {
      if (replace) return [...new Set(valid)]
      return [...new Set([...current, ...valid])]
    })
  }

  const startRest = (sec?: number) => {
    const target = Math.max(5, sec ?? workoutState.defaultRestSec)
    setRestTotal(target)
    setRestRemaining(target)
  }

  const stopRest = () => {
    setRestRemaining(0)
    setRestTotal(0)
  }

  const adjustRest = (deltaSec: number) => {
    setRestRemaining((prev) => Math.max(0, prev + deltaSec))
  }

  const saveTemplate = (name: string, exerciseIds = ids) => {
    const cleanName = name.trim()
    if (!cleanName || exerciseIds.length === 0) return
    const tpl: WorkoutTemplate = {
      id: `tpl-${Date.now()}`,
      name: cleanName.slice(0, 40),
      exerciseIds: [...exerciseIds],
      createdAt: new Date().toISOString(),
    }
    setWorkoutState((prev) => ({
      ...prev,
      templates: [tpl, ...prev.templates],
    }))
  }

  const deleteTemplate = (templateId: string) => {
    setWorkoutState((prev) => ({
      ...prev,
      templates: prev.templates.filter((t) => t.id !== templateId),
    }))
  }

  const finishWorkout = (title: string, durationSec: number): WorkoutSession | null => {
    if (ids.length === 0) return null
    const stats = computeSessionStats(ids, workoutState.setsByExercise)
    if (stats.exercises.length === 0) return null

    const session: WorkoutSession = {
      id: `session-${Date.now()}`,
      date: new Date().toISOString(),
      title: title.trim() || '自由训练',
      durationSec: Math.max(60, Math.round(durationSec)),
      totalVolume: stats.totalVolume,
      totalSets: stats.totalSets,
      exercises: stats.exercises,
    }

    // Reset `done` flags on current sets while preserving weights/reps for next time
    setWorkoutState((prev) => {
      const resetSets: Record<string, WorkoutSet[]> = { ...prev.setsByExercise }
      for (const id of ids) {
        if (resetSets[id]) {
          resetSets[id] = resetSets[id].map((s) => ({ ...s, done: false }))
        }
      }
      return {
        ...prev,
        setsByExercise: resetSets,
        history: [...prev.history, session],
      }
    })
    stopRest()
    return session
  }

  const value: TrainingListContextValue = {
    ids,
    count: ids.length,
    has: (id) => ids.includes(id),
    toggle: (id) => setIds((current) => toggleTrainingId(current, id)),
    addMany,
    clear: () => setIds([]),
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    openDrawer: (tab = 'workout') => {
      setActiveTab(tab)
      setDrawerOpen(true)
    },
    workoutState,
    getSets,
    updateSet,
    addSet,
    removeSet,
    setDefaultRestSec: (sec) =>
      setWorkoutState((prev) => ({ ...prev, defaultRestSec: Math.max(15, Math.min(600, sec)) })),
    saveTemplate,
    deleteTemplate,
    finishWorkout,
    importBackup: (trainingIds, state) => {
      setIds(trainingIds.filter((id) => VALID_ID_SET.has(id)))
      setWorkoutState(state)
    },
    restRemaining,
    restTotal,
    startRest,
    stopRest,
    adjustRest,
  }

  return <TrainingListContext.Provider value={value}>{children}</TrainingListContext.Provider>
}

export function useTrainingList(): TrainingListContextValue {
  const value = useContext(TrainingListContext)
  if (!value) throw new Error('useTrainingList must be used inside TrainingListProvider')
  return value
}
