import axios from 'axios'

// Get the base URL and ensure it has exactly one /api suffix.
const ENV_URL = import.meta.env.VITE_API_URL || ''
const cleanEnvUrl = ENV_URL.trim().replace(/\/+$/, '').replace(/(?:\/api)+$/i, '')
const BASE_URL = cleanEnvUrl ? `${cleanEnvUrl}/api` : '/api'

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

// Inject JWT token automatically (skip login endpoint to avoid stale-token login failures).
api.interceptors.request.use((config) => {
  const baseURL = config.baseURL || ''
  const normalizedUrl = String(config.url || '').replace(/^\/+/, '')

  // Keep requests relative and guard against accidental /api/api/*.
  if (/\/api\/?$/i.test(baseURL) && /^api\//i.test(normalizedUrl)) {
    config.url = normalizedUrl.replace(/^api\/+/i, '')
  } else {
    config.url = normalizedUrl
  }

  const token = localStorage.getItem('token')
  const url = String(config.url || '')
  const isAuthLogin = url.includes('auth/login')
  if (token && !isAuthLogin) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Auto-logout on 401
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.clear()
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

// ── AUTH ──────────────────────────────────────────────────────────────────
export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  getAllUsers: () => api.get('/auth/all-users'),
}

// ── DAILY CASH ───────────────────────────────────────────────────────────
const SHOP_IDS = { CAFE: 1, BOOKSHOP: 2, FOODHUT: 3 }
export const dailyCashApi = {
  getSummary: (shopCode, date) => {
    const shopId = SHOP_IDS[shopCode?.toUpperCase()]
    if (!shopId) return Promise.reject(new Error(`Unknown shop: ${shopCode}`))
    return api.get(`/daily-cash/${shopId}/${date}`)
  },
  getMonthlySummary: (year, month) => api.get(`/daily-cash/monthly/${year}/${month}`),
  getMonthlyExpenses: (year, month) => api.get(`/expenses/monthly`, { params: { year, month } }),
  getMonthlyCredits: (year, month) => api.get(`/credits/monthly`, { params: { year, month } }),
  override: (dailyCashId, data) => api.patch(`/daily-cash/${dailyCashId}/override`, data),
}

// ── TRANSACTIONS ─────────────────────────────────────────────────────────
export const transactionApi = {
  getByDate: (department, date) => api.get('/transactions/by-date', { params: { department, date } }),
  getDepartmentSummary: (department, date) => api.get('/transactions/department-summary', { params: { department, date } }),
  getDepartmentSummaryRange: (department, startDate, endDate) => api.get('/transactions/department-summary', { params: { department, startDate, endDate } }),
  getDailySummary: (department) => api.get('/transactions/daily-summary', { params: { department } }),
  getCashTotal: (department) => api.get('/transactions/department-cash-total', { params: { department } }),
  create: (data) => api.post('/transactions', data),
  update: (id, data) => api.put(`/transactions/${id}`, data),
  delete: (id) => api.delete(`/transactions/${id}`),
}

// ── CREDITS ───────────────────────────────────────────────────────────────
export const creditApi = {
  getAll: () => api.get('/credits'),
  getUnpaidTotal: () => api.get('/credits/outstanding-total'),
  getByShop: (shopCode, date) => api.get('/credits/by-shop', { params: { shopCode, date } }),
  create: (data) => api.post('/credits', data),
  markPaid: (id) => api.patch(`/credits/${id}`, { isPaid: true }),
  delete: (id) => api.delete(`/credits/${id}`),
}

// ── ATTENDANCE ─────────────────────────────────────────────────────────────
export const attendanceApi = {
  getAll: () => api.get('/attendance/all'),
  getHistory: () => api.get('/attendance/history'),
  getToday: () => api.get('/attendance/today'),
}

// ── SALARY ─────────────────────────────────────────────────────────────────
export const salaryApi = {
  getAll: () => api.get('/salary/all'),
  getMy: () => api.get('/salary/my'),
  getAdminMonthly: (year, month) => api.get('/salary/admin/monthly', { params: { year, month } }),
}

// ── AUDIT LOGS ─────────────────────────────────────────────────────────────
export const auditApi = {
  getAll: () => api.get('/audit-logs'),
  getByDate: (date) => api.get('/audit-logs/by-date', { params: { date } }),
  getByUser: (userId) => api.get(`/audit-logs/user/${userId}`),
  getByEntity: (entityType, entityId) => api.get(`/audit-logs/entity/${entityType}/${entityId}`),
  filter: (params) => api.get('/audit-logs/filter', { params }),
}

// ── REPORTS ─────────────────────────────────────────────────────────────────
export const reportApi = {
  getMonthlyExpenseItems: (year, month) => api.get(`/reports/expenses/monthly-items/${year}/${month}`),
}

// ── EXPENSE TYPES ──────────────────────────────────────────────────────────
export const expenseTypeApi = {
  getAll: (shopType) => api.get('/expenses/types', { params: shopType ? { shopType } : undefined }),
  create: async (data) => {
    const attempts = [
      () => api.post('/expenses/types', data),
      () => api.post('/admin/expenses/types', data),
      () => api.post('/admin/expense-types', data),
    ]
    let lastError = null
    for (const attempt of attempts) {
      try {
        return await attempt()
      } catch (error) {
        const status = error?.response?.status
        const isRetryable = status === 403 || status === 404 || status === 405
        if (!isRetryable) throw error
        lastError = error
      }
    }
    throw lastError || new Error('Failed to create expense type')
  },
  update: async (id, data) => {
    const attempts = [
      () => api.put(`/expenses/types/${id}`, data),
      () => api.patch(`/expenses/types/${id}`, data),
      () => api.put(`/admin/expenses/types/${id}`, data),
      () => api.patch(`/admin/expenses/types/${id}`, data),
      () => api.put(`/admin/expense-types/${id}`, data),
      () => api.patch(`/admin/expense-types/${id}`, data),
    ]
    let lastError = null
    for (const attempt of attempts) {
      try {
        return await attempt()
      } catch (error) {
        const status = error?.response?.status
        const isRetryable = status === 403 || status === 404 || status === 405
        if (!isRetryable) throw error
        lastError = error
      }
    }
    throw lastError || new Error('Failed to update expense type')
  },
  delete: async (id) => {
    const attempts = [
      () => api.delete(`/expenses/types/${id}`),
      () => api.delete(`/admin/expenses/types/${id}`),
      () => api.delete(`/admin/expense-types/${id}`),
    ]
    let lastError = null
    for (const attempt of attempts) {
      try {
        return await attempt()
      } catch (error) {
        const status = error?.response?.status
        const isRetryable = status === 403 || status === 404 || status === 405
        if (!isRetryable) throw error
        lastError = error
      }
    }
    throw lastError || new Error('Failed to delete expense type')
  },
}

// ── BUSINESS SETTINGS ────────────────────────────────────────────────────────
export const businessSettingsApi = {
  get: (year, month) => api.get('/settings/business', { params: { year, month } }),
  save: (data) => api.put('/settings/business', data),
}

// ── ADMIN TRANSACTIONS ─────────────────────────────────────────────────────
export const adminTransactionApi = {
  getById: (id) => api.get(`/admin/transactions/${id}`),
  update: (id, data) => api.put(`/admin/transactions/${id}`, data),
  delete: (id) => api.delete(`/admin/transactions/${id}`),
}

// ── USERS ───────────────────────────────────────────────────────────────────
export const userApi = {
  getAll: () => api.get('/users'),
  getById: (id) => api.get(`/users/${id}`),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
}

// ── SYSTEM MONITOR ───────────────────────────────────────────────────────────
export const systemApi = {
  getStatus: () => api.get('/system/status'),
}

// ── ONE STOP TRANSPORT ─────────────────────────────────────────────────────
export const ostApi = {
  getMonthlySummary: (year, month) => api.get('/ost/work-session/monthly', { params: { year, month } }),
  getDailySummary: (date) => api.get('/ost/daily-summary', { params: { date, all: true } }),
  getBankDeposits: () => api.get('/ost/bank-deposit', { params: { all: true } }),
}

// ── FOOD HUT ───────────────────────────────────────────────────────────────
export const foodhutApi = {
  getItems: () => api.get('/items'),
  getSalesForDay: (date) => api.get('/sales/day', { params: { date } }),
  getSummary: (date) => api.get('/sales/day/summary', { params: { date } }),
  recordSale: (data) => api.post('/sales', data),
  updateSale: (id, data) => api.put(`/sales/${id}`, data),
  deleteSale: (id) => api.delete(`/sales/${id}`),
}

export default api
