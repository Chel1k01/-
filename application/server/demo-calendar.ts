import { db } from "./auth";
import { dateKeys, servicePostsForDay, todayInMoscow } from "./operating";

const dayMs = 86_400_000;
const marker = "crm-calendar-practice-";
const labels = ["Запись на плановое ТО", "Повторный осмотр", "Запись после звонка", "Подбор расходников согласован"];

export async function seedDemoCalendar() {
  if (process.env.DEMO_ACCOUNTS !== "true") return;
  if (await db.booking.findFirst({ where: { owner: { startsWith: marker } }, select: { id: true } })) return;
  const today = todayInMoscow();
  const start = Date.parse(today.slice(0, 7) + "-01T00:00:00Z");
  const prev = new Date(start - dayMs).toISOString().slice(0, 7) + "-01";
  const lastMonth = dateKeys(prev, (start - Date.parse(prev + "T00:00:00Z")) / dayMs);
  const forward = dateKeys(today, 15);

  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(61906004)`;
    if (await tx.booking.findFirst({ where: { owner: { startsWith: marker } }, select: { id: true } })) return;
    const customers = await tx.customer.findMany({
      where: { account: { email: { startsWith: "crm-client-", endsWith: "@autocontour.invalid" } }, vehicles: { some: {} } },
      select: { id: true, accountId: true, name: true, phone: true, vehicles: { take: 1, orderBy: { id: "asc" } } },
      orderBy: { id: "asc" }
    });
    const mechanics = await tx.account.findMany({
      where: { roles: { has: "MECHANIC" }, active: true }, select: { id: true, email: true }, orderBy: { id: "asc" }
    });
    const services = await tx.priceItem.findMany({
      where: { kind: "WORK", active: true }, select: { id: true }, orderBy: { position: "asc" }
    });
    if (!customers.length || !services.length) return;
    const previous = await tx.booking.findMany({
      where: { day: { gte: prev, lt: today.slice(0, 7) + "-01" }, cancelledAt: null },
      distinct: ["day"], select: { day: true }
    });
    const covered = new Set(previous.map(row => row.day));
    const seedDays = [...lastMonth.filter(day => !covered.has(day)), ...forward];
    for (const [dayIndex, day] of seedDays.entries()) {
      const posts = (await servicePostsForDay(day, tx)).filter(post => post.active && post.hours.length);
      if (!posts.length) continue;
      const booked = await tx.booking.findMany({ where: { day, cancelledAt: null }, select: { time: true, post: true, mechanicId: true } });
      const slotCandidates = posts.flatMap((post, postIndex) => post.hours.map((time, hourIndex) => ({
        post, time, score: (9 * hourIndex + 11 * postIndex + dayIndex * 7) % 29
      }))).sort((a, b) => a.score - b.score);
      const chosenTimes = new Set<string>();
      const target = 3 + (dayIndex % 3);
      for (const { post, time } of slotCandidates) {
        if (chosenTimes.has(time) || booked.some(row => row.time === time && row.post === post.id)) continue;
        const eligible = mechanics.filter(person => (!post.mechanicIds.length || post.mechanicIds.includes(person.id)) &&
          !booked.some(row => row.time === time && row.mechanicId === person.id));
        const sample = eligible.filter(person => person.email.endsWith("@autocontour.invalid"));
        const pool = sample.length ? sample : eligible;
        const index = dayIndex * 5 + chosenTimes.size;
        const mechanic = pool[index % pool.length];
        const assigned = Boolean(mechanic) && index % 6 !== 2;
        const person = customers[(index * 7 + dayIndex) % customers.length];
        const vehicle = person.vehicles[0];
        const before = Math.min(Date.parse(`${day}T${time}:00+03:00`) - dayMs, Date.now() - (index % 40) * 60_000);
        await tx.booking.create({ data: {
          owner: marker + day + "-" + time, accountId: person.accountId, customerId: person.id, vehicleId: vehicle.id,
          customer: person.name, phone: person.phone ?? "", car: vehicle.make + " " + vehicle.model, day, time,
          service: services[(index * 3 + dayIndex) % services.length].id, stage: assigned ? "ASSIGNED" : "CONFIRMED",
          mechanicId: assigned ? mechanic.id : null, post: assigned ? post.id : null, reserved: null,
          channel: index % 2 ? "PHONE" : "ONLINE", createdAt: new Date(before),
          comment: "Учебная запись · " + labels[index % labels.length]
        } });
        chosenTimes.add(time);
        if (chosenTimes.size >= target) break;
      }
    }
  }, { timeout: 30_000 });
}
