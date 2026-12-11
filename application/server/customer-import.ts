import { BadRequestException, Body, Controller, ForbiddenException, Get, Post, Req, Res } from "@nestjs/common";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Workbook, type CellValue, type Row } from "exceljs";
import JSZip from "jszip";
import type { Request, Response } from "express";
import { importMaxBytes, importMaxRows, importMime, type ImportReport } from "../shared/admin";
import type { CustomerCard } from "../shared/services";
import { recordAudit } from "./audit-log";
import { currentAccount, db } from "./auth";
import { customerFields, customerInput, lockDirectory, vehicleFields, vehicleInput } from "./customers";

const sheetName = "Клиенты и автомобили";
const columns = ["Имя клиента", "Телефон", "Марка", "Модель", "Госномер", "VIN", "Пробег, км"];
const maxExpandedBytes = 8 * 1024 * 1024;

interface ImportRow {
  number: number;
  customer: ReturnType<typeof customerInput>;
  vehicle: ReturnType<typeof vehicleInput> | null;
}

async function readWorkbook(raw: unknown) {
  if (!Buffer.isBuffer(raw) || raw.length === 0 || raw.length > importMaxBytes) {
    throw new BadRequestException("Загрузите файл XLSX размером до 1 МБ.");
  }
  const workbook = new Workbook();
  try {
    const archive = await JSZip.loadAsync(raw);
    const entries = Object.values(archive.files);
    if (!archive.file("[Content_Types].xml") || !archive.file("xl/workbook.xml") || entries.length > 128) {
      throw new Error("Invalid workbook");
    }
    // Bound decompression before ExcelJS materializes the worksheet and strings.
    let expandedBytes = 0;
    for (const file of entries) {
      if (file.dir) continue;
      await pipeline(file.nodeStream("nodebuffer"), new Writable({
        write(chunk: Buffer, _encoding, done) {
          expandedBytes += chunk.length;
          done(expandedBytes > maxExpandedBytes ? new Error("Workbook expands beyond the limit") : undefined);
        }
      }));
    }
    await workbook.xlsx.load(Uint8Array.from(raw).buffer);
  } catch {
    throw new BadRequestException("Не удалось прочитать файл XLSX. Сохраните данные в шаблоне и попробуйте ещё раз.");
  }
  return workbook;
}

function cellText(value: CellValue, column: string, allowNumber = false) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (allowNumber && typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value === "object" && "richText" in value) return value.richText.map(part => part.text).join("").trim();
  throw new BadRequestException(`В столбце «${column}» должно быть обычное значение без формул и ссылок.`);
}

function parseRow(row: Row): ImportRow | null {
  row.eachCell((_cell, column) => {
    if (column > columns.length) throw new BadRequestException("В строке есть данные за пределами столбцов шаблона.");
  });
  const [name, phone, make, model, plate, vin, mileage] = columns.map((header, index) =>
    cellText(row.getCell(index + 1).value, header, [1, 4, 6].includes(index)));
  if (![name, phone, make, model, plate, vin, mileage].some(Boolean)) return null;
  const customer = customerInput({ name, phone });
  const vehicle = [make, model, plate, vin, mileage].some(Boolean)
    ? vehicleInput({ make, model, plate, vin, mileage: mileage === "" ? null : /^\d{1,7}$/.test(mileage) ? Number(mileage) : NaN })
    : null;
  return { number: row.number, customer, vehicle };
}

function comparable(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ru-RU");
}

function sameVehicle(record: CustomerCard["vehicles"][number], imported: NonNullable<ImportRow["vehicle"]>) {
  return comparable(record.make) === comparable(imported.make) && comparable(record.model) === comparable(imported.model) &&
    (!imported.vin || record.vin === imported.vin) && (!imported.plate || record.plate === imported.plate) &&
    (imported.mileage === null || record.mileage === imported.mileage);
}

async function requireAdmin(request: Request) {
  const account = await currentAccount(request);
  if (account?.role !== "ADMIN") throw new ForbiddenException("Импорт доступен администратору.");
  return account;
}

@Controller("customer-import")
export class CustomerImportController {
  @Get("template")
  async template(@Req() request: Request, @Res() response: Response) {
    await requireAdmin(request);
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.columns = columns.map((header, index) => ({
      header, width: [32, 22, 22, 22, 18, 24, 14][index], style: { numFmt: index === 6 ? "0" : "@" }
    }));
    sheet.getRow(1).font = { bold: true };
    response.setHeader("Content-Type", importMime);
    response.setHeader("Content-Disposition", 'attachment; filename="autocontour-customers.xlsx"');
    response.setHeader("Cache-Control", "no-store");
    response.send(Buffer.from(await workbook.xlsx.writeBuffer()));
  }

  @Post()
  async upload(@Req() request: Request, @Body() body: unknown): Promise<ImportReport> {
    const account = await requireAdmin(request);
    const workbook = await readWorkbook(body);
    const sheet = workbook.getWorksheet(sheetName);
    if (!sheet || columns.some((header, index) => sheet.getRow(1).getCell(index + 1).value !== header)) {
      throw new BadRequestException("Используйте лист и заголовки столбцов из шаблона.");
    }
    if (sheet.rowCount > importMaxRows + 1) throw new BadRequestException(`В одном файле допускается до ${importMaxRows} строк данных.`);
    const report: ImportReport = { imported: 0, skipped: 0, customers: 0, vehicles: 0, errors: 0, issues: [] };
    const rows: ImportRow[] = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      try {
        const data = parseRow(row);
        if (data) rows.push(data);
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        report.issues.push({ row: number, message: error.message });
      }
    });
    if (!rows.length && !report.issues.length) throw new BadRequestException("Добавьте в шаблон хотя бы одну строку с данными.");

    return db.$transaction(async tx => {
      await lockDirectory(tx, true);
      const phones = [...new Set(rows.map(row => row.customer.phone))];
      const existing = await tx.customer.findMany({ where: { phone: { in: phones } }, select: customerFields });
      const byPhone = new Map<string, CustomerCard[]>();
      for (const card of existing) {
        if (card.phone) byPhone.set(card.phone, [...(byPhone.get(card.phone) ?? []), card]);
      }
      for (const row of rows) {
        const matches = byPhone.get(row.customer.phone) ?? [];
        let card = matches[0];
        if (matches.length > 1 || (card && comparable(card.name) !== comparable(row.customer.name))) {
          report.issues.push({ row: row.number, message: "Телефон связан с другой карточкой или с несколькими клиентами. Проверьте справочник." });
          continue;
        }
        const vehicleMatches = row.vehicle && card?.vehicles.filter(car =>
          (row.vehicle?.vin && car.vin === row.vehicle.vin) || (row.vehicle?.plate && car.plate === row.vehicle.plate));
        if (row.vehicle && vehicleMatches && vehicleMatches.length) {
          if (vehicleMatches.length === 1 && sameVehicle(vehicleMatches[0], row.vehicle)) report.skipped++;
          else report.issues.push({ row: row.number, message: "Данные автомобиля расходятся с карточкой по VIN или госномеру. Проверьте справочник." });
          continue;
        }
        if (card && !row.vehicle) {
          report.skipped++;
          continue;
        }
        if (!card) {
          card = await tx.customer.create({ data: row.customer, select: customerFields });
          byPhone.set(row.customer.phone, [card]);
          report.customers++;
        }
        if (row.vehicle) {
          const car = await tx.vehicle.create({ data: { ...row.vehicle, customerId: card.id }, select: vehicleFields });
          card.vehicles.push(car);
          report.vehicles++;
        }
        report.imported++;
      }
      report.issues.sort((left, right) => left.row - right.row);
      report.errors = report.issues.length;
      const { imported, skipped, customers, vehicles, errors } = report;
      await recordAudit(tx, account, "CUSTOMER_IMPORT", { details: { imported, skipped, customers, vehicles, errors } });
      return report;
    }, { timeout: 30_000 });
  }
}
