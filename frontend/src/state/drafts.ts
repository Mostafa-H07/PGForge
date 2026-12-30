const draftKey = (problemId: string) => `pgforge.draft.${problemId}`

export function loadDraft(problemId: string): string | null {
  try {
    return window.localStorage.getItem(draftKey(problemId))
  } catch (error) {
    console.error('Unable to read the PGForge draft from local storage.', error)
    return null
  }
}

export function saveDraft(problemId: string, sql: string): void {
  try {
    window.localStorage.setItem(draftKey(problemId), sql)
  } catch (error) {
    console.error('Unable to persist the PGForge draft.', error)
  }
}

export function clearDraft(problemId: string): void {
  try {
    window.localStorage.removeItem(draftKey(problemId))
  } catch (error) {
    console.error('Unable to clear the PGForge draft.', error)
  }
}
