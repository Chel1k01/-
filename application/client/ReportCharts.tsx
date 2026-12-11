import { useState } from "react";
import { roleLabels, type ReportData } from "../shared/services";
import { rubles } from "./money";
import "./report-charts.css";

type Bar = { label: string; value: number; text?: string; detail?: string };
const count = new Intl.NumberFormat("ru-RU");
const shortDay = (day: string) => day.slice(5).split("-").reverse().join(".");
const employeeMetrics = { events: "Действия по заявкам", completed: "Завершённые работы", hours: "Назначенные часы" } as const;
const periodMetrics = { visits: "Заявки", revenue: "Выручка", reviews: "Опубликованные отзывы" } as const;

function Bars({ rows, mode = "blue", maxValue }: { rows: Bar[]; mode?: "blue" | "teal" | "sand"; maxValue?: number }) {
  const maximum = Math.max(1, maxValue ?? 0, ...rows.map(row => row.value));
  if (!rows.some(row => row.value !== 0)) return <p className="muted">За этот период данных нет.</p>;
  return <ul className="report-chart-bars" data-palette={mode}>{rows.map((row, index) =>
    <li key={`${row.label}-${index}`} className="report-chart-bar">
      <span className="report-chart-label">{row.label}{row.detail && <small>{row.detail}</small>}</span>
      <span className="report-chart-track" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(row.value / maximum, 1)) * 100}%` }} /></span>
      <strong>{row.text ?? count.format(row.value)}</strong>
    </li>
  )}</ul>;
}

function periodRows(timeline: ReportData["timeline"], metric: keyof typeof periodMetrics) {
  const bucketSize = timeline.length > 31 ? 7 : 1;
  const rows: Bar[] = [];
  for (let index = 0; index < timeline.length; index += bucketSize) {
    const points = timeline.slice(index, index + bucketSize);
    const value = points.reduce((sum, point) => sum + point[metric], 0);
    const start = shortDay(points[0].day);
    const end = shortDay(points[points.length - 1].day);
    rows.push({ label: start === end ? start : `${start}–${end}`, value, text: metric === "revenue" ? rubles.format(value) : undefined });
  }
  return rows;
}

export function ReportCharts({ report }: { report: ReportData }) {
  const [employeeMetric, setEmployeeMetric] = useState<keyof typeof employeeMetrics>("events");
  const [periodMetric, setPeriodMetric] = useState<keyof typeof periodMetrics>("visits");
  const employeeRows = report.activity.filter(row => row[employeeMetric] > 0).sort((a, b) => b[employeeMetric] - a[employeeMetric])
    .map(row => ({ label: row.label, value: row[employeeMetric], detail: roleLabels[row.role] }));
  const statusRows = report.byStage.filter(row => row.count).sort((a, b) => b.count - a.count)
    .map(row => ({ label: row.label, value: row.count }));
  return <div className="report-chart-grid">
    <section className="report-chart" aria-labelledby="report-timeline">
      <header><h3 id="report-timeline">Динамика за период</h3>
        <label>Показатель<select value={periodMetric} onChange={event => setPeriodMetric(event.target.value as keyof typeof periodMetrics)}>
          {Object.entries(periodMetrics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      <Bars rows={periodRows(report.timeline, periodMetric)} />
    </section>
    <section className="report-chart" aria-labelledby="report-staff">
      <header><h3 id="report-staff">Сравнение сотрудников</h3>
        <label>Показатель<select value={employeeMetric} onChange={event => setEmployeeMetric(event.target.value as keyof typeof employeeMetrics)}>
          {Object.entries(employeeMetrics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      <Bars rows={employeeRows} mode="teal" />
    </section>
    <section className="report-chart" aria-labelledby="report-stage-chart">
      <header><h3 id="report-stage-chart">Статусы заявок</h3></header>
      <Bars rows={statusRows} mode="sand" />
    </section>
    <section className="report-chart" aria-labelledby="report-post-chart">
      <header><h3 id="report-post-chart">Загрузка постов</h3><span>Занято / доступно</span></header>
      <Bars mode="teal" maxValue={100} rows={report.byPost.map(row => ({
        label: row.label, value: row.capacity ? 100 * row.hours / row.capacity : 0, text: `${row.hours} / ${row.capacity} ч`
      }))} />
    </section>
  </div>;
}
