import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, TrendingUp, TrendingDown, DollarSign, Landmark } from 'lucide-react'
import { startOfMonth, subMonths, addMonths } from 'date-fns'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { ostApi } from '../services/api.js'
import { PageHeader, LoadingSpinner, formatRs } from '../components/ui.jsx'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const toNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const getRecordDate = (record) => String(record?.date || record?.created_at || record?.createdAt || '')

export default function OneStopTransportPage() {
  const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()))
  const [loading, setLoading] = useState(true)
  const [monthData, setMonthData] = useState(null)
  const [trend, setTrend] = useState([])
  const [deposits, setDeposits] = useState([])
  const requestIdRef = useRef(0)

  const year = selectedMonth.getFullYear()
  const month = selectedMonth.getMonth() + 1

  const load = async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    try {
      const now = new Date()
      const trendEndMonth = year === now.getFullYear()
        ? month
        : year < now.getFullYear()
          ? 12
          : 0
      const trendRequests = Array.from({ length: trendEndMonth }, (_, index) =>
        ostApi.getMonthlySummary(year, index + 1)
      )

      const [selectedResponse, depositResponse, ...trendResponses] = await Promise.allSettled([
        ostApi.getMonthlySummary(year, month),
        ostApi.getBankDeposits(),
        ...trendRequests,
      ])

      if (requestId !== requestIdRef.current) return

      setMonthData(selectedResponse.status === 'fulfilled' ? (selectedResponse.value.data || {}) : null)
      setDeposits(depositResponse.status === 'fulfilled' && Array.isArray(depositResponse.value.data)
        ? depositResponse.value.data
        : [])

      setTrend(trendResponses.map((result, index) => {
        const data = result.status === 'fulfilled' ? (result.value.data || {}) : {}
        return {
          name: MONTHS[index],
          Income: Math.round(toNumber(data.totalIncome)),
          Expenses: Math.round(toNumber(data.totalExpenses)),
          Profit: Math.round(toNumber(data.totalProfit)),
        }
      }))
    } catch (_) {
      if (requestId === requestIdRef.current) {
        setMonthData(null)
        setDeposits([])
        setTrend([])
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }

  useEffect(() => { load() }, [year, month])

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`
  const monthDeposits = useMemo(() => deposits.filter((record) => getRecordDate(record).startsWith(monthPrefix)), [deposits, monthPrefix])
  const bankPayments = useMemo(() => monthDeposits.reduce((sum, record) => sum + toNumber(record.amount), 0), [monthDeposits])

  const bankBreakdown = useMemo(() => {
    const totals = monthDeposits.reduce((summary, record) => {
      const name = record.bank_name || record.bank || 'Other'
      summary[name] = (summary[name] || 0) + toNumber(record.amount)
      return summary
    }, {})
    return Object.entries(totals).map(([name, amount]) => ({ name, Amount: Math.round(amount) }))
  }, [monthDeposits])

  const income = toNumber(monthData?.totalIncome)
  const expenses = toNumber(monthData?.totalExpenses)
  const profit = toNumber(monthData?.totalProfit)
  const distance = toNumber(monthData?.totalDistanceKm)
  const ytdProfit = trend.reduce((sum, item) => sum + toNumber(item.Profit), 0)
  const ytdIncome = trend.reduce((sum, item) => sum + toNumber(item.Income), 0)
  const ytdExpenses = trend.reduce((sum, item) => sum + toNumber(item.Expenses), 0)

  return (
    <div>
      <PageHeader
        title="OneStopTransport"
        subtitle="Transport income, expenses, bank payments and profitability"
        action={(
          <>
            <div className="flex items-center bg-white border border-gray-200 rounded-2xl px-2 py-1.5 gap-1 shadow-sm">
              <button onClick={() => setSelectedMonth((date) => startOfMonth(subMonths(date, 1)))} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-semibold text-gray-700 px-3 min-w-[110px] text-center">{MONTHS[month - 1]} {year}</span>
              <button
                onClick={() => setSelectedMonth((date) => startOfMonth(addMonths(date, 1)))}
                disabled={selectedMonth >= startOfMonth(new Date())}
                className="p-1.5 hover:bg-gray-100 rounded-lg disabled:opacity-30"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <button onClick={load} className="btn-outline flex items-center gap-2 text-sm"><RefreshCw size={15} /> Refresh</button>
          </>
        )}
      />

      {loading ? <LoadingSpinner size="lg" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
            <div className="stat-card"><p className="text-sm text-gray-500">Monthly Income</p><p className="text-xl font-bold text-green-700 mt-1">{formatRs(income)}</p></div>
            <div className="stat-card"><p className="text-sm text-gray-500">Monthly Expenses</p><p className="text-xl font-bold text-red-700 mt-1">{formatRs(expenses)}</p></div>
            <div className="stat-card"><p className="text-sm text-gray-500">Monthly Profit</p><p className="text-xl font-bold text-blue-700 mt-1">{formatRs(profit)}</p></div>
            <div className="stat-card"><p className="text-sm text-gray-500">YTD Profit</p><p className="text-xl font-bold text-purple-700 mt-1">{formatRs(ytdProfit)}</p></div>
            <div className="stat-card"><p className="text-sm text-gray-500">Bank Payments</p><p className="text-xl font-bold text-amber-700 mt-1">{formatRs(bankPayments)}</p></div>
            <div className="stat-card"><p className="text-sm text-gray-500">Distance</p><p className="text-xl font-bold text-gray-800 mt-1">{distance.toLocaleString()} km</p></div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
            <div className="card xl:col-span-2">
              <h2 className="text-lg font-bold text-gray-800 mb-4">Monthly Financial Trend</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trend}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip formatter={(value) => formatRs(value)} />
                    <Legend />
                    <Bar dataKey="Income" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Profit" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <h2 className="text-lg font-bold text-gray-800 mb-4">YTD Summary</h2>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-xl bg-green-50"><span className="flex items-center gap-2 text-sm text-green-800"><TrendingUp size={16}/> Income</span><strong>{formatRs(ytdIncome)}</strong></div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-red-50"><span className="flex items-center gap-2 text-sm text-red-800"><TrendingDown size={16}/> Expenses</span><strong>{formatRs(ytdExpenses)}</strong></div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-blue-50"><span className="flex items-center gap-2 text-sm text-blue-800"><DollarSign size={16}/> Profit</span><strong>{formatRs(ytdProfit)}</strong></div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50"><span className="flex items-center gap-2 text-sm text-amber-800"><Landmark size={16}/> Bank payments</span><strong>{formatRs(bankPayments)}</strong></div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="card">
              <h2 className="text-lg font-bold text-gray-800 mb-4">Bank Payments by Bank</h2>
              {bankBreakdown.length === 0 ? (
                <p className="text-sm text-gray-400 py-8 text-center">No bank payments recorded for this month</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bankBreakdown} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis type="number" />
                      <YAxis type="category" dataKey="name" width={120} />
                      <Tooltip formatter={(value) => formatRs(value)} />
                      <Bar dataKey="Amount" fill="#d97706" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="text-lg font-bold text-gray-800 mb-4">Bank Payments ({MONTHS[month - 1]})</h2>
              {monthDeposits.length === 0 ? (
                <p className="text-sm text-gray-400 py-8 text-center">No bank payments recorded</p>
              ) : (
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-sm">
                    <thead className="text-left text-gray-500 border-b"><tr><th className="pb-2">Date</th><th className="pb-2">Bank</th><th className="pb-2 text-right">Amount</th></tr></thead>
                    <tbody>
                      {monthDeposits.map((record) => (
                        <tr key={record.id} className="border-b border-gray-100">
                          <td className="py-2 text-gray-600">{getRecordDate(record).slice(0, 10)}</td>
                          <td className="py-2">{record.bank_name || record.bank || '—'}{record.note ? <span className="text-xs text-gray-400 block">{record.note}</span> : null}</td>
                          <td className="py-2 text-right font-semibold text-amber-700">{formatRs(record.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
