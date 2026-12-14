import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req, Res, UnauthorizedException
} from "@nestjs/common";
import { resolve } from "node:path";
import type { Request, Response } from "express";
import { publicReviewCommentMaxLength, serviceReviewStatuses, type PublicReviewThread, type ReviewComment, type ReviewModerationPage, type ServiceReview, type ServiceReviewFeed, type ServiceReviewStatus } from "../shared/service-reviews";
import { currentAccount, db } from "./auth";
import { requireCrmSection } from "./crm-access";
import { parsePhotos } from "./estimates";

const moderationPageSize = 20;
const publicCommentPageSize = 20;
const reviewSelect = {
  id: true, authorName: true, serviceName: true, rating: true, text: true, photoMime: true, samplePhoto: true, createdAt: true
} as const;
const commentSelect = { id: true, authorName: true, text: true, createdAt: true } as const;
const recentOrder = [{ createdAt: "desc" as const }, { id: "desc" as const }];

function reviewView(review: Omit<ServiceReview, "hasPhoto" | "createdAt"> & { photoMime: string | null; samplePhoto: string | null; createdAt: Date }): ServiceReview {
  return {
    id: review.id, authorName: review.authorName, serviceName: review.serviceName, rating: review.rating, text: review.text,
    hasPhoto: review.photoMime !== null || review.samplePhoto !== null, createdAt: review.createdAt.toISOString()
  };
}

function commentView(comment: Omit<ReviewComment, "createdAt"> & { createdAt: Date }): ReviewComment {
  return { ...comment, createdAt: comment.createdAt.toISOString() };
}

function isReviewStatus(value: unknown): value is ServiceReviewStatus {
  return typeof value === "string" && Object.hasOwn(serviceReviewStatuses, value);
}

function reviewId(id: number) {
  if (id < 1 || id > 2_147_483_647) throw new NotFoundException("Отзыв не найден.");
  return id;
}

async function sendPhoto(id: number, publicOnly: boolean, response: Response) {
  const review = await db.serviceReview.findFirst({
    where: { id: reviewId(id), status: publicOnly ? "PUBLISHED" : undefined },
    select: { photo: true, photoMime: true, samplePhoto: true }
  });
  if (!review || (!review.samplePhoto && (!review.photo || !review.photoMime))) throw new NotFoundException("Фотография не найдена.");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (review.samplePhoto && /^detail-(?:polish|interior|body)\.webp$/.test(review.samplePhoto)) {
    response.type("image/webp").sendFile(review.samplePhoto, { root: resolve(process.cwd(), "dist/client/images"), cacheControl: false });
    return;
  }
  if (!review.photo || !review.photoMime) throw new NotFoundException("Фотография не найдена.");
  response.type(review.photoMime).send(Buffer.from(review.photo));
}

@Controller("service-reviews")
export class ServiceReviewsController {
  @Get()
  @Header("Cache-Control", "no-store")
  async feed(): Promise<ServiceReviewFeed> {
    const where = { status: "PUBLISHED" as const };
    const [reviews, aggregate, clientCounts] = await db.$transaction([
      db.serviceReview.findMany({ where, orderBy: recentOrder, select: reviewSelect }),
      db.serviceReview.aggregate({ where, _avg: { rating: true }, _count: { id: true } }),
      db.$queryRaw<{ count: number }[]>`
        SELECT COUNT(DISTINCT "phone")::int AS count FROM "Booking"
        WHERE "stage" IN ('PAID', 'CLOSED') AND "cancelledAt" IS NULL AND "phone" <> ''
      `
    ], { isolationLevel: "RepeatableRead" });
    return {
      rating: aggregate._avg.rating, reviewCount: aggregate._count.id, servicedClients: clientCounts[0].count,
      showcaseClientCount: process.env.DEMO_ACCOUNTS === "true" ? 73 : undefined,
      reviews: reviews.map(reviewView)
    };
  }

  @Get("summary")
  @Header("Cache-Control", "no-store")
  async summary(): Promise<Pick<ServiceReviewFeed, "rating" | "reviewCount">> {
    const result = await db.serviceReview.aggregate({ where: { status: "PUBLISHED" }, _avg: { rating: true }, _count: { id: true } });
    return { rating: result._avg.rating, reviewCount: result._count.id };
  }

  @Post()
  async submit(@Req() request: Request, @Body() body: Record<string, unknown> | undefined) {
    const account = await currentAccount(request);
    if (!account) throw new UnauthorizedException("Войдите в личный кабинет, чтобы оставить отзыв.");
    if (account.role !== "CLIENT") throw new ForbiddenException("Оставить отзыв можно из учётной записи клиента.");
    const serviceId = body?.serviceId;
    const rating = body?.rating;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!name || name.length > 70 || name.includes("\0")) throw new BadRequestException("Укажите имя длиной до 70 символов.");
    if (typeof serviceId !== "string" || !serviceId || serviceId.length > 120 || serviceId.includes("\0")) {
      throw new BadRequestException("Выберите услугу.");
    }
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException("Укажите оценку от 1 до 5.");
    }
    if ((body?.text !== undefined && typeof body.text !== "string") || text.length > 2000 || text.includes("\0")) {
      throw new BadRequestException("Комментарий может содержать до 2000 символов.");
    }
    const [attachment] = parsePhotos(body?.photo === undefined ? undefined : [body.photo]);
    const service = await db.priceItem.findFirst({ where: { id: serviceId, kind: "WORK", active: true }, select: { id: true, name: true } });
    if (!service) throw new BadRequestException("Услуга больше недоступна. Обновите список услуг.");
    return db.serviceReview.create({
      data: {
        authorId: account.id, authorName: name, serviceId: service.id, serviceName: service.name, rating, text,
        photoMime: attachment?.mime, photo: attachment ? new Uint8Array(attachment.content) : undefined
      },
      select: { id: true }
    });
  }

  @Get("moderation")
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request, @Query("status") status: unknown = "PENDING", @Query("before") before?: string): Promise<ReviewModerationPage> {
    await requireCrmSection(request, "reviews");
    if (!isReviewStatus(status)) throw new BadRequestException("Выберите раздел отзывов.");
    let id: number | undefined;
    if (before !== undefined) {
      id = Number(before);
      if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw new BadRequestException("Некорректный номер отзыва.");
    }
    const statusCounts = db.serviceReview.groupBy({ by: ["status"], _count: { _all: true } });
    const [reviews, statusTotals] = await db.$transaction([
      db.serviceReview.findMany({
        where: { status }, cursor: id === undefined ? undefined : { id }, skip: id === undefined ? 0 : 1,
        orderBy: recentOrder, take: moderationPageSize + 1,
        select: { ...reviewSelect, _count: { select: { comments: true } } }
      }),
      statusCounts
    ], { isolationLevel: "RepeatableRead" });
    const counts: ReviewModerationPage["counts"] = { PENDING: 0, PUBLISHED: 0, HIDDEN: 0 };
    for (const total of statusTotals) counts[total.status] = total._count._all;
    const page = reviews.slice(0, moderationPageSize);
    return {
      reviews: page.map(review => ({ ...reviewView(review), commentCount: review._count.comments })),
      nextBefore: reviews.length > page.length ? page[page.length - 1].id : null,
      counts
    };
  }

  @Patch("moderation/:id")
  async moderate(@Req() request: Request, @Param("id", ParseIntPipe) id: number,
    @Body() body: Record<string, unknown> | undefined) {
    await requireCrmSection(request, "reviews");
    const status = body?.status;
    const expectedStatus = body?.expectedStatus;
    if ((status !== "PUBLISHED" && status !== "HIDDEN") || !isReviewStatus(expectedStatus) || status === expectedStatus) {
      throw new BadRequestException("Выберите действие для отзыва.");
    }
    const result = await db.serviceReview.updateMany({ where: { id: reviewId(id), status: expectedStatus }, data: { status } });
    if (!result.count) throw new ConflictException("Статус отзыва уже изменился. Обновите список.");
    return { id, status };
  }

  @Get("moderation/:id/comments")
  @Header("Cache-Control", "no-store")
  async comments(@Req() request: Request, @Param("id", ParseIntPipe) id: number) {
    await requireCrmSection(request, "reviews");
    const review = await db.serviceReview.findUnique({
      where: { id: reviewId(id) },
      select: { comments: { orderBy: recentOrder, select: commentSelect } }
    });
    if (!review) throw new NotFoundException("Отзыв не найден.");
    return review.comments.map(commentView);
  }

  @Post("moderation/:id/comments")
  async addComment(@Req() request: Request, @Param("id", ParseIntPipe) id: number,
    @Body() body: Record<string, unknown> | undefined) {
    const account = await requireCrmSection(request, "reviews");
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 2000 || text.includes("\0")) throw new BadRequestException("Напишите внутренний комментарий до 2000 символов.");
    return db.$transaction(async tx => {
      const review = await tx.serviceReview.findUnique({ where: { id: reviewId(id) }, select: { id: true } });
      if (!review) throw new NotFoundException("Отзыв не найден.");
      return commentView(await tx.serviceReviewComment.create({
        data: { reviewId: review.id, authorId: account.id, authorName: account.name, text }, select: commentSelect
      }));
    });
  }

  @Get("moderation/:id/photo")
  async staffPhoto(@Req() request: Request, @Param("id", ParseIntPipe) id: number, @Res() response: Response) {
    await requireCrmSection(request, "reviews");
    await sendPhoto(id, false, response);
  }

  @Get(":id/photo")
  async publicPhoto(@Param("id", ParseIntPipe) id: number, @Res() response: Response) {
    await sendPhoto(id, true, response);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  async thread(@Param("id", ParseIntPipe) id: number, @Query("before") before: unknown): Promise<PublicReviewThread> {
    const cursor = typeof before === "string" && /^\d{1,10}$/.test(before) ? Number(before) : 0;
    if (before !== undefined && (cursor < 1 || cursor > 2_147_483_647)) {
      throw new BadRequestException("Обновите список комментариев.");
    }
    const review = await db.serviceReview.findFirst({
      where: { id: reviewId(id), status: "PUBLISHED" },
      select: { ...reviewSelect, publicComments: {
        where: cursor ? { id: { lt: cursor } } : undefined,
        orderBy: { id: "desc" }, take: publicCommentPageSize + 1, select: commentSelect
      } }
    });
    if (!review) throw new NotFoundException("Отзыв не найден.");
    const comments = review.publicComments.slice(0, publicCommentPageSize);
    return {
      review: reviewView(review), comments: comments.map(commentView),
      nextBefore: review.publicComments.length > comments.length ? comments.at(-1)!.id : null
    };
  }

  @Post(":id/comments")
  @Header("Cache-Control", "no-store")
  async addPublicComment(@Req() request: Request, @Param("id", ParseIntPipe) id: number,
    @Body() body: Record<string, unknown> | undefined): Promise<ReviewComment> {
    const account = await currentAccount(request);
    if (!account) throw new UnauthorizedException("Войдите в личный кабинет, чтобы оставить комментарий.");
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text || text.length > publicReviewCommentMaxLength || text.includes("\0")) {
      throw new BadRequestException(`Напишите комментарий до ${publicReviewCommentMaxLength} символов.`);
    }
    return db.$transaction(async tx => {
      const [review] = await tx.$queryRaw<{ id: number }[]>`
        SELECT "id" FROM "ServiceReview" WHERE "id" = ${reviewId(id)} AND "status" = 'PUBLISHED' FOR SHARE
      `;
      if (!review) throw new NotFoundException("Отзыв не найден.");
      return commentView(await tx.publicServiceReviewComment.create({
        data: { reviewId: review.id, authorId: account.id, authorName: account.name, text }, select: commentSelect
      }));
    });
  }
}
