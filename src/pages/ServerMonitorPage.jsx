import { useMemo, useState } from 'react'
import { Activity, Database, HardDrive, MemoryStick, RefreshCw, Server } from 'lucide-react'
import { PageHeader, LoadingSpinner } from '../components/ui.jsx'
import { systemApi } from '../services/api.js'

const toMb = (bytes) => `${Math.round((Number(bytes || 0) / (1024 * 1024)) * 10) / 10} MB`
const toGb = (bytes) => `${Math.round((Number(bytes || 0) / (1024 * 1024 * 1024)) * 100) / 100} GB`
const toPercent = (value) => `${Math.round(Number(value || 0) * 100)}%`
const toUptime = (seconds) => {
  const total = Number(seconds || 0)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const mins = Math.floor((total % 3600) / 60)
  return `${days}d ${hours}h ${mins}m`
}

function StatusBadge({ status }) {
  const normalized = String(status || '').toUpperCase()
  const isUp = normalized === 'UP'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
        isUp ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isUp ? 'bg-green-600' : 'bg-red-600'}`} />
      {normalized || 'UNKNOWN'}
    </span>
  )
}

function StatTile({ title, value, subtitle, icon: Icon }) {
  return (
    <div className="card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">{title}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
          {subtitle ? <p className="text-xs text-gray-400 mt-1">{subtitle}</p> : null}
        </div>
        <div className="rounded-xl bg-primary-50 p-2 text-primary-700">
          <Icon size={18} />
        </div>
      </div>
    </div>
  )
}

export default function ServerMonitorPage() {
  const [data, setData] = useState(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  const loadStatus = async () => {
    setChecking(true)
    setError('')
    try {
      const response = await systemApi.getStatus()
      setData(response?.data || null)
    } catch (e) {
      const payload = e?.response?.data
      const message = (typeof payload === 'string' ? payload : payload?.error) || 'Failed to load server status.'
      setError(message)
    } finally {
      setChecking(false)
    }
  }

  const memoryUsage = useMemo(() => {
    const used = Number(data?.jvm?.usedBytes || 0)
    const max = Number(data?.jvm?.maxBytes || 0)
    return max > 0 ? used / max : 0
  }, [data])

  return (
    <div>
      <PageHeader
        title="Server Monitor"
        subtitle="On-demand app, database, memory, CPU, and disk health"
        action={(
          <button
            type="button"
            onClick={loadStatus}
            disabled={checking}
            className="btn-outline flex items-center gap-2 text-sm disabled:opacity-60"
          >
            <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
            {checking ? 'Checking...' : 'Check Status'}
          </button>
        )}
      />

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {checking && !data ? <LoadingSpinner size="lg" /> : null}

      {!checking && !data ? (
        <div className="card border border-blue-200 bg-blue-50 text-blue-800">
          Press <span className="font-semibold">Check Status</span> to fetch live server stats.
        </div>
      ) : null}

      {data ? (
        <>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatTile title="App Status" value={data?.application?.status || 'UNKNOWN'} subtitle={`Uptime ${toUptime(data?.application?.uptimeSeconds)}`} icon={Server} />
        <StatTile title="Database" value={data?.database?.status || 'UNKNOWN'} subtitle={data?.database?.responseTimeMs != null ? `Query ${data.database.responseTimeMs} ms` : undefined} icon={Database} />
        <StatTile title="JVM Memory Used" value={toMb(data?.jvm?.usedBytes)} subtitle={`${toPercent(memoryUsage)} of max`} icon={MemoryStick} />
        <StatTile title="CPU" value={toPercent(data?.system?.processCpuLoad)} subtitle={`${data?.system?.availableProcessors || 0} cores`} icon={Activity} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <h2 className="text-base font-semibold text-gray-800 mb-3">Runtime</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">App</span><StatusBadge status={data?.application?.status} /></div>
            <div className="flex justify-between"><span className="text-gray-500">Database</span><StatusBadge status={data?.database?.status} /></div>
            <div className="flex justify-between"><span className="text-gray-500">Server Time (SL)</span><span className="font-medium text-gray-800">{data?.serverTimeSriLanka || '—'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Host</span><span className="font-medium text-gray-800">{data?.system?.hostName || '—'}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">OS</span><span className="font-medium text-gray-800">{data?.system?.osName || '—'}</span></div>
          </div>
        </div>

        <div className="card">
          <h2 className="text-base font-semibold text-gray-800 mb-3">Resources</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">JVM Used</span><span className="font-medium text-gray-800">{toMb(data?.jvm?.usedBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">JVM Free</span><span className="font-medium text-gray-800">{toMb(data?.jvm?.freeBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">JVM Total</span><span className="font-medium text-gray-800">{toMb(data?.jvm?.totalBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">JVM Max</span><span className="font-medium text-gray-800">{toMb(data?.jvm?.maxBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Disk Free</span><span className="font-medium text-gray-800">{toGb(data?.disk?.freeBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Disk Total</span><span className="font-medium text-gray-800">{toGb(data?.disk?.totalBytes)}</span></div>
            <div className="flex justify-between"><span className="text-gray-500">Disk Used</span><span className="font-medium text-gray-800">{toPercent(data?.disk?.usedPercent)}</span></div>
            <div className="flex items-center justify-between"><span className="text-gray-500">Disk Path</span><span className="font-medium text-gray-800 flex items-center gap-1"><HardDrive size={13} />{data?.disk?.path || '—'}</span></div>
          </div>
        </div>
      </div>
      </>
      ) : null}
    </div>
  )
}
