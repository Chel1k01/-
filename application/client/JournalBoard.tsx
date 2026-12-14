import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import type { Booking, Role } from "../shared/services";
import { api } from "./api";
import { JournalResults, journalDate, journalStage, journalStages, type JournalFilters, type JournalRow, type JournalStage } from "./JournalWorkspace";

export type StageTransition = {
  action: "confirm" | "assign" | "diagnose" | "start" | "complete" | "close" | "cancel" | "pay" | "estimate" | "parts" | "decision";
  stage: JournalStage;
  otherStages?: readonly JournalStage[];
  label: string;
};

const transitions: Partial<Record<Role, Partial<Record<Booking["stage"], StageTransition>>>> = {
  RECEPTIONIST: {
    NEW: { action: "confirm", stage: "CONFIRMED", label: "Подтвердить" },
    DIAGNOSIS: { action: "estimate", stage: "APPROVAL", label: "Подготовить смету" },
    ESTIMATE_REJECTED: { action: "estimate", stage: "APPROVAL", label: "Подготовить новую смету" },
    IN_WORK: { action: "estimate", stage: "APPROVAL", label: "Согласовать допработы" },
    WAITING_PARTS: { action: "parts", stage: "WAITING_REPAIR", label: "Принять запчасти" },
    READY: { action: "pay", stage: "PAID", label: "Зафиксировать оплату" }
  },
  MECHANIC: {
    ASSIGNED: { action: "diagnose", stage: "DIAGNOSIS", label: "Начать диагностику" },
    DIAGNOSIS: { action: "estimate", stage: "APPROVAL", label: "Завершить диагностику и составить смету" },
    ESTIMATE_REJECTED: { action: "estimate", stage: "APPROVAL", label: "Подготовить новую смету" },
    WAITING_REPAIR: { action: "start", stage: "IN_WORK", label: "Начать ремонт" },
    IN_WORK: { action: "complete", stage: "READY", label: "Отметить готовность" }
  },
  ADMIN: {
    CONFIRMED: { action: "assign", stage: "ASSIGNED", label: "Назначить механика и пост" },
    PAID: { action: "close", stage: "CLOSED", label: "Закрыть заявку" }
  }
};

export function journalTransitions(entry: JournalRow, role: Role): StageTransition[] {
  if (entry.cancelled) return [];
  const allowedRoles = role === "ADMIN" ? ["RECEPTIONIST", "MECHANIC", "ADMIN"] as const : [role];
  const available = allowedRoles.flatMap(source => {
    const transition = transitions[source]?.[entry.stage];
    return transition ? [transition] : [];
  });
  const distinct = available.filter((item, index) => available.findIndex(candidate => candidate.action === item.action) === index);
  if (role === "ADMIN" && entry.stage === "APPROVAL") {
    distinct.push({ action: "decision", stage: "WAITING_REPAIR", otherStages: ["WAITING_PARTS", "ESTIMATE_REJECTED", "IN_WORK"], label: "Записать решение клиента" });
  }
  if ((role === "ADMIN" || role === "RECEPTIONIST") && entry.cancellable !== false &&
      !["IN_WORK", "READY", "PAID", "CLOSED"].includes(entry.stage)) {
    distinct.push({ action: "cancel", stage: "CANCELLED", label: "Отменить запись" });
  }
  return distinct;
}

function findTransition(entry: JournalRow, role: Role, stage: string | undefined) {
  const transition = journalTransitions(entry, role).find(item => item.stage === stage || item.otherStages?.some(target => target === stage));
  return transition ? { ...transition, stage: stage as JournalStage } : undefined;
}

type JournalBoardProps = {
  entries: JournalRow[];
  search: string;
  selectedId?: number;
  role: Role;
  filters: JournalFilters;
  laneTotals?: Record<string, number>;
  busy: boolean;
  onRequestMove: (entry: JournalRow, transition: StageTransition) => void;
};

const stageOrder = Object.keys(journalStages) as JournalStage[];
const initialColumn = { MECHANIC: "ASSIGNED", RECEPTIONIST: "NEW", ADMIN: "CONFIRMED", CLIENT: "NEW" } as const;
const transferType = "application/x-autocontour-booking";

function JournalLaneDialog({ stage, filters, search, mechanic, onClose }: {
  stage: JournalStage; filters: JournalFilters; search: string; mechanic: boolean; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<JournalRow[]>([]);
  const [cursor, setCursor] = useState<number>();
  const [next, setNext] = useState<number | null>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const target = dialog.current;
    target?.showModal();
    return () => target?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ view: "workspace", stage });
    for (const key of ["q", "from", "to"] as const) if (filters[key]) params.set(key, filters[key]);
    if (cursor) params.set("before", String(cursor));
    setBusy(true);
    setError("");
    const path = mechanic ? "assignments" : "journal";
    api<{ records: JournalRow[]; nextCursor: number | null }>(`${path}?${params}`, { signal: controller.signal })
      .then(page => {
        if (controller.signal.aborted) return;
        setEntries(current => cursor ? [...current, ...page.records] : page.records);
        setNext(page.nextCursor);
      })
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [cursor, filters, mechanic, retry, stage]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return <dialog ref={dialog} className="journal-lane-dialog" aria-labelledby="journal-lane-dialog-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="journal-lane-dialog-head">
      <h2 id="journal-lane-dialog-title">{journalStages[stage]}</h2>
      <button type="button" className="crm-button crm-button--plain" onClick={close} autoFocus>Закрыть</button>
    </header>
    {error && <p role="alert" className="journal-error">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
    {busy && <p className="journal-secondary" role="status">Загружаем заявки…</p>}
    {(entries.length > 0 || !busy && !error) && <JournalResults entries={entries} mechanic={mechanic} search={search} onOpenBooking={close}
      renderStage={() => journalStages[stage]} />}
    {next && <button type="button" className="crm-button crm-button--plain journal-lane-next" disabled={busy || Boolean(error)}
      onClick={() => setCursor(next)}>Загрузить ещё заявки</button>}
  </dialog>;
}

export function JournalBoard({ entries, search, selectedId, role, filters, laneTotals, busy, onRequestMove }: JournalBoardProps) {
  const board = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; entry: JournalRow; x: number; y: number }>(null);
  const touchScrollFrame = useRef(0);
  const [allColumns, setAllColumns] = useState(false);
  const [lastColumn, setLastColumn] = useState<JournalStage>();
  const [dragged, setDragged] = useState<JournalRow>();
  const [hoverColumn, setHoverColumn] = useState<JournalStage>();
  const [expandedStage, setExpandedStage] = useState<JournalStage>();
  const targets = new Set(dragged ? journalTransitions(dragged, role).flatMap(item => [item.stage, ...(item.otherStages ?? [])]) : []);

  useEffect(() => () => cancelAnimationFrame(touchScrollFrame.current), []);

  const lanes = new Map<JournalStage, JournalRow[]>();
  const destinations = new Set<JournalStage>();
  for (const entry of entries) {
    const stage = journalStage(entry);
    const lane = lanes.get(stage);
    if (lane) lane.push(entry);
    else lanes.set(stage, [entry]);
    for (const item of journalTransitions(entry, role)) {
      destinations.add(item.stage);
      item.otherStages?.forEach(stage => destinations.add(stage));
    }
  }
  const totalFor = (stage: JournalStage) => laneTotals?.[stage] ?? lanes.get(stage)?.length ?? 0;
  const visible = stageOrder.filter(stage => (stage !== "CANCELLED" || role !== "MECHANIC") &&
    (allColumns || lanes.has(stage) || destinations.has(stage) || stage === filters.stage ||
      (!filters.stage && (stage === "IN_WORK" || !entries.length && stage === initialColumn[role] ||
        role === "MECHANIC" && ["APPROVAL", "WAITING_PARTS", "WAITING_REPAIR", "READY"].includes(stage)))));

  function clearDrag() {
    pointer.current = null;
    cancelAnimationFrame(touchScrollFrame.current);
    touchScrollFrame.current = 0;
    setDragged(undefined);
    setHoverColumn(undefined);
  }

  function drop(event: DragEvent<HTMLElement>, stage: JournalStage) {
    if (busy || !dragged || event.dataTransfer.getData(transferType) !== String(dragged.id)) return;
    const transition = findTransition(dragged, role, stage);
    if (!transition) return;
    event.preventDefault();
    clearDrag();
    onRequestMove(dragged, transition);
  }

  function scrollAtEdge(x: number, step = 19) {
    const container = board.current;
    if (!container) return false;
    const { left, right } = container.getBoundingClientRect();
    if (x < left || x > right) return false;
    const shift = x - left < 42 ? -step : right - x < 42 ? step : 0;
    if (!shift) return false;
    const previous = container.scrollLeft;
    container.scrollLeft += shift;
    return container.scrollLeft !== previous;
  }

  function touchTransition(entry: JournalRow, x: number, y: number) {
    const lane = document.elementFromPoint(x, y)?.closest<HTMLElement>(".journal-lane");
    if (lane && board.current?.contains(lane)) return findTransition(entry, role, lane.dataset.stage);
  }

  function scrollTouchDrag() {
    touchScrollFrame.current = 0;
    const current = pointer.current;
    if (!current || !scrollAtEdge(current.x, 9)) return;
    setHoverColumn(touchTransition(current.entry, current.x, current.y)?.stage);
    touchScrollFrame.current = requestAnimationFrame(scrollTouchDrag);
  }

  function touchMove(event: PointerEvent<HTMLButtonElement>, release: boolean) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    const target = touchTransition(current.entry, event.clientX, event.clientY);
    if (release) {
      clearDrag();
      if (target && !busy) onRequestMove(current.entry, target);
    } else {
      current.x = event.clientX;
      current.y = event.clientY;
      setHoverColumn(target?.stage);
      if (!touchScrollFrame.current) touchScrollFrame.current = requestAnimationFrame(scrollTouchDrag);
    }
  }

  function jumpToColumn(stage: JournalStage) {
    const scroll = board.current;
    const lane = scroll?.querySelector<HTMLElement>(`[data-stage="${stage}"]`);
    if (!scroll || !lane) return;
    const gap = Number.parseFloat(getComputedStyle(scroll).getPropertyValue("--kanban-jump-gap")) || 12;
    scroll.scrollTo({ left: scroll.scrollLeft + lane.getBoundingClientRect().left - scroll.getBoundingClientRect().left - gap });
    setLastColumn(stage);
  }

  return <>
    <div className="journal-board-controls">
      <div className="journal-board-tools">
        <p className="journal-board-hint" aria-live="polite">{dragged ? "Отпустите карточку в подсвеченной колонке" :
          destinations.size ? "Перетащите карточку или выберите действие на ней" : "Откройте карточку, чтобы посмотреть заявку"}</p>
        <label><input type="checkbox" checked={allColumns} onChange={event => setAllColumns(event.target.checked)} /> Все статусы</label>
      </div>
      <nav className="journal-board-nav" aria-label="Перейти к колонке">
        {visible.map(stage => <button key={stage} type="button" aria-current={lastColumn === stage ? "location" : undefined} onClick={() => jumpToColumn(stage)}>
          {journalStages[stage]} <span>{totalFor(stage)}</span>
        </button>)}
      </nav>
    </div>
    <div className="journal-board-scroll">
      <div className="journal-board journal-scroll" ref={board} role="region" aria-label="Доска заявок по статусам" tabIndex={0}
        data-drag-active={Boolean(dragged) || undefined} onDragOver={event => { if (dragged && !busy) scrollAtEdge(event.clientX); }}>
        {visible.map(stage => {
          const records = lanes.get(stage) ?? [];
          const lane = records.slice(0, 4);
          const total = totalFor(stage);
          const accepts = targets.has(stage);
          return <section className="journal-lane" key={stage} data-stage={stage} aria-labelledby={`lane-${stage}`}
            data-drop-target={accepts || undefined} data-drop-active={stage === hoverColumn || undefined}
            onDragOver={event => {
              if (busy || !accepts) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setHoverColumn(stage);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                setHoverColumn(current => current === stage ? undefined : current);
              }
            }} onDrop={event => drop(event, stage)}>
            <header><h2 id={`lane-${stage}`}>{journalStages[stage]}</h2><span aria-label={`Заявок: ${total}`}>{total}</span></header>
            <ul>
              {accepts && <li className="journal-drop-slot"><span aria-hidden="true">+</span>Перенести сюда</li>}
              {!lane.length && !accepts && <li className="journal-lane-empty">Заявок нет</li>}
              {lane.map(entry => {
              const allowed = journalTransitions(entry, role);
              const chat = role === "RECEPTIONIST" && entry.chatAvailable;
              return <li className="journal-card-item" key={entry.id} draggable={allowed.length > 0 && !busy}
                data-dragging={dragged?.id === entry.id || undefined} onDragEnd={clearDrag} onDragStart={event => {
                  if (busy || !allowed.length) { event.preventDefault(); return; }
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(transferType, String(entry.id));
                  setDragged(entry);
                }}>
                <Link className="journal-card" draggable={false} to={{ search, hash: `#booking-${entry.id}` }}
                  data-booking-id={entry.id} data-selected={entry.id === selectedId || undefined} aria-current={entry.id === selectedId ? "true" : undefined}>
                  <span className="journal-card-slot"><b>№{entry.id}</b><time dateTime={`${entry.day}T${entry.time}:00+03:00`}>{journalDate(entry.day)} · {entry.time}</time></span>
                  <strong>{entry.car}</strong><span className="journal-secondary">{entry.serviceName}</span>
                  {entry.customer && <span className="journal-card-customer">{entry.customer}</span>}
                  {(entry.post || entry.mechanic) && <span className="journal-card-post">{[entry.post, entry.mechanic?.name].filter(Boolean).join(" · ")}</span>}
                </Link>
                {Boolean(allowed.length || chat) && <div className="journal-card-actions">
                  {allowed.map(item => <button className="journal-card-action" key={item.action} type="button" disabled={busy}
                    onClick={() => onRequestMove(entry, item)}>{item.label}</button>)}
                  {allowed.length > 0 && <button className="journal-drag-grip" type="button" tabIndex={-1} disabled={busy}
                    aria-label={`Перетащить заявку №${entry.id}`}
                    onPointerDown={event => {
                      if (event.pointerType === "mouse" || busy || !event.isPrimary) return;
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      pointer.current = { id: event.pointerId, entry, x: event.clientX, y: event.clientY };
                      setDragged(entry);
                    }}
                    onPointerMove={event => touchMove(event, false)} onPointerUp={event => touchMove(event, true)}
                    onPointerCancel={clearDrag} onLostPointerCapture={clearDrag}>⠿</button>}
                  {chat && <Link className="journal-card-chat" draggable={false} aria-label={`Чат заявки №${entry.id}`} to={{ search, hash: `#chat-${entry.id}` }}>Чат</Link>}
                </div>}
              </li>;
            })}</ul>
            {total > lane.length && <button className="crm-button crm-button--plain journal-lane-more" type="button"
              aria-label={`Показать больше — ${journalStages[stage]}`} aria-haspopup="dialog"
              onClick={() => setExpandedStage(stage)}>Показать больше</button>}
          </section>;
        })}
      </div>
    </div>
    {expandedStage && <JournalLaneDialog stage={expandedStage} filters={filters} search={search} mechanic={role === "MECHANIC"}
      onClose={() => setExpandedStage(undefined)} />}
  </>;
}
