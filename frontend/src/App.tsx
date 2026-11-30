import { useEffect, useState } from 'react'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import { pgforgeApi, type ProblemSummary } from './api/pgforgeApi'
import { SchemaSidebar } from './components/SchemaSidebar'
import { SqlWorkspace } from './components/SqlWorkspace'

export default function App() {
  const [problems, setProblems] = useState<ProblemSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState(290)
  const [resizingSidebar, setResizingSidebar] = useState(false)

  useEffect(() => {
    pgforgeApi.getProblems()
      .then((items) => {
        setProblems(items)
        setSelectedId(items[0]?.id ?? null)
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Could not load problems'))
  }, [])

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center bg-forge-950 p-6 text-rose-200">
        <div className="flex max-w-lg items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/5 p-5">
          <AlertCircle className="mt-0.5 shrink-0" size={18} />
          <div><h1 className="mb-1 font-semibold">Could not connect to PGForge</h1><p className="text-sm text-rose-200/70">{error}</p></div>
        </div>
      </div>
    )
  }

  if (problems.length === 0) {
    return (
      <div className="grid min-h-screen place-items-center bg-forge-950 text-slate-400">
        <span className="flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={16} /> Loading PGForge…</span>
      </div>
    )
  }

  return (
    <div className={`flex h-screen min-w-[760px] overflow-hidden bg-forge-950 text-slate-100 ${resizingSidebar ? 'select-none' : ''}`}>
      <SchemaSidebar problems={problems} selectedId={selectedId} onSelect={setSelectedId} width={sidebarWidth} />
      <div
        aria-label="Resize problem sidebar"
        aria-orientation="vertical"
        aria-valuemax={460}
        aria-valuemin={220}
        aria-valuenow={sidebarWidth}
        className="group relative z-10 w-1.5 shrink-0 cursor-col-resize touch-none bg-white/[0.03] hover:bg-forge-accent/30 focus-visible:outline focus-visible:outline-1 focus-visible:outline-forge-accent"
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') setSidebarWidth((width) => Math.max(220, width - 16))
          if (event.key === 'ArrowRight') setSidebarWidth((width) => Math.min(460, width + 16))
        }}
        onPointerCancel={() => setResizingSidebar(false)}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          setResizingSidebar(true)
        }}
        onPointerMove={(event) => {
          if (resizingSidebar) {
            setSidebarWidth(Math.min(460, Math.max(220, event.clientX)))
          }
        }}
        onPointerUp={(event) => {
          setResizingSidebar(false)
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId)
          }
        }}
        role="separator"
        tabIndex={0}
        title="Drag to resize the problem sidebar"
      >
        <span className="absolute inset-y-0 left-0.5 w-px bg-slate-700 transition group-hover:bg-forge-accent" />
      </div>
      <SqlWorkspace problemId={selectedId} />
    </div>
  )
}
