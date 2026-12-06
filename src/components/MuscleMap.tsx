import { useState } from 'react'
import Model, { type IExerciseData, type IMuscleStats, type Muscle } from 'react-body-highlighter'
import { SVG_MUSCLE_LABEL_ZH } from '../lib/muscleMap'

interface MuscleMapProps {
  data?: IExerciseData[]
  onSelectMuscle?: (muscle: Muscle) => void
  compact?: boolean
  caption?: string
}

const HIGHLIGHT_PALETTE = ['#38bdf8', '#0284c7', '#f59e0b', '#ef4444']

export default function MuscleMap({ data = [], onSelectMuscle, compact = false, caption }: MuscleMapProps) {
  const [selectedHint, setSelectedHint] = useState<string>('')

  const handleClick = ({ muscle, data: muscleData }: IMuscleStats) => {
    const label = SVG_MUSCLE_LABEL_ZH[muscle] ?? muscle
    const countText = muscleData?.frequency ? `（涉及 ${muscleData.frequency} 组/次）` : ''
    setSelectedHint(`${label}${countText}`)
    onSelectMuscle?.(muscle)
  }

  return (
    <div className={'muscle-map' + (compact ? ' muscle-map--compact' : '')}>
      <div className="muscle-map__models">
        <div className="muscle-map__side">
          <span className="mono-label">正面 · FRONT</span>
          <Model
            type="anterior"
            data={data}
            bodyColor="#d9d5cc"
            highlightedColors={HIGHLIGHT_PALETTE}
            onClick={handleClick}
            style={{ width: '100%', maxWidth: compact ? '130px' : '165px', cursor: onSelectMuscle ? 'pointer' : 'default' }}
          />
        </div>
        <div className="muscle-map__side">
          <span className="mono-label">背面 · BACK</span>
          <Model
            type="posterior"
            data={data}
            bodyColor="#d9d5cc"
            highlightedColors={HIGHLIGHT_PALETTE}
            onClick={handleClick}
            style={{ width: '100%', maxWidth: compact ? '130px' : '165px', cursor: onSelectMuscle ? 'pointer' : 'default' }}
          />
        </div>
      </div>
      {(selectedHint || caption) && (
        <p className="muscle-map__caption">
          {selectedHint ? `已点击：${selectedHint}` : caption}
        </p>
      )}
    </div>
  )
}
