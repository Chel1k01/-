import { useEffect, useState } from "react";
import {
  crmGroups, crmSectionIds, crmSections, defaultCrmSections,
  type CrmCustomRole, type CrmRoleAccess, type CrmSectionId, type CustomRoleBase
} from "../shared/crm-access";
import { roleLabels, type StaffRole, type Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";
import "./role-access.css";

type RoleOption = StaffRole | `custom:${number}` | "new";
const contentType = { "Content-Type": "application/json" };

export function RolePermissions({ initialRole = "MECHANIC", onCustomRoles, onSaved }: {
  initialRole?: RoleOption; onCustomRoles?: (roles: CrmCustomRole[]) => void; onSaved: () => void;
}) {
  const [builtIn, setBuiltIn] = useState<CrmRoleAccess[]>();
  const [custom, setCustom] = useState<CrmCustomRole[]>([]);
  const [selection, setSelection] = useState<RoleOption>(initialRole);
  const [draft, setDraft] = useState<CrmSectionId[]>();
  const [name, setName] = useState("");
  const [base, setBase] = useState<CustomRoleBase>("MECHANIC");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const creating = selection === "new";
  const current = builtIn?.find(role => role.role === selection) ?? custom.find(role => `custom:${role.id}` === selection);
  const baseline = current?.sections ?? defaultCrmSections(base);
  const checked = draft ?? baseline;
  const changed = baseline.length !== checked.length || baseline.some(id => !checked.includes(id));

  useEffect(() => {
    const request = new AbortController();
    void Promise.all([
      api<CrmRoleAccess[]>("crm-role-access", { signal: request.signal }),
      api<CrmCustomRole[]>("crm-role-access/custom", { signal: request.signal })
    ]).then(([roles, customRoles]) => {
      setBuiltIn(roles);
      setCustom(customRoles);
      onCustomRoles?.(customRoles);
    }).catch(problem => { if (!request.signal.aborted) setError(problem.message); });
    return () => request.abort();
  }, [revision, onCustomRoles]);

  async function save() {
    if (pending || (!creating && (!current || !changed))) return;
    setPending(true);
    setError("");
    setStatus("");
    try {
      if (current && "role" in current) {
        const saved = await api<CrmRoleAccess>(`crm-role-access/${current.role}`, {
          method: "PUT", headers: contentType, body: JSON.stringify({ sections: checked, version: current.version })
        });
        setBuiltIn(roles => roles?.map(role => role.role === saved.role ? saved : role));
      } else {
        const saved = await api<CrmCustomRole>(current ? `crm-role-access/custom/${current.id}` : "crm-role-access/custom", {
          method: current ? "PUT" : "POST", headers: contentType,
          body: JSON.stringify(current ? { sections: checked, version: current.version } : { name, base, sections: checked })
        });
        const updated = [...custom.filter(role => role.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, "ru"));
        setCustom(updated);
        onCustomRoles?.(updated);
        setSelection(`custom:${saved.id}`);
        setName("");
      }
      setDraft(undefined);
      setStatus(creating ? "Роль создана. Теперь её можно назначить сотруднику." : "Права роли сохранены.");
      onSaved();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить права.");
    } finally { setPending(false); }
  }

  return <div className="role-access">
    {builtIn ? <>
      <label>Настраиваемая роль
        <select value={selection} disabled={pending} onChange={event => {
          setSelection(event.target.value as RoleOption);
          setDraft(undefined);
          setError("");
          setStatus("");
        }}>
          {builtIn.map(record => <option key={record.role} value={record.role}>{roleLabels[record.role]}</option>)}
          {custom.map(record => <option key={record.id} value={`custom:${record.id}`}>{record.name}</option>)}
          <option value="new">＋ Добавить роль</option>
        </select>
      </label>
      {creating && <div className="staff-edit-grid">
        <label>Название роли<input value={name} onChange={event => setName(event.target.value)} maxLength={60} disabled={pending} /></label>
        <label>Базовая роль<select value={base} disabled={pending} onChange={event => {
          setBase(event.target.value as CustomRoleBase);
          setDraft(undefined);
        }}>
          <option value="MECHANIC">{roleLabels.MECHANIC}</option>
          <option value="RECEPTIONIST">{roleLabels.RECEPTIONIST}</option>
        </select></label>
      </div>}
      <div className="role-access-grid">
        {Object.entries(crmGroups).map(([group, title]) => <fieldset key={group} disabled={pending}>
          <legend>{title}</legend>
          {crmSectionIds.filter(id => crmSections[id].group === group).map(id => <label key={id}>
            <input type="checkbox" checked={checked.includes(id)} onChange={event => {
              setDraft(event.target.checked ? [...checked, id] : checked.filter(section => section !== id));
              setStatus("");
            }} />
            {crmSections[id].title}
          </label>)}
        </fieldset>)}
      </div>
      <p className="role-access-note">{creating ? "Базовая роль определяет, какие действия сотрудник выполняет в заявках."
        : "Изменения применяются ко всем сотрудникам в выбранной роли."}</p>
      <div className="role-access-tabs">
        <button type="button" className="crm-button crm-button--primary"
          disabled={pending || (creating ? name.trim().length < 2 : !changed)} onClick={() => void save()}>
          {pending ? "Сохраняем…" : creating ? "Создать роль" : "Сохранить права"}
        </button>
        <button type="button" className="crm-button crm-button--plain" disabled={pending} onClick={() =>
          setDraft(defaultCrmSections(current ? ("base" in current ? current.base : current.role) : base))}>
          Заполнить стандартными правами
        </button>
      </div>
    </> : !error && <p role="status">Загружаем настройки…</p>}
    {error && <p className="journal-error" role="alert">{error} <button type="button" className="btn btn-ghost"
      disabled={pending} onClick={() => { setDraft(undefined); setError(""); setRevision(value => value + 1); }}>Обновить</button></p>}
    {status && <p className="feedback" role="status">{status}</p>}
  </div>;
}

export function RoleAccess({ viewer, onSaved }: { viewer: Viewer | null; onSaved: () => void }) {
  return <AdminPage title="Права ролей" viewer={viewer}>
    {viewer?.role === "ADMIN" && <RolePermissions onSaved={onSaved} />}
  </AdminPage>;
}
