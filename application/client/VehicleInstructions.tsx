import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { instructionAndAuditRoles } from "../shared/admin";
import { documentModels } from "../shared/vehicle-documents";
import type { PublicService, Viewer } from "../shared/services";
import { AdminPage } from "./Admin";
import { api } from "./api";
import "./kia-instructions.css";

type Section = { label: string; document: "maintenance" | "manual"; guide?: string; page?: "tires" | "exterior" | "interior" };
const sections: Record<string, Section> = {
  "maintenance": { label: "Регламент технического обслуживания", document: "maintenance" },
  "diagnostic": { label: "Компьютерная диагностика электронных систем", document: "maintenance", guide: "Диагностические процедуры по модели и коду ошибки" },
  "repair": { label: "Техническое обслуживание и характеристики", document: "manual", guide: "Руководство по ремонту соответствующего узла" },
  "tires": { label: "Колёса и шины", document: "manual", page: "tires", guide: "параметры колёс по комплектации" },
  "wash": { label: "Уход за наружными поверхностями", document: "manual", page: "exterior" },
  "body": { label: "Уход за наружными поверхностями и защита кузова", document: "manual", page: "exterior", guide: "кузовное руководство с допустимыми методами ремонта" },
  "oil-change": { label: "Масло в двигателе и масляный фильтр", document: "maintenance" },
  "air-filter-replacement": { label: "Воздушный фильтр двигателя", document: "maintenance" },
  "spark-plug-replacement": { label: "Свечи зажигания", document: "maintenance" },
  "chassis-diagnostics": { label: "Подвеска и рулевое управление", document: "maintenance", guide: "Сервисные процедуры диагностики подвески" },
  "brake-pad-replacement": { label: "Дисковые тормоза, диски и колодки", document: "maintenance", guide: "Сервисная процедура снятия и установки колодок" },
  "wheel-tire-inspection": { label: "Колёса и шины", document: "manual", page: "tires" },
  "wheel-runout-check": { label: "Колёса и шины", document: "manual", page: "tires", guide: "допуски радиального и осевого биения колёс" },
  "steering-angles-check": { label: "Рулевое управление и подвеска", document: "maintenance", guide: "Заводские значения углов установки колёс" },
  "brake-pad-inspection": { label: "Дисковые тормоза, диски и колодки", document: "maintenance", guide: "Предельная толщина колодок по комплектации" },
  "brake-disc-inspection": { label: "Дисковые тормоза, диски и колодки", document: "maintenance", guide: "Предельная толщина диска и допуски на биение" },
  "obd-scan": { label: "Компьютерная диагностика электронных систем", document: "maintenance", guide: "Таблицы DTC и диагностические процедуры" },
  "engine-wiring-check": { label: "Электронные системы и моторный отсек", document: "maintenance", guide: "Электрические схемы и распиновка двигателя" },
  "battery-start-check": { label: "Аккумуляторная батарея", document: "maintenance", guide: "Сервисные процедуры проверки пусковой системы" },
  "detail-polish": { label: "Уход за наружными поверхностями", document: "manual", page: "exterior" },
  "detail-interior": { label: "Уход за внутренними поверхностями", document: "manual", page: "interior" }
};

export function VehicleInstructions({ viewer }: { viewer: Viewer | null }) {
  const [params, setParams] = useSearchParams();
  const [services, setServices] = useState<PublicService[]>();
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"maintenance" | "manual">();
  const allowed = Boolean(viewer && instructionAndAuditRoles.includes(viewer.role));
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    api<PublicService[]>("services", { signal: controller.signal }).then(setServices)
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [allowed]);

  const model = documentModels.find(item => item.id === params.get("model")) ?? documentModels[0];
  const service = services?.find(item => item.id === params.get("service")) ?? services?.[0];
  const section = service && sections[service.id];
  const document = tab ?? section?.document ?? "manual";
  const directUrl = new URL(model[document]);
  const page = section?.page && model.pages[section.page];
  if (document === "manual" && page) directUrl.hash = "page=" + page;
  const inlineUrl = `/api/instructions/${model.id}/${document}.pdf${directUrl.hash}`;
  const documentTitle = document === "maintenance" ? "Регламент технического обслуживания" : "Руководство по эксплуатации";
  const diesel = model.id === "sorento" && service?.id === "spark-plug-replacement";

  function select(key: "service" | "model", value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (key === "service") setTab(undefined);
    setParams(next, { replace: true });
  }

  return <AdminPage title="Инструкции" viewer={viewer} roles={instructionAndAuditRoles}>
    <div className="kia-guide-filters">
      <label>Модель<select value={model.id} onChange={event => select("model", event.target.value)}>
        {(["Kia", "Hyundai"] as const).map(brand => <optgroup key={brand} label={brand}>
          {documentModels.filter(item => item.brand === brand).map(item => <option key={item.id} value={item.id}>{item.name} · {item.years}</option>)}
        </optgroup>)}
      </select></label>
      <label>Услуга<select value={service?.id ?? ""} disabled={!services?.length} onChange={event => select("service", event.target.value)}>
        {!services?.length && <option value="">{error ? "Услуги недоступны" : "Загрузка услуг…"}</option>}
        {services?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="kia-guide-context">
      <p><strong>{model.name}</strong> · {model.years}.{model.version && <> Регламент ТО для версии {model.version}.</>}</p>
      {diesel ? <p>Замена свечей зажигания относится к бензиновым двигателям. Для дизельной версии из выбранной сетки ТО применяются свечи накаливания.</p> :
        section ? <p>Раздел по услуге <strong>{section.label}</strong>.</p> :
        service && <p>Для этой позиции ещё требуется подобрать раздел документа.</p>}
      {section?.guide && <p>Для этой работы нужны заводские данные ({section.guide.toLocaleLowerCase("ru-RU")}).
        {model.brand === "Kia" ? <>Профессиональные материалы Kia доступны по лицензии через <a href="https://www.kia-hotline.com/euro5/jsp/registration.tiles" target="_blank" rel="noreferrer">Global Service Way</a>.</>
          : <>Ремонтные процедуры можно уточнить у <a href="https://www.hyundai.ru/service/maintenance" target="_blank" rel="noreferrer">авторизованного сервиса Hyundai</a>.</>} Применимость нужно уточнять по рынку и VIN.</p>}
    </div>
    <div className="kia-guide-tabs">
      <div role="group" aria-label="Документы автомобиля" className="kia-guide-buttons">
        <button type="button" aria-pressed={document === "maintenance"} onClick={() => setTab("maintenance")}>Регламент ТО</button>
        <button type="button" aria-pressed={document === "manual"} onClick={() => setTab("manual")}>Руководство по эксплуатации</button>
      </div>
      <a href={directUrl.toString()} target="_blank" rel="noreferrer">Открыть PDF на сайте {model.brand} ↗</a>
    </div>
    <iframe className="kia-guide-reader" key={inlineUrl} src={inlineUrl} title={documentTitle + " — " + model.name}
      referrerPolicy="no-referrer" />
  </AdminPage>;
}
