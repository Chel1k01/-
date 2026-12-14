import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req, Res, UnauthorizedException
} from "@nestjs/common";
import { Prisma, type Account } from "@prisma/client";
import type { Request, Response } from "express";
import { Workbook } from "exceljs";
import { garageTransmissions, type GarageVehicle } from "../shared/garage";
import { shopStatuses, type ShopFitStatus } from "../shared/parts-shop";
import { bookingServiceName, stages, type CustomerDirectoryDetail, type CustomerDirectoryPage, type DirectoryCustomer } from "../shared/services";
import { accountCrmSections, currentAccount, db } from "./auth";
import { checkCrmSection, requireCrmSection } from "./crm-access";
import { parsePhotos } from "./estimates";

export const vehicleFields = { id: true, make: true, model: true, plate: true, vin: true, mileage: true } as const;
const garageVehicleFields = { ...vehicleFields, year: true, color: true, engine: true, transmission: true, photoMime: true } as const;
export const customerFields = {
  id: true, name: true, phone: true, vehicles: { select: vehicleFields, orderBy: { id: "asc" } }
} satisfies Prisma.CustomerSelect;
const directoryFields = {
  ...customerFields,
  vehicles: { select: { ...vehicleFields, year: true, _count: { select: { bookings: true } } }, orderBy: { id: "asc" } },
  _count: { select: { bookings: true } }
} satisfies Prisma.CustomerSelect;
const directoryPageSize = 50;
const directoryOrder = [{ name: "asc" }, { id: "asc" }] satisfies Prisma.CustomerOrderByWithRelationInput[];
const exportDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
const xlsxMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function normalizedPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (!/^\+?[\d ()-]+$/.test(value) || !/^\d{10,15}$/.test(digits)) return null;
  return !value.startsWith("+") && /^8\d{10}$/.test(digits) ? `+7${digits.slice(1)}` : `+${digits}`;
}

async function signedIn(request: Request) {
  const account = await currentAccount(request);
  if (!account) throw new UnauthorizedException("Войдите в учётную запись.");
  return account;
}

function customerSearch(value: unknown): Prisma.CustomerWhereInput {
  const term = typeof value === "string" ? value.trim().slice(0, 70) : "";
  if (!term) return {};
  const digits = term.replace(/\D/g, "");
  const phone = /^8\d{10}$/.test(digits) && !term.startsWith("+") ? `7${digits.slice(1)}` : digits;
  return {
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ phone: { contains: phone } }] : []),
      { vehicles: { some: { OR: [
        { plate: { contains: term.toUpperCase().replace(/\s+/g, "") } },
        { vin: { contains: term.toUpperCase() } },
        { make: { contains: term, mode: "insensitive" } },
        { model: { contains: term, mode: "insensitive" } }
      ] } } }
    ]
  };
}

function directoryView({ _count, vehicles, id, name, phone }: Prisma.CustomerGetPayload<{ select: typeof directoryFields }>): DirectoryCustomer {
  return {
    id, name, phone, bookingCount: _count.bookings,
    vehicles: vehicles.map(({ _count, ...vehicle }) => ({ ...vehicle, bookingCount: _count.bookings }))
  };
}

async function customerDirectoryDetail(id: number): Promise<CustomerDirectoryDetail> {
  return db.$transaction(async tx => {
    const row = await tx.customer.findUnique({ where: { id }, select: {
      ...directoryFields, accountId: true,
      bookings: {
        orderBy: [{ day: "desc" }, { time: "desc" }, { id: "desc" }],
        select: {
          id: true, vehicleId: true, car: true, day: true, time: true, stage: true, cancelledAt: true,
          catalogService: { select: { name: true } },
          requestedServices: { select: { name: true }, orderBy: { position: "asc" } }
        }
      }
    } });
    if (!row) throw new NotFoundException("Карточка клиента не найдена.");
    const orders = row.accountId === null ? [] : await tx.shopOrder.findMany({
      where: { accountId: row.accountId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, status: true, method: true, total: true, createdAt: true, managerNote: true,
        items: { orderBy: { id: "asc" }, select: {
          id: true, name: true, article: true, brand: true, supplier: true, unitPrice: true, quantity: true, deliveryDays: true, compatibility: true
        } },
        history: { orderBy: { id: "asc" }, select: { status: true, at: true, note: true } }
      }
    });
    return {
      ...directoryView(row),
      bookings: row.bookings.map(({ catalogService, requestedServices, cancelledAt, ...booking }) => ({
        ...booking, serviceName: bookingServiceName(catalogService.name, requestedServices), cancelled: cancelledAt !== null
      })),
      shopOrders: orders.map(({ total, createdAt, items, history, ...order }) => ({
        ...order, total: total.toNumber(), createdAt: createdAt.toISOString(),
        items: items.map(({ unitPrice, compatibility, ...item }) => ({ ...item, unitPrice: unitPrice.toNumber(), compatibility: compatibility as ShopFitStatus })),
        history: history.map(({ at, ...entry }) => ({ ...entry, at: at.toISOString() }))
      }))
    };
  }, { isolationLevel: "RepeatableRead" });
}

function exportSheet(book: Workbook, name: string, columns: [string, number][], rows: (string | number | null)[][]) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  sheet.addRows(rows);
}

function directoryWorkbook(customers: DirectoryCustomer[], detail?: CustomerDirectoryDetail) {
  const book = new Workbook();
  book.creator = "АвтоКонтур";
  exportSheet(book, "Клиенты", [["ID", 12], ["Клиент", 36], ["Телефон", 23], ["Автомобили", 15], ["Заявки", 15]],
    customers.map(customer => [customer.id, customer.name, customer.phone, customer.vehicles.length, customer.bookingCount]));
  exportSheet(book, "Автомобили", [
    ["ID клиента", 15], ["Клиент", 36], ["ID авто", 12], ["Марка", 20], ["Модель", 24],
    ["Год", 12], ["Госномер", 15], ["VIN", 25], ["Пробег, км", 16], ["Заявки", 15]
  ], customers.flatMap(customer => customer.vehicles.map(car => [
    customer.id, customer.name, car.id, car.make, car.model, car.year, car.plate, car.vin, car.mileage, car.bookingCount
  ])));
  if (detail) {
    exportSheet(book, "Заявки на обслуживание", [
      ["Заявка", 12], ["Дата", 16], ["Время (МСК)", 14], ["Автомобиль", 34], ["Работы", 45], ["Статус", 25]
    ], detail.bookings.map(booking => [booking.id, booking.day, booking.time, booking.car, booking.serviceName,
      booking.cancelled ? "Отменена" : stages[booking.stage]]));
    exportSheet(book, "Заказы запчастей", [
      ["Заказ", 12], ["Создан (МСК)", 23], ["Статус", 24], ["Получение", 18], ["Сумма, ₽", 17], ["Комментарий менеджера", 55]
    ], detail.shopOrders.map(order => [order.id, exportDate.format(new Date(order.createdAt)), shopStatuses[order.status],
      order.method === "PICKUP" ? "Самовывоз" : "Доставка", order.total, order.managerNote]));
    exportSheet(book, "Позиции заказов", [
      ["Заказ", 12], ["Артикул", 23], ["Деталь", 43], ["Бренд", 24], ["Поставщик", 26],
      ["Количество", 15], ["Цена за шт., ₽", 18], ["Срок, дн.", 15]
    ], detail.shopOrders.flatMap(order => order.items.map(item => [
      order.id, item.article, item.name, item.brand, item.supplier, item.quantity, item.unitPrice, item.deliveryDays
    ])));
    exportSheet(book, "История заказов", [["Заказ", 12], ["Дата (МСК)", 23], ["Статус", 25], ["Комментарий", 55]],
      detail.shopOrders.flatMap(order => order.history.map(entry => [
        order.id, exportDate.format(new Date(entry.at)), shopStatuses[entry.status], entry.note
      ])));
  }
  return book;
}

async function sendDirectoryWorkbook(response: Response, book: Workbook, filename: string) {
  const data = Buffer.from(await book.xlsx.writeBuffer());
  response.setHeader("Content-Type", xlsxMime);
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  response.setHeader("Cache-Control", "no-store");
  response.send(data);
}
async function checkCustomer(id: number, account: Account, allowManualRead = false) {
  if (account.role !== "CLIENT") {
    await checkCrmSection(account, allowManualRead ? ["customers", "manualBooking"] : "customers");
  }
  const row = await db.customer.findFirst({
    where: { id, ...(account.role === "CLIENT" ? { accountId: account.id } : {}) },
    select: { id: true, accountId: true }
  });
  if (!row) throw new NotFoundException("Карточка клиента не найдена.");
  return row;
}

export function customerInput(body: Record<string, unknown> | undefined) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const phone = typeof body?.phone === "string" && body.phone.length <= 24 ? normalizedPhone(body.phone.trim()) : null;
  if (!name || name.length > 70 || !phone) throw new BadRequestException("Укажите имя и корректный телефон.");
  return { name, phone };
}

export function vehicleInput(body: Record<string, unknown> | undefined) {
  const make = typeof body?.make === "string" ? body.make.trim() : "";
  const model = typeof body?.model === "string" ? body.model.trim() : "";
  const plate = typeof body?.plate === "string" ? body.plate.trim().toUpperCase().replace(/\s+/g, "") : "";
  const vin = typeof body?.vin === "string" ? body.vin.trim().toUpperCase() : "";
  const mileage = body?.mileage ?? null;
  if (!make || !model || make.length > 36 || model.length > 36) throw new BadRequestException("Укажите марку и модель.");
  if ((!plate && !vin) || (plate && !/^[\p{L}\d-]{2,18}$/u.test(plate)) || (vin && !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin))) {
    throw new BadRequestException("Укажите госномер или VIN. VIN состоит из 17 букв и цифр.");
  }
  if (mileage !== null && (typeof mileage !== "number" || !Number.isInteger(mileage) || mileage < 0 || mileage > 9_999_999)) {
    throw new BadRequestException("Пробег должен быть целым числом от 0 до 9 999 999 км.");
  }
  return { make, model, plate: plate || null, vin: vin || null, mileage };
}

function garageVehicleInput(body: Record<string, unknown> | undefined, account: Account) {
  const optionalText = (value: unknown, label: string) => {
    if (value === undefined || value === null) return value;
    if (typeof value !== "string" || value.trim().length > 60 || value.includes("\0")) {
      throw new BadRequestException(`Проверьте поле «${label}».`);
    }
    return value.trim() || null;
  };
  const year = body?.year;
  const transmission = body?.transmission;
  if (year != null && (typeof year !== "number" || !Number.isInteger(year) || year < 1980 || year > new Date().getUTCFullYear() + 1)) {
    throw new BadRequestException("Проверьте год выпуска.");
  }
  if (transmission != null && (typeof transmission !== "string" || !Object.hasOwn(garageTransmissions, transmission))) {
    throw new BadRequestException("Выберите коробку передач.");
  }
  const rawPhoto = body?.photo;
  if (rawPhoto !== undefined && account.role !== "CLIENT") {
    throw new ForbiddenException("Фотографию автомобиля может менять его владелец.");
  }
  const [photo] = parsePhotos(rawPhoto == null ? undefined : [rawPhoto]);
  return {
    year, transmission, color: optionalText(body?.color, "Цвет"), engine: optionalText(body?.engine, "Двигатель"),
    photo: photo ? new Uint8Array(photo.content) : rawPhoto === null ? null : undefined,
    photoMime: photo?.mime ?? (rawPhoto === null ? null : undefined)
  };
}

function garageVehicleView({ photoMime, ...vehicle }: Prisma.VehicleGetPayload<{ select: typeof garageVehicleFields }>): GarageVehicle {
  return { ...vehicle, hasPhoto: photoMime !== null };
}

function vehicleConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ConflictException("Автомобиль с таким VIN или госномером уже есть в карточке.");
  }
  throw error;
}

export async function lockDirectory(tx: Prisma.TransactionClient, importing = false) {
  // Keep the import's duplicate checks stable while staff and clients edit cards.
  const lock = importing ? Prisma.sql`pg_advisory_xact_lock(90426, 2)` : Prisma.sql`pg_advisory_xact_lock_shared(90426, 2)`;
  await tx.$executeRaw`SELECT ${lock}`;
}

@Controller()
export class CustomersController {
  @Get("customers/me")
  @Header("Cache-Control", "no-store")
  async mine(@Req() request: Request) {
    const account = await signedIn(request);
    if (account.role !== "CLIENT") throw new ForbiddenException();
    const customer = await db.customer.findUnique({ where: { accountId: account.id }, select: {
      ...customerFields, vehicles: { select: garageVehicleFields, orderBy: { id: "asc" } }
    } });
    if (!customer) throw new NotFoundException("Карточка клиента не найдена.");
    return { ...customer, vehicles: customer.vehicles.map(garageVehicleView) };
  }

  @Get("customers")
  @Header("Cache-Control", "no-store")
  async list(@Query("q") q: string | undefined, @Req() request: Request) {
    await requireCrmSection(request, ["customers", "manualBooking"]);
    return db.customer.findMany({ where: customerSearch(q), select: customerFields, orderBy: directoryOrder, take: 50 });
  }

  @Get("customers/directory")
  @Header("Cache-Control", "no-store")
  async directory(@Req() request: Request, @Query("q") q: unknown, @Query("page") rawPage: unknown): Promise<CustomerDirectoryPage> {
    await requireCrmSection(request, "customers");
    const requested = typeof rawPage === "string" && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
    const where = customerSearch(q);
    return db.$transaction(async tx => {
      const total = await tx.customer.count({ where });
      const page = Math.max(1, Math.min(requested, Math.ceil(total / directoryPageSize)));
      const rows = await tx.customer.findMany({
        where, select: directoryFields, orderBy: directoryOrder, skip: (page - 1) * directoryPageSize, take: directoryPageSize
      });
      return { customers: rows.map(directoryView), total, page, pageSize: directoryPageSize };
    }, { isolationLevel: "RepeatableRead" });
  }

  @Get("customers/export.xlsx")
  async exportDirectory(@Req() request: Request, @Res() response: Response) {
    await requireCrmSection(request, "customers");
    const customers = await db.customer.findMany({ select: directoryFields, orderBy: directoryOrder });
    await sendDirectoryWorkbook(response, directoryWorkbook(customers.map(directoryView)), "autocontour-customers.xlsx");
  }

  @Get("customers/:id/directory")
  @Header("Cache-Control", "no-store")
  async directoryDetails(@Param("id", ParseIntPipe) id: number, @Req() request: Request) {
    await requireCrmSection(request, "customers");
    return customerDirectoryDetail(id);
  }

  @Get("customers/:id/export.xlsx")
  async exportCustomer(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Res() response: Response) {
    await requireCrmSection(request, "customers");
    const detail = await customerDirectoryDetail(id);
    await sendDirectoryWorkbook(response, directoryWorkbook([detail], detail), `autocontour-customer-${id}.xlsx`);
  }

  @Get("customers/:id")
  @Header("Cache-Control", "no-store")
  async get(@Param("id", ParseIntPipe) id: number, @Req() request: Request) {
    await checkCustomer(id, await signedIn(request), true);
    return db.customer.findUniqueOrThrow({ where: { id }, select: customerFields });
  }

  @Post("customers")
  async create(@Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "customers");
    const data = customerInput(body);
    return db.$transaction(async tx => {
      await lockDirectory(tx);
      return tx.customer.create({ data, select: customerFields });
    });
  }

  @Patch("customers/:id")
  async update(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const customer = await checkCustomer(id, await signedIn(request));
    const data = customerInput(body);
    return db.$transaction(async tx => {
      await lockDirectory(tx);
      const updated = await tx.customer.update({ where: { id }, data, select: customerFields });
      if (customer.accountId !== null) await tx.account.update({ where: { id: customer.accountId }, data: { name: data.name } });
      return updated;
    });
  }

  @Post("customers/:id/vehicles")
  async addVehicle(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await signedIn(request);
    await checkCustomer(id, account);
    const data = { ...vehicleInput(body), ...garageVehicleInput(body, account) };
    try {
      return await db.$transaction(async tx => {
        await lockDirectory(tx);
        return garageVehicleView(await tx.vehicle.create({ data: { ...data, customerId: id }, select: garageVehicleFields }));
      });
    } catch (error) {
      vehicleConflict(error);
    }
  }

  @Patch("vehicles/:id")
  async editVehicle(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await signedIn(request);
    if (account.role !== "CLIENT") await checkCrmSection(account, "customers");
    const where = { id, ...(account.role === "CLIENT" ? { customer: { accountId: account.id } } : {}) };
    const data = { ...vehicleInput(body), ...garageVehicleInput(body, account) };
    try {
      return await db.$transaction(async tx => {
        await lockDirectory(tx);
        const changed = await tx.vehicle.updateMany({ where, data });
        if (!changed.count) throw new NotFoundException("Автомобиль не найден.");
        return garageVehicleView(await tx.vehicle.findUniqueOrThrow({ where, select: garageVehicleFields }));
      });
    } catch (error) {
      vehicleConflict(error);
    }
  }

  @Get("vehicles/:id/photo")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async vehiclePhoto(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Res() response: Response) {
    const account = await signedIn(request);
    if (account.role !== "CLIENT") throw new ForbiddenException();
    const vehicle = await db.vehicle.findFirst({
      where: { id, customer: { accountId: account.id } }, select: { photoMime: true, photo: true }
    });
    if (!vehicle?.photo || !vehicle.photoMime) throw new NotFoundException("Фотография не найдена.");
    response.type(vehicle.photoMime).send(Buffer.from(vehicle.photo));
  }

  @Get("vehicles/:id/history")
  @Header("Cache-Control", "no-store")
  async history(@Param("id", ParseIntPipe) id: number, @Req() request: Request) {
    const account = await signedIn(request);
    const sections = await accountCrmSections(account);
    if (account.role !== "CLIENT" && !sections.includes("customers") && !sections.includes("journal")) {
      throw new ForbiddenException("История автомобиля недоступна для вашей роли.");
    }
    const mechanicScope = account.role === "MECHANIC" && !sections.includes("customers") ? { mechanicId: account.id } : {};
    const scope = account.role === "CLIENT" ? { customer: { accountId: account.id } }
      : mechanicScope.mechanicId ? { bookings: { some: { ...mechanicScope, cancelledAt: null } } } : {};
    const record = await db.vehicle.findFirst({
      where: { id, ...scope },
      select: {
        ...vehicleFields,
        bookings: {
          where: { stage: "CLOSED", cancelledAt: null, ...mechanicScope },
          orderBy: [{ day: "desc" }, { id: "desc" }],
          select: {
            id: true, day: true, service: true, catalogService: { select: { name: true } },
            requestedServices: { select: { name: true }, orderBy: { position: "asc" } },
            estimates: { select: { items: { where: { approved: true, kind: "WORK" }, select: { title: true } } } }
          }
        }
      }
    });
    if (!record) throw new NotFoundException("Автомобиль не найден.");
    const { bookings, ...vehicle } = record;
    return {
      vehicle,
      visits: bookings.map(({ estimates, catalogService, requestedServices, ...visit }) => ({
        ...visit, serviceName: bookingServiceName(catalogService.name, requestedServices),
        works: [...new Set(estimates.flatMap(estimate => estimate.items.map(item => item.title)))]
      }))
    };
  }
}
