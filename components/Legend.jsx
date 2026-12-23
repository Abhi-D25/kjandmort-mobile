import { HEAT_RAMP, UNVISITED_FILL } from './shared'

const STEPS = [UNVISITED_FILL, ...HEAT_RAMP]

// Inline key for the map colors, shown while the bottom sheet is at Peek
export default function Legend() {
  return (
    <div role="img" aria-label="Map colors run from pale for no visits to dark brown for 5 or more" className="flex items-center gap-2 text-meta text-ink/70">
      <span>Visits</span>
      <span className="flex flex-1 gap-1">
        {STEPS.map((color, count) => (
          <span key={color} className="flex-1 text-center">
            <span className="block h-3 rounded-full border border-coast" style={{ backgroundColor: color }} />
            {count === STEPS.length - 1 ? `${count}+` : count}
          </span>
        ))}
      </span>
    </div>
  )
}
