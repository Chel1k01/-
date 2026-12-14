import { useState } from "react";
import { roleLabels, type ReportData } from "../shared/services";
import { rubles } from "./money";
import "./report-charts.css";

type Bar = { label: string; value: number; text?: string; detail?: string };
type Segment = { value: number; color: string };
const count = new Intl.NumberFormat("ru-RU");
const percentage = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });
const shortDay = (day: string) => day.slice(5).split("-").reverse().join(".");
const employeeMetrics = { events: "Действия по заявкам", completed: "Завершённые работы", hours: "Назначенные часы" } as const;
const periodMetrics = { visits: "Заявки", revenue: "Выручка", reviews: "Опубликованные отзывы" } as const;
const statusColors = ["#224870", "#2f6d9d", "#547897", "#594989", "#90644b", "#396f77",
  "#518379", "#775d32", "#496e47", "#657384", "#875674", "#9d5346"];

function Bars({ rows, maxValue }: { rows: Bar[]; maxValue?: number }) {
  const maximum = Math.max(1, maxValue ?? 0, ...rows.map(row => row.value));
  if (!rows.length) return <p className="report-chart-empty">За этот период данных нет.</p>;
  return <ul className="report-chart-bars">{rows.map((row, index) =>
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
    rows.push({
      label: start === end ? start : `${start}–${end}`,
      value,
      text: metric === "revenue" ? rubles.format(value) : count.format(value)
    });
  }
  return rows;
}

function Timeline({ rows, money }: { rows: Bar[]; money: boolean }) {
  const maximum = Math.max(1, ...rows.map(row => row.value));
  if (!rows.some(row => row.value)) return <p className="report-chart-empty">За этот период данных нет.</p>;
  return <div className="report-timeline-scroll" tabIndex={0} role="region" aria-label="Значения по датам">
    <ol className="report-timeline-columns" data-weekly={rows.some(row => row.label.includes("–"))} data-money={money}>
      {rows.map(row => <li key={row.label} title={`${row.label} · ${row.text}`}>
        <span className="report-timeline-value">{row.text}</span>
        <span className="report-timeline-column" aria-hidden="true"><span style={{ height: `${row.value / maximum * 100}%` }} /></span>
        <span className="report-timeline-date">{row.label}</span>
      </li>)}
    </ol>
  </div>;
}

function Ring({ segments, value, label }: { segments: Segment[]; value: string; label: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  let running = 0;
  const stops = total ? segments.map(segment => {
    const from = running / total;
    running += segment.value;
    return `${segment.color} ${from * 100}% ${running / total * 100}%`;
  }) : [];
  return <div className="report-ring" style={{ backgroundImage: total ? `conic-gradient(${stops.join(", ")})` : undefined }}>
    <div><strong>{value}</strong><span>{label}</span></div>
  </div>;
}

export function ReportCharts({ report }: { report: ReportData }) {
  const [employeeMetric, setEmployeeMetric] = useState<keyof typeof employeeMetrics>("events");
  const [periodMetric, setPeriodMetric] = useState<keyof typeof periodMetrics>("visits");
  const employeeRows = report.activity.filter(row => row[employeeMetric] > 0).sort((a, b) => b[employeeMetric] - a[employeeMetric])
    .map(row => ({ label: row.label, value: row[employeeMetric], detail: roleLabels[row.role] }));
  const statusRows = report.byStage.map((row, index) => ({
    label: row.label, value: row.count, color: statusColors[index % statusColors.length]
  })).filter(row => row.value).sort((a, b) => b.value - a.value);
  const statusTotal = statusRows.reduce((sum, row) => sum + row.value, 0);
  const postTotals = report.byPost.reduce((total, row) => ({
    hours: total.hours + row.hours, capacity: total.capacity + row.capacity
  }), { hours: 0, capacity: 0 });
  const postRatio = postTotals.capacity ? postTotals.hours / postTotals.capacity : 0;
  const postSegments = [
    { value: postTotals.capacity ? Math.min(postTotals.hours, postTotals.capacity) : 0, color: "#326f67" },
    { value: Math.max(postTotals.capacity - postTotals.hours, 0), color: "#ddeae8" }
  ];
  const timelineRows = periodRows(report.timeline, periodMetric);
  const timelineTotal = timelineRows.reduce((sum, row) => sum + row.value, 0);
  return <div className="report-chart-grid">
    <section className="report-chart report-chart--wide" aria-labelledby="report-timeline">
      <header><h3 id="report-timeline">Динамика за период</h3>
        <label>Показатель<select value={periodMetric} onChange={event => setPeriodMetric(event.target.value as keyof typeof periodMetrics)}>
          {Object.entries(periodMetrics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      <p className="report-chart-total"><strong>{periodMetric === "revenue" ? rubles.format(timelineTotal) : count.format(timelineTotal)}</strong> за период</p>
      <Timeline rows={timelineRows} money={periodMetric === "revenue"} />
    </section>
    <section className="report-chart" aria-labelledby="report-stage-chart">
      <header><h3 id="report-stage-chart">Статусы заявок</h3></header>
      {statusTotal > 0 ? <div className="report-ring-layout">
        <Ring segments={statusRows} value={count.format(statusTotal)} label="заявок" />
        <ul className="report-ring-legend">
          {statusRows.map(row => <li key={row.label}>
            <span className="report-ring-marker" aria-hidden="true" style={{ backgroundColor: row.color }} />
            <span>{row.label}</span>
            <strong>{count.format(row.value)}</strong>
            <small>{percentage.format(row.value / statusTotal)}</small>
          </li>)}
        </ul>
      </div> : <p className="report-chart-empty">За этот период заявок нет.</p>}
    </section>
    <section className="report-chart" aria-labelledby="report-post-chart">
      <header><h3 id="report-post-chart">Загрузка постов</h3><span>Назначено / доступно</span></header>
      {report.byPost.length ? <>
        <div className="report-ring-layout report-ring-layout--posts">
          <Ring segments={postSegments} value={postTotals.capacity ? percentage.format(postRatio) : "—"} label="загрузка" />
          <dl className="report-ring-legend report-post-summary">
            <div><dt>Назначено</dt><dd>{count.format(postTotals.hours)} ч</dd></div>
            <div><dt>Доступно</dt><dd>{count.format(postTotals.capacity)} ч</dd></div>
          </dl>
        </div>
        <Bars maxValue={100} rows={report.byPost.map(row => ({
          label: row.label,
          value: row.capacity ? 100 * row.hours / row.capacity : 0,
          text: `${count.format(row.hours)} / ${count.format(row.capacity)} ч`
        }))} />
      </> : <p className="report-chart-empty">За этот период данных нет.</p>}
    </section>
    <section className="report-chart report-chart--wide" aria-labelledby="report-staff">
      <header><h3 id="report-staff">Сравнение сотрудников</h3>
        <label>Показатель<select value={employeeMetric} onChange={event => setEmployeeMetric(event.target.value as keyof typeof employeeMetrics)}>
          {Object.entries(employeeMetrics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </header>
      <Bars rows={employeeRows} />
    </section>
  </div>;
}
