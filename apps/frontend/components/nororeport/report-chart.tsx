import type { ReportChartType, ReportExecution } from "@/lib/nororeport-api";

/**
 * Hand-rolled, dependency-free SVG charts (Vertical Slice 7).
 *
 * `NoroReport` renders inside the Windows 11 workspace surface, so every chart
 * keeps RTL logic intact: labels are `text-start`, values use `tabular-nums`,
 * and each figure carries an accessible `role="img"` plus a visually hidden data
 * table for screen readers.
 */

const SERIES_COLORS = ["#0b57d0", "#7c3aed", "#10b981", "#f59e0b", "#ec4899", "#0ea5e9"];

type ChartDatum = { label: string; value: number; share: number };

export function ReportChart({ execution, title }: { execution: ReportExecution; title: string }) {
  const dataset = execution.dataset;

  if (dataset.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        داده‌ای برای نمایش در این گزارش یافت نشد.
      </p>
    );
  }

  if (execution.chartType === "KPI") return <KpiChart execution={execution} title={title} />;

  const description = `${title} — ${dataset.length} گروه؛ مجموع ${execution.total}`;

  return (
    <figure className="flex flex-col gap-3" role="img" aria-label={description}>
      <figcaption className="sr-only">{description}</figcaption>
      {execution.chartType === "BAR" ? (
        <BarChart dataset={dataset} />
      ) : execution.chartType === "LINE" ? (
        <LineChart dataset={dataset} />
      ) : (
        <PieChart dataset={dataset} />
      )}
      <ReportChartDataTable dataset={dataset} />
    </figure>
  );
}

function BarChart({ dataset }: { dataset: ChartDatum[] }) {
  const max = Math.max(...dataset.map((item) => item.value), 1);
  return (
    <div className="flex flex-col gap-2">
      {dataset.slice(0, 12).map((item, index) => (
        <div key={item.label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-xs text-muted-foreground">{item.label}</span>
          <span className="relative h-5 flex-1 overflow-hidden rounded-md bg-slate-100 dark:bg-zinc-800">
            <span
              className="absolute inset-y-0 start-0 rounded-md"
              style={{
                width: `${Math.max(2, (item.value / max) * 100)}%`,
                backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length],
              }}
            />
          </span>
          <span className="w-20 shrink-0 text-end text-xs font-semibold tabular-nums">
            {item.value.toLocaleString("en-US")}
          </span>
        </div>
      ))}
    </div>
  );
}

function LineChart({ dataset }: { dataset: ChartDatum[] }) {
  const max = Math.max(...dataset.map((item) => item.value), 1);
  const step = dataset.length > 1 ? 100 / (dataset.length - 1) : 0;
  const points = dataset
    .map(
      (item, index) =>
        `${(index * step).toFixed(2)},${(100 - (item.value / max) * 100).toFixed(2)}`,
    )
    .join(" ");

  return (
    <div className="flex flex-col gap-2">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-40 w-full">
        <title>نمودار روندی</title>
        <polyline
          points={points}
          fill="none"
          stroke="#0b57d0"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        {dataset.map((item, index) => (
          <circle
            key={item.label}
            cx={(index * step).toFixed(2)}
            cy={(100 - (item.value / max) * 100).toFixed(2)}
            r="1.5"
            fill="#7c3aed"
          />
        ))}
      </svg>
      <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
        {dataset.slice(0, 10).map((item) => (
          <span key={item.label} className="rounded-md bg-slate-100 px-2 py-0.5 dark:bg-zinc-800">
            {item.label}: <span className="tabular-nums">{item.value.toLocaleString("en-US")}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function PieChart({ dataset }: { dataset: ChartDatum[] }) {
  const total = dataset.reduce((sum, item) => sum + item.value, 0) || 1;
  const radius = 15.9155;
  const circumference = 2 * Math.PI * radius;

  // Pre-compute each arc's cumulative offset so nothing is mutated mid-render.
  const slices = dataset.slice(0, 6).reduce<
    Array<ChartDatum & { fraction: number; offset: number }>
  >((accumulator, item) => {
    const fraction = (item.value / total) * circumference;
    const previous = accumulator[accumulator.length - 1];
    const offset = previous ? previous.offset + previous.fraction : 0;
    accumulator.push({ ...item, fraction, offset });
    return accumulator;
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-start">
      <svg viewBox="0 0 42 42" className="size-40 shrink-0" role="presentation">
        <circle cx="21" cy="21" r={radius} fill="transparent" stroke="#e4e4e7" strokeWidth="6" />
        {slices.map((slice, index) => (
          <circle
            key={slice.label}
            cx="21"
            cy="21"
            r={radius}
            fill="transparent"
            stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
            strokeWidth="6"
            strokeDasharray={`${slice.fraction} ${circumference - slice.fraction}`}
            strokeDashoffset={-slice.offset}
            transform="rotate(-90 21 21)"
          />
        ))}
      </svg>
      <ul className="flex flex-1 flex-col gap-1.5">
        {dataset.slice(0, 8).map((item, index) => (
          <li key={item.label} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
                aria-hidden="true"
              />
              {item.label}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {item.value.toLocaleString("en-US")} ({item.share}٪)
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function KpiChart({ execution, title }: { execution: ReportExecution; title: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-lg border border-zinc-200/60 bg-slate-50 py-8 dark:border-zinc-800/80 dark:bg-zinc-950/90">
      <span className="text-xs text-muted-foreground">{title}</span>
      <span className="text-4xl font-black tabular-nums">
        {execution.kpi.value.toLocaleString("en-US")}
      </span>
      <span className="text-xs text-muted-foreground">
        {execution.kpi.aggregation === "COUNT" ? "تعداد رکورد" : "مقدار تجمیع‌شده"} —{" "}
        <span className="tabular-nums">{execution.kpi.rowCount.toLocaleString("en-US")}</span> رکورد
        پایه
      </span>
    </div>
  );
}

function ReportChartDataTable({ dataset }: { dataset: ChartDatum[] }) {
  return (
    <table className="sr-only">
      <caption>داده‌های نمودار</caption>
      <thead>
        <tr>
          <th scope="col">گروه</th>
          <th scope="col">مقدار</th>
          <th scope="col">سهم</th>
        </tr>
      </thead>
      <tbody>
        {dataset.map((item) => (
          <tr key={item.label}>
            <th scope="row">{item.label}</th>
            <td>{item.value}</td>
            <td>{item.share}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const CHART_TYPE_HINT: Record<ReportChartType, string> = {
  BAR: "مقایسه گروه‌ها در یک نگاه",
  LINE: "نمایش روند در طول زمان",
  PIE: "سهم هر گروه از کل",
  KPI: "نمایش یک شاخص کلیدی تجمیعی",
};
