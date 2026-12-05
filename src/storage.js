export const STORAGE_KEY = 'personal_budget_tracker_v1'

export const createEmptyData = () => ({
  schemaVersion: 1,
  transactions: [],
  budgets: [],
  savingsGoals: [],
  savingsContributions: [],
  notifications: [],
  settings: { theme: 'light', browserNotifications: false, cleanupRetentionMonths: 24 },
})

export const createId = (prefix = 'record') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`

export function getData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyData()
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return createEmptyData()
    return {
      ...createEmptyData(),
      ...parsed,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
      savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
      savingsContributions: Array.isArray(parsed.savingsContributions) ? parsed.savingsContributions : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      settings: { ...createEmptyData().settings, ...(parsed.settings || {}) },
    }
  } catch {
    return createEmptyData()
  }
}

export function saveData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function updateData(updater) {
  const current = getData()
  const next = typeof updater === 'function' ? updater(current) : updater
  return saveData(next) ? next : null
}

export function clearData() {
  try {
    localStorage.removeItem(STORAGE_KEY)
    return true
  } catch {
    return false
  }
}

export function exportBackup(data = getData()) {
  return JSON.stringify(data, null, 2)
}

export function validateBackup(value) {
  if (!value || typeof value !== 'object') return false
  return ['transactions', 'budgets', 'savingsGoals', 'savingsContributions', 'notifications'].every(
    (key) => Array.isArray(value[key]),
  )
}
