import { BadGatewayException, Controller, ForbiddenException, Get, NotFoundException, Param, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { instructionAndAuditRoles } from "../shared/admin";
import { documentModels } from "../shared/vehicle-documents";
import { currentAccount } from "./auth";

@Controller("instructions")
export class VehicleInstructionsController {
  @Get(":model/:file")
  async pdf(@Param("model") modelId: string, @Param("file") file: string, @Req() request: Request, @Res() response: Response) {
    const account = await currentAccount(request);
    if (!account || !instructionAndAuditRoles.includes(account.role)) {
      throw new ForbiddenException("Инструкции доступны администратору и механику.");
    }
    const model = documentModels.find(item => item.id === modelId);
    if (!model || (file !== "maintenance.pdf" && file !== "manual.pdf")) throw new NotFoundException("Документ не найден.");
    const source = new URL(file === "maintenance.pdf" ? model.maintenance : model.manual);
    source.hash = "";
    const range = request.get("range");
    const headers = new Headers({ "Accept": "application/pdf", "Accept-Encoding": "identity" });
    if (range && /^bytes=\d{0,9}-\d{0,9}$/.test(range) && range !== "bytes=-") headers.set("Range", range);
    const unavailable = () => new BadGatewayException(`PDF временно недоступен. Откройте документ на сайте ${model.brand}.`);
    const controller = new AbortController();
    const stop = () => controller.abort();
    response.once("close", stop);
    try {
      const upstream = await fetch(source, {
        headers, redirect: "error", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)])
      }).catch(() => undefined);
      const body = upstream?.body as ReadableStream<Uint8Array> | null | undefined;
      if (response.destroyed) {
        await body?.cancel().catch(() => undefined);
        return;
      }
      const length = Number(upstream?.headers.get("content-length"));
      if (!upstream?.ok || !body || !upstream.headers.get("content-type")?.startsWith("application/pdf") ||
          !Number.isSafeInteger(length) || length <= 0 || length > 40 * 1024 * 1024) {
        await body?.cancel().catch(() => undefined);
        throw unavailable();
      }
      response.status(upstream.status);
      response.setHeader("Content-Type", "application/pdf");
      response.setHeader("Content-Disposition", `inline; filename="${model.brand.toLowerCase()}-${model.id}-${file}"`);
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("X-Frame-Options", "SAMEORIGIN");
      response.setHeader("Cache-Control", "private, max-age=600");
      for (const header of ["content-length", "content-range", "accept-ranges"]) {
        const value = upstream.headers.get(header);
        if (value) response.setHeader(header, value);
      }
      await pipeline(body, response).catch(() => {
        if (!response.destroyed) response.destroy();
      });
    } finally {
      response.off("close", stop);
    }
  }
}
