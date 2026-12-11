import type { VisitSlot } from "../shared/services";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly nearest: VisitSlot | null = null) { super(message); }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, { cache: "no-store", ...options });
  const payload = await response.json();
  if (!response.ok) throw new ApiError(payload.message || "Не удалось выполнить запрос.", response.status, payload.nearest ?? null);
  return payload as T;
}
