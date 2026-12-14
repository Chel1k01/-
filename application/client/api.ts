import type { VisitSlot } from "../shared/services";
import { pagesDemo } from "./pages-mode";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly nearest: VisitSlot | null = null) { super(message); }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  if (pagesDemo) {
    options?.signal?.throwIfAborted();
    const { pagesData, sampleCatalog } = await import("./pages-data");
    const key = path.split("?", 1)[0];
    if ((!options?.method || options.method === "GET") && key.startsWith("shop/catalog")) {
      options?.signal?.throwIfAborted();
      const sample = sampleCatalog(path);
      if (sample) return sample as T;
      throw new ApiError("Эта деталь больше недоступна.", 404);
    }
    if ((!options?.method || options.method === "GET") && Object.hasOwn(pagesData, key)) {
      options?.signal?.throwIfAborted();
      return pagesData[key] as T;
    }
    throw new ApiError("Действие доступно в полной версии АвтоКонтура.", 503);
  }
  const response = await fetch(`/api/${path}`, { cache: "no-store", ...options });
  const payload = await response.json();
  if (!response.ok) throw new ApiError(payload.message || "Не удалось выполнить запрос.", response.status, payload.nearest ?? null);
  return payload as T;
}
