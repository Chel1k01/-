import { BadRequestException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { shopMakes, type ShopMake, type ShopVehicleVariant, type ShopVinLookup } from "../shared/parts-shop";

const yearCodes = "ABCDEFGHJKLMNPRSTVWXY";
const approvedTypes: readonly { make: ShopMake; model: string; mask: RegExp; from: number; to: number }[] = [
  // Solaris RB and Rio QB share the WMI and the fourth character. Their descriptors distinguish them.
  { make: "Hyundai", model: "Solaris", mask: /^Z94C[TU][45]1[CD][AB].R\d{6}$/, from: 2011, to: 2017 },
  // ТС RU E-RU.МТ02.00590.Р6 and ЕАЭС N RU Д-RU.МТ02.В.00005/24, Solaris HCR.
  { make: "Hyundai", model: "Solaris", mask: /^Z94K[1-5]41[BC][AB].R\d{6}$/, from: 2017, to: 2023 },
  // ТС RU E-RU.МТ02.00524 (GSR) and ТС RU E-RU.МТ02.01013.Р1 (SU2r).
  { make: "Hyundai", model: "Creta", mask: /^Z94G.81...R\d{6}$/, from: 2016, to: 2021 },
  { make: "Hyundai", model: "Creta", mask: /^Z94P[A-F]81[45][ABCD].R\d{6}$/, from: 2021, to: 2023 },
  // The XWE assembler uses model, body and engine codes together. XWEJ alone is ambiguous.
  { make: "Hyundai", model: "Tucson", mask: /^XWEJ.81[123AB][ABCDHG]/, from: 2016, to: 2021 }, // ТС RU E-RU.АЯ04.00248.Р2
  { make: "Kia", model: "Soul", mask: /^XWEJ.81[EUF][ABG]/, from: 2019, to: 2023 }, // ТС RU E-RU.АЯ04.00359.Р3
  { make: "Kia", model: "Sportage", mask: /^XWEP.81[34A6C][ABCDH]/, from: 2016, to: 2022 }, // ТС RU E-RU.АЯ04.00245.Р2
  { make: "Kia", model: "Seltos", mask: /^XWEE.81[A12][ABCDEHK]/, from: 2020, to: 2023 }, // ТС RU E-RU.АЯ04.00381.Р1
  // The Optima and K5 used XWEG in the 2020 model year. Leave that overlap for manual selection.
  { make: "Kia", model: "K5", mask: /^XWEG.41/, from: 2021, to: 2023 } // ЕАЭС N RU Д-RU.МТ02.В.01221/21
];

const rioTypes: readonly { mask: RegExp; from: number; to: number; engines: Record<"A" | "B", ShopVehicleVariant> }[] = [
  // ТС RU E-RU.МТ02.00345 and 00067: Russian Rio QB/QBR. The eighth character identifies the engine.
  { mask: /^Z94C[BC][45]1[AB][AB].R\d{6}$/, from: 2011, to: 2017, engines: { A: "rio-qb-g4fa", B: "rio-qb-g4fc" } },
  // ТС RU E-RU.МТ02.00651.Р6 and Р7: Russian Rio FB sedan and hatchback (Rio X / X-Line).
  { mask: /^Z94C[1-5][45]1[AB][AB].R\d{6}$/, from: 2017, to: 2023, engines: { A: "rio-fb-g4lc", B: "rio-fb-g4fg" } }
];

export function normalizeShopVin(raw: unknown) {
  const clean = typeof raw === "string" && raw.length <= 48 ? raw.replace(/\s/g, "") : "";
  if (!/^[A-HJ-NPR-Z0-9]{17}$/i.test(clean)) {
    throw new BadRequestException("Введите VIN из 17 латинских букв и цифр. Буквы I, O и Q не используются.");
  }
  return clean.toUpperCase();
}

export function lookupApprovedType(vin: string): ShopVinLookup["vehicle"] | undefined {
  const year = 2010 + yearCodes.indexOf(vin[9]);
  // Sportage SL 2.0 R, model year 2013. The ninth position distinguishes a transfer case and gearbox.
  if (/^(?:U5YP[A-E]813[ABCDLMNS]DL\d{6}|XWEP[A-E]813[ABCD]D\d{7}|KNAP[A-E]813[ABCDLMNS]D7\d{6})$/.test(vin)) {
    const transmission = vin[8];
    const variant = /[CN]/.test(transmission) ? "sportage-sl-d4ha-4wd-mt"
      : /[DS]/.test(transmission) ? "sportage-sl-d4ha-4wd-at" : "sportage-sl-d4ha-2wd";
    return { make: "Kia", model: "Sportage", year, variant };
  }
  const rio = rioTypes.find(({ mask, from, to }) => year >= from && year <= to && mask.test(vin));
  if (rio) return { make: "Kia", model: "Rio", year, variant: rio.engines[vin[7] === "A" ? "A" : "B"] };
  // Kia bulletin SA548 and NHTSA vPIC: 2023 Rio SC sedan/hatchback with the 1.6 MPI Gamma II.
  if (/^3KPA2[45]AD[\dX]PE\d{6}$/.test(vin)) return { make: "Kia", model: "Rio", year, variant: "rio-sc-gamma-ii" };
  const type = approvedTypes.find(({ mask, from, to }) => year >= from && year <= to && mask.test(vin));
  return type && { make: type.make, model: type.model, year };
}

type DecoderRow = { Make?: string; Model?: string; ModelYear?: string; ErrorCode?: string };

export async function lookupVpic(vin: string): Promise<ShopVinLookup["vehicle"]> {
  // vPIC can decode the descriptive positions without the check digit or the serial number.
  const pattern = `${vin.slice(0, 8)}*${vin.slice(9, 11)}`;
  const url = new URL(`/api/vehicles/DecodeVinValues/${pattern}?format=json`, "https://vpic.nhtsa.dot.gov");
  let result: DecoderRow | undefined;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "error" });
    if (!response.ok) throw new Error("Decoder unavailable");
    const payload = await response.json() as { Results?: DecoderRow[] };
    if (Array.isArray(payload.Results)) [result] = payload.Results;
  } catch {
    throw new ServiceUnavailableException("Сервис распознавания VIN временно недоступен. Выберите автомобиль вручную или повторите поиск позже.");
  }
  const reportedMake = typeof result?.Make === "string" ? result.Make.trim().toLowerCase() : "";
  const make = shopMakes.find(item => item.toLowerCase() === reportedMake);
  const model = typeof result?.Model === "string" ? result.Model.trim() : "";
  const year = Number(result?.ModelYear);
  const codes = typeof result?.ErrorCode === "string" ? result.ErrorCode.split(",").map(item => item.trim()) : [];
  if (reportedMake && !make && codes.length && codes.every(item => item === "0" || item === "6")) {
    throw new BadRequestException("Подбор по VIN доступен для Hyundai и Kia.");
  }
  if (!make || !model || model.length > 70 || !Number.isInteger(year) || year < 1981 || year > new Date().getUTCFullYear() + 1 ||
      !codes.length || !codes.every(item => item === "0" || item === "6")) {
    throw new NotFoundException("По этому VIN не удалось определить модель и год. Проверьте номер или выберите автомобиль вручную.");
  }
  return { make, model, year };
}
