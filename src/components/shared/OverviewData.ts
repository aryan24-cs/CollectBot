export type Monthly = { month: string; invoiced: number; collected: number }
export interface Overview {
  business: {name:string}
  stats: {totalInvoiced:number; totalCollected:number; outstanding:number; overdueCount:number; invoicesCount:number; clientsCount:number}
  salesStats: {totalLeads:number; qualifiedLeads:number; wonDeals:number; conversionRate:string; pipelineValue:number}
  marketingStats: {totalCampaigns:number; runningCampaigns:number; totalCoupons:number; averageRoi:string|null}
  employees: {id:string; name:string; employee_type:string; designation:string; status:string; last_login:string|null}[]
  recentLogs: {id:string; description:string; created_at:string}[]
  recentLeads: {id:string; name:string; company:string; value:number; status:string}[]
  recentCampaigns: {id:string; name:string; status:string; type:string}[]
  recentInvoices: {id:string; client:{name:string|null}; total:number; amount_paid:number; status:string; due_date:string}[]
  chartData: Monthly[]
}
