import { BadRequestException, Controller, ForbiddenException, Get, Query, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { Workbook } from "exceljs";
import { bookingServiceName, stages, type CalendarData, type ReportData } from "../shared/services";
import { currentAccount, db } from "./auth";
import { dateKeys, hoursForDay, postHoursForDay, postScheduleAt, schedulesThrough, servicePostsForDay } from "./operating";
import { renderReportPdf, type ReportTable } from "./report-pdf";

const dayMs = 86_400_000;

function dayStart(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException("Укажите дату.");
  const utc = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== value) throw new BadRequestException("Укажите корректную дату.");
  return new Date(`${value}T00:00:00+03:00`);
}

async function requireAdmin(request: Request) {
  if ((await currentAccount(request))?.role !== "ADMIN") throw new ForbiddenException("Раздел доступен администратору.");
}

async function report(from: string, to: string): Promise<ReportData> {
  const start = dayStart(from);
  const end = new Date(dayStart(to).getTime() + dayMs);
  const days = (end.getTime() - start.getTime()) / dayMs;
  if (days < 1 || days > 366) throw new BadRequestException("Выберите период продолжительностью от 1 до 366 дней.");
  const dateRange = { gte: start, lt: end };
  const [visits, receipts, cancellations, employees, services, posts, schedule, events, reviews] = await Promise.all([
    db.booking.findMany({
      where: { day: { gte: from, lte: to } },
      select: {
        day: true, service: true, stage: true, cancelledAt: true, post: true, mechanicId: true,
        requestedServices: { select: { serviceId: true } }
      }
    }),
    db.payment.findMany({ where: { paidAt: dateRange }, select: { paidAt: true, amount: true } }),
    db.booking.findMany({
      where: { cancelledAt: dateRange },
      select: {
        id: true, cancelledAt: true, catalogService: { select: { name: true } }, cancelReason: true,
        requestedServices: { select: { name: true }, orderBy: { position: "asc" } }
      },
      orderBy: { cancelledAt: "desc" }
    }),
    db.account.findMany({
      where: { roles: { hasSome: ["ADMIN", "RECEPTIONIST", "MECHANIC"] } },
      select: { id: true, name: true, active: true, role: true, roles: true }, orderBy: { name: "asc" }
    }),
    db.priceItem.findMany({ where: { kind: "WORK" }, select: { id: true, name: true, active: true }, orderBy: { position: "asc" } }),
    db.servicePost.findMany({
      orderBy: { name: "asc" },
      include: postScheduleAt(to)
    }),
    schedulesThrough(to),
    db.auditEvent.groupBy({
      by: ["actorId"], _count: { _all: true },
      where: { createdAt: dateRange, actorId: { not: null }, actorRole: { in: ["ADMIN", "RECEPTIONIST", "MECHANIC"] },
        action: { notIn: ["LOGIN", "LOGIN_REJECTED", "REGISTER", "ROLE_SWITCH"] } }
    }),
    db.serviceReview.findMany({ where: { status: "PUBLISHED", createdAt: dateRange }, select: { createdAt: true, rating: true } })
  ]);
  const serviceCounts = new Map<string, number>();
  for (const visit of visits) {
    const ids = visit.requestedServices.length ? visit.requestedServices.map(work => work.serviceId) : [visit.service];
    for (const id of ids) serviceCounts.set(id, (serviceCounts.get(id) ?? 0) + 1);
  }
  const activeVisits = visits.filter(visit => !visit.cancelledAt);
  const capacityByDay = dateKeys(from, days).map(day => ({ day, hours: hoursForDay(day, schedule) }));
  const moscowDay = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });
  const timeline = new Map(capacityByDay.map(({ day }) => [day, { day, visits: 0, revenue: 0, reviews: 0 }]));
  for (const visit of visits) timeline.get(visit.day)!.visits++;
  let revenue = 0;
  for (const receipt of receipts) {
    const amount = Math.round(receipt.amount.toNumber() * 100);
    revenue += amount;
    timeline.get(moscowDay.format(receipt.paidAt))!.revenue += amount;
  }
  for (const review of reviews) timeline.get(moscowDay.format(review.createdAt))!.reviews++;
  const activeByMechanic = new Map<number, { hours: number; completed: number }>();
  for (const visit of activeVisits) {
    if (!visit.mechanicId) continue;
    const load = activeByMechanic.get(visit.mechanicId) ?? { hours: 0, completed: 0 };
    load.hours++;
    if (["READY", "PAID", "CLOSED"].includes(visit.stage)) load.completed++;
    activeByMechanic.set(visit.mechanicId, load);
  }
  const eventsByEmployee = new Map(events.map(row => [row.actorId, row._count._all]));
  const activity = employees.map(employee => ({
    id: employee.id, label: employee.name, role: employee.role, events: eventsByEmployee.get(employee.id) ?? 0,
    hours: activeByMechanic.get(employee.id)?.hours ?? 0, completed: activeByMechanic.get(employee.id)?.completed ?? 0
  }));
  return {
    from, to, visits: visits.length,
    revenue: revenue / 100, payments: receipts.length,
    byService: services.flatMap(service => {
      const count = serviceCounts.get(service.id) ?? 0;
      return service.active || count ? [{ label: service.name, count }] : [];
    }),
    byStage: [
      ...Object.entries(stages).map(([stage, label]) => ({ label, count: activeVisits.filter(visit => visit.stage === stage).length })),
      { label: "Отменена", count: visits.length - activeVisits.length }
    ],
    byPost: posts.flatMap(post => {
      const hours = activeVisits.filter(visit => visit.post === post.id).length;
      const capacity = capacityByDay.reduce((sum, date) => sum + postHoursForDay(post, date.day, date.hours).length, 0);
      return post.active || capacity || hours ? [{ label: post.name, hours, capacity }] : [];
    }),
    byMechanic: employees.filter(employee => (employee.active && employee.roles.includes("MECHANIC")) || activeByMechanic.has(employee.id))
      .map(mechanic => ({ label: mechanic.name, hours: activeByMechanic.get(mechanic.id)?.hours ?? 0 })),
    activity: activity.filter(employee => employee.events || employee.hours || employee.completed),
    timeline: [...timeline.values()].map(point => ({ ...point, revenue: point.revenue / 100 })),
    reviews: { count: reviews.length, rating: reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null },
    cancellations: cancellations.map(booking => ({
      id: booking.id, day: moscowDay.format(booking.cancelledAt!),
      service: bookingServiceName(booking.catalogService.name, booking.requestedServices), reason: booking.cancelReason
    }))
  };
}

function tables(data: ReportData): ReportTable[] {
  return [
    { title: "Сводка", headers: ["Показатель", "Значение"], widths: [30, 20], pdfWidths: ["*", 132], rows: [
      ["Начало периода (МСК)", data.from], ["Конец периода (МСК)", data.to],
      ["Заявки по дате визита", data.visits], ["Выручка, ₽", data.revenue],
      ["Оплаты", data.payments], ["Отмены по дате отмены", data.cancellations.length]
    ] },
    { title: "Виды работ", headers: ["Услуга", "Заявки"], widths: [32, 14], pdfWidths: ["*", 94],
      rows: data.byService.map(row => [row.label, row.count]) },
    { title: "Статусы", headers: ["Статус", "Заявки"], widths: [26, 14], pdfWidths: ["*", 94],
      rows: data.byStage.map(row => [row.label, row.count]) },
    { title: "Посты", headers: ["Пост", "Назначено часов", "Доступно часов"], widths: [20, 22, 20], pdfWidths: ["*", 110, 110],
      rows: data.byPost.map(row => [row.label, row.hours, row.capacity]) },
    { title: "Механики", headers: ["Механик", "Назначено часов"], widths: [32, 22], pdfWidths: ["*", 110],
      rows: data.byMechanic.map(row => [row.label, row.hours]) },
    { title: "Отмены", headers: ["Заявка", "Дата отмены (МСК)", "Услуга", "Причина"], widths: [14, 22, 32, 55],
      pdfWidths: [49, 106, 129, "*"], rows: data.cancellations.map(row => [row.id, row.day, row.service, row.reason ?? "Не указана"]) }
  ];
}

async function workbook(data: ReportData) {
  const book = new Workbook();
  book.creator = "АвтоКонтур";
  for (const { title, headers, widths, rows } of tables(data)) {
    const tab = book.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    tab.columns = widths.map(width => ({ width }));
    tab.addRow(headers).font = { bold: true };
    tab.addRows(rows);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

@Controller()
export class AdminReportsController {
  @Get("calendar")
  async calendar(@Query("day") day: string, @Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<CalendarData> {
    await requireAdmin(request);
    dayStart(day);
    response.setHeader("Cache-Control", "no-store");
    const [rows, mechanics, posts, schedule] = await Promise.all([
      db.booking.findMany({
        where: { day, cancelledAt: null },
        orderBy: [{ time: "asc" }, { id: "asc" }],
        select: {
          id: true, service: true, catalogService: { select: { name: true } }, car: true, day: true, time: true,
          requestedServices: { select: { name: true }, orderBy: { position: "asc" } },
          stage: true, vehicleId: true, scheduleVersion: true, post: true, servicePost: { select: { name: true } },
          mechanic: { select: { id: true, name: true } }
        }
      }),
      db.account.findMany({ where: { roles: { has: "MECHANIC" }, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      servicePostsForDay(day),
      schedulesThrough(day)
    ]);
    const hours = [...new Set([...hoursForDay(day, schedule), ...rows.map(row => row.time)])].sort();
    const usedPosts = new Set(rows.map(row => row.post));
    return {
      day, hours, mechanics, posts: posts.filter(post => post.active || usedPosts.has(post.id)),
      entries: rows.map(({ catalogService, servicePost, requestedServices, post, ...row }) => ({
        ...row, post: servicePost?.name ?? null, postId: post,
        serviceName: bookingServiceName(catalogService.name, requestedServices), cancelled: false
      }))
    };
  }

  @Get("reports")
  async summary(@Query("from") from: string, @Query("to") to: string, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await requireAdmin(request);
    response.setHeader("Cache-Control", "no-store");
    return report(from, to);
  }

  @Get("reports/xlsx")
  async export(@Query("from") from: string, @Query("to") to: string, @Req() request: Request, @Res() response: Response) {
    await requireAdmin(request);
    const data = await report(from, to);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename="viktor-report-${data.from}-${data.to}.xlsx"`);
    response.send(await workbook(data));
  }

  @Get("reports/pdf")
  async exportPdf(@Query("from") from: string, @Query("to") to: string, @Req() request: Request, @Res() response: Response) {
    await requireAdmin(request);
    const data = await report(from, to);
    const result = await renderReportPdf(data.from, data.to, tables(data));
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("Content-Disposition", `attachment; filename="autocontour-report-${data.from}-${data.to}.pdf"`);
    response.send(result);
  }
}
