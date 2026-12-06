import type { Exercise } from './types'
import { CATEGORY_ZH, EQUIPMENT_ZH, TARGET_ZH, zh } from './zh'

export type CoachGoal = 'hypertrophy' | 'fat-loss' | 'strength' | 'home' | 'mobility'
export type CoachEquipment = 'any' | 'bodyweight' | 'dumbbell' | 'gym'
export type CoachFocus = 'full-body' | 'push' | 'pull' | 'legs' | 'core'

export interface CoachPlanRequest {
  goal: CoachGoal
  equipment: CoachEquipment
  focus: CoachFocus
  count?: number
}

export interface CoachPlanResult {
  title: string
  summary: string
  prescription: string
  restSec: number
  exercises: Exercise[]
}

export interface XiaowenAiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export const XIAOWEN_AI_KEY = 'exercise-wiki-xiaowen-ai-v1'

export function readXiaowenAiConfig(storage: Pick<Storage, 'getItem'>): XiaowenAiConfig {
  try {
    const raw = storage.getItem(XIAOWEN_AI_KEY)
    if (!raw) return { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: '', model: 'glm-4.6' }
    const parsed = JSON.parse(raw) as Partial<XiaowenAiConfig>
    return {
      baseUrl: parsed.baseUrl?.trim() || 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: parsed.apiKey?.trim() || '',
      model: parsed.model?.trim() || 'glm-4.6',
    }
  } catch {
    return { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: '', model: 'glm-4.6' }
  }
}

export function writeXiaowenAiConfig(storage: Pick<Storage, 'setItem'>, config: XiaowenAiConfig): void {
  try {
    storage.setItem(XIAOWEN_AI_KEY, JSON.stringify(config))
  } catch {
    // Ignore storage error
  }
}

const FOCUS_CATEGORIES: Record<CoachFocus, string[]> = {
  'full-body': ['chest', 'back', 'upper legs', 'shoulders', 'waist'],
  'push': ['chest', 'shoulders', 'upper arms'],
  'pull': ['back', 'upper arms'],
  'legs': ['upper legs', 'lower legs'],
  'core': ['waist', 'cardio'],
}

const GOAL_META: Record<CoachGoal, { label: string; prescription: string; restSec: number }> = {
  'hypertrophy': { label: '增肌塑形', prescription: '每个动作 3~4 组 × 8~12 次（力竭前保留 1~2 次）', restSec: 90 },
  'fat-loss': { label: '减脂燃动', prescription: '每个动作 3 组 × 12~15 次，组间尽量紧凑', restSec: 45 },
  'strength': { label: '力量突破', prescription: '主项 4 组 × 5~6 次，大重量注意动作规范', restSec: 150 },
  'home': { label: '居家轻练', prescription: '每个动作 3 组 × 12~15 次，随时随地完成', restSec: 60 },
  'mobility': { label: '激活拉伸', prescription: '每个动作 2~3 组 × 30~45 秒或慢速控制 10 次', restSec: 30 },
}

const EQUIPMENT_ALLOW: Record<CoachEquipment, Set<string> | null> = {
  any: null,
  bodyweight: new Set(['body weight', 'assisted']),
  dumbbell: new Set(['dumbbell', 'body weight']),
  gym: new Set(['barbell', 'dumbbell', 'cable', 'leverage machine', 'smith machine', 'ez barbell']),
}

/**
 * 本地智能排课引擎：无需 API Key 即可从 1324 个动作库中生成均衡训练方案。
 */
export function generateLocalCoachPlan(allExercises: Exercise[], req: CoachPlanRequest): CoachPlanResult {
  const count = req.count ?? 5
  const allowedEquip = EQUIPMENT_ALLOW[req.equipment]
  const categories = FOCUS_CATEGORIES[req.focus]
  const goalMeta = GOAL_META[req.goal]

  const pool = allExercises.filter((ex) => {
    if (allowedEquip && !allowedEquip.has(ex.equipment)) return false
    if (req.goal === 'home' && !new Set(['body weight', 'dumbbell', 'band', 'resistance band']).has(ex.equipment)) {
      return false
    }
    return categories.includes(ex.category)
  })

  const fallbackPool = pool.length >= count ? pool : allExercises.filter((ex) => categories.includes(ex.category))
  const picked: Exercise[] = []
  const usedTargets = new Set<string>()

  // First pass: cover diverse categories and target muscles
  for (const cat of categories) {
    if (picked.length >= count) break
    const candidate = fallbackPool.find(
      (ex) => ex.category === cat && !usedTargets.has(ex.target) && !picked.some((p) => p.id === ex.id),
    )
    if (candidate) {
      picked.push(candidate)
      usedTargets.add(candidate.target)
    }
  }

  // Second pass: fill remaining slots with varied targets
  for (const ex of fallbackPool) {
    if (picked.length >= count) break
    if (picked.some((p) => p.id === ex.id)) continue
    if (usedTargets.has(ex.target) && picked.length < count - 1) continue
    picked.push(ex)
    usedTargets.add(ex.target)
  }

  const focusLabel =
    req.focus === 'full-body'
      ? '全身均衡'
      : req.focus === 'push'
        ? '推力（胸/肩/三头）'
        : req.focus === 'pull'
          ? '拉力（背/二头）'
          : req.focus === 'legs'
            ? '下肢臀腿'
            : '核心燃脂'

  return {
    title: `小文定制 · ${goalMeta.label} · ${focusLabel}`,
    summary: `已为你从动作库精选 ${picked.length} 个动作，兼顾不同目标肌群与器械匹配。`,
    prescription: goalMeta.prescription,
    restSec: goalMeta.restSec,
    exercises: picked,
  }
}

/**
 * 分析用户当前训练清单的肌群分布与潜在缺失，给出本地即时建议。
 */
export function analyzeCurrentList(selected: Exercise[]): string {
  if (selected.length === 0) {
    return '你当前的训练清单还是空的！可以在下方点选目标直接让我帮你生成一套计划，或在动作库中点击「加入训练清单」。'
  }
  const catCounts = new Map<string, number>()
  const equipSet = new Set<string>()
  for (const ex of selected) {
    catCounts.set(ex.category, (catCounts.get(ex.category) ?? 0) + 1)
    equipSet.add(zh(ex.equipment, EQUIPMENT_ZH))
  }

  const parts = [...catCounts.entries()]
    .map(([cat, n]) => `${zh(cat, CATEGORY_ZH)} ${n} 个`)
    .join('、')
  const targets = [...new Set(selected.map((ex) => zh(ex.target, TARGET_ZH)))].slice(0, 6).join('、')

  const tips: string[] = []
  if ((catCounts.get('chest') ?? 0) > 0 && (catCounts.get('back') ?? 0) === 0) {
    tips.push('练胸的同时建议后续安排一次背部拉类动作，保持前后肌群平衡。')
  }
  if ((catCounts.get('upper legs') ?? 0) === 0 && selected.length >= 4) {
    tips.push('当前清单暂无下肢动作，如果是全身日可补 1 个深蹲或箭步蹲。')
  }
  if (selected.length > 7) {
    tips.push('当前动作超过 7 个，单次训练容量偏高，建议控制在 4~6 个核心动作以保证质量。')
  }
  if (tips.length === 0) {
    tips.push('动作搭配和容量很均衡，注意做好 5 分钟动态热身，组间按计时器充分恢复！')
  }

  return `当前清单共 ${selected.length} 个动作（${parts}），覆盖肌群：${targets}；涉及器械：${[...equipSet].join('、')}。\n\n小文建议：${tips.join(' ')}`
}

/**
 * 免费兜底模型（GLM-4.6 体验模式）本地问答知识库：覆盖常见健身疑问。
 */
export function answerLocalFitnessQuestion(question: string): string | null {
  const q = question.toLowerCase()
  if (q.includes('吃') || q.includes('饮食') || q.includes('蛋白') || q.includes('增肌餐') || q.includes('减脂餐')) {
    return '【小文饮食建议】增肌期建议每日热量盈余 200~300 kcal，蛋白质按 1.6~2.0g/kg 体重摄入（鸡胸、牛肉、鸡蛋、乳清蛋白均可）；减脂期保持 300~500 kcal 热量缺口，优先高蛋白 + 复合碳水，减少精制糖与油炸食物。'
  }
  if (q.includes('几练') || q.includes('频率') || q.includes('几天') || q.includes('休息')) {
    return '【小文频率建议】新手建议每周 3 练（隔天练，全身或上下肢分化）；有基础者可每周 4~5 练（推/拉/腿或胸背肩腿分化）。同一大肌群建议至少间隔 48 小时再练，睡眠保证 7~8 小时更利于恢复生长。'
  }
  if (q.includes('酸痛') || q.includes('恢复') || q.includes('拉伸')) {
    return '【小文恢复建议】练后 24~48 小时的延迟性肌肉酸痛（DOMS）属于正常现象。可配合泡沫轴放松、轻度有氧散步和静态拉伸缓解；若是关节刺痛或突发锐痛，应立即停止当前动作。'
  }
  if (q.includes('卧推') || q.includes('深蹲') || q.includes('硬拉')) {
    return '【小文三大项要点】核心先收紧（腹式呼吸憋气稳住躯干），动作全程控制离心下放（约 2 秒），发力呼气不借力甩动。你可以在上方动作库搜索对应动作查看标准 GIF 轨迹！'
  }
  return null
}

export async function askXiaowenByok(
  config: XiaowenAiConfig,
  userMessage: string,
  contextSummary: string,
): Promise<string> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: 'system',
          content:
            '你是「小文教练」，fitness.xingshuwen.com（动作百科）的友好、专业健身 AI 助手。回答简明实用、有条理，鼓励安全训练和渐进超负荷；不做医疗诊断。',
        },
        {
          role: 'user',
          content: `用户当前站点上下文：${contextSummary}\n\n用户问题：${userMessage}`,
        },
      ],
      temperature: 0.6,
    }),
  })

  if (!response.ok) {
    throw new Error(`接口返回 ${response.status}`)
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const reply = data.choices?.[0]?.message?.content?.trim()
  if (!reply) throw new Error('模型未返回有效内容')
  return reply
}
