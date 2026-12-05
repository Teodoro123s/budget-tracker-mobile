export const pesos = (centavos) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 2,
  }).format((centavos || 0) / 100)

export function sanitizeMoneyInput(value) {
  const cleaned = String(value ?? '').replace(/[^\d.]/g, '')
  const decimalIndex = cleaned.indexOf('.')
  const whole = (decimalIndex === -1 ? cleaned : cleaned.slice(0, decimalIndex)).slice(0, 12)
  if (decimalIndex === -1) return whole
  const fraction = cleaned.slice(decimalIndex + 1).replace(/\./g, '').slice(0, 2)
  return `${whole}.${fraction}`
}

export function formatMoneyInput(value) {
  const cleaned = sanitizeMoneyInput(value)
  if (!cleaned || cleaned === '.') return ''
  const [whole, fraction = ''] = cleaned.split('.')
  const groupedWhole = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${groupedWhole}.${fraction.padEnd(2, '0')}`
}

export const toCentavos = (value) => {
  const cleaned = String(value ?? '').replace(/,/g, '').trim()
  if (!/^\d*(?:\.\d{0,2})?$/.test(cleaned) || !/\d/.test(cleaned)) return 0
  const [whole = '0', fraction = ''] = cleaned.split('.')
  const amount = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0') || '0')
  return Number.isSafeInteger(amount) ? amount : 0
}

export const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '')

export const monthKey = (date) => (validDate(date) ? date.slice(0, 7) : '')

export function transactionTotals(transactions) {
  return transactions.reduce(
    (totals, transaction) => {
      const amount = Number(transaction.amount) || 0
      if (transaction.type === 'income') totals.income += amount
      if (transaction.type === 'expense') totals.expenses += amount
      return totals
    },
    { income: 0, expenses: 0 },
  )
}

export function savingsTotals(goals, contributions) {
  const withdrawnByGoal = {}
  const savedByGoal = {}

  contributions.forEach((entry) => {
    const amount = Number(entry.amount) || 0
    if (entry.kind === 'withdrawal') {
      withdrawnByGoal[entry.goalId] = (withdrawnByGoal[entry.goalId] || 0) + amount
    } else {
      savedByGoal[entry.goalId] = (savedByGoal[entry.goalId] || 0) + amount
    }
  })

  const goalBalances = {}
  let contributionsNet = 0
  goals.forEach((goal) => {
    const balance = (savedByGoal[goal.id] || 0) - (withdrawnByGoal[goal.id] || 0)
    goalBalances[goal.id] = Math.max(0, balance)
  })

  contributions.forEach((entry) => {
    const amount = Number(entry.amount) || 0
    contributionsNet += entry.kind === 'withdrawal' ? -amount : amount
  })
  return { goalBalances, contributionsNet }
}

export function availableBalance(transactions, goals, contributions) {
  const totals = transactionTotals(transactions)
  const { contributionsNet } = savingsTotals(goals, contributions)
  return totals.income - totals.expenses - contributionsNet
}
