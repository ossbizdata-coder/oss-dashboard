import { useEffect, useMemo, useState } from 'react'
import { dailyCashApi, expenseTypeApi, adminTransactionApi, reportApi } from '../services/api.js'
import { PageHeader, LoadingSpinner, formatRs, EmptyState } from '../components/ui.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'
import { ChevronLeft, ChevronRight, Pencil, Trash2, X, Check, Receipt, RefreshCw } from 'lucide-react'
import { format, subDays, addDays } from 'date-fns'
import { formatSLShort } from '../utils/timezone.js'
import { sanitizeDisplayText } from '../utils/businessSettings.js'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, LabelList,
} from 'recharts'

const SHOPS = [
  { code: 'CAFE', label: 'Cafe', color: 'border-[#068A4B]', textColor: 'text-[#068A4B]', lightBg: 'bg-green-50' },
  { code: 'BOOKSHOP', label: 'Bookshop', color: 'border-[#1565C0]', textColor: 'text-[#1565C0]', lightBg: 'bg-blue-50' },
  { code: 'FOODHUT', label: 'Food Hut', color: 'border-[#B65505]', textColor: 'text-[#B65505]', lightBg: 'bg-orange-50' },
]

const CHART_COLORS = ['#ef4444', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#e11d48', '#65a30d']

export default function ExpensesPage() {
  const { isSuperAdmin } = useAuth()
  const [tab, setTab] = useState('monthly')
  const [dailyDate, setDailyDate] = useState(new Date())
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'))
  const [shopData, setShopData] = useState({})
  const [expenseTypes, setExpenseTypes] = useState([])
  const [filterExpenseTypeId, setFilterExpenseTypeId] = useState(null)
  const [monthlyExpenseTypeId, setMonthlyExpenseTypeId] = useState(null)
  const [graphExpenseTypeId, setGraphExpenseTypeId] = useState(null)
  const [monthlyExpenses, setMonthlyExpenses] = useState([])
  const [loadingDaily, setLoadingDaily] = useState(true)
  const [loadingMonthly, setLoadingMonthly] = useState(true)
  const [editItem, setEditItem] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const dateStr = format(dailyDate, 'yyyy-MM-dd')
  const isToday = dateStr === format(new Date(), 'yyyy-MM-dd')
  const [selectedYear, selectedMonthValue] = selectedMonth.split('-').map(Number)

  const loadExpenseTypes = async () => {
    const response = await expenseTypeApi.getAll()
    setExpenseTypes(response.data || [])
  }

  const loadDaily = async () => {
    setLoadingDaily(true)
    try {
      const results = await Promise.allSettled(SHOPS.map((shop) => dailyCashApi.getSummary(shop.code, dateStr)))
      const map = {}
      results.forEach((result, index) => {
        const code = SHOPS[index].code
        if (result.status === 'fulfilled') {
          const data = result.value.data || {}
          map[code] = {
            dailyCashId: data.dailyCashId,
            locked: data.locked,
            totalExpenses: data.totalExpenses || 0,
            expenses: data.expenses || [],
          }
        } else {
          map[code] = { dailyCashId: null, locked: false, totalExpenses: 0, expenses: [] }
        }
      })
      setShopData(map)
    } finally {
      setLoadingDaily(false)
    }
  }

  const loadMonthly = async () => {
    setLoadingMonthly(true)
    try {
      const response = await reportApi.getMonthlyExpenseItems(selectedYear, selectedMonthValue)
      setMonthlyExpenses(response.data || [])
    } finally {
      setLoadingMonthly(false)
    }
  }

  const refreshAll = async () => {
    await Promise.all([loadExpenseTypes(), loadDaily(), loadMonthly()])
  }

  useEffect(() => {
    loadExpenseTypes()
  }, [])

  useEffect(() => {
    loadDaily()
  }, [dateStr])

  useEffect(() => {
    loadMonthly()
  }, [selectedMonth])

  const filteredShopData = useMemo(() => (
    Object.entries(shopData).reduce((acc, [code, shop]) => {
      const filteredExpenses = filterExpenseTypeId
        ? shop.expenses.filter((expense) => expense.expenseTypeId === filterExpenseTypeId)
        : shop.expenses
      acc[code] = {
        ...shop,
        expenses: filteredExpenses,
        totalExpenses: filteredExpenses.reduce((sum, expense) => sum + (expense.amount || 0), 0),
      }
      return acc
    }, {})
  ), [filterExpenseTypeId, shopData])

  const grandTotal = SHOPS.reduce((sum, shop) => sum + (filteredShopData[shop.code]?.totalExpenses || 0), 0)
  const nonZeroDailyShops = SHOPS
    .map((shop) => ({ ...shop, data: filteredShopData[shop.code] || { expenses: [], totalExpenses: 0 } }))
    .filter((shop) => shop.data.totalExpenses > 0)

  const filteredMonthlyExpenses = monthlyExpenseTypeId
    ? monthlyExpenses.filter((expense) => Number(expense.expenseTypeId) === monthlyExpenseTypeId)
    : monthlyExpenses

  const monthlyTotal = monthlyExpenses.reduce((sum, expense) => sum + (expense.amount || 0), 0)
  const filteredMonthlyTotal = filteredMonthlyExpenses.reduce((sum, expense) => sum + (expense.amount || 0), 0)

  const monthlyExpenseTypeTotals = useMemo(() => (
    monthlyExpenses.reduce((acc, expense) => {
      const typeId = Number(expense.expenseTypeId)
      if (!typeId) return acc
      acc[typeId] = (acc[typeId] || 0) + Number(expense.amount || 0)
      return acc
    }, {})
  ), [monthlyExpenses])

  const monthlyExpenseTypeOptions = useMemo(() => (
    Object.entries(monthlyExpenseTypeTotals)
      .filter(([, total]) => total !== 0)
      .map(([typeId]) => {
        const id = Number(typeId)
        const type = expenseTypes.find((row) => row.id === id)
        return {
          id,
          name: sanitizeDisplayText(type?.name || monthlyExpenses.find((row) => Number(row.expenseTypeId) === id)?.expenseTypeName || 'Expense'),
        }
      })
      .sort((left, right) => left.name.localeCompare(right.name))
  ), [monthlyExpenseTypeTotals, expenseTypes, monthlyExpenses])

  useEffect(() => {
    if (monthlyExpenseTypeId && !monthlyExpenseTypeOptions.some((type) => type.id === monthlyExpenseTypeId)) {
      setMonthlyExpenseTypeId(null)
    }
  }, [monthlyExpenseTypeId, monthlyExpenseTypeOptions])

  useEffect(() => {
    if (graphExpenseTypeId && !monthlyExpenseTypeOptions.some((type) => type.id === graphExpenseTypeId)) {
      setGraphExpenseTypeId(null)
    }
  }, [graphExpenseTypeId, monthlyExpenseTypeOptions])

  const graphSeries = useMemo(() => (
    monthlyExpenseTypeOptions.map((type, index) => ({
      ...type,
      dataKey: `expenseType_${type.id}`,
      color: CHART_COLORS[index % CHART_COLORS.length],
    }))
  ), [monthlyExpenseTypeOptions])

  const graphSeriesByTypeId = useMemo(() => (
    graphSeries.reduce((acc, series) => {
      acc[series.id] = series
      return acc
    }, {})
  ), [graphSeries])

  const monthlyGraphData = useMemo(() => {
    const byDate = {}
    monthlyExpenses.forEach((expense) => {
      const amount = Number(expense.amount || 0)
      if (amount === 0) return
      const expenseTypeId = Number(expense.expenseTypeId)
      if (graphExpenseTypeId && expenseTypeId !== graphExpenseTypeId) return
      const businessDate = expense.businessDate || ''
      if (!businessDate) return
      const series = graphSeriesByTypeId[expenseTypeId]
      if (!series) return
      if (!byDate[businessDate]) {
        byDate[businessDate] = { businessDate, total: 0 }
      }
      byDate[businessDate][series.dataKey] = (byDate[businessDate][series.dataKey] || 0) + amount
      byDate[businessDate].total += amount
    })
    return Object.values(byDate).sort((left, right) => String(left.businessDate).localeCompare(String(right.businessDate)))
  }, [monthlyExpenses, graphSeriesByTypeId, graphExpenseTypeId])

  const filteredGraphSeries = graphExpenseTypeId
    ? graphSeries.filter((series) => series.id === graphExpenseTypeId)
    : graphSeries

  const monthlyShopTotals = SHOPS.map((shop) => ({
    ...shop,
    total: filteredMonthlyExpenses
      .filter((expense) => expense.shopCode === shop.code)
      .reduce((sum, expense) => sum + (expense.amount || 0), 0),
  }))

  const openEdit = (expense, shopCode) => setEditItem({
    id: expense.id,
    amount: expense.amount,
    description: expense.description || '',
    expenseTypeId: expense.expenseTypeId,
    shopCode,
  })

  const closeEdit = () => setEditItem(null)

  const saveEdit = async () => {
    if (!editItem) return
    setSaving(true)
    try {
      await adminTransactionApi.update(editItem.id, {
        amount: parseFloat(editItem.amount),
        description: editItem.description,
        expenseTypeId: editItem.expenseTypeId,
      })
      closeEdit()
      await refreshAll()
    } catch (error) {
      alert('Failed to save: ' + (error?.response?.data?.error || error.message))
    } finally {
      setSaving(false)
    }
  }

  const doDelete = async (id) => {
    setDeleting(id)
    try {
      await adminTransactionApi.delete(id)
      setDeleteConfirm(null)
      await refreshAll()
    } catch (error) {
      alert('Failed to delete: ' + (error?.response?.data?.error || error.message))
    } finally {
      setDeleting(null)
    }
  }

  const sortedExpenseTypes = expenseTypes.slice().sort((left, right) =>
    sanitizeDisplayText(left.name, '').localeCompare(sanitizeDisplayText(right.name, ''))
  )

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="Monthly and daily expenses across all shops"
        action={(
          <>
            <input
              type="month"
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className="text-sm font-medium bg-white border border-gray-200 rounded-2xl px-3 py-2 text-gray-700 outline-none focus:ring-2 focus:ring-primary-400"
            />
            <button onClick={refreshAll} className="btn-outline flex items-center gap-2 text-sm">
              <RefreshCw size={14} /> Refresh
            </button>
          </>
        )}
      />

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTab('monthly')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === 'monthly' ? 'bg-primary-700 text-white shadow-sm' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
        >
          Monthly Expenses
        </button>
        <button
          onClick={() => setTab('graph')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === 'graph' ? 'bg-primary-700 text-white shadow-sm' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
        >
          Graph
        </button>
        <button
          onClick={() => setTab('category')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === 'category' ? 'bg-primary-700 text-white shadow-sm' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
        >
          Expenses by Category
        </button>
        <button
          onClick={() => setTab('items')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === 'items' ? 'bg-primary-700 text-white shadow-sm' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
        >
          Expenses by Item
        </button>
        <button
          onClick={() => setTab('daily')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === 'daily' ? 'bg-primary-700 text-white shadow-sm' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
        >
          Daily Expenses
        </button>
      </div>

      {tab === 'monthly' ? (
        <div className="card mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-semibold text-gray-800">Monthly Expenses</h2>
              <p className="text-sm text-gray-500 mt-1">Overall expenses for the selected month with expense-type filtering.</p>
            </div>
            <select
              value={monthlyExpenseTypeId || ''}
              onChange={(event) => setMonthlyExpenseTypeId(event.target.value ? parseInt(event.target.value) : null)}
              className="text-sm font-medium bg-white border border-gray-200 rounded-2xl px-3 py-2 text-gray-700 outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="">All Expense Types</option>
              {monthlyExpenseTypeOptions.map((type) => (
                <option key={type.id} value={type.id}>{type.name}</option>
              ))}
            </select>
          </div>

          {loadingMonthly ? <LoadingSpinner /> : (
            filteredMonthlyExpenses.length === 0 ? (
              <EmptyState icon={Receipt} title="No monthly expenses" description="No expense records were found for the selected month." />
            ) : tab === 'category' ? (
              (() => {
                const categoryTotals = filteredMonthlyExpenses.reduce((acc, expense) => {
                  const typeName = sanitizeDisplayText(expense.expenseTypeName, 'Other')
                  acc[typeName] = (acc[typeName] || 0) + Number(expense.amount || 0)
                  return acc
                }, {})
                const categoryData = Object.entries(categoryTotals)
                  .map(([name, value]) => ({ name, value }))
                  .sort((left, right) => right.value - left.value)

                return (
                  <div className="card mb-6">
                    <div className="mb-5">
                      <h2 className="font-semibold text-gray-800">Expenses by Category</h2>
                      <p className="text-sm text-gray-500 mt-1">Distribution of monthly expenses grouped by category.</p>
                    </div>
                    {loadingMonthly ? <LoadingSpinner /> : (
                      categoryData.length === 0 ? (
                        <EmptyState icon={Receipt} title="No monthly expenses" description="No expense records were found for the selected month." />
                      ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <div className="h-[400px]">
                            <ResponsiveContainer>
                              <PieChart>
                                <Pie
                                  data={categoryData}
                                  cx="50%"
                                  cy="50%"
                                  outerRadius={120}
                                  dataKey="value"
                                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                                >
                                  {categoryData.map((_, index) => <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}
                                </Pie>
                                <Tooltip formatter={(value) => formatRs(value)} />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                          <div>
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-gray-500">
                                  <th className="pb-2 text-left">Category</th>
                                  <th className="pb-2 text-right">Amount</th>
                                  <th className="pb-2 text-right">%</th>
                                </tr>
                              </thead>
                              <tbody>
                                {categoryData.map((item) => (
                                  <tr key={item.name} className="border-b">
                                    <td className="py-2 font-medium">{item.name}</td>
                                    <td className="py-2 text-right font-bold text-red-600">{formatRs(item.value)}</td>
                                    <td className="py-2 text-right text-gray-500">{(filteredMonthlyTotal > 0 ? (item.value / filteredMonthlyTotal) * 100 : 0).toFixed(1)}%</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )
              })()
            ) : tab === 'items' ? (
              (() => {
                const itemTotals = filteredMonthlyExpenses.reduce((acc, expense) => {
                  const typeName = sanitizeDisplayText(expense.expenseTypeName, 'Other')
                  const itemName = sanitizeDisplayText(expense.description, typeName)
                  acc[itemName] = (acc[itemName] || 0) + Number(expense.amount || 0)
                  return acc
                }, {})
                const topItemsData = Object.entries(itemTotals)
                  .map(([name, value]) => ({ name, value }))
                  .sort((left, right) => right.value - left.value)

                return (
                  <div className="card mb-6">
                    <div className="mb-5">
                      <h2 className="font-semibold text-gray-800">Expenses by Item</h2>
                      <p className="text-sm text-gray-500 mt-1">Top monthly itemized expenses for the selected filters.</p>
                    </div>
                    {loadingMonthly ? <LoadingSpinner /> : (
                      topItemsData.length === 0 ? (
                        <EmptyState icon={Receipt} title="No itemized expenses" description="No itemized expense records were found for the selected month." />
                      ) : (
                        <div className="h-[600px]">
                          <ResponsiveContainer>
                            <BarChart data={topItemsData.slice(0, 30)} layout="vertical" margin={{ left: 40, right: 100 }}>
                              <CartesianGrid strokeDasharray="3 3" horizontal vertical={false} />
                              <XAxis type="number" hide />
                              <YAxis dataKey="name" type="category" width={180} tick={{ fontSize: 11, fontWeight: 500 }} />
                              <Tooltip formatter={(value) => formatRs(value)} />
                              <Bar dataKey="value" fill="#3f51b5" radius={[0, 4, 4, 0]} barSize={25}>
                                <LabelList dataKey="value" position="right" formatter={(value) => formatRs(value)} style={{ fontSize: 12, fontWeight: 'bold', fill: '#4b5563' }} />
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )
                    )}
                  </div>
                )
              })()
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-5">
                  <div className="rounded-2xl bg-red-50 px-4 py-4 border border-red-100 lg:col-span-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-red-600">Total Monthly Expenses</p>
                    <p className="text-2xl font-bold text-red-700 mt-2">{formatRs(monthlyTotal)}</p>
                    {monthlyExpenseTypeId && (
                      <p className="text-xs text-red-500 mt-1">Filtered: {formatRs(filteredMonthlyTotal)}</p>
                    )}
                  </div>
                  {monthlyShopTotals.map((shop) => (
                    <div key={shop.code} className={`rounded-2xl border px-4 py-4 ${shop.color}`}>
                      <p className={`text-xs font-bold uppercase tracking-wide ${shop.textColor}`}>{shop.label}</p>
                      <p className="text-xl font-bold text-gray-900 mt-2">{formatRs(shop.total)}</p>
                    </div>
                  ))}
                </div>
              </>
            )
          )}
        </div>
      ) : tab === 'graph' ? (
        <div className="card mb-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-800">Monthly Breakdown by Expense Type</h2>
              <p className="text-sm text-gray-500 mt-1">Y-axis shows dates (downward). X-axis shows total amount, broken down by expense type.</p>
            </div>
            <select
              value={graphExpenseTypeId || ''}
              onChange={(event) => setGraphExpenseTypeId(event.target.value ? parseInt(event.target.value, 10) : null)}
              className="text-sm font-medium bg-white border border-gray-200 rounded-2xl px-3 py-2 text-gray-700 outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="">All Expense Types</option>
              {monthlyExpenseTypeOptions.map((type) => (
                <option key={type.id} value={type.id}>{type.name}</option>
              ))}
            </select>
          </div>

          {loadingMonthly ? <LoadingSpinner /> : (
            monthlyGraphData.length === 0 || filteredGraphSeries.length === 0 ? (
              <EmptyState icon={Receipt} title="No graph data" description="No non-zero monthly expenses were found for graphing." />
            ) : (
              <ResponsiveContainer width="100%" height={420}>
                <BarChart data={monthlyGraphData} layout="vertical" margin={{ top: 10, right: 16, left: 16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="businessDate" width={90} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatRs(value)} />
                  <Legend />
                  {filteredGraphSeries.map((series) => (
                    <Bar key={series.dataKey} dataKey={series.dataKey} name={series.name} stackId="dailyTotal" fill={series.color} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div>
              <h2 className="text-base font-semibold text-gray-800">Daily Expenses</h2>
              <p className="text-sm text-gray-500">Expenses for the selected day across all shops.</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-white border border-gray-200 rounded-2xl px-2 py-1.5 gap-1 shadow-sm">
                <button onClick={() => setDailyDate((value) => subDays(value, 1))}
                  className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
                  <ChevronLeft size={16} />
                </button>
                <input
                  type="date"
                  value={dateStr}
                  max={format(new Date(), 'yyyy-MM-dd')}
                  onChange={(event) => event.target.value && setDailyDate(new Date(event.target.value + 'T00:00:00'))}
                  className="text-sm font-semibold text-gray-700 outline-none bg-transparent cursor-pointer px-1"
                />
                <button onClick={() => setDailyDate((value) => addDays(value, 1))} disabled={isToday}
                  className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-30">
                  <ChevronRight size={16} />
                </button>
              </div>
              <button onClick={() => setDailyDate(new Date())}
                className="text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 px-3 py-1.5 rounded-full font-medium transition-colors">
                Today
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 mb-6 flex-wrap">
            <select
              value={filterExpenseTypeId || ''}
              onChange={(event) => setFilterExpenseTypeId(event.target.value ? parseInt(event.target.value) : null)}
              className="text-sm font-medium bg-white border border-gray-200 rounded-2xl px-3 py-1.5 text-gray-700 outline-none hover:border-gray-300 focus:ring-2 focus:ring-primary-400"
            >
              <option value="">All Expense Types</option>
              {sortedExpenseTypes.map((type) => (
                <option key={type.id} value={type.id}>{sanitizeDisplayText(type.name)}</option>
              ))}
            </select>

            {!loadingDaily && (
              <span className="ml-auto font-bold text-red-600 text-sm bg-red-50 px-3 py-1.5 rounded-xl">
                Total: {formatRs(grandTotal)}
              </span>
            )}
          </div>

          {loadingDaily ? <LoadingSpinner /> : (
            nonZeroDailyShops.length === 0 ? (
              <EmptyState icon={Receipt} title="No daily expenses" description="No non-zero expenses were found for the selected day." />
            ) : (
              <div className="card p-0 overflow-hidden">
                {nonZeroDailyShops.map(({ code, label, textColor, data: shop }, index) => {
                  const expenses = shop.expenses
                  return (
                    <div key={code} className={index > 0 ? 'border-t border-gray-100' : ''}>
                      <div className="px-4 py-3 bg-gray-50 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <h3 className={`font-semibold text-sm ${textColor}`}>{label}</h3>
                          {shop.locked && (
                            <span className="text-[10px] text-orange-500 font-medium">LOCKED</span>
                          )}
                        </div>
                        <span className="text-sm font-bold text-red-600">{formatRs(shop.totalExpenses)}</span>
                      </div>

                      <div>
                        {expenses.map((expense) => (
                          <div key={expense.id} className="px-4 py-2.5 border-t border-gray-50 flex items-start justify-between gap-3 group">
                            <div className="min-w-0">
                              <p className="text-sm text-gray-800">
                                <span className="font-medium">{sanitizeDisplayText(expense.expenseTypeName, 'Expense')}</span>
                                {expense.description && (
                                  <span className="text-gray-500"> — {sanitizeDisplayText(expense.description)}</span>
                                )}
                              </p>
                              <p className="text-xs text-gray-400 mt-0.5">
                                {expense.createdAt ? formatSLShort(expense.createdAt) : ''}
                                {expense.recordedByName ? ` · ${expense.recordedByName}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-sm font-bold text-red-600">{formatRs(expense.amount)}</span>
                              {isSuperAdmin && (
                                <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ml-1">
                                  <button
                                    onClick={() => openEdit(expense, code)}
                                    className="p-1 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                    title="Edit"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  {deleteConfirm === expense.id ? (
                                    <>
                                      <button
                                        onClick={() => doDelete(expense.id)}
                                        disabled={deleting === expense.id}
                                        className="px-1.5 py-0.5 text-[10px] text-white bg-red-500 hover:bg-red-600 rounded disabled:opacity-50"
                                      >
                                        {deleting === expense.id ? '…' : 'Yes'}
                                      </button>
                                      <button
                                        onClick={() => setDeleteConfirm(null)}
                                        className="p-1 text-gray-400 hover:bg-gray-100 rounded"
                                      >
                                        <X size={11} />
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      onClick={() => setDeleteConfirm(expense.id)}
                                      className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"
                                      title="Delete"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          )}
        </>
      )}

      {editItem && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={closeEdit}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6"
            onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-bold text-gray-800">Edit Expense</h2>
              <button onClick={closeEdit} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Expense Type</label>
                <select
                  value={editItem.expenseTypeId || ''}
                  onChange={(event) => setEditItem((item) => ({ ...item, expenseTypeId: parseInt(event.target.value) }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                >
                  <option value="">— Select type —</option>
                  {sortedExpenseTypes.map((type) => (
                    <option key={type.id} value={type.id}>{sanitizeDisplayText(type.name)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Amount</label>
                <input
                  type="number"
                  value={editItem.amount}
                  onChange={(event) => setEditItem((item) => ({ ...item, amount: event.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
                <input
                  type="text"
                  value={editItem.description}
                  onChange={(event) => setEditItem((item) => ({ ...item, description: event.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  placeholder="Optional note"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={closeEdit}
                className="flex-1 border border-gray-200 text-gray-600 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50">
                Cancel
              </button>
              <button
                onClick={saveEdit}
                disabled={saving}
                className="flex-1 bg-primary-700 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-primary-800 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? 'Saving…' : <><Check size={15} /> Save</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
