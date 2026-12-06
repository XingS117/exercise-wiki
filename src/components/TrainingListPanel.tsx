import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import exercises from '../data/exercises.json'
import { publicAsset } from '../lib/assets'
import { buildHighlighterData } from '../lib/muscleMap'
import { buildPlanShareUrl } from '../lib/planShare'
import { useTrainingList } from '../lib/trainingListContext'
import type { Exercise } from '../lib/types'
import {
  exportWorkoutBackup,
  getLastExercisePerformance,
  parseWorkoutBackup,
  STARTER_TEMPLATES,
} from '../lib/workoutStore'
import MuscleMap from './MuscleMap'
import PlateMathTool from './PlateMathTool'

const DATA = exercises as Exercise[]
const BY_ID = new Map(DATA.map((e) => [e.id, e]))
const VALID_IDS = new Set(DATA.map((e) => e.id))

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function TrainingListPanel() {
  const {
    ids,
    count,
    toggle,
    addMany,
    clear,
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    workoutState,
    getSets,
    updateSet,
    addSet,
    removeSet,
    setDefaultRestSec,
    saveTemplate,
    deleteTemplate,
    finishWorkout,
    importBackup,
    restRemaining,
    restTotal,
    startRest,
    stopRest,
    adjustRest,
  } = useTrainingList()

  const [sessionTitle, setSessionTitle] = useState('今日训练')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [workoutStartedAt, setWorkoutStartedAt] = useState<number | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [exitConfirmMode, setExitConfirmMode] = useState<'none' | 'close-drawer' | 'leave-page'>('none')
  const [metronomeOn, setMetronomeOn] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => ids.map((id) => BY_ID.get(id)).filter((item): item is Exercise => !!item),
    [ids],
  )

  const doneSetsCount = useMemo(
    () => ids.reduce((sum, id) => sum + getSets(id).filter((s) => s.done).length, 0),
    [ids, workoutState.setsByExercise],
  )
  const totalPlannedSets = useMemo(
    () => ids.reduce((sum, id) => sum + getSets(id).length, 0),
    [ids, workoutState.setsByExercise],
  )
  const nextSessionNumber = workoutState.history.length + 1
  const isWorkoutActive = workoutStartedAt !== null || doneSetsCount > 0 || restRemaining > 0

  // 可选动感训练节拍器（128 BPM，纯 Web Audio 合成，零版权与零带宽占用，默认关闭）
  useEffect(() => {
    if (!metronomeOn) return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    let beat = 0
    const intervalMs = Math.round((60 / 128) * 1000)
    const timer = window.setInterval(() => {
      try {
        const now = ctx.currentTime
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        const accent = beat % 4 === 0
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(accent ? 660 : 440, now)
        gain.gain.setValueAtTime(accent ? 0.08 : 0.04, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now)
        osc.stop(now + 0.07)
        beat += 1
      } catch {
        // ignore audio errors
      }
    }, intervalMs)
    return () => {
      window.clearInterval(timer)
      void ctx.close()
    }
  }, [metronomeOn])

  // 防止关闭标签页 / 刷新 / 误滑动退出丢失正在进行的训练
  useEffect(() => {
    if (!isWorkoutActive) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isWorkoutActive])

  // 防止手机侧滑返回 / 浏览器后退误退出训练舱
  useEffect(() => {
    if (!isWorkoutActive || !drawerOpen) return
    window.history.pushState({ workoutGuard: true }, '')
    const onPopState = () => {
      setExitConfirmMode('leave-page')
      window.history.pushState({ workoutGuard: true }, '')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [isWorkoutActive, drawerOpen])

  const requestCloseDrawer = () => {
    if (isWorkoutActive) {
      setExitConfirmMode('close-drawer')
      return
    }
    setDrawerOpen(false)
  }

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (workoutStartedAt === null) return
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - workoutStartedAt) / 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [workoutStartedAt])

  const currentMuscleData = useMemo(
    () => buildHighlighterData(selected.map((ex) => ({ exercise: ex, frequency: 1 })), true),
    [selected],
  )

  const weeklyStats = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 3600 * 1000
    const recent = workoutState.history.filter((s) => new Date(s.date).getTime() >= cutoff)
    const totalVolume = recent.reduce((sum, s) => sum + s.totalVolume, 0)
    const totalSets = recent.reduce((sum, s) => sum + s.totalSets, 0)
    const exItems: Array<{ exercise: Exercise; frequency: number }> = []
    for (const session of recent) {
      for (const item of session.exercises) {
        const ex = BY_ID.get(item.exerciseId)
        if (ex) exItems.push({ exercise: ex, frequency: Math.max(1, item.sets.length) })
      }
    }
    return {
      sessionsCount: recent.length,
      totalVolume: Math.round(totalVolume),
      totalSets,
      muscleData: buildHighlighterData(exItems, false),
    }
  }, [workoutState.history])

  const handleToggleDone = (exerciseId: string, index: number, currentDone: boolean) => {
    const nextDone = !currentDone
    updateSet(exerciseId, index, { done: nextDone })
    if (nextDone) {
      if (workoutStartedAt === null) setWorkoutStartedAt(Date.now())
      startRest()
    }
  }

  const handleFinish = () => {
    const duration = workoutStartedAt ? Math.max(60, Math.floor((Date.now() - workoutStartedAt) / 1000)) : 1200
    const session = finishWorkout(sessionTitle, duration)
    if (!session) {
      setToast('请至少填写一组有效次数后再完成训练')
      return
    }
    setWorkoutStartedAt(null)
    setElapsedSec(0)
    setMetronomeOn(false)
    setToast(`已记录「${session.title}」：${session.totalSets} 组，总容量 ${session.totalVolume} kg`)
    setActiveTab('stats')
  }

  const handleShare = async () => {
    if (ids.length === 0) return
    const url = buildPlanShareUrl(ids, sessionTitle, window.location.origin)
    try {
      await navigator.clipboard.writeText(url)
      setToast('分享链接已复制，发给朋友即可一键导入')
    } catch {
      window.prompt('复制以下分享链接：', url)
    }
  }

  const handleSaveTemplate = () => {
    if (!templateName.trim()) {
      setToast('请先输入模板名称')
      return
    }
    saveTemplate(templateName, ids)
    setTemplateName('')
    setToast('已保存为我的训练模板')
  }

  const handleExport = () => {
    const json = exportWorkoutBackup(ids, workoutState)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `fitness-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setToast('已导出本地训练备份 JSON')
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseWorkoutBackup(text, VALID_IDS)
      if (!parsed) {
        setToast('备份文件格式无效')
        return
      }
      importBackup(parsed.trainingIds, parsed.state)
      setToast(`已恢复 ${parsed.state.history.length} 条训练记录`)
    } finally {
      e.target.value = ''
    }
  }

  const showFloatingBar = count > 0 || restRemaining > 0

  return (
    <>
      {drawerOpen && (
        <div
          className="workout-backdrop"
          onClick={requestCloseDrawer}
          aria-hidden="true"
        />
      )}

      <aside
        className={'training-list' + (drawerOpen ? ' training-list--open' : '')}
        aria-label="今日跟练"
      >
        {drawerOpen && (
          <div className="training-list__panel">
            <div className="training-list__head">
              <div>
                <p className="mono-label">TODAY&apos;S WORKOUT · TRACKER</p>
                <h2>今日跟练 <span>{selected.length}</span></h2>
              </div>
              <button
                type="button"
                className="training-list__close"
                onClick={requestCloseDrawer}
                aria-label="关闭跟练面板"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {exitConfirmMode !== 'none' && (
              <div className="exit-guard-banner" role="alertdialog" aria-label="防误退出确认">
                <p>
                  {exitConfirmMode === 'leave-page'
                    ? `训练正在进行中（已打卡 ${doneSetsCount} 组），你确定退出吗？`
                    : `当前训练正在进行中（已打卡 ${doneSetsCount} 组），确定要收起跟练面板吗？`}
                </p>
                <div className="exit-guard-banner__actions">
                  <button
                    type="button"
                    className="btn btn--sm btn--primary"
                    onClick={() => setExitConfirmMode('none')}
                  >
                    继续训练
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--soft"
                    onClick={() => {
                      setExitConfirmMode('none')
                      setDrawerOpen(false)
                    }}
                  >
                    确认收起
                  </button>
                </div>
              </div>
            )}

            <div className="pod-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'workout'}
                className={'pod-tab' + (activeTab === 'workout' ? ' is-active' : '')}
                onClick={() => setActiveTab('workout')}
              >
                跟练打卡
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'stats'}
                className={'pod-tab' + (activeTab === 'stats' ? ' is-active' : '')}
                onClick={() => setActiveTab('stats')}
              >
                肌群与记录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'tools'}
                className={'pod-tab' + (activeTab === 'tools' ? ' is-active' : '')}
                onClick={() => setActiveTab('tools')}
              >
                配重与1RM
              </button>
            </div>

            {toast && <div className="pod-toast" role="status">{toast}</div>}

            {restRemaining > 0 && (
              <div className="rest-banner" role="timer" aria-live="polite">
                <div className="rest-banner__top">
                  <div>
                    <span className="mono-label">REST TIMER</span>
                    <strong>组间休息 {formatClock(restRemaining)}</strong>
                  </div>
                  <div className="rest-banner__actions">
                    <button type="button" className="btn btn--sm btn--soft" onClick={() => adjustRest(-15)}>-15s</button>
                    <button type="button" className="btn btn--sm btn--soft" onClick={() => adjustRest(15)}>+15s</button>
                    <button type="button" className="btn btn--sm btn--coral" onClick={stopRest}>跳过</button>
                  </div>
                </div>
                {restTotal > 0 && (
                  <div className="rest-banner__track" aria-hidden="true">
                    <div
                      className="rest-banner__fill"
                      style={{ width: `${Math.min(100, Math.round((restRemaining / restTotal) * 100))}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="pod-body">
              {activeTab === 'workout' && (
                <>
                  <div className="pod-toolbar">
                    <input
                      type="text"
                      className="pod-title-input"
                      value={sessionTitle}
                      onChange={(e) => setSessionTitle(e.target.value)}
                      placeholder="本次训练名称（如：练胸日）"
                      aria-label="训练名称"
                    />
                    <div className="pod-rest-presets">
                      <span className="mono-label">休息</span>
                      {[60, 90, 120].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={'chip-btn' + (workoutState.defaultRestSec === sec ? ' is-active' : '')}
                          onClick={() => setDefaultRestSec(sec)}
                        >
                          {sec}s
                        </button>
                      ))}
                      <button
                        type="button"
                        className={'chip-btn metronome-btn' + (metronomeOn ? ' is-active' : '')}
                        onClick={() => setMetronomeOn((v) => !v)}
                        title="可选：开启 128 BPM 训练节拍器，不与音乐 App 冲突"
                        aria-pressed={metronomeOn}
                      >
                        {metronomeOn ? '节拍器 128BPM 开' : '节拍器'}
                      </button>
                    </div>
                  </div>

                  {selected.length > 0 && (
                    <div className={'workout-status-bar' + (workoutStartedAt !== null ? ' is-running' : '')}>
                      <div className="workout-status-bar__top">
                        <div>
                          <span className="mono-label">
                            {workoutStartedAt !== null
                              ? `训练进行中 · 第 ${nextSessionNumber} 次`
                              : `第 ${nextSessionNumber} 次训练 · 共 ${selected.length} 动作 ${totalPlannedSets} 组`}
                          </span>
                          <strong className="workout-status-bar__timer">
                            {workoutStartedAt !== null ? `已练 ${formatClock(elapsedSec)}` : '准备就绪'}
                          </strong>
                        </div>
                        {workoutStartedAt === null ? (
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => setWorkoutStartedAt(Date.now())}
                          >
                            ▶ 开始本次训练
                          </button>
                        ) : (
                          <span className="workout-status-bar__pct">
                            已打卡 {doneSetsCount}/{totalPlannedSets} 组
                          </span>
                        )}
                      </div>
                      {workoutStartedAt !== null && totalPlannedSets > 0 && (
                        <div className="workout-progress-track" aria-hidden="true">
                          <div
                            className="workout-progress-fill"
                            style={{ width: `${Math.round((doneSetsCount / totalPlannedSets) * 100)}%` }}
                          />
                        </div>
                      )}
                      {workoutStartedAt === null && doneSetsCount === 0 && (
                        <p className="workout-onboard-tip">
                          输入重量与次数，点右侧 ✓ 打卡即可自动开始组间休息计时；记录保存在本机浏览器中。
                        </p>
                      )}
                    </div>
                  )}

                  {selected.length === 0 ? (
                    <div className="pod-empty">
                      <p>当前清单还没有动作。你可以去动作库挑选，或直接套用下方经典模板：</p>
                      <div className="template-list">
                        {[...workoutState.templates, ...STARTER_TEMPLATES].map((tpl) => (
                          <div key={tpl.id} className="template-item">
                            <div>
                              <strong>{tpl.name}</strong>
                              <span>{tpl.exerciseIds.length} 个动作</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn--sm btn--cyan"
                              onClick={() => {
                                addMany(tpl.exerciseIds, true)
                                setSessionTitle(tpl.name)
                              }}
                            >
                              导入开练
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="workout-cards">
                        {selected.map((exercise, exIndex) => {
                          const sets = getSets(exercise.id)
                          const lastPerf = getLastExercisePerformance(workoutState.history, exercise.id)
                          return (
                            <div key={exercise.id} className="workout-card">
                              <div className="workout-card__head">
                                <img
                                  src={publicAsset(exercise.image)}
                                  alt={exercise.name_zh}
                                  width={44}
                                  height={44}
                                />
                                <div className="workout-card__title">
                                  <span className="mono-label">{String(exIndex + 1).padStart(2, '0')}</span>
                                  <Link to={`/exercise/${exercise.id}`} onClick={() => setDrawerOpen(false)}>
                                    {exercise.name_zh}
                                  </Link>
                                  {lastPerf && (
                                    <p className="workout-card__hint">
                                      上次：{lastPerf.bestWeight}kg × {lastPerf.bestReps} · {lastPerf.suggestion}
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="workout-card__remove"
                                  onClick={() => toggle(exercise.id)}
                                  aria-label={`移除${exercise.name_zh}`}
                                >
                                  ×
                                </button>
                              </div>

                              <div className="set-rows">
                                {sets.map((s, idx) => (
                                  <div key={idx} className={'set-row' + (s.done ? ' is-done' : '')}>
                                    <span className="set-row__idx">第{idx + 1}组</span>
                                    <label className="set-input">
                                      <input
                                        type="number"
                                        min={0}
                                        max={500}
                                        step={2.5}
                                        value={s.weight}
                                        onChange={(e) =>
                                          updateSet(exercise.id, idx, { weight: Number(e.target.value) || 0 })
                                        }
                                        aria-label={`第${idx + 1}组重量`}
                                      />
                                      <span>kg</span>
                                    </label>
                                    <label className="set-input">
                                      <input
                                        type="number"
                                        min={1}
                                        max={200}
                                        step={1}
                                        value={s.reps}
                                        onChange={(e) =>
                                          updateSet(exercise.id, idx, { reps: Number(e.target.value) || 1 })
                                        }
                                        aria-label={`第${idx + 1}组次数`}
                                      />
                                      <span>次</span>
                                    </label>
                                    <button
                                      type="button"
                                      className={'set-check' + (s.done ? ' is-done' : '')}
                                      onClick={() => handleToggleDone(exercise.id, idx, s.done)}
                                      aria-pressed={s.done}
                                      aria-label={`完成第${idx + 1}组`}
                                    >
                                      ✓
                                    </button>
                                    {sets.length > 1 && (
                                      <button
                                        type="button"
                                        className="set-del"
                                        onClick={() => removeSet(exercise.id, idx)}
                                        aria-label="删除该组"
                                      >
                                        -
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>

                              <button
                                type="button"
                                className="btn btn--soft btn--sm workout-card__addset"
                                onClick={() => addSet(exercise.id)}
                              >
                                + 加一组
                              </button>
                            </div>
                          )
                        })}
                      </div>

                      <div className="pod-coverage">
                        <p className="mono-label">MUSCLE COVERAGE · 本次清单覆盖肌群</p>
                        <MuscleMap data={currentMuscleData} compact />
                      </div>

                      <div className="pod-actions-grid">
                        <button type="button" className="btn btn--primary btn--sm" onClick={handleFinish}>
                          完成并记录本次训练
                        </button>
                        <button type="button" className="btn btn--cyan btn--sm" onClick={handleShare}>
                          复制计划分享链接
                        </button>
                      </div>

                      <div className="pod-template-save">
                        <input
                          type="text"
                          value={templateName}
                          onChange={(e) => setTemplateName(e.target.value)}
                          placeholder="存为我的模板（如：推力 A）"
                        />
                        <button type="button" className="btn btn--soft btn--sm" onClick={handleSaveTemplate}>
                          保存模板
                        </button>
                        <button type="button" className="btn btn--soft btn--sm" onClick={clear}>
                          清空
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}

              {activeTab === 'stats' && (
                <div className="stats-stack">
                  <div className="stats-kpi-grid">
                    <div className="stats-kpi">
                      <span className="mono-label">近 7 天训练</span>
                      <strong>{weeklyStats.sessionsCount} 次</strong>
                    </div>
                    <div className="stats-kpi">
                      <span className="mono-label">累计组数</span>
                      <strong>{weeklyStats.totalSets} 组</strong>
                    </div>
                    <div className="stats-kpi">
                      <span className="mono-label">总容量</span>
                      <strong>{weeklyStats.totalVolume} kg</strong>
                    </div>
                  </div>

                  <div className="tool-card">
                    <div className="tool-card__head">
                      <p className="mono-label">7-DAY MUSCLE HEATMAP</p>
                      <h3>近 7 天肌群训练热度</h3>
                    </div>
                    <MuscleMap
                      data={weeklyStats.muscleData}
                      compact
                      caption={
                        weeklyStats.sessionsCount === 0
                          ? '完成一次跟练打卡后，这里会点亮你的肌群恢复与容量分布'
                          : '颜色越深代表近 7 天该肌群累计训练组数越多'
                      }
                    />
                  </div>

                  {workoutState.templates.length > 0 && (
                    <div className="tool-card">
                      <div className="tool-card__head">
                        <p className="mono-label">MY TEMPLATES</p>
                        <h3>我的训练模板</h3>
                      </div>
                      <div className="template-list">
                        {workoutState.templates.map((tpl) => (
                          <div key={tpl.id} className="template-item">
                            <div>
                              <strong>{tpl.name}</strong>
                              <span>{tpl.exerciseIds.length} 个动作</span>
                            </div>
                            <div className="template-item__btns">
                              <button
                                type="button"
                                className="btn btn--sm btn--cyan"
                                onClick={() => {
                                  addMany(tpl.exerciseIds, true)
                                  setSessionTitle(tpl.name)
                                  setActiveTab('workout')
                                }}
                              >
                                加载
                              </button>
                              <button
                                type="button"
                                className="btn btn--sm btn--soft"
                                onClick={() => deleteTemplate(tpl.id)}
                              >
                                删
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="tool-card">
                    <div className="tool-card__head">
                      <p className="mono-label">HISTORY & BACKUP</p>
                      <h3>训练记录与本地备份</h3>
                    </div>
                    {workoutState.history.length === 0 ? (
                      <p className="tool-muted">暂无已完成的训练记录。</p>
                    ) : (
                      <ul className="history-list">
                        {[...workoutState.history].reverse().slice(0, 10).map((item) => (
                          <li key={item.id}>
                            <div>
                              <strong>{item.title}</strong>
                              <small>{new Date(item.date).toLocaleDateString('zh-CN')} · {Math.round(item.durationSec / 60)} 分钟</small>
                            </div>
                            <span>{item.totalSets} 组 / {item.totalVolume} kg</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="backup-actions">
                      <button type="button" className="btn btn--soft btn--sm" onClick={handleExport}>
                        导出 JSON 备份
                      </button>
                      <button
                        type="button"
                        className="btn btn--soft btn--sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        导入 JSON 恢复
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json"
                        hidden
                        onChange={handleImportFile}
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'tools' && <PlateMathTool />}
            </div>
          </div>
        )}

        {showFloatingBar && !drawerOpen && (
          <div className="training-list__bar">
            {restRemaining > 0 ? (
              <span>休息倒计时 <b>{formatClock(restRemaining)}</b></span>
            ) : (
              <span><b>{count}</b> 个动作已加入训练清单</span>
            )}
            <button
              type="button"
              className="btn btn--sm btn--cyan"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
            >
              开始跟练
            </button>
          </div>
        )}
      </aside>
    </>
  )
}
