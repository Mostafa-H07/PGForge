import { useState } from 'react'

interface SplitterProps {
  /** Size of the first panel, as a percentage of the container. */
  value: number
  min: number
  max: number
  defaultValue: number
  /** "columns" puts the panels side by side, "rows" stacks them. */
  direction: 'columns' | 'rows'
  label: string
  onChange: (value: number) => void
}

/** Draggable divider between two sibling panels. Double-click restores the default size. */
export function Splitter({ value, min, max, defaultValue, direction, label, onChange }: SplitterProps) {
  const [dragging, setDragging] = useState(false)
  const columns = direction === 'columns'
  const clamp = (next: number) => Math.min(max, Math.max(min, next))

  return (
    <div
      aria-label={label}
      aria-orientation={columns ? 'vertical' : 'horizontal'}
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={Math.round(value)}
      className={`group flex shrink-0 touch-none select-none items-center justify-center focus-visible:outline focus-visible:outline-1 focus-visible:outline-forge-accent ${
        columns ? 'w-2 cursor-col-resize' : 'h-2 cursor-row-resize'
      }`}
      onDoubleClick={() => onChange(defaultValue)}
      onKeyDown={(event) => {
        const back = columns ? 'ArrowLeft' : 'ArrowUp'
        const forward = columns ? 'ArrowRight' : 'ArrowDown'
        if (event.key !== back && event.key !== forward) return
        event.preventDefault()
        onChange(clamp(value + (event.key === forward ? 3 : -3)))
      }}
      onLostPointerCapture={() => setDragging(false)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
      }}
      onPointerMove={(event) => {
        const bounds = dragging ? event.currentTarget.parentElement?.getBoundingClientRect() : null
        if (!bounds) return
        const ratio = columns
          ? (event.clientX - bounds.left) / bounds.width
          : (event.clientY - bounds.top) / bounds.height
        onChange(clamp(ratio * 100))
      }}
      onPointerUp={() => setDragging(false)}
      role="separator"
      tabIndex={0}
      title="Drag to resize, double-click to reset"
    >
      <span className={`rounded-full transition-colors ${columns ? 'h-8 w-0.5' : 'h-0.5 w-8'} ${
        dragging ? 'bg-forge-accent' : 'bg-slate-600 group-hover:bg-forge-accent'
      }`} />
    </div>
  )
}
