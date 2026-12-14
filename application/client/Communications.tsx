import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { stages, type ChatMessage, type NotificationEntry, type Viewer } from "../shared/services";
import { api } from "./api";
import { readPhoto } from "./photos";
import { visitLabel } from "./AppointmentSlots";

const eventName = "autocontour:notifications-changed";
const refreshInterval = 1_500;
const moscowTime = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Moscow" });
const jsonHeaders = { "Content-Type": "application/json" };

function notifyChanged() {
  window.dispatchEvent(new Event(eventName));
}

function pollWhileVisible(load: (signal: AbortSignal) => Promise<void>, changeEvent?: string) {
  let active: AbortController | undefined;
  let timer: number | undefined;
  let queued = false;
  let disposed = false;

  async function refresh() {
    if (disposed || document.hidden) return;
    if (active) { queued = true; return; }
    window.clearTimeout(timer);
    active = new AbortController();
    const started = performance.now();
    try {
      await load(active.signal);
    } finally {
      active = undefined;
      if (!disposed && !document.hidden) {
        const delay = queued ? 0 : Math.max(0, refreshInterval - (performance.now() - started));
        queued = false;
        timer = window.setTimeout(refresh, delay);
      }
    }
  }

  function handleVisibility() {
    if (document.hidden) {
      window.clearTimeout(timer);
      queued = false;
      active?.abort();
    } else void refresh();
  }

  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("focus", refresh);
  if (changeEvent) window.addEventListener(changeEvent, refresh);
  void refresh();
  return () => {
    disposed = true;
    active?.abort();
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", handleVisibility);
    window.removeEventListener("focus", refresh);
    if (changeEvent) window.removeEventListener(changeEvent, refresh);
  };
}

export function BookingAnchor({ id }: { id: number }) {
  const { hash } = useLocation();
  const target = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (hash === `#booking-${id}`) target.current?.scrollIntoView({ block: "start" });
  }, [hash, id]);
  return <span className="booking-anchor" id={`booking-${id}`} ref={target} />;
}

type ChatPage = { messages: ChatMessage[]; hasOlder: boolean };

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  return [...new Map([...current, ...incoming].map(message => [message.id, message])).values()].sort((a, b) => a.id - b.id);
}

export function BookingChat({ id, embedded = false }: { id: number; embedded?: boolean }) {
  const { hash } = useLocation();
  const panel = useRef<HTMLDetailsElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const readThrough = useRef(0);
  const loadedHistory = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const open = embedded || expanded;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [sendError, setSendError] = useState("");
  const path = `bookings/${id}/chat`;
  const target = `chat-${id}`;
  const latest = messages.at(-1)?.id;

  useEffect(() => {
    if (open && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [latest, open]);

  useEffect(() => {
    if (hash !== `#${target}` || !panel.current) return;
    panel.current.open = true;
    panel.current.scrollIntoView({ block: "start" });
  }, [hash, target]);

  useEffect(() => {
    if (!open) return;
    return pollWhileVisible(async signal => {
      try {
        const page = await api<ChatPage>(path, { signal });
        if (signal.aborted) return;
        setMessages(current => mergeMessages(current, page.messages));
        if (!loadedHistory.current) {
          setHasOlder(page.hasOlder);
          loadedHistory.current = true;
        }
        setLoaded(true);
        setLoadError("");
        const lastId = page.messages.at(-1)?.id ?? 0;
        if (lastId > readThrough.current && !document.hidden) {
          await api(`${path}/read`, {
            method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ through: lastId }), signal
          });
          if (signal.aborted) return;
          readThrough.current = lastId;
          notifyChanged();
        }
      } catch (error) {
        if (!signal.aborted) setLoadError(error instanceof Error ? error.message : "Не удалось загрузить чат.");
      }
    });
  }, [open, path]);

  async function older() {
    const before = messages[0]?.id;
    if (!before) return;
    setLoadingOlder(true);
    try {
      const page = await api<ChatPage>(`${path}?before=${before}`);
      setMessages(current => mergeMessages(current, page.messages));
      setHasOlder(page.hasOlder);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Не удалось загрузить сообщения.");
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = String(values.get("text") ?? "").trim();
    const files = values.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
    setSendError("");
    if (!text && !files.length) { setSendError("Введите сообщение или прикрепите фото."); return; }
    if (files.length > 3) { setSendError("Можно прикрепить до трёх фото."); return; }
    setSending(true);
    try {
      const photos = await Promise.all(files.map(readPhoto));
      const message = await api<ChatMessage>(path, {
        method: "POST", headers: jsonHeaders, body: JSON.stringify({ text, photos })
      });
      setMessages(current => mergeMessages(current, [message]));
      form.reset();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Не удалось отправить сообщение.");
    } finally {
      setSending(false);
    }
  }

  const content = <>
    {loadError && <p className="feedback" role="status">{loadError}</p>}
    {!loaded && open && !loadError && <p>Загрузка сообщений…</p>}
    {loaded && !messages.length && <p className="muted">Сообщений пока нет.</p>}
    {hasOlder && <button className="btn btn-ghost" disabled={loadingOlder} onClick={() => void older()}>Загрузить предыдущие</button>}
    {messages.length > 0 && <ol className="chat-messages" ref={list} aria-label="Сообщения по заявке" aria-live="polite">
      {messages.map(message => <li className={message.sentByMe ? "chat-message chat-own" : "chat-message"} key={message.id}>
        <p className="chat-meta"><strong>{message.sentByMe ? "Вы" : message.senderName}</strong><time dateTime={message.createdAt}>{moscowTime.format(new Date(message.createdAt))} МСК</time></p>
        {message.text && <p className="diagnosis-text">{message.text}</p>}
        {message.photos.length > 0 && <div className="diagnostic-photos">{message.photos.map((photo, index) => {
          const url = `/api/${path}/photos/${photo.id}`;
          return <a key={photo.id} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Вложение ${index + 1}`} loading="lazy" /></a>;
        })}</div>}
      </li>)}
    </ol>}
    <form className="chat-form" onSubmit={send}>
      <label>Сообщение<textarea name="text" rows={2} maxLength={2000} disabled={sending} /></label>
      <label>До трёх фото JPEG или PNG по 1 МБ<input name="photos" type="file" accept="image/jpeg,image/png" multiple disabled={sending} /></label>
      <button className="btn btn-primary" disabled={sending || !loaded}>Отправить сообщение</button>
      {sendError && <p className="feedback" role="status">{sendError}</p>}
    </form>
  </>;

  if (embedded) return <div className="booking-chat booking-chat--embedded" id={target}>{content}</div>;
  return <details className="request-details booking-chat" id={target} ref={panel} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Чат по заявке</summary>
    {content}
  </details>;
}

function notificationText(entry: NotificationEntry) {
  const booking = `№${entry.bookingId}`;
  const visit = entry.visitDay && entry.visitTime ? visitLabel(entry.visitDay, entry.visitTime) : null;
  switch (entry.kind) {
    case "CHAT": return `Новое сообщение по заявке ${booking}`;
    case "ASSIGNMENT": return `Новое или изменённое назначение по заявке ${booking}`;
    case "UNASSIGNED": return `Заявка ${booking} снята с ваших назначений`;
    case "REMINDER_DAY": return `До визита по заявке ${booking} осталось не более суток${visit ? ` · ${visit}` : ""}`;
    case "REMINDER_HOURS": return `До визита по заявке ${booking} осталось не более двух часов${visit ? ` · ${visit}` : ""}`;
    case "RESCHEDULED": return `Визит по заявке ${booking} перенесён${visit ? ` на ${visit}` : ""}`;
    case "STATUS":
      if (entry.stage === "APPROVAL") return `Смета по заявке ${booking} ждёт согласования`;
      if (entry.stage === "READY") return `Автомобиль по заявке ${booking} готов к выдаче`;
      return `Заявка ${booking} · ${entry.stage ? stages[entry.stage] : "Отменена"}`;
  }
}

type Inbox = { entries: NotificationEntry[]; unread: number };

export function Notifications({ role, iconOnly = false, onOpen }: { role: Viewer["role"]; iconOnly?: boolean; onOpen?: () => void }) {
  const [inbox, setInbox] = useState<Inbox>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const newest = inbox?.entries[0]?.id;
  const unread = inbox?.unread ?? 0;

  useEffect(() => {
    if (!onOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !menu.current?.open) return;
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [onOpen]);

  useEffect(() => {
    let initial = true;
    return pollWhileVisible(async signal => {
      try {
        const result = await api<Inbox>(initial ? "notifications" : "notifications?refresh=live", { signal });
        if (signal.aborted) return;
        initial = false;
        setInbox(result);
        setError("");
      } catch (error) {
        if (!signal.aborted) setError(error instanceof Error ? error.message : "Не удалось загрузить уведомления.");
      }
    }, eventName);
  }, []);

  async function read(selection: { id: number } | { through: number }) {
    setPending(true);
    try {
      await api("notifications/read", { method: "PATCH", headers: jsonHeaders, body: JSON.stringify(selection) });
      notifyChanged();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось отметить уведомление.");
    } finally {
      setPending(false);
    }
  }

  const label = unread ? `Уведомления, непрочитанных: ${unread}` : "Уведомления";
  return <details className={iconOnly ? "notifications-menu notifications-menu--icon" : "notifications-menu"} ref={menu}
    onToggle={event => { if (event.currentTarget.open) { onOpen?.(); notifyChanged(); } }}>
    <summary aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined}>
      {iconOnly ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg> : "Уведомления"}
      {unread > 0 && <span className="notification-count" aria-hidden={iconOnly || undefined}
        aria-label={iconOnly ? undefined : `Непрочитанных: ${unread}`}>{unread > 99 ? "99+" : unread}</span>}
    </summary>
    <div className="notifications-panel">
      <div className="notifications-controls">
        <strong>Уведомления</strong>
        {unread > 0 && newest && <button className="notice-read" disabled={pending} onClick={() => void read({ through: newest })}>Прочитать все</button>}
      </div>
      {error && <p className="feedback" role="status">{error}</p>}
      {!inbox && !error && <p>Загрузка…</p>}
      {inbox?.entries.length === 0 && <p>Уведомлений пока нет.</p>}
      <ul className="notifications-list">{inbox?.entries.map(entry => {
        const page = role === "CLIENT" ? "/kabinet/" : "/zhurnal/";
        const anchor = entry.kind === "UNASSIGNED" ? "" : `#${entry.kind === "CHAT" ? "chat" : "booking"}-${entry.bookingId}`;
        return <li className={entry.readAt ? "" : "notification-new"} key={entry.id}>
          <Link to={page + anchor} onClick={() => {
            if (menu.current) menu.current.open = false;
            if (!entry.readAt) void read({ id: entry.id });
          }}>
            {notificationText(entry)}
            <time dateTime={entry.createdAt}>{moscowTime.format(new Date(entry.createdAt))} МСК</time>
            {!entry.readAt && <span className="notification-state">Непрочитано</span>}
          </Link>
        </li>;
      })}</ul>
    </div>
  </details>;
}
