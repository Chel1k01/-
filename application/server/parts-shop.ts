import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req, Res
} from "@nestjs/common";
import { Prisma, type Supplier } from "@prisma/client";
import type { Request, Response } from "express";
import { shopCrmSections } from "../shared/crm-access";
import {
  isShopVehicleVariant, shopAdminPageSize, shopCategories, shopFit, shopMakes, shopPageSize, shopPhotoSets, shopStatuses, shopTransitions,
  type ShopAdmin, type ShopCatalog, type ShopCategory, type ShopFit, type ShopFitStatus,
  type ShopMake, type ShopOrder, type ShopPart, type ShopPartDetails, type ShopStatus, type ShopSupplier, type ShopVehicle, type ShopVinLookup
} from "../shared/parts-shop";
import { accountCrmSections, currentAccount, db, guestToken } from "./auth";
import { requireCrmSection } from "./crm-access";
import { normalizedPhone } from "./customers";
import { catalogModels, catalogPage } from "./shop-catalog-query";
import { lookupApprovedType, lookupVpic, normalizeShopVin } from "./shop-vin";

type Input = Record<string, unknown>;
const reference = { id: true, name: true, active: true } as const;
const brandReference = { ...reference, original: true } as const;
const estimateSelection = { id: true, name: true, price: true, active: true } as const;
const partDetails = {
  brand: { select: brandReference }, estimatePrice: { select: estimateSelection }, fits: { orderBy: { id: "asc" } },
  photos: { take: 3, orderBy: { position: "asc" }, select: { url: true } },
  offers: { orderBy: [{ price: "asc" }, { id: "asc" }], include: { supplier: { select: reference } } },
  analogLinks: { select: { analogId: true } }
} satisfies Prisma.ShopPartInclude;
const orderDetails = {
  items: { orderBy: { id: "asc" } }, history: { orderBy: { id: "asc" } }
} satisfies Prisma.ShopOrderInclude;
const lineLimit = 20;
const currentYear = () => new Date().getUTCFullYear() + 1;
const checkoutKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const shopDirectories = {
  parts: shopCrmSections.parts, suppliers: shopCrmSections.suppliers,
  brands: shopCrmSections.brands, places: shopCrmSections.places
} as const;
type ShopDirectory = keyof typeof shopDirectories;

function isShopDirectory(resource: unknown): resource is ShopDirectory {
  return typeof resource === "string" && Object.hasOwn(shopDirectories, resource);
}

function shopResourceSection(resource: string) {
  if (resource === "offers") return shopCrmSections.parts;
  if (isShopDirectory(resource)) return shopDirectories[resource];
  throw new NotFoundException("Справочник не найден.");
}

function text(value: unknown, label: string, limit: number, optional = false) {
  if (value == null && optional) return "";
  const clean = typeof value === "string" ? value.trim() : "";
  if ((!clean && !optional) || clean.length > limit || clean.includes("\0") || (value != null && typeof value !== "string")) {
    throw new BadRequestException("Проверьте поле «" + label + "».");
  }
  return clean;
}

function numberIn(value: unknown, label: string, low = 1, high = 2_147_483_647) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < low || value > high) {
    throw new BadRequestException("Проверьте поле «" + label + "».");
  }
  return value;
}

function priceInput(raw: unknown, label: string) {
  const invalid = () => new BadRequestException(`Укажите цену от 0,01 до 1 000 000 ₽ в поле «${label}».`);
  if ((typeof raw !== "number" && typeof raw !== "string") || !/^\d{1,7}([.,]\d{1,2})?$/.test(String(raw))) throw invalid();
  const price = new Prisma.Decimal(String(raw).replace(",", "."));
  if (price.lte(0) || price.gt(1_000_000)) throw invalid();
  return price;
}

function activeFlag(value: unknown) {
  if (typeof value !== "boolean") throw new BadRequestException("Укажите доступность записи.");
  return value;
}

function contractDate(raw: unknown, field: string) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new BadRequestException(field + " указана неверно.");
  const date = new Date(raw + "T00:00:00Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw || raw < "1900-01-01") {
    throw new BadRequestException(field + " указана неверно.");
  }
  return date;
}

function supplierView(supplier: Supplier): ShopSupplier {
  return {
    ...supplier,
    contractStart: supplier.contractStart?.toISOString().slice(0, 10) ?? null,
    contractEnd: supplier.contractEnd?.toISOString().slice(0, 10) ?? null
  };
}

function carMake(value: unknown): ShopMake {
  const make = typeof value === "string" ? shopMakes.find(item => item.toLowerCase() === value.trim().toLowerCase()) : undefined;
  if (!make) throw new BadRequestException("Выберите Hyundai или Kia.");
  return make;
}

function optionalYear(value: unknown, label: string) {
  return value == null ? null : numberIn(value, label, 1980, currentYear());
}

function carInput(data: unknown): ShopVehicle {
  if (!data || typeof data !== "object") throw new BadRequestException("Проверьте сведения об автомобиле.");
  const { make, model, year, vin } = data as Input;
  const code = text(vin, "VIN", 17, true).toUpperCase();
  if (code && !/^[A-HJ-NPR-Z0-9]{17}$/.test(code)) throw new BadRequestException("VIN должен содержать 17 латинских букв и цифр.");
  return withApprovedVariant({ make: carMake(make), model: text(model, "Модель", 70), year: optionalYear(year, "Год выпуска"), vin: code || null });
}

function withApprovedVariant(car: ShopVehicle): ShopVehicle {
  const approved = car.vin && lookupApprovedType(car.vin.toUpperCase());
  if (!approved || !approved.variant || approved.make !== car.make) return car;
  return { ...car, make: approved.make, model: approved.model, year: approved.year, variant: approved.variant };
}

function fitView(fits: Prisma.ShopFitGetPayload<object>[]): ShopFit[] {
  return fits.map(({ make, model, fromYear, toYear, note, verificationRequired, variant }) =>
    ({ make: make as ShopMake, model, fromYear, toYear, note, verificationRequired,
      ...(isShopVehicleVariant(variant) && { variant }) }));
}

function partView(part: Prisma.ShopPartGetPayload<{ include: typeof partDetails }>, publicOnly: boolean): ShopPart {
  const { id, name, article, brand, category, description, active, demo, photoSet, photos, fits, offers, estimatePrice } = part;
  return {
    id, name, article, brand, category: category as ShopCategory, description, active, demo, photoSet, fits: fitView(fits), analogIds: [],
    origin: brand.original ? "ORIGINAL" : "ANALOG",
    ...(photos.length && { photos }),
    ...(!publicOnly && { estimatePrice: estimatePrice ? { ...estimatePrice, price: estimatePrice.price.toNumber() } : null }),
    offers: offers.filter(offer => !publicOnly || (offer.active && offer.supplier.active))
      .map(({ id, supplier, price, compareAtPrice, stock, deliveryDays, active }) => ({
        id, supplier, price: price.toNumber(), compareAtPrice: compareAtPrice?.toNumber() ?? null, stock, deliveryDays, active
      }))
  };
}

function orderView(order: Prisma.ShopOrderGetPayload<{ include: typeof orderDetails }>): ShopOrder {
  const { id, revision, status, method, name, phone, pickup, address, vehicleMake, vehicleModel,
    vehicleYear, vehicleVin, note, managerNote, createdAt, updatedAt, items, history } = order;
  return {
    id, revision, status, method, name, phone, pickup, address, note, managerNote,
    vehicle: vehicleMake && vehicleModel
      ? withApprovedVariant({ make: vehicleMake as ShopMake, model: vehicleModel, year: vehicleYear, vin: vehicleVin }) : null,
    total: order.total.toNumber(), createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString(),
    items: items.map(({ id, name, article, brand, supplier, unitPrice, quantity, deliveryDays, compatibility }) =>
      ({ id, name, article, brand, supplier, unitPrice: unitPrice.toNumber(), quantity, deliveryDays, compatibility: compatibility as ShopFitStatus })),
    history: history.map(({ status, at, note }) => ({ status, at: at.toISOString(), note }))
  };
}

function coversFit(analog: ShopFit, source: ShopFit) {
  return analog.make === source.make && analog.model.toLowerCase() === source.model.toLowerCase() &&
    (!analog.variant || analog.variant === source.variant) &&
    (analog.fromYear === null || (source.fromYear !== null && analog.fromYear <= source.fromYear)) &&
    (analog.toYear === null || (source.toYear !== null && analog.toYear >= source.toYear));
}

function eligibleAnalogs(part: ShopPart, ids: number[], viewById: Map<number, ShopPart>) {
  const referencePrice = part.offers.find(offer => offer.active && offer.supplier.active)?.price;
  if (referencePrice === undefined || !part.fits.length) return [];

  return ids.flatMap(id => {
    const candidate = viewById.get(id);
    if (!candidate?.active || !candidate.brand.active || candidate.category !== part.category || candidate.photoSet !== part.photoSet) return [];
    if (!part.fits.every(source => candidate.fits.some(analog => coversFit(analog, source)))) return [];
    const price = candidate.offers.find(offer => offer.active && offer.supplier.active && offer.stock > 0)?.price;
    return price !== undefined && price < referencePrice ? [{ id, price }] : [];
  }).sort((first, second) => first.price - second.price || first.id - second.id).map(item => item.id);
}

const publicPart = {
  active: true, brand: { active: true }, ...(process.env.SHOP_DEMO_CATALOG !== "true" && { demo: false })
} satisfies Prisma.ShopPartWhereInput;

async function partsPage(query: Parameters<typeof catalogPage>[0], publicOnly: boolean) {
  const { ids, page, total } = await catalogPage(query, publicOnly ? shopPageSize : shopAdminPageSize, publicOnly);
  if (!ids.length) return { parts: [], page, total };
  const rows = await db.shopPart.findMany({
    where: { id: { in: ids }, ...(publicOnly ? publicPart : {}) }, include: partDetails
  });
  const byId = new Map(rows.map(row => [row.id, partView(row, publicOnly)]));
  return { parts: ids.flatMap(id => byId.get(id) ?? []), page, total };
}

async function customerScope(request: Request, response: Response) {
  const account = await currentAccount(request);
  if (account && account.role !== "CLIENT") throw new ForbiddenException("Для оформления заказа войдите как клиент.");
  return account ? { accountId: account.id, owner: null } : { accountId: null, owner: guestToken(request, response) };
}

async function savedCar(accountId: number, id: number) {
  const car = await db.vehicle.findFirst({ where: { id, customer: { accountId } } });
  if (!car) throw new BadRequestException("Выберите автомобиль из своего гаража.");
  return carInput(car);
}

function cartInput(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > lineLimit) {
    throw new BadRequestException("Добавьте от одной до 20 позиций в корзину.");
  }
  const cart = value.map(item => {
    if (!item || typeof item !== "object") throw new BadRequestException("Проверьте позиции корзины.");
    const price = item.expectedPrice;
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || price > 1_000_000) {
      throw new BadRequestException("Обновите каталог и проверьте цены.");
    }
    return { offerId: numberIn(item.offerId, "Предложение"), quantity: numberIn(item.quantity, "Количество", 1, 99), price };
  });
  if (new Set(cart.map(item => item.offerId)).size !== cart.length) throw new BadRequestException("В корзине повторяются предложения.");
  return cart.sort((first, second) => first.offerId - second.offerId);
}

function isStatus(value: unknown): value is ShopStatus {
  return typeof value === "string" && Object.hasOwn(shopStatuses, value);
}

function adminFailure(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") throw new ConflictException("Запись с такими данными уже есть.");
    if (error.code === "P2025") throw new NotFoundException("Запись не найдена.");
    if (error.code === "P2003") throw new BadRequestException("Выберите существующую деталь, бренд или поставщика.");
  }
  throw error;
}

function fitInput(value: unknown) {
  if (!Array.isArray(value) || value.length > 50) throw new BadRequestException("Проверьте список применимости.");
  return value.map((item: Input) => {
    if (!item || typeof item !== "object") throw new BadRequestException("Проверьте список применимости.");
    const fromYear = optionalYear(item.fromYear, "Год с");
    const toYear = optionalYear(item.toYear, "Год по");
    if (fromYear !== null && toYear !== null && fromYear > toYear) throw new BadRequestException("Начальный год должен быть не позже конечного.");
    if (item.variant != null && !isShopVehicleVariant(item.variant)) throw new BadRequestException("Проверьте модификацию автомобиля.");
    return { make: carMake(item.make), model: text(item.model, "Модель", 70), fromYear, toYear,
      note: text(item.note, "Основание применимости", 300, true), verificationRequired: item.verificationRequired === true,
      variant: item.variant ?? null };
  });
}

@Controller("shop")
export class PartsShopController {
  @Get("catalog")
  @Header("Cache-Control", "no-store")
  async catalog(@Query() query: Parameters<typeof catalogPage>[0]): Promise<ShopCatalog> {
    const [page, brands, pickupPoints, models] = await Promise.all([
      query.view === "metadata" ? { parts: [], page: 1, total: 0 } : partsPage(query, true),
      db.shopBrand.findMany({
        where: { active: true, parts: { some: { ...publicPart, analogOnly: false } } },
        select: brandReference, orderBy: [{ original: "desc" }, { name: "asc" }]
      }),
      db.shopPickup.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      catalogModels()
    ]);
    return { ...page, brands, pickupPoints, models };
  }

  @Get("catalog/parts/:id")
  @Header("Cache-Control", "no-store")
  async part(@Param("id", ParseIntPipe) id: number): Promise<ShopPartDetails> {
    numberIn(id, "Номер детали");
    const row = await db.shopPart.findFirst({ where: { id, ...publicPart }, include: partDetails });
    if (!row) throw new NotFoundException("Эта деталь больше недоступна.");
    const part = partView(row, true);
    if (!row.analogLinks.length) return { part, alternatives: [] };
    const ids = row.analogLinks.map(link => link.analogId);
    const candidates = await db.shopPart.findMany({
      where: { id: { in: ids }, ...publicPart }, include: partDetails
    });
    const byId = new Map(candidates.map(candidate => [candidate.id, partView(candidate, true)]));
    part.analogIds = eligibleAnalogs(part, ids, byId);
    return { part, alternatives: part.analogIds.map(id => byId.get(id)!) };
  }

  @Get("catalog/cart")
  @Header("Cache-Control", "no-store")
  async cartParts(@Query("offers") raw: string | undefined) {
    if (!raw) return [];
    if (typeof raw !== "string" || raw.length > 220) throw new BadRequestException("Проверьте позиции корзины.");
    const ids = [...new Set(raw.split(",").map(value => numberIn(Number(value), "Предложение")))];
    if (ids.length > lineLimit) throw new BadRequestException("Проверьте позиции корзины.");
    const where = { id: { in: ids }, active: true, supplier: { active: true } };
    const parts = await db.shopPart.findMany({
      where: { ...publicPart, offers: { some: where } },
      include: { ...partDetails, offers: { ...partDetails.offers, where } }
    });
    return parts.map(part => partView(part, true));
  }

  @Get("vehicles")
  @Header("Cache-Control", "no-store")
  async vehicles(@Req() request: Request) {
    const account = await currentAccount(request);
    if (account?.role !== "CLIENT") throw new ForbiddenException("Войдите как клиент, чтобы открыть гараж.");
    const cars = await db.vehicle.findMany({
      where: { customer: { accountId: account.id }, OR: shopMakes.map(make => ({ make: { equals: make, mode: "insensitive" } })) },
      select: { id: true, make: true, model: true, year: true, vin: true }, orderBy: { id: "asc" }
    });
    return cars.map(car => ({ ...withApprovedVariant({ ...car, make: carMake(car.make) }), id: car.id }));
  }

  @Post("vehicles")
  async saveVehicle(@Req() request: Request, @Body() body: unknown) {
    const account = await currentAccount(request);
    if (account?.role !== "CLIENT") throw new ForbiddenException("Войдите как клиент, чтобы сохранить автомобиль.");
    const { variant, ...car } = carInput(body);
    const customer = await db.customer.findUnique({ where: { accountId: account.id }, select: { id: true } });
    if (!customer) throw new NotFoundException("Карточка клиента не найдена.");
    if (!car.vin) return db.vehicle.create({ data: { ...car, customerId: customer.id } });
    const saved = await db.vehicle.upsert({
      where: { customerId_vin: { customerId: customer.id, vin: car.vin } },
      create: { ...car, customerId: customer.id }, update: car
    });
    return { ...saved, ...(variant && { variant }) };
  }

  @Post("vehicles/vin")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async findVehicleByVin(@Req() request: Request, @Body() body: Input | undefined): Promise<ShopVinLookup> {
    const vin = normalizeShopVin(body?.vin);
    const approved = lookupApprovedType(vin);
    const account = await currentAccount(request);
    if (account?.role === "CLIENT") {
      const saved = await db.vehicle.findFirst({
        where: { vin, customer: { accountId: account.id } }, select: { id: true, make: true, model: true, year: true }
      });
      const make = saved && shopMakes.find(item => item.toLowerCase() === saved.make.trim().toLowerCase());
      if (saved && make && saved.model.trim() && saved.year && saved.year >= 1980 && saved.year <= currentYear()) {
        if (approved?.variant && approved.make === make) return { source: "garage", vehicle: { ...approved, id: saved.id } };
        return { source: "garage", vehicle: { ...saved, make, year: saved.year } };
      }
    }
    if (approved) return { source: "type-approval", vehicle: approved };
    return { source: "vpic", vehicle: await lookupVpic(vin) };
  }

  @Get("orders")
  @Header("Cache-Control", "no-store")
  async ownOrders(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const scope = await customerScope(request, response);
    const orders = await db.shopOrder.findMany({ where: scope, include: orderDetails, orderBy: { id: "desc" }, take: 100 });
    return orders.map(orderView);
  }

  @Post("orders")
  async checkout(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: Input | undefined) {
    const scope = await customerScope(request, response);
    const key = body?.key;
    if (typeof key !== "string" || !checkoutKeyPattern.test(key)) {
      throw new BadRequestException("Обновите страницу оформления заказа.");
    }
    const duplicate = () => db.shopOrder.findFirst({ where: { key, ...scope }, include: orderDetails });
    const existing = await duplicate();
    if (existing) return orderView(existing);
    const name = text(body?.name, "Имя", 70);
    const phone = normalizedPhone(text(body?.phone, "Телефон", 24));
    if (!phone) throw new BadRequestException("Введите корректный телефон.");
    const method = body?.method;
    if (method !== "PICKUP" && method !== "DELIVERY") throw new BadRequestException("Выберите способ получения.");
    const pickupId = method === "PICKUP" ? numberIn(body?.pickupId, "Пункт выдачи") : null;
    const address = method === "DELIVERY" ? text(body?.address, "Адрес доставки", 300) : null;
    const vehicle = body?.vehicleId != null
      ? scope.accountId ? await savedCar(scope.accountId, numberIn(body.vehicleId, "Автомобиль")) : null
      : body?.vehicle ? carInput(body.vehicle) : null;
    if (body?.vehicleId != null && !scope.accountId) throw new BadRequestException("Войдите, чтобы выбрать сохранённый автомобиль.");
    const note = text(body?.note, "Комментарий", 500, true);
    const cart = cartInput(body?.items);
    try {
      const created = await db.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
        const repeated = await tx.shopOrder.findFirst({ where: { key, ...scope }, include: orderDetails });
        if (repeated) return repeated;
        const place = pickupId === null ? null : await tx.shopPickup.findFirst({ where: { id: pickupId, active: true } });
        if (pickupId !== null && !place) throw new BadRequestException("Выберите доступный пункт выдачи.");
        const lines = [];
        let total = new Prisma.Decimal(0);
        for (const entry of cart) {
          const offer = await tx.shopOffer.findFirst({
            where: { id: entry.offerId, active: true, supplier: { active: true }, part: publicPart },
            include: { part: { include: { brand: true, fits: true } }, supplier: true }
          });
          if (!offer || !offer.price.equals(entry.price) || offer.stock < entry.quantity) {
            throw new ConflictException("Цена или наличие изменились. Обновите корзину.");
          }
          const compatibility = shopFit(fitView(offer.part.fits), vehicle);
          if (compatibility === "MISMATCH") throw new BadRequestException("В корзине есть деталь, которая не подходит выбранному автомобилю.");
          if (compatibility === "CHECK" && body?.acknowledgeFit !== true) throw new BadRequestException("Подтвердите проверку совместимости менеджером.");
          const result = await tx.shopOffer.updateMany({
            where: { id: offer.id, price: offer.price, active: true, stock: { gte: entry.quantity } }, data: { stock: { decrement: entry.quantity } }
          });
          if (result.count !== 1) throw new ConflictException("Цена или наличие изменились. Обновите корзину.");
          total = total.plus(offer.price.times(entry.quantity));
          lines.push({
            offerId: offer.id, name: offer.part.name, article: offer.part.article, brand: offer.part.brand.name,
            supplier: offer.supplier.name, unitPrice: offer.price, quantity: entry.quantity, deliveryDays: offer.deliveryDays, compatibility
          });
        }
        const status: ShopStatus = lines.some(line => line.compatibility === "CHECK") ? "CHECKING" : "NEW";
        return tx.shopOrder.create({ data: {
          key, ...scope, status, method, name, phone, pickupId, pickup: place ? [place.name, place.address].join(" · ") : null, address,
          vehicleMake: vehicle?.make, vehicleModel: vehicle?.model, vehicleYear: vehicle?.year, vehicleVin: vehicle?.vin, note, total,
          items: { create: lines }, history: { create: { status } }
        }, include: orderDetails });
      });
      return orderView(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const repeated = await duplicate();
        if (repeated) return orderView(repeated);
        throw new ConflictException("Этот запрос оформления уже использован. Обновите страницу.");
      }
      throw error;
    }
  }

  @Get("orders/attempt/:key")
  @Header("Cache-Control", "no-store")
  async orderAttempt(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param("key") key: string) {
    if (!checkoutKeyPattern.test(key)) throw new BadRequestException("Некорректный номер попытки.");
    const scope = await customerScope(request, response);
    const order = await db.shopOrder.findFirst({ where: { key, ...scope }, include: orderDetails });
    return { order: order ? orderView(order) : null };
  }

  @Get("work/orders")
  @Header("Cache-Control", "no-store")
  async queue(@Req() request: Request, @Query("status") status?: string) {
    await requireCrmSection(request, shopCrmSections.orders);
    if (status && !isStatus(status)) throw new BadRequestException("Выберите статус заказа.");
    const orders = await db.shopOrder.findMany({
      where: { status: status ? status as ShopStatus : undefined }, include: orderDetails, orderBy: { id: "desc" }, take: 200
    });
    return orders.map(orderView);
  }

  @Patch("work/orders/:id")
  async handleOrder(@Req() request: Request, @Param("id", ParseIntPipe) id: number, @Body() body: Input | undefined) {
    await requireCrmSection(request, shopCrmSections.orders);
    const revision = numberIn(body?.revision, "Версия заказа");
    const status = body?.status;
    const managerNote = text(body?.managerNote, "Комментарий для клиента", 1000, true);
    if (!isStatus(status)) throw new BadRequestException("Выберите статус заказа.");
    return db.$transaction(async tx => {
      const order = await tx.shopOrder.findUnique({ where: { id: numberIn(id, "Номер заказа") }, include: orderDetails });
      if (!order) throw new NotFoundException("Заказ не найден.");
      if (order.revision !== revision) throw new ConflictException("Заказ изменился. Обновите список.");
      if (status !== order.status && !shopTransitions[order.status].includes(status)) throw new BadRequestException("Этот переход статуса недоступен.");
      if (status === order.status && managerNote === order.managerNote) return orderView(order);
      const result = await tx.shopOrder.updateMany({
        where: { id, revision }, data: { status, managerNote, revision: { increment: 1 } }
      });
      if (result.count !== 1) throw new ConflictException("Заказ изменился. Обновите список.");
      if (status === "CANCELLED" && order.status !== "CANCELLED") {
        for (const item of [...order.items].sort((first, second) => first.offerId - second.offerId)) {
          await tx.shopOffer.update({ where: { id: item.offerId }, data: { stock: { increment: item.quantity } } });
        }
      }
      await tx.shopOrderEvent.create({ data: { orderId: id, status, note: managerNote } });
      return orderView(await tx.shopOrder.findUniqueOrThrow({ where: { id }, include: orderDetails }));
    });
  }

  @Get("admin")
  @Header("Cache-Control", "no-store")
  async admin(@Req() request: Request, @Query() query: Parameters<typeof catalogPage>[0] & { section?: string }): Promise<ShopAdmin> {
    const account = await currentAccount(request);
    if (!account || account.role === "CLIENT") throw new ForbiddenException("Войдите под учётной записью сотрудника.");
    if (query.section !== undefined && !isShopDirectory(query.section)) throw new BadRequestException("Выберите справочник магазина.");
    const allowed = await accountCrmSections(account);
    const requested = query.section === undefined ? Object.values(shopDirectories) : [shopDirectories[query.section]];
    const scope = requested.filter(section => allowed.includes(section));
    if (!scope.length) throw new ForbiddenException("Доступ к разделу отключён для вашей роли.");
    const parts = scope.includes(shopCrmSections.parts);
    const managesSuppliers = scope.includes(shopCrmSections.suppliers);
    const managesBrands = scope.includes(shopCrmSections.brands);
    const managesPlaces = scope.includes(shopCrmSections.places);
    const supplierOptions = managesSuppliers
      ? db.supplier.findMany({ orderBy: { name: "asc" } }).then(rows => rows.map(supplierView))
      : parts ? db.supplier.findMany({ select: reference, orderBy: { name: "asc" } }).then(rows => rows.map(row => ({
        ...row, contact: null, address: null, director: null, taxId: null, contractNumber: null, contractStart: null, contractEnd: null
      }))) : [];
    const [page, brands, pickupPoints, suppliers] = await Promise.all([
      parts && query.view !== "metadata" ? partsPage(query, false) : { parts: [], page: 1, total: 0 },
      parts || managesBrands ? db.shopBrand.findMany({ select: brandReference, orderBy: [{ original: "desc" }, { name: "asc" }] }) : [],
      managesPlaces ? db.shopPickup.findMany({ orderBy: { name: "asc" } }) : [],
      supplierOptions
    ]);
    return { ...page, brands, pickupPoints, suppliers };
  }

  @Get("admin/parts/:id")
  @Header("Cache-Control", "no-store")
  async adminPart(@Req() request: Request, @Param("id", ParseIntPipe) id: number) {
    await requireCrmSection(request, shopCrmSections.parts);
    const part = await db.shopPart.findUnique({ where: { id }, include: partDetails });
    if (!part) throw new NotFoundException("Деталь не найдена.");
    return partView(part, false);
  }

  @Patch("admin/parts/:id/estimate-price")
  async saveEstimatePrice(@Req() request: Request, @Param("id", ParseIntPipe) partId: number, @Body() body: Input) {
    await requireCrmSection(request, shopCrmSections.parts);
    numberIn(partId, "Номер детали");
    const price = priceInput(body?.price, "Цена для смет");
    const active = activeFlag(body?.active);
    return db.$transaction(async tx => {
      const [part] = await tx.$queryRaw<{ name: string; estimatePriceId: string | null }[]>`
        SELECT "name", "estimatePriceId" FROM "ShopPart" WHERE "id" = ${partId} FOR UPDATE
      `;
      if (!part) throw new NotFoundException("Деталь не найдена.");
      const data = { price, active, name: body?.name === undefined ? part.name.slice(0, 120) : text(body.name, "Название в смете", 120) };
      const saved = part.estimatePriceId
        ? await tx.priceItem.update({ where: { id: part.estimatePriceId }, data, select: estimateSelection })
        : await tx.priceItem.create({ data: { id: "shop-part-" + partId, ...data, kind: "PART" }, select: estimateSelection });
      if (!part.estimatePriceId) await tx.shopPart.update({ where: { id: partId }, data: { estimatePriceId: saved.id } });
      return { ...saved, price: saved.price.toNumber() };
    });
  }

  @Post("admin/:resource")
  async createRecord(@Req() request: Request, @Param("resource") resource: string, @Body() body: Input) {
    await requireCrmSection(request, shopResourceSection(resource));
    return this.saveRecord(resource, body);
  }

  @Patch("admin/:resource/:id")
  async updateRecord(@Req() request: Request, @Param("resource") resource: string,
    @Param("id", ParseIntPipe) id: number, @Body() body: Input) {
    await requireCrmSection(request, shopResourceSection(resource));
    return this.saveRecord(resource, body, numberIn(id, "Номер записи"));
  }

  private async saveRecord(resource: string, body: Input | undefined, id?: number) {
    const active = activeFlag(body?.active);
    const where = { id: id ?? 0 };
    try {
      switch (resource) {
        case "brands": {
          const name = text(body?.name, "Название бренда", 100);
          const current = id ? await db.shopBrand.findUnique({ where }) : null;
          if (current?.original) {
            if (name !== current.name || !active) throw new BadRequestException("Основные бренды Hyundai и Kia должны оставаться активными.");
          } else if (shopMakes.some(make => make.toLowerCase() === name.toLowerCase())) {
            throw new ConflictException("Этот оригинальный бренд уже есть в справочнике.");
          }
          const data = { name, active };
          return id ? await db.shopBrand.update({ where, data }) : await db.shopBrand.create({ data });
        }
        case "suppliers": {
          const optional = (key: string, label: string, limit: number) =>
            body?.[key] === undefined ? undefined : text(body[key], label, limit, true) || null;
          const taxId = optional("taxId", "ИНН", 12);
          if (taxId && !/^(?:\d{10}|\d{12})$/.test(taxId)) throw new BadRequestException("ИНН должен содержать 10 или 12 цифр.");
          const contractStart = contractDate(body?.contractStart, "Дата начала договора");
          const contractEnd = contractDate(body?.contractEnd, "Дата окончания договора");
          const data = { name: text(body?.name, "Название поставщика", 120), contact: text(body?.contact, "Контакт", 180, true) || null, active,
            address: optional("address", "Адрес", 300), director: optional("director", "Руководитель", 150), taxId,
            contractNumber: optional("contractNumber", "Номер договора", 120), contractStart, contractEnd };
          return await db.$transaction(async tx => {
            const [current] = id ? await tx.$queryRaw<{ contractStart: Date | null; contractEnd: Date | null }[]>`
              SELECT "contractStart", "contractEnd" FROM "Supplier" WHERE "id" = ${id} FOR UPDATE
            ` : [];
            const start = contractStart === undefined ? current?.contractStart : contractStart;
            const end = contractEnd === undefined ? current?.contractEnd : contractEnd;
            if (start && end && end < start) throw new BadRequestException("Срок договора должен заканчиваться после даты начала.");
            return supplierView(id ? await tx.supplier.update({ where, data }) : await tx.supplier.create({ data }));
          });
        }
        case "places": {
          const data = { name: text(body?.name, "Название пункта", 120), address: text(body?.address, "Адрес", 300), active };
          return id ? await db.shopPickup.update({ where, data }) : await db.shopPickup.create({ data });
        }
        case "parts": {
          const category = body?.category;
          if (typeof category !== "string" || !Object.hasOwn(shopCategories, category)) throw new BadRequestException("Выберите категорию.");
          const article = text(body?.article, "Артикул", 60).toUpperCase();
          const photoSet = body?.photoSet === undefined ? undefined : text(body.photoSet, "Серия фотографий", 32, true) || null;
          if (photoSet && !Object.hasOwn(shopPhotoSets, photoSet)) throw new BadRequestException("Выберите серию фотографий.");
          const data = {
            article, name: text(body?.name, "Название детали", 140), brandId: numberIn(body?.brandId, "Бренд"),
            category, description: text(body?.description, "Описание", 1500, true), active, photoSet
          };
          const fits = body?.fits === undefined ? undefined : fitInput(body.fits);
          return id ? await db.shopPart.update({ where, data: { ...data, fits: fits && { deleteMany: {}, create: fits } } }) :
            await db.shopPart.create({ data: { ...data, fits: fits && { create: fits } } });
        }
        case "offers": {
          const price = priceInput(body?.price, "Цена");
          const rawCompareAt = body?.compareAtPrice;
          const compareAtPrice = rawCompareAt === undefined ? undefined :
            rawCompareAt === null || rawCompareAt === "" ? null : priceInput(rawCompareAt, "Старая цена");
          if (compareAtPrice && compareAtPrice.lte(price)) throw new BadRequestException("Старая цена должна быть выше текущей.");
          const data = { supplierId: numberIn(body?.supplierId, "Поставщик"), price, compareAtPrice, stock: numberIn(body?.stock, "Остаток", 0),
            deliveryDays: numberIn(body?.deliveryDays, "Срок в днях", 0, 365), active };
          if (!id) return await db.shopOffer.create({ data: { ...data, partId: numberIn(body?.partId, "Деталь") } });
          if (compareAtPrice !== undefined) return await db.shopOffer.update({ where, data });
          return await db.$transaction(async tx => {
            const [current] = await tx.$queryRaw<{ compareAtPrice: Prisma.Decimal | null }[]>`
              SELECT "compareAtPrice" FROM "ShopOffer" WHERE "id" = ${id} FOR UPDATE
            `;
            if (!current) throw new NotFoundException("Запись не найдена.");
            if (current.compareAtPrice?.lte(price)) throw new BadRequestException("Старая цена должна быть выше текущей.");
            return tx.shopOffer.update({ where, data });
          });
        }
        default: throw new NotFoundException("Справочник не найден.");
      }
    } catch (error) { return adminFailure(error); }
  }
}

