"use client"

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, AreaChart, Area } from "recharts"
import type { Monthly } from "./OverviewData"

export default function OverviewChart({chartData, area}: {chartData: Monthly[]; area?:boolean}) {
  return area ? (
    <ResponsiveContainer width="100%" height="100%">
    <AreaChart data={chartData}>
      <defs>
        <linearGradient id="colorBilled" x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor="#E91E63" stopOpacity={0.2}/>
          <stop offset="95%" stopColor="#E91E63" stopOpacity={0}/>
        </linearGradient>
      </defs>
      <CartesianGrid strokeDasharray="3 3" stroke="#F1EDE9" />
      <XAxis dataKey="month" stroke="#8C837B" fontSize={10} />
      <YAxis stroke="#8C837B" fontSize={10} />
      <Tooltip />
      <Area type="monotone" dataKey="invoiced" name="Billed Growth" stroke="#E91E63" fillOpacity={1} fill="url(#colorBilled)" />
    </AreaChart>
                    </ResponsiveContainer>
  ) : (
    <ResponsiveContainer width="100%" height="100%">
    <BarChart data={chartData}>
      <CartesianGrid strokeDasharray="3 3" stroke="#F1EDE9" />
      <XAxis dataKey="month" stroke="#8C837B" fontSize={10} />
      <YAxis stroke="#8C837B" fontSize={10} />
      <Tooltip cursor={{ fill: "#FAF8F5" }} />
      <Legend wrapperStyle={{ fontSize: 10 }} />
      <Bar dataKey="invoiced" name="Total Billed (₹)" fill="#E91E63" radius={[4, 4, 0, 0]} />
      <Bar dataKey="collected" name="Collected (₹)" fill="#10B981" radius={[4, 4, 0, 0]} />
    </BarChart>
                    </ResponsiveContainer>
  )
}
