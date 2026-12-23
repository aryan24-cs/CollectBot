"use client"

import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts"

export default function EmployeeProductivityChart({ activityScore }: { activityScore?: number }) {
  const data = [
    { month: "Jan", score: 65 },
    { month: "Feb", score: 72 },
    { month: "Mar", score: 80 },
    { month: "Apr", score: 85 },
    { month: "May", score: 92 },
    { month: "Jun", score: activityScore || 95 },
  ]

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#F1EDE9" />
        <XAxis dataKey="month" stroke="#8C837B" fontSize={9} />
        <YAxis stroke="#8C837B" fontSize={9} />
        <Tooltip />
        <Area type="monotone" dataKey="score" stroke="#E91E63" fill="#E91E63" fillOpacity={0.1} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
