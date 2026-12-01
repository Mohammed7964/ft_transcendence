import { Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STATUS_COLORS } from "../analytics";

type LineProps = { data: { day: string; leads: number }[] };
type BarProps = { data: { city: string; leads: number }[] };
type PieProps = { data: { status: string; leads: number }[] };

export function LeadsLineChart({ data }: LineProps) {
  return (
    <div className="rounded-xl bg-white p-4">
      <h2 className="font-semibold">New leads per day</h2>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <XAxis dataKey="day" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Line dataKey="leads" name="New leads" stroke="#2563eb" isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function LeadsBarChart({ data }: BarProps) {
  return (
    <div className="rounded-xl bg-white p-4">
      <h2 className="font-semibold">Leads by city</h2>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <XAxis dataKey="city" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Bar dataKey="leads" name="Leads" fill="#2563eb" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function LeadsPieChart({ data }: PieProps) {
  return (
    <div className="rounded-xl bg-white p-4">
      <h2 className="font-semibold">Leads by status</h2>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="leads" nameKey="status" isAnimationActive={false}>
              {data.map((item) => (
                <Cell key={item.status} fill={STATUS_COLORS[item.status]} />
              ))}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
