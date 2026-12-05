import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus, ArrowDownLeft, ArrowUpRight, Search, Pencil, Trash2, Database,
  WalletCards, ReceiptText, Target, ChartNoAxesCombined, Moon, Sun,
  Download, Upload, Bell, ChevronLeft, ChevronRight, X, Check, PiggyBank, MoreVertical,
} from 'lucide-react'
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis,
  Tooltip, CartesianGrid,
} from 'recharts'
import {
  getData, updateData, exportBackup, validateBackup, createId, createEmptyData,
} from './storage'
import {
  pesos, toCentavos, validDate, monthKey, savingsTotals, availableBalance,
} from './finance'
import MoneyInput from './MoneyInput'
import './App.css'

const incomeCategories = ['Allowance', 'Salary', 'Freelance', 'Business', 'Gift', 'Other income']
const expenseCategories = ['Food', 'Transportation', 'Education', 'Shopping', 'Bills', 'Entertainment', 'Health', 'Personal Care', 'Other expenses']
const colors = ['#16a34a', '#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b']
const today = () => new Date().toISOString().slice(0, 10)
const currentMonth = () => new Date().toISOString().slice(0, 7)
const cleanupRetentionOptions = [6, 12, 24, 36]

function getCleanupCutoffMonth(retentionMonths) {
  const [year, month] = currentMonth().split('-').map(Number)
  return new Date(Date.UTC(year, month - retentionMonths, 1)).toISOString().slice(0, 7)
}

function formatMonthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = Math.max(0, Number(bytes) || 0)
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(unitIndex ? 1 : 0)} ${units[unitIndex]}`
}

function isValidCalendarDate(value) {
  if (!validDate(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function isOldTransaction(transaction, cutoffMonth) {
  return isValidCalendarDate(transaction.date) && transaction.date.slice(0, 7) < cutoffMonth
}

function getOldTransactions(transactions, cutoffMonth) {
  return transactions.filter((transaction) => isOldTransaction(transaction, cutoffMonth))
}

function getBudgetProgressClass(percent) {
  if (percent >= 80) return 'danger'
  if (percent >= 50) return 'warning'
  return ''
}

function getProgressWidth(percent) {
  const clampedPercent = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0
  return `${clampedPercent}%`
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={20}/></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function ConfirmDialog({ message, onCancel, onConfirm }) {
  return (
    <Modal title="Confirm action" onClose={onCancel}>
      <p className="confirm-text">{message}</p>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>
        <button type="button" className="button danger" onClick={onConfirm}>Delete</button>
      </div>
    </Modal>
  )
}

function CleanupTransactionsModal({ transactions, retentionMonths, onCancel, onBackup, onClean }) {
  const cutoffMonth = getCleanupCutoffMonth(retentionMonths)
  const oldTransactions = getOldTransactions(transactions, cutoffMonth)
  const invalidDateCount = transactions.filter((transaction) => !isValidCalendarDate(transaction.date)).length
  const count = oldTransactions.length

  return (
    <Modal title="Review old transactions" onClose={onCancel}>
      <div className="cleanup-copy">
        <p>{count
          ? `${count} transaction${count === 1 ? '' : 's'} dated before ${formatMonthLabel(cutoffMonth)} will be permanently deleted.`
          : `No transactions are eligible for cleanup before ${formatMonthLabel(cutoffMonth)}.`}</p>
        <p>Only transactions will be removed. Budgets, savings goals, and savings activity will stay untouched.</p>
        {invalidDateCount > 0 && <p>{invalidDateCount} transaction{invalidDateCount === 1 ? '' : 's'} with missing or invalid dates will be kept.</p>}
        <p>For safety, export a backup if you may want to keep these records.</p>
      </div>
      <button className="text-button cleanup-backup" type="button" onClick={onBackup}><Download size={16}/>Download JSON backup</button>
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onCancel}>Cancel</button>
        <button type="button" className="button danger" disabled={!count} onClick={() => onClean(cutoffMonth)}>
          {count ? `Delete ${count} old transaction${count === 1 ? '' : 's'}` : 'Nothing to delete'}
        </button>
      </div>
    </Modal>
  )
}

function App() {
  const [data, setData] = useState(() => getData())
  const [tab, setTab] = useState('dashboard')
  const [selectedMonth, setSelectedMonth] = useState(currentMonth())
  const [modal, setModal] = useState(null)
  const [editing, setEditing] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [toast, setToast] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [installPrompt, setInstallPrompt] = useState(null)
  const [installed, setInstalled] = useState(() =>
    typeof window !== 'undefined' && (
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
    ),
  )
  const configuredRetention = Number(data.settings.cleanupRetentionMonths)
  const retentionMonths = cleanupRetentionOptions.includes(configuredRetention) ? configuredRetention : 24
  const cleanupCutoffMonth = getCleanupCutoffMonth(retentionMonths)
  const oldTransactionCount = getOldTransactions(data.transactions, cleanupCutoffMonth).length
  const storageBytes = useMemo(() => new Blob([JSON.stringify(data)]).size, [data])

  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme
  }, [data.settings.theme])

  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    const handleInstalled = () => {
      setInstalled(true)
      setInstallPrompt(null)
      setToast('Budjet installed')
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timeout)
  }, [toast])

  const persist = (updater, message) => {
    const next = updateData(updater)
    if (!next) {
      setToast('Storage is unavailable')
      return false
    }
    setData(next)
    if (message) setToast(message)
    evaluateNotifications(next)
    return true
  }

  const evaluateNotifications = (next) => {
    const monthlyBudget = next.budgets.find((item) => item.month === selectedMonth)
    if (!monthlyBudget) return
    const spent = next.transactions
      .filter((tx) => tx.type === 'expense' && monthKey(tx.date) === selectedMonth)
      .reduce((sum, tx) => sum + tx.amount, 0)
    const utilization = monthlyBudget.amount ? spent / monthlyBudget.amount : 0
    const threshold = utilization > 1 ? 'over' : utilization >= 1 ? 'limit' : utilization >= .8 ? '80' : utilization >= .5 ? '50' : null
    if (!threshold) return
    const notified = updateData((current) => {
      const key = `budget-${selectedMonth}-${threshold}`
      if (current.notifications.some((notice) => notice.key === key)) return current
      return {
        ...current,
        notifications: [{
          id: createId('notice'), key, type: 'budget',
          title: threshold === 'over' ? 'Budget exceeded' : threshold === 'limit' ? 'Budget limit reached' : 'Budget warning',
          message: `${Math.round(utilization * 100)}% of your ${selectedMonth} budget has been used.`,
          read: false, createdAt: new Date().toISOString(),
        }, ...current.notifications],
      }
    })
    if (notified) setData(notified)
  }

  const balance = useMemo(
    () => availableBalance(data.transactions, data.savingsGoals, data.savingsContributions),
    [data.transactions, data.savingsGoals, data.savingsContributions],
  )
  const monthlyExpenses = useMemo(
    () => data.transactions
      .filter((tx) => tx.type === 'expense' && monthKey(tx.date) === selectedMonth)
      .reduce((sum, tx) => sum + tx.amount, 0),
    [data.transactions, selectedMonth],
  )
  const monthlyIncome = useMemo(
    () => data.transactions
      .filter((tx) => tx.type === 'income' && monthKey(tx.date) === selectedMonth)
      .reduce((sum, tx) => sum + tx.amount, 0),
    [data.transactions, selectedMonth],
  )
  const budget = data.budgets.find((item) => item.month === selectedMonth)
  const budgetRemaining = budget ? budget.amount - monthlyExpenses : 0
  const budgetUtilization = budget?.amount ? (monthlyExpenses / budget.amount) * 100 : 0
  const unreadCount = data.notifications.filter((notice) => !notice.read).length

  const openTransaction = (transaction = null) => {
    setEditing(transaction)
    setModal('transaction')
  }
  const openBudget = (record = null) => {
    setEditing(record)
    setModal('budget')
  }
  const openGoal = (goal = null) => {
    setEditing(goal)
    setModal('goal')
  }

  const installApp = async () => {
    if (!installPrompt) {
      setModal({ kind: 'install-help' })
      return
    }
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      setInstallPrompt(null)
      if (choice.outcome === 'accepted') setToast('Budjet is being installed')
      else setToast('You can install later from the browser menu')
    } catch (error) {
      console.error('Could not show the browser install prompt', error)
      setInstallPrompt(null)
      setModal({ kind: 'install-help' })
    }
  }

  const deleteRecord = () => {
    if (!confirm) return
    persist((current) => {
      if (confirm.collection === 'savingsGoals') {
        return {
          ...current,
          savingsGoals: current.savingsGoals.filter((item) => item.id !== confirm.id),
          savingsContributions: current.savingsContributions.filter((item) => item.goalId !== confirm.id),
        }
      }
      return {
        ...current,
        [confirm.collection]: current[confirm.collection].filter((item) => item.id !== confirm.id),
      }
    }, `${confirm.label} deleted`)
    setConfirm(null)
  }

  const cleanOldTransactions = (cutoffMonth) => {
    const count = getOldTransactions(data.transactions, cutoffMonth).length
    if (!count) {
      setModal(null)
      return
    }
    const saved = persist(
      (current) => ({
        ...current,
        transactions: current.transactions.filter((transaction) => !isOldTransaction(transaction, cutoffMonth)),
      }),
      `${count} old transaction${count === 1 ? '' : 's'} deleted`,
    )
    if (saved) setModal(null)
  }

  const shiftMonth = (offset) => {
    const [year, month] = selectedMonth.split('-').map(Number)
    const date = new Date(year, month - 1 + offset, 1)
    setSelectedMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
  }

  const filteredTransactions = useMemo(() => data.transactions
    .filter((tx) => typeFilter === 'all' || tx.type === typeFilter)
    .filter((tx) => categoryFilter === 'all' || tx.category === categoryFilter)
    .filter((tx) => {
      const needle = search.trim().toLowerCase()
      return !needle || [tx.description, tx.category, tx.paymentMethod].some((value) =>
        String(value || '').toLowerCase().includes(needle))
    })
    .sort((a, b) => b.date.localeCompare(a.date)), [data.transactions, typeFilter, categoryFilter, search])

  const download = (content, filename, type) => {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  const exportCsv = (mode = 'all') => {
    const rows = data.transactions.filter((tx) =>
      mode === 'all' || (mode === 'income' && tx.type === 'income') || (mode === 'expense' && tx.type === 'expense'))
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = [
      ['Date', 'Transaction Type', 'Category', 'Description', 'Amount', 'Payment Method'].map(escape).join(','),
      ...rows.map((tx) => [tx.date, tx.type, tx.category, tx.description, (tx.amount / 100).toFixed(2), tx.paymentMethod].map(escape).join(',')),
    ].join('\r\n')
    download('\ufeff' + csv, `transactions-${mode}-${today()}.csv`, 'text/csv;charset=utf-8')
  }

  const importBackup = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result)
        if (!validateBackup(parsed)) throw new Error('Invalid backup')
        persist(() => ({
          ...createEmptyData(),
          ...parsed,
          settings: { ...createEmptyData().settings, ...(parsed.settings || {}) },
          schemaVersion: 1,
        }), 'Backup restored')
      } catch {
        setToast('Invalid or corrupted backup')
      }
    }
    reader.readAsText(file)
  }

  const renderDashboard = () => (
    <>
      <div className="month-row">
        <button className="icon-button" type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={18}/></button>
        <strong>{new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))}</strong>
        <button className="icon-button" type="button" onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={18}/></button>
      </div>

      <section className={`balance-card${balance < 0 ? ' negative-balance' : ''}`}>
        <div>
          <span>Available balance</span>
          <h1>{pesos(balance)}</h1>
        </div>
        <button className="circle-button" type="button" onClick={() => openTransaction({ type: 'income' })}><Plus size={22}/></button>
      </section>

      <div className="summary-grid">
        <div className="summary-card">
          <div className="summary-icon income"><ArrowDownLeft size={18}/></div>
          <span>Income</span>
          <strong className="positive">{pesos(monthlyIncome)}</strong>
        </div>
        <div className="summary-card">
          <div className="summary-icon expense"><ArrowUpRight size={18}/></div>
          <span>Expenses</span>
          <strong className="negative">{pesos(monthlyExpenses)}</strong>
        </div>
      </div>

      <section className="card budget-summary">
        <div className="card-heading">
          <div>
            <span className="eyebrow">Monthly budget</span>
            <h3>{budget ? pesos(budget.amount) : 'Not set'}</h3>
          </div>
          {budget ? (
            <RecordActions
              label="Monthly budget"
              onEdit={() => openBudget(budget)}
              onDelete={() => setConfirm({ collection: 'budgets', id: budget.id, label: 'Budget' })}
            />
          ) : (
            <button className="text-button" type="button" onClick={() => openBudget()}>Set budget</button>
          )}
        </div>
        {budget && (
          <>
            <div className="progress"><div style={{ width: getProgressWidth(budgetUtilization) }} className={getBudgetProgressClass(budgetUtilization)}/></div>
            <div className="progress-meta">
              <span>{pesos(monthlyExpenses)} spent</span>
              <strong className={budgetRemaining < 0 ? 'negative' : ''}>{pesos(budgetRemaining)} left</strong>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <div className="card-heading">
          <h3>Recent transactions</h3>
          <button className="text-button" type="button" onClick={() => setTab('transactions')}>View all</button>
        </div>
        {data.transactions.length ? (
          <TransactionList
            transactions={[...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)}
            onEdit={openTransaction}
            onDelete={(tx) => setConfirm({ collection: 'transactions', id: tx.id, label: 'Transaction' })}
            compact
          />
        ) : <EmptyState icon={<ReceiptText/>} title="No transactions yet" text="Record your first income or expense." action="Add transaction" onAction={() => openTransaction()}/>}
      </section>

      <section className="card">
        <div className="card-heading"><h3>Expense breakdown</h3></div>
        <ExpenseBreakdown transactions={data.transactions.filter((tx) => tx.type === 'expense' && monthKey(tx.date) === selectedMonth)} />
      </section>

      <section className="card">
        <div className="card-heading">
          <h3>Savings goals</h3>
          <button className="text-button" type="button" onClick={() => setTab('goals')}>View all</button>
        </div>
        <SavingsGoalsCompact goals={data.savingsGoals} contributions={data.savingsContributions}/>
      </section>
    </>
  )

  const renderTransactions = () => (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">Money activity</span><h1>Transactions</h1></div>
        <button className="primary-fab-small" type="button" onClick={() => openTransaction()}><Plus size={20}/> Add</button>
      </div>
      <div className="filters">
        <label className="search-box"><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transactions"/></label>
        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          <option value="all">All types</option><option value="income">Income</option><option value="expense">Expense</option>
        </select>
        <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
          <option value="all">All categories</option>
          {[...incomeCategories, ...expenseCategories].map((category) => <option key={category}>{category}</option>)}
        </select>
      </div>
      <section className="card transaction-card">
        {filteredTransactions.length ? (
          <TransactionList
            transactions={filteredTransactions}
            onEdit={openTransaction}
            onDelete={(tx) => setConfirm({ collection: 'transactions', id: tx.id, label: 'Transaction' })}
          />
        ) : <EmptyState icon={<Search/>} title="No transactions found" text="Try changing your filters or add a transaction." action="Add transaction" onAction={() => openTransaction()}/>}
      </section>
    </>
  )

  const renderBudgets = () => (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">Spending plan</span><h1>Budgets</h1></div>
        <button className="primary-fab-small" type="button" onClick={() => openBudget()}><Plus size={20}/> New</button>
      </div>
      <div className="month-row standalone">
        <button className="icon-button" type="button" onClick={() => shiftMonth(-1)}><ChevronLeft size={18}/></button>
        <strong>{selectedMonth}</strong>
        <button className="icon-button" type="button" onClick={() => shiftMonth(1)}><ChevronRight size={18}/></button>
      </div>
      {budget ? (
        <section className="card">
          <div className="card-heading">
            <div><span className="eyebrow">{selectedMonth}</span><h3>Total budget</h3></div>
            <RecordActions
              label="Budget"
              onEdit={() => openBudget(budget)}
              onDelete={() => setConfirm({ collection: 'budgets', id: budget.id, label: 'Budget' })}
            />
          </div>
          <h2>{pesos(budget.amount)}</h2>
          <div className="progress large"><div style={{ width: getProgressWidth(budgetUtilization) }} className={getBudgetProgressClass(budgetUtilization)}/></div>
          <div className="budget-stats">
            <div><span>Spent</span><strong>{pesos(monthlyExpenses)}</strong></div>
            <div><span>Remaining</span><strong className={budgetRemaining < 0 ? 'negative' : 'positive'}>{pesos(budgetRemaining)}</strong></div>
            <div><span>Used</span><strong>{Math.round(budgetUtilization)}%</strong></div>
          </div>
          {budget.categoryLimits && Object.keys(budget.categoryLimits).length > 0 && (
            <div className="category-limits">
              {Object.entries(budget.categoryLimits).map(([category, limit]) => {
                const spent = data.transactions.filter((tx) => tx.type === 'expense' && tx.category === category && monthKey(tx.date) === selectedMonth).reduce((sum, tx) => sum + tx.amount, 0)
                const utilization = limit ? spent / limit * 100 : 0
                return <div className="limit-row" key={category}><div><strong>{category}</strong><span>{pesos(spent)} / {pesos(limit)}</span></div><div className="progress"><div style={{ width: getProgressWidth(utilization) }} className={getBudgetProgressClass(utilization)}/></div></div>
              })}
            </div>
          )}
        </section>
      ) : <EmptyState icon={<WalletCards/>} title="No budget for this month" text="Set a spending limit to track your monthly progress." action="Set budget" onAction={() => openBudget()}/>}
    </>
  )

  const renderGoals = () => {
    const { goalBalances } = savingsTotals(data.savingsGoals, data.savingsContributions)
    return (
      <>
        <div className="page-heading">
          <div><span className="eyebrow">Future plans</span><h1>Savings goals</h1></div>
          <button className="primary-fab-small" type="button" onClick={() => openGoal()}><Plus size={20}/> New</button>
        </div>
        {data.savingsGoals.length ? data.savingsGoals.map((goal) => {
          const saved = goalBalances[goal.id] || 0
          const progress = goal.targetAmount ? saved / goal.targetAmount * 100 : 0
          return (
            <section className="card goal-card" key={goal.id}>
              <div className="goal-top">
                <div className="goal-icon"><Target size={20}/></div>
                <div><h3>{goal.name}</h3><span>{goal.targetDate ? `Target ${goal.targetDate}` : 'No target date'}</span></div>
                <RecordActions
                  label="Savings goal"
                  onEdit={() => openGoal(goal)}
                  onDelete={() => setConfirm({ collection: 'savingsGoals', id: goal.id, label: 'Savings goal' })}
                />
              </div>
              <h2>{pesos(saved)} <small>of {pesos(goal.targetAmount)}</small></h2>
              <div className="progress large"><div style={{ width: getProgressWidth(progress) }}/></div>
              <div className="goal-actions">
                <button className="button secondary" type="button" onClick={() => setModal({ kind: 'savings', goal })}><ArrowDownLeft size={16}/> Withdraw</button>
                <button className="button primary" type="button" onClick={() => setModal({ kind: 'savings', goal })}><Plus size={16}/> Contribute</button>
              </div>
            </section>
          )
        }) : <EmptyState icon={<PiggyBank/>} title="No savings goals" text="Create a goal and start building toward it." action="Create goal" onAction={() => openGoal()}/>}
      </>
    )
  }

  const renderReports = () => {
    const monthly = {}
    data.transactions.forEach((tx) => {
      const key = monthKey(tx.date)
      if (!key) return
      monthly[key] ||= { month: key, income: 0, expenses: 0 }
      monthly[key][tx.type === 'income' ? 'income' : 'expenses'] += tx.amount
    })
    const monthlyData = Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month)).map((item) => ({
      ...item, income: item.income / 100, expenses: item.expenses / 100,
    }))
    const categoryMap = {}
    data.transactions.filter((tx) => tx.type === 'expense' && monthKey(tx.date) === selectedMonth).forEach((tx) => {
      categoryMap[tx.category] = (categoryMap[tx.category] || 0) + tx.amount
    })
    const categoryData = Object.entries(categoryMap).map(([name, value]) => ({ name, value: value / 100 })).sort((a, b) => b.value - a.value)

    return (
      <>
        <div className="page-heading"><div><span className="eyebrow">Financial insights</span><h1>Reports</h1></div></div>
        <section className="card chart-card">
          <h3>Income vs expenses</h3>
          {monthlyData.length ? <ResponsiveContainer width="100%" height={230}><BarChart data={monthlyData}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month"/><YAxis/><Tooltip formatter={(value) => pesos(value * 100)}/><Bar dataKey="income" fill="#16a34a" radius={[5, 5, 0, 0]}/><Bar dataKey="expenses" fill="#ef4444" radius={[5, 5, 0, 0]}/></BarChart></ResponsiveContainer> : <EmptyState icon={<ChartNoAxesCombined/>} title="No report data" text="Add transactions to see trends."/>}
        </section>
        <section className="card chart-card">
          <h3>Expenses by category</h3>
          {categoryData.length ? <ResponsiveContainer width="100%" height={250}><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>{categoryData.map((_, index) => <Cell key={index} fill={colors[index % colors.length]}/>)}</Pie><Tooltip formatter={(value) => pesos(value * 100)}/></PieChart></ResponsiveContainer> : <EmptyState icon={<ChartNoAxesCombined/>} title="No expense data" text={`Add expenses for ${selectedMonth}.`}/>}
        </section>
      </>
    )
  }

  const renderSettings = () => (
    <>
      <div className="page-heading"><div><span className="eyebrow">Preferences and data</span><h1>Settings</h1></div></div>
      <section className="card settings-card storage-card">
        <div className="card-heading"><h3>Storage and cleanup</h3></div>
        <div className="storage-usage-row">
          <span className="settings-icon"><Database size={20}/></span>
          <div><strong>Saved app data</strong><span>Stored on this device</span></div>
          <strong className="storage-size">{formatBytes(storageBytes)}</strong>
        </div>
        <p className="storage-description">Approximate size of your saved records. This does not include cached app files.</p>
        <label className="retention-setting" htmlFor="cleanup-retention">
          <span>Keep transaction history for</span>
          <select
            id="cleanup-retention"
            value={retentionMonths}
            onChange={(event) => {
              const months = Number(event.target.value)
              persist((current) => ({
                ...current,
                settings: { ...current.settings, cleanupRetentionMonths: months },
              }))
            }}
          >
            {cleanupRetentionOptions.map((months) => <option key={months} value={months}>{months} months</option>)}
          </select>
        </label>
        <div className="storage-cleanup-info">
          <span>{oldTransactionCount
            ? `${oldTransactionCount} older transaction${oldTransactionCount === 1 ? '' : 's'} before ${formatMonthLabel(cleanupCutoffMonth)}.`
            : `No transactions before ${formatMonthLabel(cleanupCutoffMonth)}.`}</span>
          {oldTransactionCount > 0 && (
            <button className="button secondary storage-cleanup-button" type="button" onClick={() => setModal('cleanup')}>
              <Trash2 size={16}/>Review old transactions
            </button>
          )}
        </div>
      </section>
      <section className="card settings-card">
        <button className="settings-row" type="button" onClick={() => persist((current) => ({ ...current, settings: { ...current.settings, theme: current.settings.theme === 'dark' ? 'light' : 'dark' } }))}>
          <span className="settings-icon">{data.settings.theme === 'dark' ? <Sun/> : <Moon/>}</span>
          <div><strong>Theme</strong><span>{data.settings.theme === 'dark' ? 'Dark mode' : 'Light mode'}</span></div>
          <ChevronRight size={18}/>
        </button>
      </section>
      <section className="card settings-card">
        <button className="settings-row" type="button" onClick={() => exportCsv('all')}><span className="settings-icon"><Download/></span><div><strong>Export transactions</strong><span>Download CSV file</span></div><ChevronRight size={18}/></button>
        <button className="settings-row" type="button" onClick={() => download(exportBackup(data), `budjet-backup-${today()}.json`, 'application/json')}><span className="settings-icon"><Download/></span><div><strong>Backup data</strong><span>Export JSON backup</span></div><ChevronRight size={18}/></button>
        <label className="settings-row"><span className="settings-icon"><Upload/></span><div><strong>Restore backup</strong><span>Import JSON file</span></div><input type="file" accept=".json,application/json" onChange={importBackup}/><ChevronRight size={18}/></label>
      </section>
      <section className="card notification-card">
        <div className="card-heading"><h3>Notifications</h3><button className="text-button" type="button" onClick={() => persist((current) => ({ ...current, notifications: current.notifications.map((notice) => ({ ...notice, read: true })) }))}>Mark all read</button></div>
        {data.notifications.length ? data.notifications.map((notice) => (
          <button className={`notice ${notice.read ? '' : 'unread'}`} type="button" key={notice.id} onClick={() => persist((current) => ({ ...current, notifications: current.notifications.map((item) => item.id === notice.id ? { ...item, read: true } : item) }))}>
            <Bell size={17}/><div><strong>{notice.title}</strong><span>{notice.message}</span></div>
          </button>
        )) : <EmptyState icon={<Bell/>} title="No notifications" text="Budget and savings alerts will appear here."/>}
      </section>
    </>
  )

  return (
    <div className="app-shell">
      <header className="app-header">
        <button className="brand" type="button" onClick={() => setTab('dashboard')}><img className="brand-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt=""/><strong>Budjet</strong></button>
        <div className="header-actions">
          {!installed && (
            <button className="install-app-button" type="button" onClick={installApp}>
              <Download size={17}/>
              <span>Install app</span>
            </button>
          )}
          <button className="notification-button" type="button" onClick={() => setTab('settings')} aria-label="Notifications"><Bell size={20}/>{unreadCount > 0 && <span>{unreadCount}</span>}</button>
        </div>
      </header>
      <main className="app-main">
        {tab === 'dashboard' && renderDashboard()}
        {tab === 'transactions' && renderTransactions()}
        {tab === 'budgets' && renderBudgets()}
        {tab === 'goals' && renderGoals()}
        {tab === 'reports' && renderReports()}
        {tab === 'settings' && renderSettings()}
      </main>

      <button className="floating-add" type="button" onClick={() => openTransaction()} aria-label="Add transaction"><Plus size={26}/></button>
      <nav className="bottom-nav" aria-label="Primary navigation">
        {[
          ['dashboard', WalletCards, 'Home'],
          ['transactions', ReceiptText, 'Transactions'],
          ['budgets', WalletCards, 'Budgets'],
          ['goals', Target, 'Goals'],
          ['reports', ChartNoAxesCombined, 'Reports'],
        ].map(([name, Icon, label]) => (
          <button type="button" key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}><Icon size={21}/><span>{label}</span></button>
        ))}
      </nav>

      {modal === 'transaction' && (
        <TransactionModal initial={editing} onClose={() => setModal(null)} onSave={(tx) => {
          persist((current) => ({
            ...current,
            transactions: editing?.id
              ? current.transactions.map((item) => item.id === editing.id ? tx : item)
              : [...current.transactions, tx],
          }), editing?.id ? 'Transaction updated' : 'Transaction added')
          setModal(null)
        }}/>
      )}
      {modal === 'budget' && (
        <BudgetModal initial={editing || { month: selectedMonth }} month={selectedMonth} data={data} onClose={() => setModal(null)} onSave={(budgetRecord) => {
          persist((current) => ({
            ...current,
            budgets: editing?.id
              ? current.budgets.map((item) => item.id === editing.id ? budgetRecord : item)
              : [...current.budgets.filter((item) => item.month !== budgetRecord.month), budgetRecord],
          }), editing?.id ? 'Budget updated' : 'Budget created')
          setModal(null)
        }}/>
      )}
      {modal === 'goal' && (
        <GoalModal initial={editing} onClose={() => setModal(null)} onSave={(goal) => {
          persist((current) => ({
            ...current,
            savingsGoals: editing?.id
              ? current.savingsGoals.map((item) => item.id === editing.id ? goal : item)
              : [...current.savingsGoals, goal],
          }), editing?.id ? 'Goal updated' : 'Goal created')
          setModal(null)
        }}/>
      )}
      {modal?.kind === 'savings' && (
        <SavingsModal goal={modal.goal} data={data} onClose={() => setModal(null)} onSave={(entry) => {
          persist((current) => ({
            ...current,
            savingsContributions: [...current.savingsContributions, entry],
          }), entry.kind === 'withdrawal' ? 'Savings withdrawn' : 'Contribution recorded')
          setModal(null)
        }}/>
      )}
      {modal?.kind === 'install-help' && (
        <Modal title="Install Budjet" onClose={() => setModal(null)}>
          <div className="install-help">
            <p>Add Budjet to your device’s home screen to open it like an app.</p>
            <div><strong>Android (Chrome)</strong><span>Open the browser menu ⋮ and choose <b>Install app</b> or <b>Add to Home screen</b>.</span></div>
            <div><strong>iPhone or iPad (Safari)</strong><span>Tap <b>Share</b>, then choose <b>Add to Home Screen</b>.</span></div>
            <p className="install-note">Install from the secure HTTPS app address. Local development links are for testing and will not work offline after you disconnect from the development server. Open the installed app once while online so its app shell can be cached.</p>
            <button type="button" className="button primary full" onClick={() => setModal(null)}>Got it</button>
          </div>
        </Modal>
      )}
      {modal === 'cleanup' && (
        <CleanupTransactionsModal
          transactions={data.transactions}
          retentionMonths={retentionMonths}
          onCancel={() => setModal(null)}
          onBackup={() => download(exportBackup(data), `budjet-backup-${today()}.json`, 'application/json')}
          onClean={cleanOldTransactions}
        />
      )}
      {confirm && <ConfirmDialog message={`Delete this ${confirm.label.toLowerCase()}? This cannot be undone.`} onCancel={() => setConfirm(null)} onConfirm={deleteRecord}/>}
      {toast && <div className="toast"><Check size={17}/>{toast}</div>}
    </div>
  )
}

function TransactionList({ transactions, onEdit, onDelete, compact = false }) {
  return (
    <div className="transaction-list">
      {transactions.map((tx) => (
        <div className={`transaction-row${compact ? ' compact' : ''}`} key={tx.id}>
          <div className={`transaction-icon ${tx.type}`}><ArrowDownLeft size={18} style={{ transform: tx.type === 'expense' ? 'rotate(180deg)' : undefined }}/></div>
          <div className="transaction-info"><strong>{tx.description || tx.category}</strong><span>{tx.category} · {tx.date}</span></div>
          <div className="transaction-amount"><strong className={tx.type === 'income' ? 'positive' : 'negative'}>{tx.type === 'income' ? '+' : '-'}{pesos(tx.amount)}</strong><span>{tx.paymentMethod}</span></div>
          {!compact && <RecordActions label="Transaction" onEdit={() => onEdit(tx)} onDelete={() => onDelete(tx)}/>}
        </div>
      ))}
    </div>
  )
}

function RecordActions({ label, onEdit, onDelete }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false)
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        containerRef.current?.querySelector('button')?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const runAction = (action) => {
    setOpen(false)
    action()
  }

  return (
    <div className="record-actions" ref={containerRef}>
      <button
        className="icon-button record-actions-trigger"
        type="button"
        aria-label={`${label} actions`}
        aria-expanded={open}
        title={`${label} actions`}
        onClick={() => setOpen((current) => !current)}
      >
        <MoreVertical size={19}/>
      </button>
      {open && (
        <div className="record-actions-menu">
          <button type="button" onClick={() => runAction(onEdit)}><Pencil size={16}/>Edit</button>
          <button className="delete-action" type="button" onClick={() => runAction(onDelete)}><Trash2 size={16}/>Delete</button>
        </div>
      )}
    </div>
  )
}

function EmptyState({ icon, title, text, action, onAction }) {
  return (
    <div className="empty-state">
      <div>{icon}</div><h3>{title}</h3><p>{text}</p>
      {action && <button className="button primary" type="button" onClick={onAction}><Plus size={16}/>{action}</button>}
    </div>
  )
}

function ExpenseBreakdown({ transactions }) {
  const map = {}
  transactions.forEach((tx) => { map[tx.category] = (map[tx.category] || 0) + tx.amount })
  const data = Object.entries(map).map(([name, value]) => ({ name, value: value / 100 })).sort((a, b) => b.value - a.value)
  if (!data.length) return <EmptyState icon={<ChartNoAxesCombined/>} title="No expense data" text="Expenses in this month will appear here."/>
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart><Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={78} paddingAngle={2}>{data.map((_, index) => <Cell key={index} fill={colors[index % colors.length]}/>)}</Pie><Tooltip formatter={(value) => pesos(value * 100)}/></PieChart>
    </ResponsiveContainer>
  )
}

function SavingsGoalsCompact({ goals, contributions }) {
  if (!goals.length) return <EmptyState icon={<Target/>} title="No savings goals" text="Set a goal to track your progress." action="Create goal" onAction={() => window.location.hash = 'goals'} />
  const { goalBalances } = savingsTotals(goals, contributions)
  return (
    <div className="compact-goals">
      {goals.slice(0, 3).map((goal) => {
        const saved = goalBalances[goal.id] || 0
        const progress = goal.targetAmount ? saved / goal.targetAmount * 100 : 0
        return <div className="compact-goal" key={goal.id}><div><strong>{goal.name}</strong><span>{pesos(saved)} of {pesos(goal.targetAmount)}</span></div><div className="progress"><div style={{ width: getProgressWidth(progress) }}/></div></div>
      })}
    </div>
  )
}

function TransactionModal({ initial, onClose, onSave }) {
  const [type, setType] = useState(initial?.type || 'expense')
  const [amount, setAmount] = useState(initial ? (initial.amount / 100).toFixed(2) : '')
  const [category, setCategory] = useState(initial?.category || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [date, setDate] = useState(initial?.date || today())
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod || 'Cash')
  const [error, setError] = useState('')
  const categories = type === 'income' ? incomeCategories : expenseCategories

  const submit = (event) => {
    event.preventDefault()
    const centavos = toCentavos(amount)
    if (centavos <= 0) return setError('Enter an amount greater than zero.')
    if (!category) return setError('Select a category.')
    if (!validDate(date)) return setError('Enter a valid date.')
    if (description.length > 120) return setError('Description is too long.')
    onSave({
      id: initial?.id || createId('transaction'), type, amount: centavos, category, description,
      date, paymentMethod, createdAt: initial?.createdAt || new Date().toISOString(),
    })
  }

  return (
    <Modal title={initial?.id ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="segmented">
          <button type="button" className={type === 'income' ? 'active income' : ''} onClick={() => { setType('income'); setCategory('') }}>Income</button>
          <button type="button" className={type === 'expense' ? 'active expense' : ''} onClick={() => { setType('expense'); setCategory('') }}>Expense</button>
        </div>
        <label>Amount<MoneyInput required value={amount} onChange={setAmount}/></label>
        <label>Category<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Select category</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What was this for?" maxLength={120}/></label>
        <label>Date<input required type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label>
        <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>{['Cash', 'Debit card', 'Credit card', 'Bank transfer', 'E-wallet', 'Other'].map((item) => <option key={item}>{item}</option>)}</select></label>
        {error && <p className="form-error">{error}</p>}
        <button className="button primary full" type="submit">{initial?.id ? 'Save changes' : 'Add transaction'}</button>
      </form>
    </Modal>
  )
}

function BudgetModal({ initial, month, data, onClose, onSave }) {
  const [budgetMonth, setBudgetMonth] = useState(initial?.month || month || currentMonth())
  const [amount, setAmount] = useState(() => {
    if (initial?.amount === null || initial?.amount === undefined || initial.amount === '') return ''
    const initialAmount = Number(initial?.amount)
    return Number.isFinite(initialAmount) ? (initialAmount / 100).toFixed(2) : ''
  })
  const [categoryLimits, setCategoryLimits] = useState(() =>
    Object.fromEntries(
      Object.entries(initial?.categoryLimits || {})
        .filter(([, limit]) => limit !== null && limit !== '' && Number.isFinite(Number(limit)))
        .map(([category, limit]) => [category, (Number(limit) / 100).toFixed(2)]),
    ),
  )
  const [error, setError] = useState('')

  const setLimit = (category, value) => {
    setCategoryLimits((current) => {
      const next = { ...current }
      if (!value) delete next[category]
      else next[category] = value
      return next
    })
  }

  const submit = (event) => {
    event.preventDefault()
    if (!/^\d{4}-\d{2}$/.test(budgetMonth)) return setError('Enter a valid month.')
    const centavos = toCentavos(amount)
    if (centavos <= 0) return setError('Budget must be greater than zero.')
    if (!initial?.id && data.budgets.some((item) => item.month === budgetMonth)) return setError('A budget already exists for this month.')
    const savedLimits = Object.fromEntries(
      Object.entries(categoryLimits)
        .map(([category, value]) => [category, toCentavos(value)])
        .filter(([, value]) => value > 0),
    )
    onSave({ id: initial?.id || createId('budget'), month: budgetMonth, amount: centavos, categoryLimits: savedLimits })
  }

  return (
    <Modal title={initial?.id ? 'Edit budget' : 'Create budget'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Month<input type="month" value={budgetMonth} onChange={(event) => setBudgetMonth(event.target.value)} required/></label>
        <label>Total budget<MoneyInput required value={amount} onChange={setAmount}/></label>
        <fieldset className="category-limits-form"><legend>Category limits <span>Optional</span></legend>
          {expenseCategories.map((category) => (
            <label key={category}>{category}<MoneyInput aria-label={`${category} limit in Philippine pesos`} value={categoryLimits[category] || ''} onChange={(value) => setLimit(category, value)}/></label>
          ))}
        </fieldset>
        {error && <p className="form-error">{error}</p>}
        <button className="button primary full" type="submit">Save budget</button>
      </form>
    </Modal>
  )
}

function GoalModal({ initial, onClose, onSave }) {
  const [name, setName] = useState(initial?.name || '')
  const [targetAmount, setTargetAmount] = useState(initial ? (initial.targetAmount / 100).toFixed(2) : '')
  const [targetDate, setTargetDate] = useState(initial?.targetDate || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [error, setError] = useState('')

  const submit = (event) => {
    event.preventDefault()
    const target = toCentavos(targetAmount)
    if (!name.trim()) return setError('Enter a goal name.')
    if (target <= 0) return setError('Target amount must be greater than zero.')
    onSave({ id: initial?.id || createId('goal'), name: name.trim(), targetAmount: target, targetDate, description, createdAt: initial?.createdAt || new Date().toISOString() })
  }

  return (
    <Modal title={initial?.id ? 'Edit savings goal' : 'Create savings goal'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Goal name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Emergency fund" maxLength={80} required/></label>
        <label>Target amount<MoneyInput required value={targetAmount} onChange={setTargetAmount}/></label>
        <label>Target date<input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)}/></label>
        <label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional description" maxLength={200}/></label>
        {error && <p className="form-error">{error}</p>}
        <button className="button primary full" type="submit">Save goal</button>
      </form>
    </Modal>
  )
}

function SavingsModal({ goal, data, onClose, onSave }) {
  const [kind, setKind] = useState('contribution')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const { goalBalances } = savingsTotals(data.savingsGoals, data.savingsContributions)
  const saved = goalBalances[goal.id] || 0
  const balance = availableBalance(data.transactions, data.savingsGoals, data.savingsContributions)

  const submit = (event) => {
    event.preventDefault()
    const centavos = toCentavos(amount)
    if (centavos <= 0) return setError('Enter an amount greater than zero.')
    if (kind === 'contribution' && centavos > balance) return setError('This contribution exceeds your available unallocated funds.')
    if (kind === 'withdrawal' && centavos > saved) return setError('This withdrawal exceeds the goal balance.')
    onSave({ id: createId('saving'), goalId: goal.id, kind, amount: centavos, date: today(), createdAt: new Date().toISOString() })
  }

  return (
    <Modal title="Update savings" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="segmented">
          <button type="button" className={kind === 'contribution' ? 'active income' : ''} onClick={() => setKind('contribution')}>Contribute</button>
          <button type="button" className={kind === 'withdrawal' ? 'active expense' : ''} onClick={() => setKind('withdrawal')}>Withdraw</button>
        </div>
        <div className="savings-balance"><span>{kind === 'contribution' ? 'Available unallocated funds' : 'Goal balance'}</span><strong>{pesos(kind === 'contribution' ? balance : saved)}</strong></div>
        <label>Amount<MoneyInput required value={amount} onChange={setAmount}/></label>
        {error && <p className="form-error">{error}</p>}
        <button className="button primary full" type="submit">Record update</button>
      </form>
    </Modal>
  )
}

export default App
