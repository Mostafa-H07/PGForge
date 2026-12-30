import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Eye, EyeOff, LoaderCircle, Table2 } from 'lucide-react'
import { pgforgeApi, type QueryResultTable, type TableSchema } from '../api/pgforgeApi'

const PREVIEW_ROWS = 10

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/** Tables, columns and row previews for one schema. */
export function SchemaBrowser({ activeSchema }: { activeSchema: string }) {
  const [schema, setSchema] = useState<TableSchema[]>([])
  const [schemaOpen, setSchemaOpen] = useState(true)
  const [openTables, setOpenTables] = useState<Record<string, boolean>>({})
  const [schemaError, setSchemaError] = useState<string | null>(null)
  const [previewTable, setPreviewTable] = useState<string | null>(null)
  const [previewResult, setPreviewResult] = useState<QueryResultTable | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const previewRequestId = useRef(0)

  useEffect(() => {
    setSchema([])
    setSchemaError(null)
    setOpenTables({})
    previewRequestId.current += 1
    setPreviewTable(null)
    setPreviewResult(null)
    setPreviewError(null)
    setPreviewLoading(false)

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
    <div className="mt-6 border-t border-white/10 pt-4">
      <button
        className="flex w-full items-center gap-2 px-2 py-2 text-left text-xs font-bold uppercase tracking-[0.16em] text-slate-400"
        onClick={() => setSchemaOpen((open) => !open)}
      >
        {schemaOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {titleCase(activeSchema)} schema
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
  )
}
