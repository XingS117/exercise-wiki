import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import exercises from '../data/exercises.json'
import {
  analyzeCurrentList,
  answerLocalFitnessQuestion,
  askXiaowenByok,
  generateLocalCoachPlan,
  readXiaowenAiConfig,
  writeXiaowenAiConfig,
  type CoachEquipment,
  type CoachFocus,
  type CoachGoal,
  type CoachPlanResult,
} from '../lib/coachEngine'
import { useTrainingList } from '../lib/trainingListContext'
import type { Exercise } from '../lib/types'

const DATA = exercises as Exercise[]
const BY_ID = new Map(DATA.map((e) => [e.id, e]))
const FAB_POS_KEY = 'xiaowen-fab-pos-v1'

interface ChatMessage {
  role: 'coach' | 'user'
  text: string
  plan?: CoachPlanResult
}

interface FabPos {
  x: number
  y: number
}

function clampFabPos(pos: FabPos): FabPos {
  if (typeof window === 'undefined') return pos
  const maxX = Math.max(12, window.innerWidth - 148)
  const maxY = Math.max(12, window.innerHeight - 64)
  return {
    x: Math.min(Math.max(12, pos.x), maxX),
    y: Math.min(Math.max(12, pos.y), maxY),
  }
}

function readFabPos(): FabPos | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(FAB_POS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FabPos>
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return clampFabPos({ x: parsed.x, y: parsed.y })
    }
    return null
  } catch {
    return null
  }
}

export default function XiaowenCoach() {
  const { ids, addMany, openDrawer, setDefaultRestSec } = useTrainingList()
  const [open, setOpen] = useState(false)
  const [goal, setGoal] = useState<CoachGoal>('hypertrophy')
  const [equipment, setEquipment] = useState<CoachEquipment>('any')
  const [focus, setFocus] = useState<CoachFocus>('full-body')

  // 可自由拖拽的位置（未拖拽前默认在右下角，拖拽后记住坐标）
  const [fabPos, setFabPos] = useState<FabPos | null>(() => readFabPos())
  const [isDragging, setIsDragging] = useState(false)
  const dragRef = useRef<{
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  } | null>(null)
  const fabRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onResize = () => {
      setFabPos((prev) => (prev ? clampFabPos(prev) : null))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const rect = fabRef.current?.getBoundingClientRect()
    const originX = fabPos?.x ?? rect?.left ?? window.innerWidth - 150
    const originY = fabPos?.y ?? rect?.top ?? window.innerHeight - 130
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX,
      originY,
      moved: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current
    if (!state) return
    const dx = e.clientX - state.startX
    const dy = e.clientY - state.startY
    if (!state.moved && Math.hypot(dx, dy) > 5) {
      state.moved = true
      setIsDragging(true)
    }
    if (state.moved) {
      setFabPos(clampFabPos({ x: state.originX + dx, y: state.originY + dy }))
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current
    dragRef.current = null
    setIsDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (state?.moved) {
      setFabPos((latest) => {
        if (latest) {
          try {
            window.localStorage.setItem(FAB_POS_KEY, JSON.stringify(latest))
          } catch {
            // ignore
          }
        }
        return latest
      })
      return
    }
    setOpen(true)
  }

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'coach',
      text: '你好呀，我是小文教练！当前已为你接入「免费模型：GLM-4.6 兜底体验」，可一键配课、分析训练清单或解答常见健身问题。\n💡 提示：如需更智能、更稳定的深度对话体验，建议点击右上角设置自行接入你的 API Key。',
    },
  ])

  const [showSettings, setShowSettings] = useState(false)
  const [aiConfig, setAiConfig] = useState(() =>
    typeof window === 'undefined'
      ? { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: '', model: 'glm-4.6' }
      : readXiaowenAiConfig(window.localStorage),
  )
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)

  const selectedExercises = useMemo(
    () => ids.map((id) => BY_ID.get(id)).filter((e): e is Exercise => !!e),
    [ids],
  )

  const handleGeneratePlan = () => {
    const plan = generateLocalCoachPlan(DATA, { goal, equipment, focus, count: 5 })
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: '帮我生成一套定制训练计划' },
      {
        role: 'coach',
        text: `${plan.summary}\n推荐处方：${plan.prescription}（组间休息 ${plan.restSec} 秒）`,
        plan,
      },
    ])
  }

  const handleAnalyzeList = () => {
    const reply = analyzeCurrentList(selectedExercises)
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: '帮我分析一下目前的训练清单' },
      { role: 'coach', text: reply },
    ])
  }

  const handleApplyPlan = (plan: CoachPlanResult) => {
    addMany(
      plan.exercises.map((e) => e.id),
      true,
    )
    setDefaultRestSec(plan.restSec)
    setOpen(false)
    openDrawer('workout')
  }

  const handleSaveConfig = () => {
    writeXiaowenAiConfig(window.localStorage, aiConfig)
    setShowSettings(false)
    setMessages((prev) => [
      ...prev,
      {
        role: 'coach',
        text: aiConfig.apiKey
          ? '已保存你的专属 AI 接口配置，现在可以直接和我自由对话啦！'
          : '已清空 API Key，将继续使用免费模型 GLM-4.6 兜底体验。',
      },
    ])
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || loading) return
    setInput('')
    setMessages((prev) => [...prev, { role: 'user', text }])

    if (!aiConfig.apiKey) {
      const lower = text.toLowerCase()
      if (lower.includes('清单') || lower.includes('分析')) {
        setMessages((prev) => [...prev, { role: 'coach', text: analyzeCurrentList(selectedExercises) }])
        return
      }
      const qaReply = answerLocalFitnessQuestion(text)
      if (qaReply) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'coach',
            text: `${qaReply}\n\n（当前为免费模型 GLM-4.6 兜底模式，如需更佳体验请点右上角设置自行接入 API Key）`,
          },
        ])
        return
      }
      const inferredFocus: CoachFocus = lower.includes('胸') || lower.includes('推')
        ? 'push'
        : lower.includes('背') || lower.includes('拉')
          ? 'pull'
          : lower.includes('腿') || lower.includes('臀')
            ? 'legs'
            : lower.includes('腹') || lower.includes('核心')
              ? 'core'
              : 'full-body'
      const inferredEquip: CoachEquipment = lower.includes('徒手') || lower.includes('居家')
        ? 'bodyweight'
        : lower.includes('哑铃')
          ? 'dumbbell'
          : 'any'
      const plan = generateLocalCoachPlan(DATA, {
        goal: lower.includes('减脂') ? 'fat-loss' : lower.includes('拉伸') ? 'mobility' : 'hypertrophy',
        equipment: inferredEquip,
        focus: inferredFocus,
        count: 5,
      })
      setMessages((prev) => [
        ...prev,
        {
          role: 'coach',
          text: `我根据你的需求先用免费模型配了一套方案：${plan.prescription}\n（如需自由问答，可点右上角设置绑定你自己的 AI Key）`,
          plan,
        },
      ])
      return
    }

    setLoading(true)
    try {
      const contextSummary = `当前清单动作：${selectedExercises.map((x) => x.name_zh).join('、') || '暂无'}`
      const reply = await askXiaowenByok(aiConfig, text, contextSummary)
      setMessages((prev) => [...prev, { role: 'coach', text: reply }])
    } catch (err) {
      const msg = err instanceof Error ? err.message : '请求失败'
      setMessages((prev) => [
        ...prev,
        { role: 'coach', text: `连接自定义 AI 接口失败（${msg}），请检查 Base URL、模型名与 Key 是否正确。` },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="xiaowen-root">
      {!open && (
        <button
          ref={fabRef}
          type="button"
          className={'xiaowen-fab' + (isDragging ? ' is-dragging' : '')}
          style={fabPos ? { left: `${fabPos.x}px`, top: `${fabPos.y}px`, right: 'auto', bottom: 'auto' } : undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          title="点击打开小文教练，按住可自由拖动位置"
          aria-label="打开小文教练"
        >
          <img src="/xiaowen-avatar.png" alt="小文教练" width={42} height={42} draggable={false} />
          <span className="xiaowen-fab__label">小文教练</span>
        </button>
      )}

      {open && (
        <section className="xiaowen-panel" aria-label="小文教练 AI 助手">
          <header className="xiaowen-head">
            <div className="xiaowen-head__id">
              <img src="/xiaowen-avatar.png" alt="小文教练" width={40} height={40} />
              <div>
                <strong>小文教练</strong>
                <span>{aiConfig.apiKey ? `已接入自定义模型 · ${aiConfig.model}` : '免费模型 · GLM-4.6 兜底'}</span>
              </div>
            </div>
            <div className="xiaowen-head__actions">
              <button
                type="button"
                className={'xiaowen-icon-btn' + (showSettings ? ' is-active' : '')}
                onClick={() => setShowSettings((v) => !v)}
                title="AI 接口设置 (BYOK)"
                aria-label="AI 接口设置"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
              <button
                type="button"
                className="xiaowen-icon-btn"
                onClick={() => setOpen(false)}
                aria-label="关闭小文教练"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </header>

          {showSettings && (
            <div className="xiaowen-settings">
              <p className="mono-label">自定义模型 API KEY（仅存于本地浏览器）</p>
              <p className="xiaowen-settings__tip">
                当前默认提供免费兜底模型（GLM-4.6 体验模式）。想获得更强个性化指导，推荐填写你自己的 API Key：
              </p>
              <div className="xiaowen-presets">
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setAiConfig((c) => ({ ...c, baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.6' }))}
                >
                  智谱 GLM-4.6
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setAiConfig((c) => ({ ...c, baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }))}
                >
                  DeepSeek
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setAiConfig((c) => ({ ...c, baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5' }))}
                >
                  本地 Ollama
                </button>
              </div>
              <input
                type="text"
                value={aiConfig.baseUrl}
                onChange={(e) => setAiConfig((c) => ({ ...c, baseUrl: e.target.value }))}
                placeholder="Base URL (如 https://open.bigmodel.cn/api/paas/v4)"
              />
              <input
                type="text"
                value={aiConfig.model}
                onChange={(e) => setAiConfig((c) => ({ ...c, model: e.target.value }))}
                placeholder="模型名 (如 glm-4.6 / deepseek-chat)"
              />
              <input
                type="password"
                value={aiConfig.apiKey}
                onChange={(e) => setAiConfig((c) => ({ ...c, apiKey: e.target.value }))}
                placeholder="API Key (留空则使用免费 GLM-4.6 兜底)"
              />
              <button type="button" className="btn btn--sm btn--cyan" onClick={handleSaveConfig}>
                保存设置
              </button>
            </div>
          )}

          <div className="xiaowen-planner">
            <div className="xiaowen-selects">
              <select value={goal} onChange={(e) => setGoal(e.target.value as CoachGoal)} aria-label="训练目标">
                <option value="hypertrophy">增肌塑形</option>
                <option value="fat-loss">减脂燃动</option>
                <option value="strength">力量突破</option>
                <option value="home">居家轻练</option>
                <option value="mobility">激活拉伸</option>
              </select>
              <select value={focus} onChange={(e) => setFocus(e.target.value as CoachFocus)} aria-label="训练部位">
                <option value="full-body">全身均衡</option>
                <option value="push">推力(胸/肩/三头)</option>
                <option value="pull">拉力(背/二头)</option>
                <option value="legs">下肢臀腿</option>
                <option value="core">核心燃脂</option>
              </select>
              <select value={equipment} onChange={(e) => setEquipment(e.target.value as CoachEquipment)} aria-label="可用器械">
                <option value="any">器械不限</option>
                <option value="bodyweight">仅徒手</option>
                <option value="dumbbell">仅哑铃</option>
                <option value="gym">健身房器械</option>
              </select>
            </div>
            <div className="xiaowen-quick-btns">
              <button type="button" className="btn btn--sm btn--primary" onClick={handleGeneratePlan}>
                一键配课
              </button>
              <button type="button" className="btn btn--sm btn--soft" onClick={handleAnalyzeList}>
                分析我的清单
              </button>
            </div>
          </div>

          <div className="xiaowen-messages">
            {messages.map((msg, idx) => (
              <div key={idx} className={`xiaowen-msg xiaowen-msg--${msg.role}`}>
                <p>{msg.text}</p>
                {msg.plan && (
                  <div className="xiaowen-plan-card">
                    <strong>{msg.plan.title}</strong>
                    <ol>
                      {msg.plan.exercises.map((ex) => (
                        <li key={ex.id}>
                          <Link to={`/exercise/${ex.id}`} onClick={() => setOpen(false)}>
                            {ex.name_zh}
                          </Link>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      className="btn btn--sm btn--cyan"
                      onClick={() => handleApplyPlan(msg.plan!)}
                    >
                      一键导入并跟练
                    </button>
                  </div>
                )}
              </div>
            ))}
            {loading && <div className="xiaowen-msg xiaowen-msg--coach"><p>小文思考中...</p></div>}
          </div>

          <form className="xiaowen-input" onSubmit={handleSend}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="问小文：如「给我配一套哑铃练背」"
            />
            <button type="submit" className="btn btn--sm btn--cyan" disabled={loading}>
              发送
            </button>
          </form>
        </section>
      )}
    </div>
  )
}
