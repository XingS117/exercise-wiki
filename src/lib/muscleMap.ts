import type { IExerciseData, Muscle } from 'react-body-highlighter'
import type { Exercise } from './types'

/**
 * 将 exercises.json 中的 target / muscle_group / secondary_muscles 映射到
 * react-body-highlighter 支持的标准肌群名称。
 */
const MUSCLE_TO_SVG: Record<string, Muscle[]> = {
  // target & muscle_group
  'pectorals': ['chest'],
  'pectoralis major': ['chest'],
  'pectoralis minor': ['chest'],
  'chest': ['chest'],
  'abs': ['abs'],
  'rectus abdominis': ['abs'],
  'transverse abdominis': ['abs'],
  'obliques': ['obliques'],
  'serratus anterior': ['obliques', 'abs'],
  'biceps': ['biceps'],
  'biceps brachii': ['biceps'],
  'brachialis': ['biceps'],
  'triceps': ['triceps'],
  'triceps brachii': ['triceps'],
  'forearms': ['forearm'],
  'wrist flexors': ['forearm'],
  'wrist extensors': ['forearm'],
  'brachioradialis': ['forearm'],
  'delts': ['front-deltoids', 'back-deltoids'],
  'deltoid': ['front-deltoids', 'back-deltoids'],
  'deltoids': ['front-deltoids', 'back-deltoids'],
  'shoulders': ['front-deltoids', 'back-deltoids'],
  'anterior deltoid': ['front-deltoids'],
  'lateral deltoid': ['front-deltoids', 'back-deltoids'],
  'posterior deltoid': ['back-deltoids'],
  'rotator cuff': ['back-deltoids'],
  'lats': ['upper-back'],
  'upper back': ['upper-back'],
  'rhomboids': ['upper-back'],
  'traps': ['trapezius'],
  'trapezius': ['trapezius'],
  'levator scapulae': ['trapezius', 'neck'],
  'lower back': ['lower-back'],
  'spine': ['lower-back'],
  'erector spinae': ['lower-back'],
  'quads': ['quadriceps'],
  'quadriceps': ['quadriceps'],
  'hip flexors': ['quadriceps'],
  'hamstrings': ['hamstring'],
  'glutes': ['gluteal'],
  'gluteus maximus': ['gluteal'],
  'gluteus medius': ['gluteal', 'abductors'],
  'calves': ['calves', 'left-soleus', 'right-soleus'],
  'gastrocnemius': ['calves'],
  'soleus': ['left-soleus', 'right-soleus'],
  'tibialis anterior': ['calves'],
  'adductors': ['adductor'],
  'adductor': ['adductor'],
  'abductors': ['abductors'],
  'abductor': ['abductors'],
  'neck': ['neck'],
}

export const SVG_MUSCLE_LABEL_ZH: Record<Muscle, string> = {
  'chest': '胸肌',
  'abs': '腹肌',
  'obliques': '腹斜肌',
  'biceps': '肱二头肌',
  'triceps': '肱三头肌',
  'forearm': '前臂',
  'front-deltoids': '三角肌前/中束',
  'back-deltoids': '三角肌后束',
  'upper-back': '上背 / 背阔肌',
  'trapezius': '斜方肌',
  'lower-back': '下背部 / 竖脊肌',
  'quadriceps': '股四头肌',
  'hamstring': '腘绳肌',
  'gluteal': '臀肌',
  'calves': '小腿',
  'left-soleus': '比目鱼肌',
  'right-soleus': '比目鱼肌',
  'adductor': '大腿内收肌',
  'abductors': '大腿外展肌',
  'neck': '颈部',
  'head': '头部',
  'knees': '膝关节',
}

/**
 * 点击人体 SVG 肌群时，反查可用于筛选动作库的 target（或 category）。
 */
export const SVG_MUSCLE_TO_TARGET: Partial<Record<Muscle, { target?: string; category?: string; label: string }>> = {
  'chest': { target: 'pectorals', label: '胸肌' },
  'abs': { target: 'abs', label: '腹肌' },
  'obliques': { target: 'abs', label: '腹肌 / 腹斜肌' },
  'biceps': { target: 'biceps', label: '肱二头肌' },
  'triceps': { target: 'triceps', label: '肱三头肌' },
  'forearm': { target: 'forearms', label: '前臂' },
  'front-deltoids': { target: 'delts', label: '三角肌' },
  'back-deltoids': { target: 'delts', label: '三角肌' },
  'upper-back': { target: 'lats', label: '背阔肌' },
  'trapezius': { target: 'traps', label: '斜方肌' },
  'lower-back': { target: 'spine', label: '下背 / 脊柱' },
  'quadriceps': { target: 'quads', label: '股四头肌' },
  'hamstring': { target: 'hamstrings', label: '腘绳肌' },
  'gluteal': { target: 'glutes', label: '臀肌' },
  'calves': { target: 'calves', label: '小腿' },
  'left-soleus': { target: 'calves', label: '小腿' },
  'right-soleus': { target: 'calves', label: '小腿' },
  'adductor': { target: 'adductors', label: '内收肌' },
  'abductors': { target: 'abductors', label: '外展肌' },
  'neck': { category: 'neck', label: '颈部' },
}

export function mapMuscleName(raw: string): Muscle[] {
  return MUSCLE_TO_SVG[raw.toLowerCase().trim()] ?? []
}

export function exerciseToSvgMuscles(exercise: Exercise, includeSecondary = true): Muscle[] {
  const set = new Set<Muscle>()
  for (const m of mapMuscleName(exercise.target)) set.add(m)
  if (includeSecondary) {
    for (const m of mapMuscleName(exercise.muscle_group)) set.add(m)
    for (const sec of exercise.secondary_muscles) {
      for (const m of mapMuscleName(sec)) set.add(m)
    }
  }
  return [...set]
}

export function buildHighlighterData(
  items: Array<{ exercise: Exercise; frequency?: number }>,
  includeSecondary = true,
): IExerciseData[] {
  return items
    .map(({ exercise, frequency = 1 }) => ({
      name: exercise.name_zh,
      muscles: exerciseToSvgMuscles(exercise, includeSecondary),
      frequency,
    }))
    .filter((entry) => entry.muscles.length > 0)
}
