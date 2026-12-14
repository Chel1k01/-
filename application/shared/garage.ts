import type { CustomerCard, VehicleCard } from "./services";

export const garageTransmissions = {
  MANUAL: "Механическая",
  AUTOMATIC: "Автоматическая",
  CVT: "Вариатор",
  ROBOT: "Робот"
} as const;

export interface GarageVehicle extends VehicleCard {
  year: number | null;
  color: string | null;
  engine: string | null;
  transmission: string | null;
  hasPhoto: boolean;
}

export interface GarageCustomer extends CustomerCard {
  vehicles: GarageVehicle[];
}
