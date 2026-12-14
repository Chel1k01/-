import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { crmGroups, crmSectionIds, crmSections, defaultCrmSections, hasCrmSection, type CrmRoleAccess, type CrmSectionId } from "../shared/crm-access";
import { roleLabels, type StaffRole, type Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";
import "./role-access.css";

export function RoleAccess({ viewer, onSaved }: { viewer: Viewer | null; onSaved: () => void }) {
  const [records, setRecords] = useState<CrmRoleAccess[]>();
  const [drafts, setDrafts] = useState<Partial<Record<StaffRole, CrmSectionId[]>>>({});
  const [role, setRole] = useState<StaffRole>("MECHANIC");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const admin = viewer?.role === "ADMIN";
  const current = records?.find(record => record.role === role);
  const checked = new Set(drafts[role] ?? current?.sections ?? []);
  const changed = current && (current.sections.length !== checked.size || current.sections.some(id => !checked.has(id)));

  useEffect(() => {
    if (!admin) return;
    const request = new AbortController();
    api<CrmRoleAccess[]>("crm-role-access", { signal: request.signal }).then(setRecords)
      .catch(error => { if (!request.signal.aborted) setError(error.message); });
    return () => request.abort();
  }, [admin, revision]);

  function writeDraft(sections: CrmSectionId[]) {
    setDrafts(current => ({ ...current, [role]: sections }));
    setStatus("");
  }

  async function save() {
    if (!current || !changed || pending) return;
    setPending(true);
    setError("");
    setStatus("");
    try {
      const saved = await api<CrmRoleAccess>(`crm-role-access/${current.role}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sections: [...checked], version: current.version })
      });
      setRecords(records => records?.map(row => row.role === saved.role ? saved : row));
      setDrafts(drafts => ({ ...drafts, [saved.role]: undefined }));
      setStatus("Права роли сохранены.");
      onSaved();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить права.");
    } finally { setPending(false); }
  }

  return <AdminPage title="Права ролей" viewer={viewer}>
    <div className="role-access">
      <p>Выберите, какие разделы CRM открываются под каждой рабочей ролью.</p>
      {records && <div className="role-access-tabs" role="group" aria-label="Рабочая роль">
        {records.map(record => <button key={record.role} type="button" className="crm-button crm-button--plain"
          aria-pressed={record.role === role} disabled={pending} onClick={() => {
            setRole(record.role); setError(""); setStatus("");
          }}>{roleLabels[record.role]}</button>)}
      </div>}
      {!records && !error && <p role="status">Загружаем настройки…</p>}
      {current && <>
        <div className="role-access-grid">
          {Object.entries(crmGroups).map(([group, title]) => <fieldset key={group} disabled={pending}>
            <legend>{title}</legend>
            {crmSectionIds.filter(id => crmSections[id].group === group).map(id => <label key={id}>
              <input type="checkbox" checked={checked.has(id)} onChange={event => {
                if (event.target.checked) checked.add(id); else checked.delete(id);
                writeDraft([...checked]);
              }} />
              {crmSections[id].title}
            </label>)}
          </fieldset>)}
        </div>
        <p className="role-access-note">Настройки действуют на всех сотрудников в выбранной роли. Управление правами, паспортные данные и редактирование учётных записей доступны администратору.</p>
        <div className="role-access-tabs">
          <button type="button" className="crm-button" disabled={pending || !changed} onClick={() => void save()}>{pending ? "Сохраняем…" : "Сохранить права"}</button>
          <button type="button" className="crm-button crm-button--plain" disabled={pending} onClick={() => writeDraft(defaultCrmSections(role))}>Заполнить стандартными правами</button>
          {hasCrmSection(viewer, "staff") && <Link className="crm-button crm-button--plain" to="/sotrudniki/">Сотрудники</Link>}
        </div>
      </>}
      {error && <p className="journal-error" role="alert">{error} <button type="button" className="btn btn-ghost"
        disabled={pending} onClick={() => {
          setDrafts(drafts => ({ ...drafts, [role]: undefined }));
          setError("");
          setRevision(value => value + 1);
        }}>Обновить</button></p>}
      {status && <p className="feedback" role="status">{status}</p>}
    </div>
  </AdminPage>;
}
