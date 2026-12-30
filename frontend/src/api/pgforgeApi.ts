import { recordSolvedProblem } from '../state/solvedProblems'

export interface ProblemSummary {
  id: string
  schema: string
  section: string
  difficulty: string
  title: string
  mode: string
}

export interface ProblemDetail extends ProblemSummary {
  prompt: string
  orderSensitive: boolean
}

export interface SchemaSummary {
  name: string
  problemCount: number
}

export interface ColumnSchema {
  columnName: string
  dataType: string
  isNullable: boolean
  defaultValue: string | null
  isPrimaryKey: boolean
  foreignKey: string | null
}

export interface TableSchema {
  tableName: string
  columns: ColumnSchema[]
}

export type ResultRow = (string | null)[]

export interface QueryResultTable {
  columns: string[]
  columnTypes: string[]
  rows: ResultRow[]
  truncated: boolean
}

export interface GradeResponse {
  passed: boolean
  actual: QueryResultTable | null
  expected: QueryResultTable | null
  trapWarnings: string[]
  error: string | null
  errorPosition: number | null
  mismatchReason: string | null
  missingRows: ResultRow[] | null
  extraRows: ResultRow[] | null
  referenceSql: string | null
  efCoreReference: string | null
}

export interface ReferenceSolution {
  referenceSql: string
  efCoreReference: string
}

const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:5000'

/** Turns `{ error }` or ProblemDetails bodies into a sentence; falls back to the raw text. */
function readErrorMessage(body: string, status: number): string {
  const fallback = `Request failed (${status})`
  if (!body.trim()) return fallback

  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return body.trimStart().startsWith('<') ? fallback : body
  }
  if (typeof parsed !== 'object' || parsed === null) return fallback

  const { error, title, detail, errors } = parsed as Record<string, unknown>
  if (typeof error === 'string' && error) return error
  if (typeof errors === 'object' && errors !== null) {
    const messages = Object.values(errors).flat().filter((item): item is string => typeof item === 'string')
    if (messages.length > 0) return messages.join(' ')
  }
  const parts = [title, detail].filter((part): part is string => typeof part === 'string' && part !== '')
  return parts.length > 0 ? parts.join(': ') : fallback
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    throw new Error(readErrorMessage(await response.text(), response.status))
  }

  return response.json() as Promise<T>
}

export const pgforgeApi = {
  getProblems: () => request<ProblemSummary[]>('/api/problems'),
  getProblem: (id: string) => request<ProblemDetail>(`/api/problems/${encodeURIComponent(id)}`),
  getSolution: (id: string) =>
    request<ReferenceSolution>(`/api/problems/${encodeURIComponent(id)}/solution`),
  getSchemas: () => request<SchemaSummary[]>('/api/schemas'),
  getSchema: (schemaName: string) =>
    request<TableSchema[]>(`/api/schemas/${encodeURIComponent(schemaName)}`),
  previewTable: (schemaName: string, tableName: string, limit: number) =>
    request<QueryResultTable>(
      `/api/schemas/${encodeURIComponent(schemaName)}/tables/${encodeURIComponent(tableName)}/preview?limit=${limit}`,
    ),
  run: (id: string, sql: string) =>
    request<GradeResponse>(`/api/problems/${encodeURIComponent(id)}/run`, {
      method: 'POST',
      body: JSON.stringify({ sql }),
    }),
  submit: async (id: string, sql: string) => {
    const response = await request<GradeResponse>(`/api/problems/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ sql }),
    })
    if (response.passed) recordSolvedProblem(id)
    return response
  },
}
