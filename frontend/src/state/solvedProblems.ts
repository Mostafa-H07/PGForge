const STORAGE_KEY = 'pgforge.solved-problem-ids'
const UPDATED_EVENT = 'pgforge:solved-problems-updated'

export function getSolvedProblemIds(): string[] {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return []

    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) && parsed.every((id): id is string => typeof id === 'string')
      ? parsed
      : []
  } catch (error) {
    console.error('Unable to read solved PGForge problems from local storage.', error)
    return []
  }
}

export function recordSolvedProblem(problemId: string): void {
  try {
    const solvedIds = new Set(getSolvedProblemIds())
    solvedIds.add(problemId)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...solvedIds]))
    window.dispatchEvent(new Event(UPDATED_EVENT))
  } catch (error) {
    console.error('Unable to persist the solved PGForge problem.', error)
  }
}

export function subscribeToSolvedProblems(listener: () => void): () => void {
  window.addEventListener(UPDATED_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(UPDATED_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
