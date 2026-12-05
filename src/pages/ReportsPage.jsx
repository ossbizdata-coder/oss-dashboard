import { useState, useEffect } from 'react'
import { dailyCashApi, salaryApi, reportApi } from '../services/api.js'
import { PageHeader, LoadingSpinner, EmptyState, formatRs } from '../components/ui.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'
import { BarChart3, AlertCircle } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts'
import useBusinessSettings from '../hooks/useBusinessSettings.js'
import {
  calculateReloadAdjustedProfit,
  getTotalFixedMonthlyExpenses,
  toNumber,
} from '../utils/businessSettings.js'
import { formatSLT } from '../utils/timezone.js'

const SHOP_NAMES = { CAFE: 'Cafe', BOOKSHOP: 'Bookshop', FOODHUT: 'Food Hut' }
const getReloadByShop = (expenseItems = []) => {
  if (!Array.isArray(expenseItems)) return {}
  return expenseItems.reduce((acc, item) => {
    const typeName = String(item?.expenseTypeName || '').trim().toLowerCase()
    if (typeName !== 'reload') return acc
    const shopCode = String(item?.shopCode || '').toUpperCase()
    if (!shopCode) return acc
    acc[shopCode] = (acc[shopCode] || 0) + Math.max(0, toNumber(item?.amount))
    return acc
  }, {})
}

export default function ReportsPage() {
  const { isSuperAdmin } = useAuth()
  const [reportType, setReportType] = useState('monthly')
  const [selectedMonth, setSelectedMonth] = useState(new Date())
  const [businessSettings] = useBusinessSettings(selectedMonth)
  const [shopData, setShopData] = useState([])
  const [profitData, setProfitData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const year = selectedMonth.getFullYear()
  const month = selectedMonth.getMonth() + 1
  const monthKey = `${year}-${String(month).padStart(2, '0')}`

  const loadMonthlyReport = async () => {
    setLoading(true)
    setError(null)
    try {
      const salaryPromise = isSuperAdmin ? salaryApi.getAdminMonthly(year, month) : Promise.resolve({ data: [] })

      const [summary, monthlyExpenses, salaries] = await Promise.allSettled([
        dailyCashApi.getMonthlySummary(year, month),
        reportApi.getMonthlyExpenseItems(year, month),
        salaryPromise,
      ])
      const monthlyExpenseItems = monthlyExpenses.status === 'fulfilled'
        ? (monthlyExpenses.value.data || [])
        : []
      const reloadByShop = getReloadByShop(monthlyExpenseItems)

      let currentShopData = []

      if (summary.status === 'fulfilled') {
        const shops = summary.value.data?.shops || summary.value.data || []
        currentShopData = shops
          .filter((shop) => SHOP_NAMES[shop.shopCode])
          .map((shop) => {
            const sales = toNumber(shop.totalSales)
            const cash = Math.max(0, sales - toNumber(shop.totalCredits))
            const expenses = toNumber(shop.totalExpenses)
            const profit = calculateReloadAdjustedProfit(sales, reloadByShop[shop.shopCode] || 0)
            const margin = sales > 0 ? (profit / sales) * 100 : 0

            return {
              name: SHOP_NAMES[shop.shopCode] || shop.shopCode,
              code: shop.shopCode,
              cash,
              revenue: sales,
              expenses,
              profit,
              margin,
            }
          })
        setShopData(currentShopData)
      } else {
        setShopData([])
      }

      if (isSuperAdmin && salaries.status === 'fulfilled') {
        const totalSalaries = (salaries.value.data || []).reduce((sum, row) => sum + toNumber(row.totalSalary), 0)
        const totalRevenue = currentShopData.reduce((sum, item) => sum + item.revenue, 0)
        const totalExpenses = currentShopData.reduce((sum, item) => sum + item.expenses, 0)
        const totalGrossProfit = currentShopData.reduce((sum, item) => sum + item.profit, 0)
        const fixedMonthlyExpenses = getTotalFixedMonthlyExpenses(businessSettings)

        setProfitData({
          totalRevenue,
          totalExpenses,
          totalSalaries,
          fixedMonthlyExpenses,
          grossProfit: totalGrossProfit,
          netProfit: totalGrossProfit - totalSalaries - fixedMonthlyExpenses,
        })
      } else {
        setProfitData(null)
      }
    } catch (err) {
      console.error(err)
      setError('Failed to load reports')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadMonthlyReport() }, [year, month, isSuperAdmin, businessSettings])

  const totalRevenue = shopData.reduce((sum, item) => sum + item.revenue, 0)
  const totalExpenses = shopData.reduce((sum, item) => sum + item.expenses, 0)
  const totalProfit = shopData.reduce((sum, item) => sum + item.profit, 0)
  const businessSummaryRows = [
    { label: 'Reporting Period', value: `${year}-${String(month).padStart(2, '0')}` },
    { label: 'Generated On (SLT)', value: formatSLT(new Date()) },
    { label: 'Gross Sales', value: formatRs(totalRevenue) },
    { label: 'Operating Expenses', value: formatRs(totalExpenses) },
    { label: 'Gross Profit', value: formatRs(totalProfit) },
    ...(isSuperAdmin && profitData
      ? [
          { label: 'Staff Salaries', value: formatRs(profitData.totalSalaries) },
          { label: 'Fixed Monthly Expenses', value: formatRs(profitData.fixedMonthlyExpenses) },
          { label: 'Net Profit', value: formatRs(profitData.netProfit) },
        ]
      : []),
  ]
  const hasData = shopData.length > 0
  const reportSubject = `Business Summary Report - ${monthKey}`
  const reportLines = [
    'OSS Dashboard Business Summary',
    `Period: ${monthKey}`,
    '',
    ...businessSummaryRows.map((row) => `${row.label}: ${row.value}`),
    '',
    'Department Financial Breakdown',
    ...shopData.map((item) => (
      `${item.name} | Gross Sales: ${formatRs(item.revenue)} | Cash Sales: ${formatRs(item.cash)} | Expenses: ${formatRs(item.expenses)} | Gross Profit: ${formatRs(item.profit)} | Margin: ${item.margin.toFixed(1)}%`
    )),
  ]

  const printReport = () => window.print()

  const emailReport = () => {
    if (!hasData) return
    const recipient = window.prompt('Enter email address')
    if (!recipient) return
    window.location.href = `mailto:${recipient.trim()}?subject=${encodeURIComponent(reportSubject)}&body=${encodeURIComponent(reportLines.join('\n'))}`
  }

  return (
    <div className="pb-10">
      <style>{`
        .print-report-only { display: none; }
        @media print {
          body * { visibility: hidden !important; }
          .print-report-only, .print-report-only * { visibility: visible !important; }
          .print-report-only {
            display: block !important;
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            padding: 16px;
            background: #fff;
          }
          .report-screen { display: none !important; }
        }
      `}</style>

      <div className="print-report-only">
        <h1 className="text-xl font-bold mb-1">Business Summary Report</h1>
        <p className="text-sm text-gray-600 mb-4">Reporting Period: {monthKey}</p>

        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="border rounded p-3 text-center">
            <p className="text-xs text-gray-500 font-bold">REVENUE</p>
            <p className="text-lg font-bold">{formatRs(totalRevenue)}</p>
          </div>
          <div className="border rounded p-3 text-center">
            <p className="text-xs text-gray-500 font-bold">TOTAL EXPENSES</p>
            <p className="text-lg font-bold">{formatRs(totalExpenses)}</p>
          </div>
          <div className="border rounded p-3 text-center">
            <p className="text-xs text-gray-500 font-bold">GROSS PROFIT</p>
            <p className="text-lg font-bold">{formatRs(totalProfit)}</p>
          </div>
        </div>

        <table className="w-full text-sm mb-4">
          <tbody>
            {businessSummaryRows.map((row) => (
              <tr key={row.label} className="border-b">
                <td className="py-2 pr-3 text-gray-600">{row.label}</td>
                <td className="py-2 text-right font-semibold">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="font-semibold mb-2">Department Financial Breakdown</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 text-left">Department</th>
              <th className="py-2 text-right">Gross Sales</th>
              <th className="py-2 text-right">Cash Sales</th>
              <th className="py-2 text-right">Expenses</th>
              <th className="py-2 text-right">Gross Profit</th>
              <th className="py-2 text-right">Margin</th>
            </tr>
          </thead>
          <tbody>
            {shopData.map((item) => (
              <tr key={item.code} className="border-b">
                <td className="py-2">{item.name}</td>
                <td className="py-2 text-right">{formatRs(item.revenue)}</td>
                <td className="py-2 text-right">{formatRs(item.cash)}</td>
                <td className="py-2 text-right">{formatRs(item.expenses)}</td>
                <td className="py-2 text-right">{formatRs(item.profit)}</td>
                <td className="py-2 text-right">{item.margin.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="report-screen">
        <PageHeader
          title="Monthly Reports"
          subtitle="Summary and detail reports for banks and legal authorities"
          action={(
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedMonth(new Date(year, month - 2, 1))} className="p-2 hover:bg-gray-100 rounded-lg">←</button>
              <input
                type="month"
                value={`${year}-${String(month).padStart(2, '0')}`}
                onChange={(event) => {
                  const [selectedYear, selectedMonthValue] = event.target.value.split('-')
                  setSelectedMonth(new Date(selectedYear, selectedMonthValue - 1, 1))
                }}
                className="px-3 py-2 border rounded-xl text-sm font-bold"
              />
              <button onClick={() => setSelectedMonth(new Date(year, month, 1))} className="p-2 hover:bg-gray-100 rounded-lg">→</button>
              <button onClick={printReport} disabled={!hasData}
                className="px-3 py-2 text-sm rounded-lg font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-40">
                Print
              </button>
              <button onClick={printReport} disabled={!hasData}
                className="px-3 py-2 text-sm rounded-lg font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-40">
                Export PDF
              </button>
              <button onClick={emailReport} disabled={!hasData}
                className="px-3 py-2 text-sm rounded-lg font-medium bg-primary-700 text-white hover:bg-primary-800 disabled:opacity-40">
                Email
              </button>
            </div>
          )}
        />

        <div className="card mb-6 flex flex-wrap items-center justify-end gap-4">
          <div className="flex flex-wrap gap-2">
            {['monthly', 'business']
              .map((key) => (
                <button
                  key={key}
                  onClick={() => setReportType(key)}
                  className={`px-4 py-2 text-sm rounded-lg font-medium transition-all ${
                    reportType === key ? 'bg-primary-700 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {key === 'monthly'
                    ? 'Summary'
                    : key === 'business'
                      ? 'Business Summary'
                      : key}
                </button>
              ))}
          </div>
        </div>

        {loading ? <LoadingSpinner /> : error ? (
          <div className="card text-red-600 flex items-center gap-2"><AlertCircle size={18} /> {error}</div>
        ) : !hasData ? (
          <EmptyState icon={BarChart3} title="No Records" />
        ) : (
          <div className="space-y-6">
            {reportType === 'monthly' && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="card text-center border-t-4 border-green-500">
                    <p className="text-xs text-gray-500 font-bold">REVENUE</p>
                    <p className="text-2xl font-bold text-green-700">{formatRs(totalRevenue)}</p>
                  </div>
                  <div className="card text-center border-t-4 border-red-500">
                    <p className="text-xs text-gray-500 font-bold">TOTAL EXPENSES</p>
                    <p className="text-2xl font-bold text-red-600">{formatRs(totalExpenses)}</p>
                  </div>
                  <div className="card text-center border-t-4 border-primary-500">
                    <p className="text-xs text-gray-500 font-bold">GROSS PROFIT</p>
                    <p className="text-2xl font-bold text-primary-700">{formatRs(totalProfit)}</p>
                  </div>
                </div>
                <div className="card overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b">
                        <th className="p-3 text-left">Department</th>
                        <th className="p-3 text-right">Cash Sales</th>
                        <th className="p-3 text-right text-green-700">Gross Sales</th>
                        <th className="p-3 text-right">Expenses</th>
                        <th className="p-3 text-right text-primary-700">Gross Profit</th>
                        <th className="p-3 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shopData.map((item) => (
                        <tr key={item.code} className="border-b hover:bg-gray-50">
                          <td className="p-3 font-bold">{item.name}</td>
                          <td className="p-3 text-right">{formatRs(item.cash)}</td>
                          <td className="p-3 text-right font-bold text-green-700 bg-green-50/30">{formatRs(item.revenue)}</td>
                          <td className="p-3 text-right text-red-500">{formatRs(item.expenses)}</td>
                          <td className="p-3 text-right font-bold text-primary-700">{formatRs(item.profit)}</td>
                          <td className="p-3 text-right font-bold">{item.margin.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="card h-[350px]">
                    <h3 className="font-bold mb-4">Revenue vs Expenses</h3>
                    <ResponsiveContainer>
                      <BarChart data={shopData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="name" />
                        <YAxis tickFormatter={(value) => `${value / 1000}k`} />
                        <Tooltip formatter={(value) => formatRs(value)} />
                        <Legend />
                        <Bar dataKey="revenue" name="Calculated Sales" fill="#22c55e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="card h-[350px]">
                    <h3 className="font-bold mb-4">Profit by Department</h3>
                    <ResponsiveContainer>
                      <BarChart data={shopData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="name" />
                        <YAxis tickFormatter={(value) => `${value / 1000}k`} />
                        <Tooltip formatter={(value) => formatRs(value)} />
                        <Bar dataKey="profit" name="Profit" fill="#3f51b5" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </>
            )}

            {reportType === 'business' && (
              <div className="space-y-6">
                <div className="card">
                  <h3 className="font-bold text-gray-800 mb-1">Business Summary Report</h3>
                  <p className="text-xs text-gray-500 mb-4">
                    Standard summary suitable for bank and tax supporting documentation.
                  </p>
                  <table className="w-full text-sm">
                    <tbody>
                      {businessSummaryRows.map((row) => (
                        <tr key={row.label} className="border-b last:border-b-0">
                          <td className="py-2.5 pr-4 text-gray-500">{row.label}</td>
                          <td className="py-2.5 text-right font-semibold text-gray-800">{row.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="card overflow-x-auto">
                  <h3 className="font-bold text-gray-800 mb-4">Department Financial Breakdown</h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 text-gray-500 border-b">
                        <th className="p-3 text-left">Department</th>
                        <th className="p-3 text-right">Gross Sales</th>
                        <th className="p-3 text-right">Cash Sales</th>
                        <th className="p-3 text-right">Operating Expenses</th>
                        <th className="p-3 text-right">Gross Profit</th>
                        <th className="p-3 text-right">Profit Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shopData.map((item) => (
                        <tr key={item.code} className="border-b">
                          <td className="p-3 font-semibold">{item.name}</td>
                          <td className="p-3 text-right">{formatRs(item.revenue)}</td>
                          <td className="p-3 text-right text-green-700">{formatRs(item.cash)}</td>
                          <td className="p-3 text-right text-red-600">{formatRs(item.expenses)}</td>
                          <td className="p-3 text-right text-primary-700 font-semibold">{formatRs(item.profit)}</td>
                          <td className="p-3 text-right font-semibold">{item.margin.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="card bg-gray-50 border border-gray-200 text-xs text-gray-600">
                  This report is generated from closed monthly records in OSS Dashboard and reflects operational
                  totals for the selected period.
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      
    </div>
  )
}
