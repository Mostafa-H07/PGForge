import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Database, Eye, EyeOff, LoaderCircle, Table2 } from 'lucide-react'
import { pgforgeApi, type ProblemSummary, type QueryResultTable, type SchemaSummary, type TableSchema } from '../api/pgforgeApi'
import { getSolvedProblemIds, subscribeToSolvedProblems } from '../state/solvedProblems'

interface SchemaSidebarProps {
  problems: ProblemSummary[]
  selectedId: string | null
  onSelect: (id: string) => void
  width: number
}

const SCHEMA_FILTER_KEY = 'pgforge.schema-filter'
const ALL_SCHEMAS = 'all'
const PREVIEW_ROWS = 10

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
  const [schema, setSchema] = useState<TableSchema[]>([])
  const [schemaOpen, setSchemaOpen] = useState(true)
  const [openTables, setOpenTables] = useState<Record<string, boolean>>({})
  const [schemaError, setSchemaError] = useState<string | null>(null)
  const [previewTable, setPreviewTable] = useState<string | null>(null)
  const [previewResult, setPreviewResult] = useState<QueryResultTable | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const previewRequestId = useRef(0)
  const [solvedProblemIds, setSolvedProblemIds] = useState(getSolvedProblemIds)

  const selectedProblem = problems.find((problem) => problem.id === selectedId) ?? null
  const activeSchema = selectedProblem?.schema ?? null
  const selectedSection = selectedProblem ? sectionKey(selectedProblem.schema, selectedProblem.section) : null

  useEffect(() => {
    pgforgeApi.getSchemas()
      .then(setSchemas)
      .catch((error: unknown) => console.error('Unable to load the PGForge schema list.', error))
  }, [])

  useEffect(() => {
    setSchema([])
    setSchemaError(null)
    setOpenTables({})
    if (!activeSchema) return

    let active = true
    pgforgeApi.getSchema(activeSchema)
      .then((tables) => {
        if (active) setSchema(tables)
      })
      .catch((error: unknown) => {
        if (active) setSchemaError(error instanceof Error ? error.message : 'Unable to load schema')
      })
    return () => { active = false }
  }, [activeSchema])

  // Make sure the selected problem is never hidden inside a collapsed section.
  useEffect(() => {
    if (selectedSection) setClosedSections((current) => ({ ...current, [selectedSection]: false }))
  }, [selectedId, selectedSection])

  useEffect(() => {
    previewRequestId.current += 1
    setPreviewTable(null)
    setPreviewResult(null)
    setPreviewError(null)
    setPreviewLoading(false)
  }, [activeSchema])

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

  function toggleTable(tableName: string) {
    setOpenTables((current) => ({ ...current, [tableName]: !current[tableName] }))
  }

  async function togglePreview(tableName: string) {
    if (previewTable === tableName) {
      previewRequestId.current += 1
      setPreviewTable(null)
      setPreviewResult(null)
      setPreviewError(null)
      return
    }

    if (!activeSchema) return
    const requestId = ++previewRequestId.current
    setPreviewTable(tableName)
    setPreviewResult(null)
    setPreviewError(null)
    setPreviewLoading(true)
    try {
      const preview = await pgforgeApi.previewTable(activeSchema, tableName, PREVIEW_ROWS)
      if (previewRequestId.current === requestId) setPreviewResult(preview)
    } catch (error) {
      if (previewRequestId.current === requestId) {
        setPreviewError(error instanceof Error ? error.message : 'Unable to preview table data.')
      }
    } finally {
      if (previewRequestId.current === requestId) setPreviewLoading(false)
    }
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

      <div className="mt-auto border-t border-white/10 px-3 py-4">
        <button
          className="flex w-full items-center gap-2 px-2 py-2 text-left text-xs font-bold uppercase tracking-[0.16em] text-slate-400"
          onClick={() => setSchemaOpen((open) => !open)}
        >
          {schemaOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {activeSchema ? `${titleCase(activeSchema)} schema` : 'Schema'}
          <span className="ml-auto rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-500">LIVE</span>
        </button>
        {schemaOpen && (
          <div className="mt-2">
            {schemaError && <p className="px-2 py-2 text-xs text-rose-300">{schemaError}</p>}
            {!schemaError && schema.length === 0 && <p className="px-2 py-2 text-xs text-slate-500">Loading tables…</p>}
            {schema.map((table) => (
              <div key={table.tableName}>
                <div className="group flex items-center rounded-md hover:bg-white/5">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-xs text-slate-300"
                    onClick={() => toggleTable(table.tableName)}
                  >
                    {openTables[table.tableName] ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <Table2 size={13} className="text-forge-mint" />
                    <span className="truncate">{table.tableName}</span>
                  </button>
                  <button
                    aria-label={`${previewTable === table.tableName ? 'Close' : 'Preview'} ${table.tableName} data`}
                    className="mr-1 rounded p-1 text-slate-500 opacity-60 transition hover:bg-white/10 hover:text-forge-mint group-hover:opacity-100"
                    onClick={() => void togglePreview(table.tableName)}
                    title={`Preview the first ${PREVIEW_ROWS} rows`}
                  >
                    {previewTable === table.tableName ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
                {openTables[table.tableName] && (
                  <ul className="mb-2 ml-8 border-l border-white/10 pl-3">
                    {table.columns.map((column) => (
                      <li className="flex justify-between gap-2 py-1 text-[11px]" key={column.columnName}>
                        <span className="flex min-w-0 items-center gap-1.5 text-slate-400">
                          <span className="truncate">{column.columnName}</span>
                          {column.isPrimaryKey && (
                            <span className="shrink-0 rounded bg-forge-accent/15 px-1 text-[9px] font-semibold text-forge-accent" title="Primary key">PK</span>
                          )}
                          {column.foreignKey && (
                            <span className="shrink-0 rounded bg-forge-mint/15 px-1 text-[9px] font-semibold text-forge-mint" title={`References ${column.foreignKey}`}>FK</span>
                          )}
                        </span>
                        <span className="shrink-0 text-slate-600">{column.dataType}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {previewTable === table.tableName && (
                  <div className="mb-2 ml-2 rounded-lg border border-white/10 bg-forge-900/80 p-2">
                    <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <span>First {PREVIEW_ROWS} rows</span>
                      {previewLoading && <LoaderCircle size={12} className="animate-spin" />}
                    </div>
                    {previewError && <p className="text-[11px] leading-4 text-rose-300">{previewError}</p>}
                    {!previewError && previewLoading && <p className="text-[11px] text-slate-500">Loading preview…</p>}
                    {!previewError && !previewLoading && previewResult && (
                      previewResult.rows.length === 0
                        ? <p className="text-[11px] text-slate-500">This table has no rows.</p>
                        : <div className="max-h-40 overflow-auto">
                          <table className="min-w-full text-left text-[10px]">
                            <thead className="sticky top-0 bg-forge-900">
                              <tr>{previewResult.columns.map((column, index) => (
                                <th className="px-2 py-1.5 font-semibold text-slate-400" key={`${column}-${index}`}>{column}</th>
                              ))}</tr>
                            </thead>
                            <tbody>
                              {previewResult.rows.map((row, rowIndex) => (
                                <tr className="border-t border-white/5" key={rowIndex}>
                                  {row.map((value, columnIndex) => (
                                    <td className="max-w-28 truncate px-2 py-1.5 font-mono text-slate-300" key={columnIndex}>
                                      {value === null
                                        ? <span className="rounded bg-slate-700/70 px-1 py-0.5 font-semibold tracking-wide text-slate-300">NULL</span>
                                        : value}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
