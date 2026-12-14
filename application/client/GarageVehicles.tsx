import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { garageTransmissions, type GarageVehicle } from "../shared/garage";
import { api } from "./api";
import { publicAsset } from "./pages-mode";
import { readPhoto } from "./photos";
import "./garage-vehicles.css";

const number = new Intl.NumberFormat("ru-RU");
const latestModelYear = new Date().getFullYear() + 1;
const maximumMileage = 9_999_999;

function transmissionName(value: string | null) {
  return value && Object.hasOwn(garageTransmissions, value) ? garageTransmissions[value as keyof typeof garageTransmissions] : null;
}

function GarageVehicleDialog({ customerId, vehicle, onClose, onSaved }: {
  customerId: number;
  vehicle?: GarageVehicle;
  onClose: () => void;
  onSaved: (car: GarageVehicle) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const attached = fields.get("photo");
    const mileage = fields.get("mileage");
    const year = fields.get("year");
    setPending(true);
    setError("");
    try {
      const photo = attached instanceof File && attached.size > 0 ? await readPhoto(attached) : removePhoto ? null : undefined;
      const saved = await api<GarageVehicle>(vehicle ? `vehicles/${vehicle.id}` : `customers/${customerId}/vehicles`, {
        method: vehicle ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          make: fields.get("make"), model: fields.get("model"), vin: fields.get("vin"), plate: fields.get("plate"),
          engine: fields.get("engine"), color: fields.get("color"), transmission: fields.get("transmission") || null,
          mileage: mileage ? Number(mileage) : null, year: year ? Number(year) : null, photo
        })
      });
      onSaved(saved);
      dialog.current?.close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Не удалось сохранить автомобиль.");
    } finally {
      setPending(false);
    }
  }

  return <dialog className="garage-vehicle-dialog" ref={dialog} onClose={onClose} onCancel={event => {
    if (pending) event.preventDefault();
  }} aria-labelledby="garage-vehicle-dialog-title">
    <header>
      <h2 id="garage-vehicle-dialog-title">{vehicle ? "Изменить автомобиль" : "Добавить автомобиль"}</h2>
      <button className="btn btn-ghost" type="button" disabled={pending} onClick={() => dialog.current?.close()}>Закрыть</button>
    </header>
    <form onSubmit={submit}>
      <fieldset disabled={pending}>
        <div className="garage-vehicle-fields">
          <label>Марка<input name="make" list="garage-makes" required maxLength={36} defaultValue={vehicle?.make} autoFocus />
            <datalist id="garage-makes"><option value="Kia" /><option value="Hyundai" /></datalist>
          </label>
          <label>Модель<input name="model" defaultValue={vehicle?.model} required maxLength={36} /></label>
          <label>Год выпуска<input name="year" type="number" min={1980} max={latestModelYear} defaultValue={vehicle?.year ?? ""} /></label>
          <label>Пробег, км<input name="mileage" type="number" min={0} max={maximumMileage} defaultValue={vehicle?.mileage ?? ""} /></label>
          <label>Двигатель<input name="engine" maxLength={60} defaultValue={vehicle?.engine ?? ""} placeholder="Например, 1,6 MPI" /></label>
          <label>Коробка передач<select name="transmission" defaultValue={vehicle?.transmission ?? ""}>
            <option value="">Не указана</option>
            {Object.entries(garageTransmissions).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
          <label>Цвет<input name="color" maxLength={60} defaultValue={vehicle?.color ?? ""} /></label>
          <label>Госномер<input name="plate" maxLength={22} defaultValue={vehicle?.plate ?? ""} aria-describedby="garage-identifier-hint" /></label>
        </div>
        <label>VIN<input name="vin" defaultValue={vehicle?.vin ?? ""} minLength={17} maxLength={17} aria-describedby="garage-identifier-hint" /></label>
        <p id="garage-identifier-hint">Укажите госномер или VIN из 17 знаков.</p>
        <label>Фото автомобиля<input name="photo" type="file" accept="image/jpeg,image/png" aria-describedby="garage-photo-hint"
          onChange={event => { if (event.currentTarget.files?.length) setRemovePhoto(false); }} /></label>
        <p id="garage-photo-hint">JPEG или PNG до 1 МБ. Фото видно только владельцу автомобиля в этом гараже.</p>
        {vehicle?.hasPhoto && <label className="garage-vehicle-remove-photo">
          <input type="checkbox" checked={removePhoto} onChange={event => {
            setRemovePhoto(event.currentTarget.checked);
            const photoField = event.currentTarget.form?.elements.namedItem("photo");
            if (photoField instanceof HTMLInputElement && event.currentTarget.checked) photoField.value = "";
          }} /> Удалить текущее фото
        </label>}
        <button className="btn btn-primary" type="submit">{pending ? "Сохраняем…" : vehicle ? "Сохранить изменения" : "Добавить автомобиль"}</button>
      </fieldset>
      {error && <p className="feedback" role="alert">{error}</p>}
    </form>
  </dialog>;
}

function VehicleArtwork({ vehicle }: { vehicle: GarageVehicle }) {
  const [failed, setFailed] = useState(false);
  const make = vehicle.make.trim().toLowerCase();
  const brand = make === "киа" ? "kia" : make === "хёндай" || make === "хендай" ? "hyundai" : make;
  const supportLogo = brand === "kia" || brand === "hyundai";
  return <div className="garage-vehicle-art" data-photo={vehicle.hasPhoto && !failed}>
    {vehicle.hasPhoto && !failed
      ? <img src={`/api/vehicles/${vehicle.id}/photo`} alt={`${vehicle.make} ${vehicle.model}`} onError={() => setFailed(true)} loading="lazy" decoding="async" />
      : supportLogo
        ? <img src={publicAsset(`/images/${brand}-garage.svg`)} alt="" />
        : <span aria-hidden="true">{vehicle.make}</span>}
  </div>;
}

export function GarageVehicles({ customerId, vehicles, onSaved }: {
  customerId: number;
  vehicles: GarageVehicle[];
  onSaved: (car: GarageVehicle) => void;
}) {
  const [editing, setEditing] = useState<GarageVehicle | "new">();
  const [notice, setNotice] = useState("");
  const [photoRevision, setPhotoRevision] = useState<Record<number, number>>({});

  return <>
    <p className="garage-vehicle-notice" role="status">{notice}</p>
    <div className="garage-vehicle-grid">
      {vehicles.map(vehicle => <article className="garage-vehicle-tile" key={vehicle.id}>
        <VehicleArtwork key={photoRevision[vehicle.id] ?? 0} vehicle={vehicle} />
        <div className="garage-vehicle-copy">
          <header><h2>{vehicle.make} {vehicle.model}</h2>{vehicle.year && <span>{vehicle.year}</span>}</header>
          {vehicle.plate && <span className="garage-vehicle-plate">{vehicle.plate}</span>}
          <dl>
            {vehicle.vin && <div><dt>VIN</dt><dd>{vehicle.vin}</dd></div>}
            {vehicle.mileage != null && <div><dt>Пробег</dt><dd>{number.format(vehicle.mileage)} км</dd></div>}
            {vehicle.engine && <div><dt>Двигатель</dt><dd>{vehicle.engine}</dd></div>}
            {transmissionName(vehicle.transmission) && <div><dt>КПП</dt><dd>{transmissionName(vehicle.transmission)}</dd></div>}
            {vehicle.color && <div><dt>Цвет</dt><dd>{vehicle.color}</dd></div>}
          </dl>
          <div className="garage-vehicle-actions">
            <Link className="btn btn-primary" to={`/zapis/?vehicle=${vehicle.id}`}>Записать</Link>
            <Link className="btn btn-ghost" to={`/istoriya/${vehicle.id}/`}>История</Link>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(vehicle)}
              aria-label={`Изменить ${vehicle.make} ${vehicle.model}`}>Изменить</button>
          </div>
        </div>
      </article>)}
      <button type="button" className="garage-vehicle-add" onClick={() => setEditing("new")} aria-haspopup="dialog">
        <span aria-hidden="true">+</span> Добавить автомобиль
      </button>
    </div>
    {editing && <GarageVehicleDialog customerId={customerId} vehicle={editing === "new" ? undefined : editing}
      onClose={() => setEditing(undefined)} onSaved={vehicle => {
        onSaved(vehicle);
        setPhotoRevision(current => ({ ...current, [vehicle.id]: (current[vehicle.id] ?? 0) + 1 }));
        setNotice(editing === "new" ? "Автомобиль добавлен." : "Данные автомобиля сохранены.");
      }} />}
  </>;
}
