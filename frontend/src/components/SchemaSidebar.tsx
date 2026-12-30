import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Database } from 'lucide-react'
import { pgforgeApi, type ProblemSummary, type SchemaSummary } from '../api/pgforgeApi'
import { getSolvedProblemIds, subscribeToSolvedProblems } from '../state/solvedProblems'

interface SchemaSidebarProps {
  problems: ProblemSummary[]
  selectedId: string | null
  onSelect: (id: string) => void
  width: number
}

const SCHEMA_FILTER_KEY = 'pgforge.schema-filter'
const ALL_SCHEMAS = 'all'

const difficultyStyles: Record<string, string> = {
  Easy: 'bg-emerald-400/10 text-emerald-300',
  Medium: 'bg-amber-400/10 text-amber-300',
  Hard: 'bg-rose-400/10 text-rose-300',
}

const naturalOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

const sectionKey = (schemaName: string, section: string) => `${schemaName}/${section}`

function readSchemaFilter(): string {
  try {
    return window.localStorage.getItem(SCHEMA_FILTER_KEY) ?? ALL_SCHEMAS
  } catch {
    return ALL_SCHEMAS
  }
}

export function SchemaSidebar({ problems, selectedId, onSelect, width }: SchemaSidebarProps) {
  const [schemas, setSchemas] = useState<SchemaSummary[]>([])
  const [schemaFilter, setSchemaFilter] = useState(readSchemaFilter)
  const [closedSections, setClosedSections] = useState<Record<string, boolean>>({})
  const [solvedProblemIds, setSolvedProblemIds] = useState(getSolvedProblemIds)

  const selectedProblem = problems.find((problem) => problem.id === selectedId) ?? null
  const selectedSection = selectedProblem ? sectionKey(selectedProblem.schema, selectedProblem.section) : null

  useEffect(() => {
    pgforgeApi.getSchemas()
      .then(setSchemas)
      .catch((error: unknown) => console.error('Unable to load the PGForge schema list.', error))
  }, [])

  // Make sure the selected problem is never hidden inside a collapsed section.
  useEffect(() => {
    if (selectedSection) setClosedSections((current) => ({ ...current, [selectedSection]: false }))
  }, [selectedId, selectedSection])

  useEffect(() => subscribeToSolvedProblems(() => {
    setSolvedProblemIds(getSolvedProblemIds())
  }), [])

  const activeFilter = schemas.some((item) => item.name === schemaFilter) ? schemaFilter : ALL_SCHEMAS

  const groupedProblems = useMemo(() => {
    const groups = new Map<string, Map<string, ProblemSummary[]>>()
    for (const problem of problems) {
      if (activeFilter !== ALL_SCHEMAS && problem.schema !== activeFilter) continue
      const sections = groups.get(problem.schema) ?? new Map<string, ProblemSummary[]>()
      sections.set(problem.section, [...(sections.get(problem.section) ?? []), problem])
      groups.set(problem.schema, sections)
    }
    return [...groups.entries()]
      .sort(([left], [right]) => naturalOrder.compare(left, right))
      .map(([schemaName, sections]) => ({
        schemaName,
        sections: [...sections.entries()].sort(([left], [right]) => naturalOrder.compare(left, right)),
      }))
  }, [problems, activeFilter])

  function chooseSchemaFilter(value: string) {
    setSchemaFilter(value)
    try {
      window.localStorage.setItem(SCHEMA_FILTER_KEY, value)
    } catch (error) {
      console.error('Unable to persist the PGForge schema filter.', error)
    }
  }

  function toggleSection(key: string) {
    setClosedSections((current) => ({ ...current, [key]: !current[key] }))
  }

  return (
    <aside className="flex h-full shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-forge-950" style={{ width }}>
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-forge-accent/15 text-forge-accent">
          <Database size={19} />
        </div>
        <div>
          <div className="font-semibold tracking-wide text-white">PGForge</div>
          <div className="text-[11px] text-slate-500">SQL practice workspace</div>
        </div>
      </div>

      <div className="px-3 py-5">
        <div className="mb-3 px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Problem set</div>
        {schemas.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-1.5 px-2" role="group" aria-label="Filter problems by schema">
            {[{ name: ALL_SCHEMAS, problemCount: problems.length }, ...schemas].map((item) => (
              <button
                aria-pressed={activeFilter === item.name}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  activeFilter === item.name
                    ? 'border-forge-accent/40 bg-forge-accent/15 text-forge-accent'
                    : 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
                key={item.name}
                onClick={() => chooseSchemaFilter(item.name)}
              >
                {titleCase(item.name)} <span className="opacity-60">{item.problemCount}</span>
              </button>
            ))}
          </div>
        )}
        {groupedProblems.map(({ schemaName, sections }) => (
          <div className="mb-5" key={schemaName}>
            <div className="mb-1 px-2 text-xs font-semibold text-forge-mint">{titleCase(schemaName)}</div>
            {sections.map(([section, items]) => {
              const key = sectionKey(schemaName, section)
              const open = !closedSections[key]
              return (
                <section className="mb-2" key={key}>
                  <button
                    aria-expanded={open}
                    className="mb-1 flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs font-medium text-slate-400 hover:bg-white/5"
                    onClick={() => toggleSection(key)}
                  >
                    {open ? <ChevronDown className="shrink-0" size={13} /> : <ChevronRight className="shrink-0" size={13} />}
                    <span className="min-w-0 flex-1">{section}</span>
                    <span className="text-slate-600">{items.length}</span>
                  </button>
                  {open && items.map((problem) => (
                    <button
                      aria-current={selectedId === problem.id ? 'true' : undefined}
                      className={`mb-1 flex w-full items-start gap-2 rounded-lg px-2 py-2.5 text-left text-sm transition ${
                        selectedId === problem.id ? 'bg-forge-800 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                      }`}
                      key={problem.id}
                      onClick={() => onSelect(problem.id)}
                    >
                      <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${
                        selectedId === problem.id ? 'bg-forge-accent' : 'bg-slate-600'
                      }`} />
                      <span className="min-w-0 flex-1 leading-5">{problem.title}</span>
                      <span className="mt-0.5 flex shrink-0 items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                          difficultyStyles[problem.difficulty] ?? 'bg-white/5 text-slate-400'
                        }`}>{problem.difficulty}</span>
                        {solvedProblemIds.includes(problem.id) && (
                          <CheckCircle2 className="text-emerald-400" size={14} aria-label="Solved" />
                        )}
                      </span>
                    </button>
                  ))}
                </section>
              )
            })}
          </div>
        ))}
      </div>

    </aside>
  )
}
