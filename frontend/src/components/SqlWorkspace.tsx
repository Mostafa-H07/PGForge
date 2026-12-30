import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor, languages as MonacoLanguages } from 'monaco-editor'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Eye, LoaderCircle, PanelLeftClose, PanelLeftOpen, Play, RotateCcw, Send } from 'lucide-react'
import { pgforgeApi, type GradeResponse, type ProblemDetail, type QueryResultTable, type ReferenceSolution, type ResultRow, type TableSchema } from '../api/pgforgeApi'
import { clearDraft, loadDraft, saveDraft } from '../state/drafts'
import { Splitter } from './Splitter'
import { SchemaBrowser } from './SchemaBrowser'

interface SqlWorkspaceProps {
  problemId: string | null
}

type ResultTab = 'your' | 'expected' | 'traps'
type InfoTab = 'description' | 'solution'

const LAYOUT_KEY = 'pgforge.workspace-layout'
const INFO_COLLAPSED_KEY = 'pgforge.info-collapsed'
const DEFAULT_LAYOUT = { info: 38, editor: 60 }

function readLayout(): typeof DEFAULT_LAYOUT {
  try {
    const stored = JSON.parse(window.localStorage.getItem(LAYOUT_KEY) ?? '{}') as Partial<typeof DEFAULT_LAYOUT>
    const size = (value: unknown, fallback: number) =>
      typeof value === 'number' && value >= 15 && value <= 85 ? value : fallback
    return { info: size(stored.info, DEFAULT_LAYOUT.info), editor: size(stored.editor, DEFAULT_LAYOUT.editor) }
  } catch {
    return DEFAULT_LAYOUT
  }
}

const difficultyStyles: Record<string, string> = {
  Easy: 'bg-emerald-400/10 text-emerald-300',
  Medium: 'bg-amber-400/10 text-amber-300',
  Hard: 'bg-rose-400/10 text-rose-300',
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      aria-pressed={active}
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium ${
        active ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

const DRAFT_DEBOUNCE_MS = 400
const MARKER_OWNER = 'pgforge'

const sqlKeywords = new Set([
  'ALL', 'AND', 'ANY', 'AS', 'ASC', 'AVG', 'BETWEEN', 'BY', 'CASE', 'CAST', 'COALESCE', 'COUNT',
  'CROSS', 'CURRENT', 'DATE', 'DENSE_RANK', 'DESC', 'DISTINCT', 'ELSE', 'END', 'EXCEPT', 'EXISTS',
  'EXTRACT', 'FALSE', 'FILTER', 'FIRST', 'FOLLOWING', 'FROM', 'FULL', 'GROUP', 'HAVING', 'IN',
  'INNER', 'INTERSECT', 'INTERVAL', 'IS', 'JOIN', 'LAG', 'LAST', 'LATERAL', 'LEAD', 'LEFT', 'LIKE',
  'LIMIT', 'MAX', 'MIN', 'NATURAL', 'NOT', 'NULL', 'NULLIF', 'NULLS', 'OFFSET', 'ON', 'OR', 'ORDER',
  'OUTER', 'OVER', 'PARTITION', 'PRECEDING', 'RANGE', 'RANK', 'RECURSIVE', 'RIGHT', 'ROUND', 'ROW',
  'ROWS', 'ROW_NUMBER', 'SELECT', 'SOME', 'SUM', 'THEN', 'TRUE', 'UNBOUNDED', 'UNION', 'USING',
  'VALUES', 'WHEN', 'WHERE', 'WITH',
])

const templateFor = (problem: ProblemDetail) => `-- ${problem.title}\nSELECT *\nFROM ${problem.schema}.`

function isSqlCodePosition(sql: string, endOffset: number) {
  let state: 'code' | 'single-quote' | 'double-quote' | 'line-comment' | 'block-comment' | 'dollar-quote' = 'code'
  let dollarTag = ''
  let blockDepth = 0

  for (let index = 0; index < endOffset; index += 1) {
    const current = sql[index]
    const next = sql[index + 1]

    if (state === 'single-quote') {
      if (current === "'" && next === "'") index += 1
      else if (current === "'") state = 'code'
      continue
    }
    if (state === 'double-quote') {
      if (current === '"' && next === '"') index += 1
      else if (current === '"') state = 'code'
      continue
    }
    if (state === 'line-comment') {
      if (current === '\n') state = 'code'
      continue
    }
    if (state === 'block-comment') {
      if (current === '/' && next === '*') {
        blockDepth += 1
        index += 1
      } else if (current === '*' && next === '/') {
        blockDepth -= 1
        index += 1
        if (blockDepth === 0) state = 'code'
      }
      continue
    }
    if (state === 'dollar-quote') {
      if (sql.startsWith(dollarTag, index)) {
        index += dollarTag.length - 1
        state = 'code'
      }
      continue
    }

    if (current === '-' && next === '-') {
      state = 'line-comment'
      index += 1
    } else if (current === '/' && next === '*') {
      state = 'block-comment'
      blockDepth = 1
      index += 1
    } else if (current === "'") {
      state = 'single-quote'
    } else if (current === '"') {
      state = 'double-quote'
    } else if (current === '$') {
      const match = sql.slice(index, endOffset).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/)
      if (match) {
        dollarTag = match[0]
        state = 'dollar-quote'
        index += dollarTag.length - 1
      }
    }
  }

  return state === 'code'
}

function ResultNull() {
  return <span className="rounded bg-slate-700/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-300">NULL</span>
}

function ResultTable({ result }: { result: QueryResultTable }) {
  if (result.columns.length === 0) {
    return <div className="p-5 text-sm text-slate-400">Statement completed. No result columns returned.</div>
  }

  return (
    <div className="h-full overflow-auto">
      <table className="min-w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 bg-forge-900">
          <tr>{result.columns.map((column, index) => (
            <th className="border-b border-white/10 px-4 py-3 font-semibold text-slate-300" key={`${column}-${index}`}>{column}</th>
          ))}</tr>
        </thead>
        <tbody>
          {result.rows.map((row, rowIndex) => (
            <tr className="odd:bg-white/[0.025]" key={rowIndex}>
              {row.map((value, columnIndex) => (
                <td className="border-b border-white/5 px-4 py-2.5 font-mono text-slate-300" key={columnIndex}>
                  {value === null ? <ResultNull /> : value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="border-t border-white/5 px-4 py-2 text-[11px] text-slate-500">{result.rows.length} rows</div>
    </div>
  )
}

function SampleRows({ title, columns, rows }: { title: string; columns: string[]; rows: ResultRow[] }) {
  const [open, setOpen] = useState(false)
  if (rows.length === 0) return null

  return (
    <div className="mt-1.5">
      <button
        aria-expanded={open}
        className="flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white"
        onClick={() => setOpen((current) => !current)}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {title} <span className="text-slate-500">(showing {rows.length})</span>
      </button>
      {open && (
        <div className="mt-1 overflow-x-auto rounded-md border border-white/10">
          <table className="min-w-full text-left text-[11px]">
            <thead>
              <tr>{columns.map((column, index) => (
                <th className="px-3 py-1.5 font-semibold text-slate-400" key={`${column}-${index}`}>{column}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr className="border-t border-white/5" key={rowIndex}>
                  {row.map((value, columnIndex) => (
                    <td className="px-3 py-1 font-mono text-slate-300" key={columnIndex}>
                      {value === null ? <ResultNull /> : value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function MismatchBanner({ result }: { result: GradeResponse }) {
  if (!result.mismatchReason) return null

  const columns = result.expected?.columns ?? result.actual?.columns ?? []
  return (
    <div className="max-h-[110px] shrink-0 overflow-y-auto border-b border-rose-400/20 bg-rose-400/5 px-4 py-2" role="status">
      <p className="flex items-start gap-2 text-xs text-rose-200">
        <AlertTriangle className="mt-0.5 shrink-0" size={13} /> {result.mismatchReason}
      </p>
      <SampleRows title="Missing rows" columns={columns} rows={result.missingRows ?? []} />
      <SampleRows title="Unexpected rows" columns={columns} rows={result.extraRows ?? []} />
    </div>
  )
}

export function SqlWorkspace({ problemId }: SqlWorkspaceProps) {
  const [problem, setProblem] = useState<ProblemDetail | null>(null)
  const [sql, setSql] = useState('')
  const [result, setResult] = useState<GradeResponse | null>(null)
  const [resultVersion, setResultVersion] = useState(0)
  const [activeTab, setActiveTab] = useState<ResultTab>('your')
  const [infoTab, setInfoTab] = useState<InfoTab>('description')
  const [layout, setLayout] = useState(readLayout)
  const [infoCollapsed, setInfoCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(INFO_COLLAPSED_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [referenceMode, setReferenceMode] = useState<'sql' | 'ef'>('sql')
  const [solution, setSolution] = useState<ReferenceSolution | null>(null)
  const [solutionError, setSolutionError] = useState<string | null>(null)
  const [revealingSolution, setRevealingSolution] = useState(false)
  const [schema, setSchema] = useState<TableSchema[]>([])
  const [monaco, setMonaco] = useState<Monaco | null>(null)
  const [busy, setBusy] = useState<'run' | 'submit' | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const currentProblemId = useRef(problemId)
  const pendingDraft = useRef<{ problemId: string; sql: string; timer: number } | null>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
    } catch (error) {
      console.error('Unable to save the PGForge layout.', error)
    }
  }, [layout])

  useEffect(() => {
    try {
      window.localStorage.setItem(INFO_COLLAPSED_KEY, String(infoCollapsed))
    } catch (error) {
      console.error('Unable to save the PGForge layout.', error)
    }
  }, [infoCollapsed])

  useEffect(() => {
    currentProblemId.current = problemId
  }, [problemId])

  const discardPendingDraft = useCallback(() => {
    if (pendingDraft.current) window.clearTimeout(pendingDraft.current.timer)
    pendingDraft.current = null
  }, [])

  const flushDraft = useCallback(() => {
    const pending = pendingDraft.current
    if (!pending) return
    discardPendingDraft()
    saveDraft(pending.problemId, pending.sql)
  }, [discardPendingDraft])

  // Never lose the last keystrokes when leaving a problem or the page.
  useEffect(() => {
    window.addEventListener('pagehide', flushDraft)
    return () => {
      window.removeEventListener('pagehide', flushDraft)
      flushDraft()
    }
  }, [flushDraft, problemId])

  const clearErrorMarkers = useCallback(() => {
    const model = editorRef.current?.getModel()
    if (monaco && model) monaco.editor.setModelMarkers(model, MARKER_OWNER, [])
  }, [monaco])

  useEffect(() => {
    if (!problemId) {
      setProblem(null)
      setSchema([])
      return
    }
    let active = true
    setLoadError(null)
    setResult(null)
    setSchema([])
    setSolution(null)
    setSolutionError(null)
    setActiveTab('your')
    setInfoTab('description')
    pgforgeApi.getProblem(problemId)
      .then((detail) => {
        if (active) {
          setProblem(detail)
          setSql(loadDraft(detail.id) ?? templateFor(detail))
          pgforgeApi.getSchema(detail.schema)
            .then((tables) => {
              if (active) setSchema(tables)
            })
            .catch((error: unknown) => {
              if (active) setLoadError(error instanceof Error ? error.message : 'Unable to load schema completions')
            })
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Unable to load this problem')
      })
    return () => { active = false }
  }, [problemId])

  useEffect(() => {
    if (!monaco || !problem || schema.length === 0) return

    const provider = monaco.languages.registerCompletionItemProvider('sql', {
      triggerCharacters: ['.'],
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position)
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        }
        const textBeforeCursor = model.getValueInRange({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        })
        const beforeCurrentWord = textBeforeCursor.slice(0, Math.max(0, textBeforeCursor.length - word.word.length))
        const completions: MonacoLanguages.CompletionItem[] = []
        const aliases = new Map<string, TableSchema>()

        for (const match of beforeCurrentWord.matchAll(/\b(?:FROM|JOIN)\s+(?:[\w"]+\.)?("?[\w]+"?)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?/gi)) {
          const tableName = match[1].replace(/"/g, '')
          const possibleAlias = match[2]
          const table = schema.find((candidate) => candidate.tableName.toLowerCase() === tableName.toLowerCase())
          if (!table) continue
          aliases.set(table.tableName.toLowerCase(), table)
          if (possibleAlias && !/^(WHERE|JOIN|LEFT|RIGHT|FULL|INNER|OUTER|ON|GROUP|ORDER|LIMIT|HAVING|UNION)$/i.test(possibleAlias)) {
            aliases.set(possibleAlias.toLowerCase(), table)
          }
        }

        const qualifier = beforeCurrentWord.match(/(?:^|[\s,(])("?[\w]+"?)\s*\.\s*$/)?.[1]?.replace(/"/g, '')
        if (qualifier) {
          const table = aliases.get(qualifier.toLowerCase()) ?? schema.find(
            (candidate) => candidate.tableName.toLowerCase() === qualifier.toLowerCase(),
          )
          if (table) {
            for (const column of table.columns) {
              completions.push({
                label: column.columnName,
                kind: monaco.languages.CompletionItemKind.Field,
                detail: `${table.tableName} column`,
                insertText: column.columnName,
                range,
              })
            }
          } else if (qualifier.toLowerCase() === problem.schema.toLowerCase()) {
            for (const candidate of schema) {
              completions.push({
                label: candidate.tableName,
                kind: monaco.languages.CompletionItemKind.Class,
                detail: `${problem.schema} table`,
                insertText: candidate.tableName,
                range,
              })
            }
          }
        } else {
          const fromOrJoin = /\b(?:FROM|JOIN)\s+(?:[\w"]+\.)?[\w"]*$/i.test(beforeCurrentWord)
          if (fromOrJoin) {
            for (const table of schema) {
              completions.push({
                label: table.tableName,
                kind: monaco.languages.CompletionItemKind.Class,
                detail: `${problem.schema} table`,
                insertText: table.tableName,
                range,
              })
            }
          }

          const columns = new Map<string, string>()
          for (const table of aliases.values()) {
            for (const column of table.columns) {
              if (!columns.has(column.columnName.toLowerCase())) {
                columns.set(column.columnName.toLowerCase(), `${table.tableName} column`)
              }
            }
          }
          for (const [columnName, detail] of columns) {
            completions.push({
              label: columnName,
              kind: monaco.languages.CompletionItemKind.Field,
              detail,
              insertText: columnName,
              range,
            })
          }
        }

        const keywordCompletions = [
          'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT JOIN', 'INNER JOIN', 'ON', 'GROUP BY',
          'HAVING', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET', 'AS', 'DISTINCT', 'AND',
          'OR', 'NOT', 'IS NULL', 'IS NOT NULL', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
          'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'EXISTS', 'IN', 'UNION', 'EXCEPT', 'INTERSECT',
          'LATERAL', 'RECURSIVE', 'ANY', 'SOME', 'CROSS', 'NATURAL', 'USING', 'FILTER', 'ROWS',
          'RANGE', 'PRECEDING', 'FOLLOWING', 'UNBOUNDED', 'CURRENT', 'ROW', 'NULLS', 'FIRST', 'LAST',
          'VALUES', 'TRUE', 'FALSE', 'INTERVAL', 'DATE', 'ROUND', 'COALESCE', 'NULLIF', 'RANK',
          'DENSE_RANK', 'ROW_NUMBER', 'LAG', 'LEAD', 'EXTRACT',
        ]
        for (const keyword of keywordCompletions) {
          completions.push({
            label: keyword,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: keyword,
            range,
          })
        }

        return { suggestions: completions }
      },
    })
    return () => {
      provider.dispose()
    }
  }, [monaco, problem, schema])

  const beforeMount = useCallback((monacoInstance: Monaco) => {
    monacoInstance.editor.defineTheme('pgforge-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: 'F6A85F', fontStyle: 'bold' },
        { token: 'keyword.sql', foreground: 'F6A85F', fontStyle: 'bold' },
        { token: 'operator', foreground: 'CBD5E1' },
        { token: 'operator.sql', foreground: 'CBD5E1' },
        { token: 'predefined', foreground: '67D8C0' },
        { token: 'predefined.sql', foreground: '67D8C0' },
        { token: 'string', foreground: 'A5D6A7' },
        { token: 'string.sql', foreground: 'A5D6A7' },
        { token: 'number', foreground: 'F8C471' },
        { token: 'number.sql', foreground: 'F8C471' },
        { token: 'comment', foreground: '718096', fontStyle: 'italic' },
      ],
      colors: {
        'editor.background': '#10151D',
        'editor.foreground': '#D7DEE8',
        'editorLineNumber.foreground': '#64748B',
        'editorLineNumber.activeForeground': '#CBD5E1',
        'editorCursor.foreground': '#F6A85F',
        'editor.selectionBackground': '#F6A85F33',
        'editor.lineHighlightBackground': '#FFFFFF08',
      },
    })
    monacoInstance.editor.setTheme('pgforge-dark')
    setMonaco(monacoInstance)
  }, [])

  const onMount: OnMount = useCallback((editor) => {
    editorRef.current = editor
    editor.onDidChangeModelContent(({ changes }) => {
      if (changes.length !== 1 || !/^[\s,;()[\]{}.=<>!+\-*/%|&:]+$/.test(changes[0].text)) return
      const typedText = changes[0].text
      queueMicrotask(() => {
        const model = editor.getModel()
        const position = editor.getPosition()
        if (!model || !position) return
        const cursorOffset = model.getOffsetAt(position)
        const tokenEnd = cursorOffset - typedText.length
        if (tokenEnd <= 0) return

        const beforeDelimiter = model.getValue().slice(0, tokenEnd)
        const token = beforeDelimiter.match(/[A-Za-z_][A-Za-z0-9_$]*$/)
        if (!token || !sqlKeywords.has(token[0].toUpperCase())) return
        const startOffset = tokenEnd - token[0].length
        if (!isSqlCodePosition(model.getValue(), startOffset)) return

        const start = model.getPositionAt(startOffset)
        const end = model.getPositionAt(tokenEnd)
        editor.executeEdits('pgforge-keyword-case', [{
          range: {
            startLineNumber: start.lineNumber,
            startColumn: start.column,
            endLineNumber: end.lineNumber,
            endColumn: end.column,
          },
          text: token[0].toUpperCase(),
        }])
      })
    })
  }, [])

  const revealSolution = useCallback(async () => {
    if (!problem || revealingSolution) return
    setRevealingSolution(true)
    setSolutionError(null)
    try {
      setSolution(await pgforgeApi.getSolution(problem.id))
    } catch (error) {
      setSolutionError(error instanceof Error ? error.message : 'Unable to load the reference solution')
    } finally {
      setRevealingSolution(false)
    }
  }, [problem, revealingSolution])

  function handleSqlChange(value: string | undefined) {
    const next = value ?? ''
    setSql(next)
    clearErrorMarkers()
    if (!problem) return

    discardPendingDraft()
    const timer = window.setTimeout(flushDraft, DRAFT_DEBOUNCE_MS)
    pendingDraft.current = { problemId: problem.id, sql: next, timer }
  }

  function resetToTemplate() {
    if (!problem) return
    discardPendingDraft()
    clearDraft(problem.id)
    clearErrorMarkers()
    setSql(templateFor(problem))
  }

  const markError = useCallback((position: number, executedSql: string) => {
    const model = editorRef.current?.getModel()
    // Skip the marker if the text changed while the query was running.
    if (!monaco || !model || model.getValue() !== executedSql) return

    const start = model.getPositionAt(position - 1)
    const word = model.getWordAtPosition(start)
    monaco.editor.setModelMarkers(model, MARKER_OWNER, [{
      severity: monaco.MarkerSeverity.Error,
      message: 'PostgreSQL reported the error here.',
      startLineNumber: start.lineNumber,
      startColumn: start.column,
      endLineNumber: start.lineNumber,
      endColumn: Math.max(word?.endColumn ?? 0, start.column + 1),
    }])
  }, [monaco])

  const execute = useCallback(async (mode: 'run' | 'submit') => {
    if (!problem || busy) return
    setBusy(mode)
    setActiveTab('your')
    clearErrorMarkers()
    const isCurrent = () => currentProblemId.current === problem.id
    try {
      const response = mode === 'run'
        ? await pgforgeApi.run(problem.id, sql)
        : await pgforgeApi.submit(problem.id, sql)
      if (!isCurrent()) return
      setResult(response)
      setResultVersion((version) => version + 1)
      if (response.errorPosition) markError(response.errorPosition, sql)
      if (mode === 'submit' && response.passed) {
        setSolution({
          referenceSql: response.referenceSql ?? '',
          efCoreReference: response.efCoreReference ?? '',
        })
      }
    } catch (error) {
      if (!isCurrent()) return
      setResult({
        passed: false,
        actual: null,
        expected: null,
        trapWarnings: [],
        error: error instanceof Error ? error.message : 'Request failed',
        errorPosition: null,
        mismatchReason: null,
        missingRows: null,
        extraRows: null,
        referenceSql: null,
        efCoreReference: null,
      })
    } finally {
      setBusy(null)
    }
  }, [problem, busy, sql, clearErrorMarkers, markError])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        void execute(event.shiftKey ? 'submit' : 'run')
      }
    }
    // Capture phase: otherwise Monaco handles Ctrl+Enter first and inserts a line.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [execute])

  if (!problemId) {
    return <main className="grid flex-1 place-items-center text-slate-500">Choose a problem to start practicing.</main>
  }

  const panel = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-white/10 bg-forge-900'
  const panelHeader = 'flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-white/10 px-2'

  return (
    <main className="flex min-w-0 flex-1 p-2">
      {infoCollapsed ? (
        <button
          aria-label="Show the description panel"
          className="mr-2 flex w-9 shrink-0 flex-col items-center gap-3 rounded-lg border border-white/10 bg-forge-900 py-3 text-slate-400 hover:bg-white/5 hover:text-white"
          onClick={() => setInfoCollapsed(false)}
          title="Show the description panel"
        >
          <PanelLeftOpen size={16} />
          <span className="text-xs font-medium [writing-mode:vertical-rl]">Description</span>
        </button>
      ) : (
      <>
      <section className={panel} style={{ flex: `${layout.info} 1 0%` }}>
        <div className={panelHeader}>
          <TabButton active={infoTab === 'description'} onClick={() => setInfoTab('description')}>Description</TabButton>
          <TabButton active={infoTab === 'solution'} onClick={() => setInfoTab('solution')}>
            Solution {solution && <CheckCircle2 className="text-forge-mint" size={12} />}
          </TabButton>
          <button
            aria-label="Collapse the description panel"
            className="ml-auto shrink-0 rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-white"
            onClick={() => setInfoCollapsed(true)}
            title="Collapse the description panel"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>

        {infoTab === 'description' && (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {loadError && <div className="mb-4 rounded-lg border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200">{loadError}</div>}
            {!problem && !loadError && <p className="text-sm text-slate-400">Loading problem…</p>}
            {problem && (
              <>
                <h1 className="text-xl font-semibold leading-7 text-white">{problem.title}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-medium ${difficultyStyles[problem.difficulty] ?? 'bg-white/5 text-slate-300'}`}>{problem.difficulty}</span>
                  <span className="rounded-full bg-white/5 px-2.5 py-1 text-slate-300">{problem.section}</span>
                </div>
                <p className="mt-5 whitespace-pre-line text-[15px] leading-7 text-slate-200">{problem.prompt}</p>
                <p className="mt-5 text-xs leading-5 text-slate-400">
                  {problem.orderSensitive ? 'Row order matters for this problem.' : 'Row order does not matter.'} Column names can be anything, but their order must match.
                </p>
                <SchemaBrowser activeSchema={problem.schema} />
              </>
            )}
          </div>
        )}

        {infoTab === 'solution' && (
          solution ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex shrink-0 gap-1 px-3 pt-3">
                <TabButton active={referenceMode === 'sql'} onClick={() => setReferenceMode('sql')}>SQL</TabButton>
                <TabButton active={referenceMode === 'ef'} onClick={() => setReferenceMode('ef')}>
                  {problem?.schema === 'company_final' ? 'Relational algebra' : 'EF Core'}
                </TabButton>
              </div>
              <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-5 font-mono text-[13px] leading-6 text-forge-mint">
                {referenceMode === 'sql' ? solution.referenceSql : solution.efCoreReference}
              </pre>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
              <p className="text-sm text-slate-300">The solution opens when your answer is correct.</p>
              {solutionError && <p className="text-xs text-rose-300">{solutionError}</p>}
              <button
                className="flex items-center gap-2 rounded-lg border border-forge-accent/30 px-3 py-2 text-xs font-medium text-forge-accent hover:bg-forge-accent/10 disabled:opacity-50"
                disabled={!problem || revealingSolution}
                onClick={() => void revealSolution()}
              >
                {revealingSolution ? <LoaderCircle size={14} className="animate-spin" /> : <Eye size={14} />}
                Show it anyway
              </button>
            </div>
          )
        )}
      </section>

      <Splitter
        defaultValue={DEFAULT_LAYOUT.info}
        direction="columns"
        label="Resize the description panel"
        max={65}
        min={20}
        onChange={(info) => setLayout((current) => ({ ...current, info }))}
        value={layout.info}
      />
      </>
      )}

      <div className="flex min-h-0 min-w-0 flex-col" style={{ flex: infoCollapsed ? '1 1 0%' : `${100 - layout.info} 1 0%` }}>
        <section className={panel} style={{ flex: `${layout.editor} 1 0%` }}>
          <div className={panelHeader}>
            <span className="px-2 text-xs font-medium text-slate-300">PostgreSQL</span>
            <button
              className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-slate-400 hover:bg-white/5 hover:text-slate-200 disabled:opacity-50"
              disabled={!problem}
              onClick={resetToTemplate}
              title="Discard your draft and restore the starting template"
            >
              <RotateCcw size={13} /> Reset
            </button>
            <button
              className="flex items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/15 disabled:opacity-50"
              disabled={!problem || busy !== null}
              onClick={() => void execute('run')}
              title="Ctrl + Enter"
            >
              {busy === 'run' ? <LoaderCircle size={13} className="animate-spin" /> : <Play size={13} />} Run
            </button>
            <button
              className="flex items-center gap-1.5 rounded-md bg-forge-accent px-3 py-1.5 text-xs font-semibold text-[#24180f] hover:bg-orange-300 disabled:opacity-50"
              disabled={!problem || busy !== null}
              onClick={() => void execute('submit')}
              title="Ctrl + Shift + Enter"
            >
              {busy === 'submit' ? <LoaderCircle size={13} className="animate-spin" /> : <Send size={13} />} Submit
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden bg-forge-950">
            <Editor
              height="100%"
              language="sql"
              theme="pgforge-dark"
              path={problem ? `${problem.id}.sql` : undefined}
              value={sql}
              onChange={handleSqlChange}
              beforeMount={beforeMount}
              onMount={onMount}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                fontFamily: 'JetBrains Mono, Consolas, monospace',
                lineNumbers: 'on',
                lineNumbersMinChars: 3,
                scrollBeyondLastLine: false,
                padding: { top: 12 },
                automaticLayout: true,
                wordWrap: 'on',
              }}
            />
          </div>
        </section>

        <Splitter
          defaultValue={DEFAULT_LAYOUT.editor}
          direction="rows"
          label="Resize the editor and results panels"
          max={85}
          min={15}
          onChange={(editor) => setLayout((current) => ({ ...current, editor }))}
          value={layout.editor}
        />

        <section className={panel} style={{ flex: `${100 - layout.editor} 1 0%` }}>
          <div className={panelHeader}>
            <TabButton active={activeTab === 'your'} onClick={() => setActiveTab('your')}>Output</TabButton>
            <TabButton active={activeTab === 'expected'} onClick={() => setActiveTab('expected')}>Expected</TabButton>
            <TabButton active={activeTab === 'traps'} onClick={() => setActiveTab('traps')}>
              Warnings
              {!!result?.trapWarnings.length && (
                <span className="rounded-full bg-amber-400/20 px-1.5 text-[11px] text-amber-200">{result.trapWarnings.length}</span>
              )}
            </TabButton>
            {result?.passed && (
              <span className="ml-auto flex items-center gap-1.5 whitespace-nowrap px-2 text-xs font-medium text-emerald-300" role="status">
                <CheckCircle2 size={14} /> Correct
              </span>
            )}
          </div>
          {result && <MismatchBanner key={`${problemId}:${resultVersion}`} result={result} />}
          {result?.actual?.truncated && activeTab === 'your' && (
            <div className="shrink-0 border-b border-amber-400/20 bg-amber-300/5 px-4 py-1.5 text-xs text-amber-200">
              Only the first {result.actual.rows.length.toLocaleString()} rows are shown: your query returned more than the limit.
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-auto">
            {activeTab === 'your' && (
              result?.error
                ? <div className="whitespace-pre-wrap p-4 font-mono text-[13px] leading-6 text-rose-300">{result.error}</div>
                : result?.actual
                  ? <ResultTable result={result.actual} />
                  : <p className="p-4 text-sm text-slate-400">Run your query to see its result.</p>
            )}
            {activeTab === 'expected' && (
              result?.expected
                ? <ResultTable result={result.expected} />
                : <p className="p-4 text-sm text-slate-400">Submit your answer to see the expected result.</p>
            )}
            {activeTab === 'traps' && (
              result?.trapWarnings.length
                ? <ul className="space-y-2 p-4">{result.trapWarnings.map((warning, index) => (
                  <li className="rounded-md border border-amber-400/20 bg-amber-300/5 px-3 py-2 text-sm leading-6 text-amber-200" key={index}>{warning}</li>
                ))}</ul>
                : <p className="p-4 text-sm text-slate-400">{result ? 'No common mistakes found.' : 'Run or submit your query to check for common mistakes.'}</p>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
