import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STATUS_COLORS } from "../analytics";

const PRIMARY = "#2563eb";
const GRID = "#e2e8f0";
const AXIS = { fontSize: 12, fill: "#64748b" };

function Card({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-white p-6">
      <p className="font-semibold text-slate-900">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{note}</p>
      <div className="mt-6 h-64">{children}</div>
    </div>
  );
}

function shortDate(day: string) {
  return new Date(day + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Line: new leads per day.
export function LeadsLineChart({ data }: { data: { day: string; leads: number }[] }) {
  return (
    <Card title="New leads per day" note="Hover the line to see each day">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="day" tickFormatter={shortDate} tick={AXIS} minTickGap={24} />
          <YAxis allowDecimals={false} tick={AXIS} />
          <Tooltip labelFormatter={(day) => shortDate(String(day))} />
          <Line type="monotone" dataKey="leads" name="New leads" stroke={PRIMARY} strokeWidth={2.5} dot={data.length <= 31} />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  );
}

// Bar: leads by city. Clicking a bar filters the dashboard on that city.
export function LeadsBarChart({
  data,
  onSelectCity,
}: {
  data: { city: string; leads: number }[];
  onSelectCity: (city: string) => void;
}) {
  return (
    <Card title="Leads by city" note="Click a bar to filter on that city">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="city" tick={AXIS} interval={0} angle={-30} textAnchor="end" height={50} />
          <YAxis allowDecimals={false} tick={AXIS} />
          <Tooltip cursor={{ fill: "#eff6ff" }} />
          <Bar
            dataKey="leads"
            name="Leads"
            fill={PRIMARY}
            radius={[8, 8, 0, 0]}
            cursor="pointer"
            onClick={(entry) => onSelectCity(String((entry as { city?: string }).city ?? ""))}
          />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}

// Pie: leads by status. Clicking a slice filters the dashboard on that status.
export function LeadsPieChart({
  data,
  onSelectStatus,
}: {
  data: { status: string; leads: number }[];
  onSelectStatus: (status: string) => void;
}) {
  return (
    <Card title="Leads by status" note="Click a slice to filter on that status">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="leads"
            nameKey="status"
            innerRadius="50%"
            outerRadius="80%"
            paddingAngle={2}
            cursor="pointer"
            onClick={(entry) => onSelectStatus(String((entry as { status?: string }).status ?? ""))}
          >
            {data.map((item) => (
              <Cell key={item.status} fill={STATUS_COLORS[item.status]} />
            ))}
          </Pie>
          <Tooltip />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </Card>
  );
}
