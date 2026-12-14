import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { hasCrmSection, type CrmCustomRole } from "../shared/crm-access";
import { roleLabels, staffRoles, type Role, type StaffAccount, type StaffRole, type Viewer } from "../shared/services";
import { api } from "./api";
import { RolePermissions } from "./RoleAccess";
import "./staff-directory.css";

const headers = { "Content-Type": "application/json" };
type StaffResult = { staff: StaffAccount; totpSetup: string | null };
type StaffEntry = StaffAccount | Pick<StaffAccount, "id" | "name" | "role" | "roles" | "active">;

function restrictDigits(event: FormEvent<HTMLInputElement>, length: number) {
  const field = event.currentTarget;
  const digits = field.value.replace(/[^0-9]/g, "").slice(0, length);
  if (field.value === digits) return;
  const prefix = field.value.slice(0, field.selectionStart ?? field.value.length);
  const position = Math.min(prefix.replace(/[^0-9]/g, "").length, length);
  field.value = digits;
  field.setSelectionRange(position, position);
}

function StaffEditor({ employee, self, onClose, onSave, onAccessSaved }: {
  employee?: StaffAccount; self: boolean; onClose: () => void; onSave: (result: StaffResult) => void; onAccessSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [roles, setRoles] = useState<StaffRole[]>(employee?.roles ?? ["RECEPTIONIST"]);
  const [defaultRole, setDefaultRole] = useState<StaffRole | "">(employee?.role ?? "RECEPTIONIST");
  const [active, setActive] = useState(employee?.active ?? true);
  const [customRoleId, setCustomRoleId] = useState(employee?.crmCustomRoleId ?? null);
  const [customRoles, setCustomRoles] = useState<CrmCustomRole[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const modal = dialog.current;
    if (modal && !modal.open) {
      modal.showModal();
      modal.querySelector<HTMLInputElement>("input[name='name']")?.focus({ preventScroll: true });
    }
    return () => { if (modal?.open) modal.close(); };
  }, []);

  function toggle(role: StaffRole, checked: boolean) {
    const next = checked ? [...roles, role] : roles.filter(item => item !== role);
    setRoles(next);
    if (customRoles.some(custom => custom.id === customRoleId && !next.includes(custom.base))) setCustomRoleId(null);
    if (!defaultRole || !next.includes(defaultRole)) setDefaultRole(next[0] ?? "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const result = await api<StaffResult>(employee ? `staff/${employee.id}` : "staff", {
        method: employee ? "PATCH" : "POST", headers,
        body: JSON.stringify({
          name: data.get("name"), email: employee ? undefined : data.get("email"),
          password: data.get("password") || undefined, role: defaultRole, roles, active, crmCustomRoleId: customRoleId,
          passportSeries: data.get("passportSeries"), passportNumber: data.get("passportNumber"),
          contractNumber: data.get("contractNumber"), contractStart: data.get("contractStart"), contractEnd: data.get("contractEnd")
        })
      });
      onSave(result);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось сохранить сотрудника.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog className="staff-dialog" ref={dialog} aria-labelledby="staff-dialog-title" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <header className="staff-dialog-heading">
      <h2 id="staff-dialog-title">{employee ? "Редактирование сотрудника" : "Новый сотрудник"}</h2>
      <button className="crm-button crm-button--plain" type="button" onClick={() => dialog.current?.close()} disabled={busy}>Закрыть</button>
    </header>
    <form className="staff-form" onSubmit={submit}>
      <fieldset className="staff-edit-section" disabled={busy}>
        <legend>Учётная запись</legend>
        <div className="staff-edit-grid">
          <label>Имя<input name="name" required maxLength={70} defaultValue={employee?.name} /></label>
          {employee ? <div className="staff-login"><span>Электронная почта</span><p>{employee.email}</p></div>
            : <label>Электронная почта<input name="email" type="email" maxLength={254} required autoComplete="off" /></label>}
          <label>Роль при входе<select value={defaultRole} required onChange={event => setDefaultRole(event.target.value as StaffRole | "")}>
            {!roles.length && <option value="">Выберите роли сотрудника</option>}
            {roles.map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}
          </select></label>
          <label>{employee ? "Новый пароль (необязательно)" : "Пароль"}
            <input type="password" name="password" minLength={12} maxLength={128} required={!employee} autoComplete="new-password" />
          </label>
        </div>
        <fieldset className="staff-roles">
          <legend>Роли сотрудника</legend>
          <div className="staff-role-list">{staffRoles.map(role => <label key={role}>
            <input type="checkbox" checked={roles.includes(role)} disabled={self && role === "ADMIN"}
              onChange={event => toggle(role, event.target.checked)} />{roleLabels[role]}
          </label>)}</div>
        </fieldset>
        {customRoles.length > 0 && <label>Пользовательская роль
          <select value={customRoleId ?? ""} onChange={event => {
            const custom = customRoles.find(role => role.id === Number(event.currentTarget.value));
            setCustomRoleId(custom?.id ?? null);
            if (custom) {
              if (!roles.includes(custom.base)) setRoles([...roles, custom.base]);
              if (!self) setDefaultRole(custom.base);
            }
          }}>
            <option value="">Стандартные права</option>
            {customRoles.map(custom => <option key={custom.id} value={custom.id}>{custom.name} · {roleLabels[custom.base]}</option>)}
          </select>
        </label>}
        {employee && <label className="staff-active"><input type="checkbox" checked={active} disabled={self}
          onChange={event => setActive(event.target.checked)} />Учётная запись активна</label>}
      </fieldset>
      <fieldset className="staff-edit-section" disabled={busy}>
        <legend>Паспорт</legend>
        <div className="staff-edit-grid">
          <label>Серия<input name="passportSeries" inputMode="numeric" pattern="[0-9]{4}" title="4 цифры"
            placeholder="4 цифры" autoComplete="off" defaultValue={employee?.passportSeries ?? ""} onInput={event => restrictDigits(event, 4)} /></label>
          <label>Номер<input name="passportNumber" inputMode="numeric" pattern="[0-9]{6}" title="6 цифр"
            placeholder="6 цифр" autoComplete="off" defaultValue={employee?.passportNumber ?? ""} onInput={event => restrictDigits(event, 6)} /></label>
        </div>
      </fieldset>
      <fieldset className="staff-edit-section" disabled={busy}>
        <legend>Договор</legend>
        <label>Номер договора<input name="contractNumber" maxLength={120} defaultValue={employee?.contractNumber ?? ""} autoComplete="off" /></label>
        <div className="staff-edit-grid">
          <label>Начало срока<input type="date" name="contractStart" min="0001-01-01" max="9999-12-31" defaultValue={employee?.contractStart ?? ""} /></label>
          <label>Окончание срока<input type="date" name="contractEnd" min="0001-01-01" max="9999-12-31" defaultValue={employee?.contractEnd ?? ""} /></label>
        </div>
      </fieldset>
      {error && <p className="journal-error" role="alert">{error}</p>}
      <button className="crm-button crm-button--primary" type="submit" disabled={busy || !defaultRole}>
        {busy ? "Сохраняем…" : employee ? "Сохранить сотрудника" : "Создать сотрудника"}
      </button>
    </form>
    <details className="request-details staff-role-access">
      <summary>Права ролей и создание роли</summary>
      <RolePermissions initialRole={employee?.crmCustomRoleId ? `custom:${employee.crmCustomRoleId}` : employee?.role}
        onCustomRoles={setCustomRoles} onSaved={onAccessSaved} />
    </details>
  </dialog>;
}

function staffDate(value: string) {
  return value.split("-").reverse().join(".");
}

export function Staff({ viewer, onCurrentChanged }: { viewer: Viewer | null; onCurrentChanged: () => void }) {
  const [employees, setEmployees] = useState<StaffEntry[]>();
  const [editor, setEditor] = useState<StaffAccount | "new">();
  const [setup, setSetup] = useState<{ email: string; secret: string }>();
  const [status, setStatus] = useState("");
  const [loadError, setLoadError] = useState("");
  const allowed = hasCrmSection(viewer, "staff");
  const canManage = allowed && viewer?.role === "ADMIN";

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    api<StaffEntry[]>("staff", { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setEmployees(data);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [allowed, canManage]);

  function saved({ staff, totpSetup }: StaffResult) {
    setEmployees(current => [...(current ?? []).filter(item => item.id !== staff.id), staff]
      .sort((a, b) => a.name.localeCompare(b.name, "ru")));
    setEditor(undefined);
    if (totpSetup) setSetup({ email: staff.email, secret: totpSetup });
    setStatus("Учётная запись сохранена.");
    if (staff.id === viewer?.id) onCurrentChanged();
  }

  function edit(employee: StaffAccount | "new") {
    setEditor(employee);
    setStatus("");
  }

  return <section className="journal staff-directory" aria-labelledby="staff-directory-title">
    <header className="journal-title">
      <h1 id="staff-directory-title">Сотрудники</h1>
      {canManage && <div className="staff-directory-actions">
        <a className="crm-button crm-button--plain" href="/api/staff/xlsx">Выгрузить список в Excel</a>
        <button className="crm-button crm-button--primary" type="button" onClick={() => edit("new")}>Новый сотрудник</button>
      </div>}
    </header>
    {!allowed ? <p>Раздел недоступен для этой роли.</p> : <>
      {!employees && !loadError && <p role="status">Загружаем сотрудников…</p>}
      {loadError && <p className="journal-error" role="alert">{loadError}</p>}
      {status && <p className="feedback" role="status">{status}</p>}
      {canManage && setup && <section className="staff-setup" aria-label="Настройка двухфакторного входа">
        <h2>Подключение двухфакторного входа</h2>
        <p>Для {setup.email} добавьте этот ключ в приложение-аутентификатор. Код состоит из 6 цифр и обновляется каждые 30 секунд.</p>
        <code>{setup.secret}</code>
        <button className="btn btn-ghost" onClick={() => setSetup(undefined)}>Ключ сохранён</button>
      </section>}
      {employees?.length === 0 && <p>Сотрудников пока нет.</p>}
      {employees && employees.length > 0 && <ul className="staff-directory-list" aria-label="Сотрудники">
        {employees.map(employee => {
          const fullRecord = canManage && "email" in employee ? employee : undefined;
          return <li className="staff-directory-row" key={employee.id}>
            <div className="staff-identity">
              <h2>{employee.name}</h2>
              {fullRecord && <p>{fullRecord.email}</p>}
              <span className="staff-account-status" data-active={employee.active}>{employee.active ? "Активна" : "Вход отключён"}</span>
            </div>
            <dl className="staff-record">
              <div><dt>Роль при входе</dt><dd>{roleLabels[employee.role]}</dd></div>
              <div><dt>Права</dt><dd>{employee.roles.map(role => roleLabels[role]).join(", ")}</dd></div>
              {fullRecord && <>
                <div><dt>Паспорт</dt><dd>{[fullRecord.passportSeries, fullRecord.passportNumber].filter(Boolean).join(" ") || "—"}</dd></div>
                <div><dt>Договор</dt><dd>
                  {fullRecord.contractNumber || "—"}
                  {(fullRecord.contractStart || fullRecord.contractEnd) && <span className="staff-contract-term">
                    {fullRecord.contractStart && `с ${staffDate(fullRecord.contractStart)}`}
                    {fullRecord.contractEnd && `${fullRecord.contractStart ? " " : ""}по ${staffDate(fullRecord.contractEnd)}`}
                  </span>}
                </dd></div>
              </>}
            </dl>
            {fullRecord && <div className="staff-directory-actions">
              <button className="crm-button crm-button--plain" aria-label={`Редактировать ${employee.name}`} type="button"
                onClick={() => edit(fullRecord)}>Редактировать</button>
              <a className="crm-button crm-button--plain" aria-label={`Выгрузить карточку ${employee.name} в Excel`}
                href={`/api/staff/${employee.id}/xlsx`}>Excel</a>
            </div>}
          </li>;
        })}
      </ul>}
      {canManage && editor && <StaffEditor key={editor === "new" ? "new" : editor.id} employee={editor === "new" ? undefined : editor}
        self={editor !== "new" && editor.id === viewer?.id} onClose={() => setEditor(undefined)} onSave={saved} onAccessSaved={onCurrentChanged} />}
    </>}
  </section>;
}

export function RoleSwitcher({ viewer, onSwitch }: { viewer: Viewer; onSwitch: (viewer: Viewer) => void }) {
  const [selected, setSelected] = useState<Role>(viewer.role);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const elevation = selected === "ADMIN" && viewer.role !== "ADMIN";

  async function switchRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setStatus("");
    try {
      const next = await api<Viewer>("account/switch-role", {
        method: "POST", headers, body: JSON.stringify({ role: selected, password: data.get("password"), otp: data.get("otp") })
      });
      onSwitch(next);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось переключить роль.");
    } finally {
      setPending(false);
    }
  }

  return <details className="role-menu">
    <summary title="Рабочая роль">{viewer.customRoleName ?? roleLabels[viewer.role]}</summary>
    {viewer.roles.length < 2 ? <div className="role-panel">
      <Link to="/sotrudniki/" onClick={event => {
        const menu = event.currentTarget.closest("details");
        if (menu) menu.open = false;
      }}>Назначить дополнительные роли в разделе «Сотрудники»</Link>
    </div> : <form className="role-panel" onSubmit={switchRole}>
      <label>Рабочая роль<select value={selected} onChange={event => { setSelected(event.target.value as Role); setStatus(""); }}>
        {viewer.roles.map(role => <option key={role} value={role}>{roleLabels[role]}</option>)}
      </select></label>
      {elevation && <>
        <label>Пароль<input name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>
        {viewer.adminTotpRequired !== false && <label>Одноразовый код<input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
      </>}
      <button className="btn btn-primary" disabled={pending || selected === viewer.role}>Переключить роль</button>
      {status && <p className="feedback" role="status">{status}</p>}
    </form>}
  </details>;
}
