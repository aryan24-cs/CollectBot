"use client"

import * as React from "react"
import Link from "next/link"
import { 
  FileText, 
  Users, 
  TrendingUp, 
  AlertTriangle,
  Plus,
  Activity,
  ArrowUpRight,
  TrendingDown,
  CheckCircle,
  FilePlus,
  Send,
  Loader2,
  DollarSign
} from "lucide-react"
import dynamic from "next/dynamic"
import type { Overview } from "@/components/shared/OverviewData"
import { useWorkspaceQuery, ReadFailure, Snapshot } from "@/components/layout/WorkspaceData"
const OverviewChart = dynamic(() => import("@/components/shared/OverviewChart"), {ssr:false})

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatCurrency, cn, getDaysOverdue } from "@/lib/utils"
import StatCard from "@/components/shared/StatCard"
import HeroStatSection from "@/components/shared/HeroStatSection"
import FilterPills from "@/components/shared/FilterPills"
import EmptyState from "@/components/shared/EmptyState"

export default function FinanceDashboardPage() {
  const [selectedFilter, setSelectedFilter] = React.useState("all")
  const overview = useWorkspaceQuery<Overview>("/api/dashboard/overview")
  if (overview.isLoadingError) return <ReadFailure retry={overview.refetch} />
  if (!overview.data) return <div className="h-48 rounded-card bg-white" role="status" aria-label="Loading overview" />
  const { stats, chartData, recentLogs, recentInvoices: invoiceBreakdown, business: {name: businessName} } = overview.data

  return (
    <div className="space-y-6 select-none max-w-6xl mx-auto pb-12">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-surface-border/50 pb-5">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink-black leading-tight">Finance Portal</h1>
          <p className="text-ink-secondary text-sm mt-1">Workspace for: <strong className="text-ink-black">{businessName}</strong></p>
          <Snapshot at={overview.dataUpdatedAt} updating={overview.isRefetching} />
        </div>
        <div className="flex gap-2">
          <Link prefetch={false} href="/invoices/new" className="btn-primary px-5 py-2.5 rounded-button text-xs font-bold gap-2 shadow-soft flex items-center shrink-0 cursor-pointer">
            <Plus className="w-4 h-4" />
            Create Invoice
          </Link>
        </div>
      </div>

      {(
        <>
          {/* Main Hero stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Total Billed" value={formatCurrency(stats.totalInvoiced)} icon={<FileText className="w-4 h-4 text-blue-600" />} />
            <StatCard title="Collected Amount" value={formatCurrency(stats.totalCollected)} icon={<CheckCircle className="w-4 h-4 text-emerald-600" />} />
            <StatCard title="Outstanding Balance" value={formatCurrency(stats.outstanding)} icon={<TrendingUp className="w-4 h-4 text-amber-600" />} />
            <StatCard title="Overdue Invoices" value={stats.overdueCount.toString()} icon={<AlertTriangle className="w-4 h-4 text-red-600" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Chart */}
            <Card className="lg:col-span-2 bg-white border-[#EEE9E4] shadow-card">
              <CardHeader>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-ink-black">Billed vs Collected Analysis</CardTitle>
              </CardHeader>
              <CardContent className="h-80">
                <OverviewChart chartData={chartData} />
              </CardContent>
            </Card>

            {/* Recent Activity */}
            <Card className="bg-white border-[#EEE9E4] shadow-card">
              <CardHeader>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-ink-black">Activity Logs</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {recentLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-3 border-b border-cream-100 pb-3 last:border-b-0 last:pb-0">
                      <div className="w-6 h-6 rounded-full bg-cream-100 flex items-center justify-center shrink-0">
                        <Activity className="w-3.5 h-3.5 text-ink-secondary" />
                      </div>
                      <div>
                        <p className="text-[10px] text-ink-black font-semibold">{log.description}</p>
                        <span className="text-[8px] text-ink-secondary font-mono">{new Date(log.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))}
                  {recentLogs.length === 0 && (
                    <EmptyState 
                      title="No activity logged" 
                      description="Activity events will populate here once updates occur." 
                      icon={Activity}
                    />
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Transactions details */}
          <Card className="bg-white border-[#EEE9E4] shadow-card">
            <CardHeader>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-ink-black">Recent Invoices</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#EEE9E4] pb-2 text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                      <th className="py-2.5">Client Name</th>
                      <th className="py-2.5">Total Amount</th>
                      <th className="py-2.5">Amount Paid</th>
                      <th className="py-2.5">Status</th>
                      <th className="py-2.5">Due Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceBreakdown.map((inv) => (
                      <tr key={inv.id} className="border-b border-cream-100 last:border-b-0 hover:bg-cream-50/20 transition-colors">
                        <td className="py-3 font-semibold text-ink-black">{inv.client?.name || "Deleted Client"}</td>
                        <td className="py-3 font-mono font-bold text-ink-primary">₹{Number(inv.total).toLocaleString()}</td>
                        <td className="py-3 font-mono text-emerald-600">₹{Number(inv.amount_paid).toLocaleString()}</td>
                        <td className="py-3 capitalize">
                          <span className={cn(
                            "px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider",
                            inv.status === "paid" && "bg-emerald-50 border border-emerald-200 text-emerald-700",
                            inv.status === "draft" && "bg-cream-100 border border-cream-200 text-ink-secondary",
                            ["sent", "viewed"].includes(inv.status) && "bg-blue-50 border border-blue-200 text-blue-700",
                            inv.status === "overdue" && "bg-red-50 border border-red-200 text-red-700"
                          )}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 font-mono text-ink-secondary">{new Date(inv.due_date).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
