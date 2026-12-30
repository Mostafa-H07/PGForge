import { useCallback, useEffect, useState } from 'react'
import Editor, { type Monaco, type OnMount } from '@monaco-editor/react'
import type { languages as MonacoLanguages } from 'monaco-editor'
import { CheckCircle2, CircleHelp, Code2, Eye, LoaderCircle, Play, Send, Terminal } from 'lucide-react'
import { pgforgeApi, type GradeResponse, type ProblemDetail, type QueryResultTable, type ReferenceSolution, type TableSchema } from '../api/pgforgeApi'

interface SqlWorkspaceProps {
  problemId: string | null
}

type ResultTab = 'your' | 'expected' | 'traps' | 'solution'

const sqlKeywords = new Set([
  'ALL', 'AND', 'AS', 'ASC', 'BETWEEN', 'BY', 'CASE', 'CAST', 'COALESCE', 'DESC', 'DISTINCT',
  'ELSE', 'END', 'EXCEPT', 'EXISTS', 'FROM', 'FULL', 'GROUP', 'HAVING', 'IN', 'INNER',
  'INTERSECT', 'IS', 'JOIN', 'LEFT', 'LIKE', 'LIMIT', 'NOT', 'NULL', 'OFFSET', 'ON', 'OR',
  'ORDER', 'OUTER', 'OVER', 'PARTITION', 'RIGHT', 'SELECT', 'THEN', 'UNION', 'WHEN', 'WHERE',
  'WITH',
])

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

export function SqlWorkspace({ problemId }: SqlWorkspaceProps) {
  const [problem, setProblem] = useState<ProblemDetail | null>(null)
  const [sql, setSql] = useState('-- Write your PostgreSQL query here\nSELECT *\nFROM hospital.doctors;')
  const [result, setResult] = useState<GradeResponse | null>(null)
  const [activeTab, setActiveTab] = useState<ResultTab>('your')
  const [referenceMode, setReferenceMode] = useState<'sql' | 'ef'>('sql')
  const [solution, setSolution] = useState<ReferenceSolution | null>(null)
  const [solutionError, setSolutionError] = useState<string | null>(null)
  const [revealingSolution, setRevealingSolution] = useState(false)
  const [schema, setSchema] = useState<TableSchema[]>([])
  const [monaco, setMonaco] = useState<Monaco | null>(null)
  const [busy, setBusy] = useState<'run' | 'submit' | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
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
    pgforgeApi.getProblem(problemId)
      .then((detail) => {
        if (active) {
          setProblem(detail)
          setSql(`-- ${detail.title}\nSELECT *\nFROM ${detail.schema}.`)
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
          'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'EXISTS', 'IN', 'UNION', 'EXCEPT',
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

  const execute = useCallback(async (mode: 'run' | 'submit') => {
    if (!problem || busy) return
    setBusy(mode)
    setActiveTab('your')
    try {
      const response = mode === 'run'
        ? await pgforgeApi.run(problem.id, sql)
        : await pgforgeApi.submit(problem.id, sql)
      setResult(response)
      if (mode === 'submit' && response.passed) {
        setSolution({
          referenceSql: response.referenceSql ?? '',
          efCoreReference: response.efCoreReference ?? '',
        })
        setActiveTab('solution')
      }
    } catch (error) {
      setResult({
        passed: false,
        actual: null,
        expected: null,
        trapWarnings: [],
        error: error instanceof Error ? error.message : 'Request failed',
        referenceSql: null,
        efCoreReference: null,
      })
    } finally {
      setBusy(null)
    }
  }, [problem, busy, sql])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        void execute('run')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [execute])

  if (!problemId) {
    return <main className="grid flex-1 place-items-center text-slate-500">Choose a problem to start practicing.</main>
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-[#141a23]">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-6">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Problems</span><span>/</span><span className="text-slate-300">{problem?.title ?? 'Loading…'}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 disabled:opacity-50"
            disabled={!problem || busy !== null}
            onClick={() => void execute('run')}
          >
            {busy === 'run' ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}
            Run <span className="hidden text-slate-500 sm:inline">Ctrl ↵</span>
          </button>
          <button
            className="flex items-center gap-2 rounded-lg bg-forge-accent px-3 py-2 text-xs font-semibold text-[#24180f] hover:bg-orange-300 disabled:opacity-50"
            disabled={!problem || busy !== null}
            onClick={() => void execute('submit')}
          >
            {busy === 'submit' ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
            Submit
          </button>
        </div>
      </header>

      <section className="grid min-h-0 flex-1 grid-rows-[minmax(190px,0.82fr)_minmax(260px,1.18fr)]">
        <div className="overflow-y-auto border-b border-white/10 px-7 py-6">
          {loadError && <div className="rounded-lg border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200">{loadError}</div>}
          {!problem && !loadError && <p className="text-sm text-slate-500">Loading problem…</p>}
          {problem && (
            <div className="mx-auto max-w-4xl">
              <div className="mb-4 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-forge-mint">
                <Code2 size={14} /> {problem.section}
                <span className="rounded-full bg-white/5 px-2 py-1 text-[10px] tracking-normal text-slate-400">{problem.difficulty}</span>
              </div>
              <h1 className="mb-3 text-2xl font-semibold tracking-tight text-white">{problem.title}</h1>
              <p className="max-w-3xl text-sm leading-6 text-slate-400">{problem.prompt}</p>
              <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500">
                <CircleHelp size={13} /> Results ignore row order unless the problem specifies otherwise.
              </div>
            </div>
          )}
        </div>

        <div className="min-h-0 overflow-hidden">
          <Editor
            height="100%"
            language="sql"
            theme="pgforge-dark"
            value={sql}
            onChange={(value) => setSql(value ?? '')}
            beforeMount={beforeMount}
            onMount={onMount}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              fontFamily: 'JetBrains Mono, Consolas, monospace',
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              padding: { top: 16 },
              automaticLayout: true,
              wordWrap: 'on',
            }}
          />
        </div>
      </section>

      <section className="flex h-[250px] shrink-0 flex-col border-t border-white/10 bg-forge-950">
        <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-white/10 px-4">
          <Terminal size={14} className="mr-2 text-slate-500" />
          {([
            ['your', 'Your Output'],
            ['expected', 'Expected Output'],
            ['traps', 'Trap Warnings'],
          ] as [ResultTab, string][]).map(([tab, title]) => {
            return (
              <button
                className={`whitespace-nowrap border-b-2 px-3 py-3 text-[11px] font-medium ${
                  activeTab === tab ? 'border-forge-accent text-white' : 'border-transparent text-slate-500 hover:text-slate-300'
                }`}
                key={tab}
                onClick={() => setActiveTab(tab)}
              >
                {title}
              </button>
            )
          })}
          <button
            className={`whitespace-nowrap border-b-2 px-3 py-3 text-[11px] font-medium ${
              activeTab === 'solution' ? 'border-forge-accent text-white' : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
            onClick={() => setActiveTab('solution')}
          >
            Solution {solution && <CheckCircle2 className="ml-1 inline text-forge-mint" size={12} />}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {activeTab === 'your' && (
            result?.error
              ? <div className="p-5 text-sm text-rose-300">{result.error}</div>
              : result?.actual
                ? <ResultTable result={result.actual} />
                : <div className="p-5 text-sm text-slate-500">Run your query to see the result.</div>
          )}
          {activeTab === 'expected' && (
            result?.expected
              ? <ResultTable result={result.expected} />
              : <div className="p-5 text-sm text-slate-500">Expected output is shown after submitting an answer.</div>
          )}
          {activeTab === 'traps' && (
            result?.trapWarnings.length
              ? <ul className="space-y-2 p-5">{result.trapWarnings.map((warning, index) => (
                <li className="rounded-md border border-amber-400/20 bg-amber-300/5 px-3 py-2 text-xs text-amber-200" key={index}>{warning}</li>
              ))}</ul>
              : <div className="p-5 text-sm text-slate-500">{result ? 'No trap warnings detected.' : 'Submit your query to check for common pitfalls.'}</div>
          )}
          {activeTab === 'solution' && (
            solution ? (
              <div className="relative min-h-full">
                <div className="sticky top-0 z-10 flex gap-1 border-b border-white/5 bg-forge-950 px-4 py-2">
                  <button className={`rounded px-2 py-1 text-[11px] ${referenceMode === 'sql' ? 'bg-white/10 text-white' : 'text-slate-500'}`} onClick={() => setReferenceMode('sql')}>SQL</button>
                  <button className={`rounded px-2 py-1 text-[11px] ${referenceMode === 'ef' ? 'bg-white/10 text-white' : 'text-slate-500'}`} onClick={() => setReferenceMode('ef')}>{problem?.schema === 'company_final' ? 'Relational algebra' : 'EF Core'}</button>
                </div>
                <pre className="overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-6 text-forge-mint">
                  {referenceMode === 'sql' ? solution.referenceSql : solution.efCoreReference}
                </pre>
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center">
                <Eye size={18} className="text-slate-500" />
                <p className="text-sm text-slate-400">Reference solutions are available after a correct submission.</p>
                {solutionError && <p className="text-xs text-rose-300">{solutionError}</p>}
                <button
                  className="flex items-center gap-2 rounded-lg border border-forge-accent/30 px-3 py-2 text-xs font-medium text-forge-accent hover:bg-forge-accent/10 disabled:opacity-50"
                  disabled={!problem || revealingSolution}
                  onClick={() => void revealSolution()}
                >
                  {revealingSolution ? <LoaderCircle size={14} className="animate-spin" /> : <Eye size={14} />}
                  Reveal Solution Anyway
                </button>
              </div>
            )
          )}
        </div>
        {result?.passed && <div className="pointer-events-none absolute bottom-0 right-0 m-4 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300">Correct — all rows match</div>}
      </section>
    </main>
  )
}
