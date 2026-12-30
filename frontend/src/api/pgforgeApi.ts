import { recordSolvedProblem } from '../state/solvedProblems'

export interface ProblemSummary {
  id: string
  schema: string
  section: string
  difficulty: string
  title: string
}

export interface ProblemDetail extends ProblemSummary {
  prompt: string
}

export interface ColumnSchema {
  columnName: string
  dataType: string
  isNullable: boolean
  defaultValue: string | null
}

export interface TableSchema {
  tableName: string
  columns: ColumnSchema[]
}

export interface QueryResultTable {
  columns: string[]
  rows: (string | null)[][]
}

export interface GradeResponse {
  passed: boolean
  actual: QueryResultTable | null
  expected: QueryResultTable | null
  trapWarnings: string[]
  error: string | null
  referenceSql: string | null
  efCoreReference: string | null
}

export interface ReferenceSolution {
  referenceSql: string
  efCoreReference: string
}

const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:5000'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || `Request failed (${response.status})`)
  }

  return response.json() as Promise<T>
}

export const pgforgeApi = {
  getProblems: () => request<ProblemSummary[]>('/api/problems'),
  getProblem: (id: string) => request<ProblemDetail>(`/api/problems/${encodeURIComponent(id)}`),
  getSolution: (id: string) =>
    request<ReferenceSolution>(`/api/problems/${encodeURIComponent(id)}/solution`),
  getSchema: (schemaName: string) =>
    request<TableSchema[]>(`/api/schemas/${encodeURIComponent(schemaName)}`),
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

