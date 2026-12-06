import assert from 'node:assert/strict'
import test from 'node:test'
import { calculatePlates, estimateOneRepMax } from '../src/lib/plateMath.ts'
import { buildPlanShareUrl, parsePlanFromSearch } from '../src/lib/planShare.ts'
import {
  computeSessionStats,
  exportWorkoutBackup,
  getLastExercisePerformance,
  parseWorkoutBackup,
  readWorkoutState,
  writeWorkoutState,
  emptyWorkoutState,
} from '../src/lib/workoutStore.ts'

test('calculatePlates computes standard per-side barbell plates', () => {
  const res = calculatePlates(100, 20)
  assert.equal(res.perSideTarget, 40)
  assert.equal(res.actualTotal, 100)
  assert.deepEqual(res.platesPerSide, [
    { weight: 25, count: 1 },
    { weight: 15, count: 1 },
  ])
})

test('estimateOneRepMax uses Epley formula', () => {
  assert.equal(estimateOneRepMax(100, 1), 100)
  assert.equal(estimateOneRepMax(60, 10), 80)
})

test('planShare round-trips ids and planName', () => {
  const url = buildPlanShareUrl(['0025', '0032', '0025'], '推力日', 'https://fitness.xingshuwen.com')
  const search = new URL(url).search
  const parsed = parsePlanFromSearch(search, new Set(['0025', '0032']))
  assert.deepEqual(parsed, { ids: ['0025', '0032'], name: '推力日' })
})

test('workoutStore computes session stats, last performance and backup roundtrip', () => {
  const stats = computeSessionStats(['0025'], {
    '0025': [
      { weight: 60, reps: 10, done: true },
      { weight: 65, reps: 8, done: true },
    ],
  })
  assert.equal(stats.totalSets, 2)
  assert.equal(stats.totalVolume, 1120)

  const perf = getLastExercisePerformance(
    [
      {
        id: 's1',
        date: '2026-12-01T10:00:00Z',
        title: '练胸',
        durationSec: 1800,
        totalVolume: 1120,
        totalSets: 2,
        exercises: stats.exercises,
      },
    ],
    '0025',
  )
  assert.equal(perf?.bestWeight, 65)
  assert.equal(perf?.bestReps, 8)

  const mem = new Map<string, string>()
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }
  const state = emptyWorkoutState()
  state.defaultRestSec = 120
  writeWorkoutState(storage, state)
  assert.equal(readWorkoutState(storage).defaultRestSec, 120)

  const json = exportWorkoutBackup(['0025'], state)
  const restored = parseWorkoutBackup(json, new Set(['0025']))
  assert.deepEqual(restored?.trainingIds, ['0025'])
  assert.equal(restored?.state.defaultRestSec, 120)
})
