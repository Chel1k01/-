import { randomBytes } from "node:crypto";
import type { Account, AuditAction, BookingStage, Prisma, Role, ShopStatus } from "@prisma/client";
import { db, passwordHash } from "./auth";

const firstDay = Date.UTC(2026, 9, 22);
const dayMs = 86_400_000;
const hourMs = 3_600_000;
const customerCount = 53;
const clientEmail = (index: number) => `crm-client-${index + 1}@autocontour.invalid`;
const firstNames = ["Михаил", "Анна", "Денис", "Мария", "Алексей", "Ольга", "Николай", "Елена", "Роман", "Светлана",
  "Виктор", "Ирина", "Павел", "Татьяна", "Олег", "Юлия", "Артур", "Лидия", "Андрей", "Софья"];
const surnames = ["Орлов", "Смирнов", "Волков", "Громов", "Фёдоров", "Соколов", "Миронов", "Павлов", "Кузнецов", "Макаров",
  "Лазарев", "Данилов", "Лебедев", "Зайцев", "Титов", "Власов", "Медведев", "Серов", "Никитин"];
const fleet = [
  ["Kia", "Rio", 2021], ["Hyundai", "Solaris", 2021], ["Kia", "Sportage", 2020], ["Hyundai", "Creta", 2022],
  ["Kia", "Sorento", 2021], ["Kia", "Ceed", 2020], ["Hyundai", "Tucson", 2022], ["Kia", "K5", 2023],
  ["Hyundai", "Elantra", 2020], ["Hyundai", "Santa Fe", 2021], ["Kia", "Seltos", 2022], ["Kia", "Stinger", 2020]
] as const;
const workTypes = ["maintenance", "oil-change", "tires", "diagnostic", "chassis-diagnostics", "brake-pad-replacement",
  "wash", "wheel-tire-inspection", "air-filter-replacement", "repair", "detail-interior", "detail-polish", "body"];
const staff: { role: Role; name: string }[] = [
  { role: "MECHANIC", name: "Артём Корнеев" }, { role: "MECHANIC", name: "Сергей Устинов" },
  { role: "MECHANIC", name: "Михаил Грачёв" }, { role: "MECHANIC", name: "Антон Логинов" },
  { role: "RECEPTIONIST", name: "Дарья Белова" }, { role: "RECEPTIONIST", name: "Полина Котова" }
];
const cancellations = ["Владелец поменял планы", "Автомобиль уже обслужили", "Попросили перенести запись на другую неделю"];

export async function seedDemoWorkshop() {
  if (process.env.DEMO_ACCOUNTS !== "true") return;
  const marker = { email: clientEmail(0) };
  if (await db.account.findUnique({ where: marker, select: { id: true } })) return;
  const disabledPassword = await passwordHash(randomBytes(32).toString("base64url"));
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(61906003)`;
    if (await tx.account.findUnique({ where: marker, select: { id: true } })) return;
    const services = await tx.priceItem.findMany({
      where: { id: { in: workTypes }, kind: "WORK", price: { gt: 0 } },
      select: { id: true, name: true, price: true, publicPartsPrice: true }
    });
    const posts = await tx.servicePost.findMany({ where: { active: true }, orderBy: { name: "asc" }, take: 4 });
    const demoAdmin = await tx.account.findUniqueOrThrow({ where: { email: "admin@viktor.test" }, select: { id: true, name: true } });
    const admin = { ...demoAdmin, role: "ADMIN" as const };
    if (!services.length) throw new Error("The practice workspace requires the service catalog.");
    const workers = await Promise.all(staff.map((person, index) => tx.account.create({
      data: {
        ...person, roles: [person.role], email: `crm-staff-${index + 1}@autocontour.invalid`, password: disabledPassword,
        contractNumber: `УЧ-${String(index + 1).padStart(3, "0")}`, contractStart: new Date(firstDay)
      }
    })));
    const mechanics = workers.filter(person => person.role === "MECHANIC");
    const desks = workers.filter(person => person.role === "RECEPTIONIST");
    const records = [];
    let carIndex = 0;
    for (let index = 0; index < customerCount; index++) {
      const first = firstNames[index % firstNames.length];
      const surname = surnames[(index * 3 + Math.floor(index / firstNames.length)) % surnames.length];
      const feminine = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19].includes(index % firstNames.length);
      const name = `${surname}${feminine ? "а" : ""} ${first}`;
      const phone = "+7000" + String(index + 1).padStart(7, "0");
      const count = index < 36 ? 1 : index < 50 ? 2 : 3;
      const vehicles = Array.from({ length: count }, () => {
        const car = fleet[carIndex % fleet.length];
        carIndex++;
        return { make: car[0], model: car[1], year: car[2], mileage: 14_000 + (carIndex * 4_793) % 151_000 };
      });
      const account = await tx.account.create({ data: {
        email: clientEmail(index), name, password: disabledPassword, active: false, role: "CLIENT", roles: ["CLIENT"],
        customer: { create: { name, phone, vehicles: { create: vehicles } } }
      }, include: { customer: { include: { vehicles: true } } } });
      const customer = account.customer!;
      records.push(...customer.vehicles.map(vehicle => ({ accountId: account.id, customerId: customer.id, name, phone, vehicle })));
    }

    const audit: Prisma.AuditEventCreateManyInput[] = [];
    let number = 0;
    for (let offset = 0; offset < 45; offset++) {
      const date = new Date(firstDay + offset * dayMs).toISOString().slice(0, 10);
      const visits = 2 + [1, 0, 2, 1, 2, 1, 0][offset % 7];
      for (let slot = 0; slot < visits; slot++) {
        const index = number++;
        const person = records[(index * 41) % records.length];
        const mechanic = mechanics[[0, 1, 0, 2, 1, 3, 0, 2, 3, 0, 1][index % 11]];
        const desk = desks[index % desks.length];
        const service = services[(index * 5 + offset) % services.length];
        const time = String(10 + slot * 2 + offset % 2) + ":00";
        const arrival = Date.parse(`${date}T${time}:00+03:00`);
        const registeredAt = new Date(arrival - (24 + index % 36) * hourMs);
        const cancelled = index % 14 === 4;
        const stage: BookingStage = cancelled ? "NEW" : offset >= 41 && slot === visits - 1
          ? (["WAITING_PARTS", "APPROVAL", "IN_WORK", "READY"] as const)[offset - 41] : "CLOSED";
        const paid = stage === "CLOSED";
        const approved = stage !== "APPROVAL";
        const amount = service.price.plus(service.publicPartsPrice);
        const booking = await tx.booking.create({ data: {
          owner: `crm-practice-${date}-${slot}`, accountId: person.accountId, customerId: person.customerId,
          vehicleId: person.vehicle.id, customer: person.name, phone: person.phone,
          car: `${person.vehicle.make} ${person.vehicle.model}`, comment: "Учебная заявка",
          day: date, time, createdAt: registeredAt, service: service.id,
          channel: index % 3 === 0 ? "ONLINE" : index % 3 === 1 ? "PHONE" : "MESSENGER", createdById: desk.id,
          stage, mechanicId: cancelled ? null : mechanic.id,
          post: cancelled || !posts.length ? null : posts[Math.floor(index / 3) % posts.length].id,
          cancelledAt: cancelled ? new Date(arrival - 3 * hourMs) : undefined,
          cancelReason: cancelled ? cancellations[index % cancellations.length] : undefined,
          diagnosis: cancelled ? null : `Результаты осмотра по работе «${service.name}» сохранены в наряде.`,
          estimates: cancelled ? undefined : { create: {
            authorId: desk.id, additional: false, createdAt: new Date(arrival), resolvedAt: approved ? new Date(arrival + hourMs / 4) : null,
            items: { create: [{ kind: "WORK", title: service.name, unitPrice: service.price, quantity: 1,
              approved: approved ? true : null, decidedById: approved ? person.accountId : null, decidedAt: approved ? new Date(arrival + hourMs / 4) : null },
              ...(service.publicPartsPrice.gt(0) ? [{
                kind: "PART" as const, title: "Расходные материалы", unitPrice: service.publicPartsPrice, quantity: 1,
                approved: approved ? true : null, decidedById: approved ? person.accountId : null, decidedAt: approved ? new Date(arrival + hourMs / 4) : null
              }] : [])] }
          } },
          payment: paid && amount.gt(0) ? { create: {
            amount, method: index % 4 === 0 ? "CASH" : "CARD", paidAt: new Date(arrival + hourMs * 2)
          } } : undefined
        }, select: { id: true } });
        function log(action: AuditAction, actor: Pick<Account, "id" | "name" | "role">, createdAt: Date) {
          audit.push({ action, actorId: actor.id, actorName: actor.name, actorRole: actor.role, bookingId: booking.id, createdAt });
        }
        log("BOOKING_CREATED", desk, registeredAt);
        if (cancelled) {
          log("BOOKING_CANCELLED", desk, new Date(arrival - 3 * hourMs));
          continue;
        }
        log("BOOKING_CONFIRMED", desk, new Date(arrival - 20 * hourMs));
        log("BOOKING_ASSIGNED", admin, new Date(arrival - 16 * hourMs));
        log("DIAGNOSIS_STARTED", mechanic, new Date(arrival - hourMs / 12));
        log("ESTIMATE_SENT", desk, new Date(arrival));
        if (approved) log("WORK_ORDER_CREATED", desk, new Date(arrival + hourMs / 4));
        if (stage === "CLOSED" || stage === "READY") log("WORK_FINISHED", mechanic, new Date(arrival + hourMs));
        if (paid) {
          log("PAYMENT_RECORDED", desk, new Date(arrival + 2 * hourMs));
          log("BOOKING_CLOSED", admin, new Date(arrival + 2.1 * hourMs));
        }
      }
    }
    await tx.auditEvent.createMany({ data: audit });

    const pickup = await tx.shopPickup.findFirst({ where: { active: true }, orderBy: { id: "asc" } });
    const offers = await tx.shopOffer.findMany({ where: {
      active: true, part: { active: true, analogOnly: false }, supplier: { active: true }
    }, include: { supplier: true, part: { include: { brand: true, fits: true } } }, orderBy: { id: "asc" } });
    for (let index = 0; index < 33 && pickup; index++) {
      const person = records[(index * 19 + 3) % records.length];
      const compatible = offers.filter(({ part }) => part.fits.some(fit =>
        fit.make === person.vehicle.make && fit.model === person.vehicle.model &&
        (fit.fromYear ?? 0) <= person.vehicle.year! && (fit.toYear ?? 9999) >= person.vehicle.year!));
      if (!compatible.length) continue;
      const offer = compatible[(index * 7) % compatible.length];
      const total = offer.price.times(index % 4 === 0 ? 2 : 1);
      const quantity = index % 4 === 0 ? 2 : 1;
      const orderTime = firstDay + (2 + index) * dayMs + (8 + index % 8) * hourMs;
      const states: ShopStatus[] = index % 9 === 6 ? ["NEW", "CONFIRMED", "CANCELLED"] : ["NEW", "CONFIRMED", "READY", "COMPLETED"];
      await tx.shopOrder.create({ data: {
        key: `618e0600-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        accountId: person.accountId, name: person.name, phone: person.phone, status: states.at(-1)!,
        revision: states.length, method: "PICKUP", pickupId: pickup.id, pickup: `${pickup.name} · ${pickup.address}`,
        vehicleMake: person.vehicle.make, vehicleModel: person.vehicle.model, vehicleYear: person.vehicle.year,
        note: "Учебный заказ", total, createdAt: new Date(orderTime), updatedAt: new Date(orderTime + 12 * hourMs),
        items: { create: { offerId: offer.id, name: offer.part.name, article: offer.part.article, brand: offer.part.brand.name, supplier: offer.supplier.name,
          unitPrice: offer.price, quantity, deliveryDays: offer.deliveryDays, compatibility: "MATCH" } },
        history: { create: states.map((status, i) => ({ status, at: new Date(orderTime + 4 * i * hourMs) })) }
      } });
    }
  }, { timeout: 25_000 });
}
