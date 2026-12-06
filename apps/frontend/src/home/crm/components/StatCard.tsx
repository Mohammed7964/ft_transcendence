type StatCardProps = {
  title: string;
  value: number | string;
  note: string;
};

export function StatCard({ title, value, note }: StatCardProps) {
  return (
    <div className="rounded-3xl bg-white p-6">
      <p className="font-semibold">{title}</p>
      <p className="mt-4 text-4xl font-bold">{value}</p>
      <p className="mt-3 text-xs text-slate-500">{note}</p>
    </div>
  );
}
