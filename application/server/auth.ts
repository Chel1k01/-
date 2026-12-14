import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ForbiddenException, HttpException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { PrismaClient, type Account, type Role } from "@prisma/client";
import type { Request, Response } from "express";
import type { Viewer } from "../shared/services";
import { defaultCrmSections, isCrmSection } from "../shared/crm-access";
import { recordAudit } from "./audit-log";

export const db = new PrismaClient();
const derive = promisify(scrypt);
const sessionCookie = "viktor_account_session";
export const guestCookie = "viktor_booking_session";
const sessionAge = 7 * 24 * 60 * 60 * 1000;
const demoAdminEmail = "admin@viktor.test";
const base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const cookieOptions = {
  httpOnly: true, sameSite: "lax" as const, secure: process.env.SECURE_COOKIES === "true", path: "/"
};

const adminTotpRequired = () => process.env.ADMIN_TOTP_REQUIRED !== "false";

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function readToken(request: Request, name: string) {
  return request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]{64})(?:;|$)`))?.[1];
}

export function guestToken(request: Request, response: Response) {
  const existing = readToken(request, guestCookie);
  if (existing) return existing;
  const token = randomBytes(32).toString("hex");
  response.cookie(guestCookie, token, { ...cookieOptions, maxAge: 90 * 24 * 60 * 60 * 1000 });
  return token;
}

export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${((await derive(password, salt, 64)) as Buffer).toString("hex")}`;
}

async function countFailure(account: Account) {
  const attempt = await db.account.update({ where: { id: account.id }, data: { failed: { increment: 1 } } });
  if (attempt.failed >= 5) {
    await db.account.updateMany({ where: { id: account.id, failed: { gte: 5 }, lockedUntil: null }, data: { lockedUntil: new Date(Date.now() + 15 * 60_000) } });
    throw new HttpException("Вход временно заблокирован. Попробуйте через 15 минут.", 429);
  }
}

export async function authenticate(email: string, password: string) {
  const now = new Date();
  await db.account.updateMany({ where: { email, lockedUntil: { lte: now } }, data: { failed: 0, lockedUntil: null } });
  const account = await db.account.findUnique({ where: { email } });
  const [salt, encoded] = account?.password.split(":") ?? ["00000000000000000000000000000000", "0".repeat(128)];
  const actual = (await derive(password, salt, 64)) as Buffer;
  const matches = timingSafeEqual(actual, Buffer.from(encoded, "hex"));
  if (account && !account.active) throw new UnauthorizedException("Неверная почта или пароль.");
  if (account?.lockedUntil) throw new HttpException("Вход временно заблокирован. Попробуйте через 15 минут.", 429);
  if (!account || !matches) {
    if (account) await countFailure(account);
    throw new UnauthorizedException("Неверная почта или пароль.");
  }
  if (!adminTotpRequired() && email === demoAdminEmail && process.env.DEMO_ACCOUNTS === "true" &&
      password === process.env.DEMO_ACCOUNT_PASSWORD) {
    throw new ForbiddenException("Для входа администратора без одноразового кода задайте отдельный пароль в разделе «Сотрудники».");
  }
  if (!account.roles.includes("ADMIN") || !adminTotpRequired()) {
    await db.account.updateMany({ where: { id: account.id, lockedUntil: null }, data: { failed: 0 } });
  }
  return account;
}

function decodeSecret(secret: string) {
  if (!/^[A-Z2-7]{26,128}$/.test(secret)) throw new Error("Configure ADMIN_TOTP_SECRET as a Base32 key.");
  const bits = [...secret].map(char => base32.indexOf(char).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map(byte => Number.parseInt(byte, 2)));
}

function totp(key: Buffer, step: bigint) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(step);
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function staffTotpKey() {
  const key = process.env.STAFF_TOTP_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) throw new ServiceUnavailableException("На сервере не настроен ключ для двухфакторного входа сотрудников.");
  return Buffer.from(key, "hex");
}

export function provisionAdminCode(email: string) {
  const secret = [...randomBytes(32)].map(byte => base32[byte & 31]).join("");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", staffTotpKey(), nonce);
  cipher.setAAD(Buffer.from(email));
  const value = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const encrypted = [nonce, cipher.getAuthTag(), value].map(part => part.toString("hex")).join(":");
  return { secret, encrypted };
}

function administratorSecret(account: Account) {
  if (account.adminTotp) {
    const [nonce, tag, value] = account.adminTotp.split(":").map(part => Buffer.from(part, "hex"));
    const decipher = createDecipheriv("aes-256-gcm", staffTotpKey(), nonce);
    decipher.setAAD(Buffer.from(account.email));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(value), decipher.final()]).toString("utf8");
  }
  if (process.env.DEMO_ACCOUNTS === "true" && account.email === demoAdminEmail) return process.env.DEMO_ADMIN_TOTP_SECRET;
  if (account.email === process.env.ADMIN_EMAIL?.trim().toLowerCase()) return process.env.ADMIN_TOTP_SECRET;
  return undefined;
}

export async function verifyAdminCode(account: Account, raw: unknown) {
  if (!adminTotpRequired()) return;
  if (typeof raw !== "string" || raw === "") {
    throw new HttpException("Введите одноразовый код администратора.", 412);
  }
  const secret = administratorSecret(account);
  const step = BigInt(Math.floor(Date.now() / 30_000));
  if (secret && /^\d{6}$/.test(raw)) {
    const key = decodeSecret(secret);
    const matched = [step, step - 1n].find(candidate => timingSafeEqual(Buffer.from(totp(key, candidate)), Buffer.from(raw)));
    if (matched !== undefined) {
      const result = await db.account.updateMany({
        where: { id: account.id, active: true, roles: { has: "ADMIN" }, lockedUntil: null, OR: [{ lastOtpStep: null }, { lastOtpStep: { lt: matched } }] },
        data: { lastOtpStep: matched, failed: 0 }
      });
      if (result.count === 1) return;
    }
  }
  await countFailure(account);
  throw new UnauthorizedException("Код неверен или уже использован.");
}

export async function currentAccount(request: Request) {
  const token = readToken(request, sessionCookie);
  if (!token) return null;
  const session = await db.session.findUnique({ where: { token: digest(token) }, include: { account: true } });
  if (!session || session.expiresAt <= new Date() || !session.account.active || !session.account.roles.includes(session.activeRole)) return null;
  return { ...session.account, role: session.activeRole };
}

export async function crmSectionsFor(role: Exclude<Role, "CLIENT">) {
  const saved = await db.crmRoleAccess.findUnique({ where: { role }, select: { sections: true } });
  return saved ? saved.sections.filter(isCrmSection) : defaultCrmSections(role);
}

async function customAccess({ crmCustomRoleId, role }: Account) {
  if (!crmCustomRoleId || role === "ADMIN" || role === "CLIENT") return null;
  const custom = await db.crmCustomRole.findUnique({ where: { id: crmCustomRoleId }, select: { name: true, base: true, sections: true } });
  return custom?.base === role ? custom : null;
}

export async function accountCrmSections(account: Account) {
  if (account.role === "CLIENT") return [];
  const custom = await customAccess(account);
  return custom ? custom.sections.filter(isCrmSection) : crmSectionsFor(account.role);
}

export async function viewer(account: Account): Promise<Viewer> {
  const { id, name, role, roles } = account;
  const custom = await customAccess(account);
  return { id, name, role, roles, ...(role === "CLIENT" ? {} : {
    crmSections: custom ? custom.sections.filter(isCrmSection) : await crmSectionsFor(role)
  }), ...(custom ? { customRoleName: custom.name } : {}),
    ...(!adminTotpRequired() && roles.includes("ADMIN") ? { adminTotpRequired: false } : {}) };
}

export async function signIn(account: Account, request: Request, response: Response, activeRole = account.role,
  event: "LOGIN" | "REGISTER" | "ROLE_SWITCH" = "LOGIN") {
  const switching = event === "ROLE_SWITCH";
  const token = randomBytes(32).toString("hex");
  const guest = readToken(request, guestCookie);
  const previous = readToken(request, sessionCookie);
  const current = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${account.id} FOR SHARE`;
    const latest = await tx.account.findUnique({ where: { id: account.id } });
    if (!latest?.active || latest.password !== account.password || latest.adminTotp !== account.adminTotp || !latest.roles.includes(activeRole)) {
      throw new ForbiddenException("Доступ к этой роли изменился. Войдите заново.");
    }
    const previousSession = previous ? await tx.session.deleteMany({
      where: { token: digest(previous), ...(switching ? { accountId: account.id, expiresAt: { gt: new Date() } } : {}) }
    }) : null;
    if (switching && !previousSession?.count) throw new UnauthorizedException("Войдите в учётную запись.");
    if (activeRole === "CLIENT") {
      const customer = await tx.customer.upsert({ where: { accountId: account.id }, update: {}, create: { accountId: account.id, name: latest.name } });
      if (guest) {
        await tx.booking.updateMany({
          where: { owner: guest, accountId: null, customerId: null }, data: { accountId: account.id, customerId: customer.id }
        });
        await tx.shopOrder.updateMany({
          where: { owner: guest, accountId: null }, data: { accountId: account.id, owner: null }
        });
      }
    }
    await tx.session.create({ data: { token: digest(token), accountId: account.id, activeRole, expiresAt: new Date(Date.now() + sessionAge) } });
    await recordAudit(tx, { ...latest, role: activeRole }, event);
    return latest;
  });
  if (activeRole === "CLIENT") response.clearCookie(guestCookie, cookieOptions);
  response.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionAge });
  return viewer({ ...current, role: activeRole });
}

export async function signOut(request: Request, response: Response) {
  const token = readToken(request, sessionCookie);
  if (token) await db.session.deleteMany({ where: { token: digest(token) } });
  response.clearCookie(sessionCookie, cookieOptions);
  return { signedOut: true };
}

export async function seedDemoAccounts() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) {
    const existing = await db.account.findUnique({ where: { email: adminEmail } });
    if (existing?.roles.includes("CLIENT")) throw new Error("ADMIN_EMAIL already belongs to a client.");
    if (adminTotpRequired()) decodeSecret(process.env.ADMIN_TOTP_SECRET ?? "");
    if (!existing) {
      const password = process.env.ADMIN_PASSWORD ?? "";
      if (password.length < 12 || password.length > 128) throw new Error("Set ADMIN_PASSWORD (12–128 characters).");
      await db.account.create({ data: { email: adminEmail, name: "Администратор", role: "ADMIN", roles: ["ADMIN"], password: await passwordHash(password) } });
    }
  }
  if (process.env.DEMO_ACCOUNTS !== "true") return;
  const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD ?? "";
  if (demoPassword.length < 12 || demoPassword.length > 128) throw new Error("Set DEMO_ACCOUNT_PASSWORD (12–128 characters).");
  if (adminTotpRequired()) decodeSecret(process.env.DEMO_ADMIN_TOTP_SECRET ?? "");
  const accounts: { email: string; name: string; role: Role }[] = [
    { email: "client@viktor.test", name: "Демо-клиент", role: "CLIENT" },
    { email: "reception@viktor.test", name: "Демо-мастер", role: "RECEPTIONIST" },
    { email: "mechanic@viktor.test", name: "Демо-механик", role: "MECHANIC" },
    { email: demoAdminEmail, name: "Демо-администратор", role: "ADMIN" }
  ];
  for (const account of accounts) {
    if (await db.account.findUnique({ where: { email: account.email } })) continue;
    await db.account.create({ data: { ...account, roles: [account.role], password: await passwordHash(demoPassword) } });
  }
}
