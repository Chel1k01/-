const kia = "https://cdn.kia.ru";
const hyundai = "https://www.hyundai.ru";
const tucson = hyundai + "/storage/manual/615ac62a30416_file.pdf";

type VehicleDocumentModel = {
  id: string;
  brand: "Kia" | "Hyundai";
  name: string;
  years: string;
  version?: string;
  maintenance: string;
  manual: string;
  pages: Record<"tires" | "exterior" | "interior", number>;
};

export const documentModels: readonly VehicleDocumentModel[] = [
  { id: "rio", brand: "Kia", name: "Kia Rio FB PE", years: "2021–2023", version: "1,4 л, 6 МТ, передний привод",
    maintenance: kia + "/site-data/pdf/maintenance_grid/kia-maintenance_schedule-f936f8b60af97743925d036557700e82.pdf#page=1",
    manual: kia + "/aftersale-data/full_user_manual/FB_PE-2021.pdf#page=1",
    pages: { tires: 474, exterior: 542, interior: 548 } },
  { id: "sportage", brand: "Kia", name: "Kia Sportage QLe FL", years: "2019–2021", version: "2,0 л, 6 АТ, полный привод",
    maintenance: kia + "/site-data/pdf/maintenance_grid/kia-maintenance_schedule-789162be95feee4aa1210332647c3481.pdf#page=1",
    manual: kia + "/aftersale-data/full_user_manual/QLe-2019.pdf#page=17",
    pages: { tires: 693, exterior: 759, interior: 766 } },
  { id: "sorento", brand: "Kia", name: "Kia Sorento Prime UM PE", years: "2018–2020", version: "2,2 л, дизель, 8 АТ, полный привод",
    maintenance: kia + "/aftersale-data/pdf/maintenance_grid/kia-maintenance_schedule-99556ce1c342f46dca4c24f9647d0621.pdf#page=1",
    manual: kia + "/aftersale-data/full_user_manual/UM-18_OM.pdf#page=581",
    pages: { tires: 650, exterior: 710, interior: 715 } },
  { id: "k5", brand: "Kia", name: "Kia K5 DL3", years: "2020–2025", version: "2,0 л, 6 АТ, передний привод",
    maintenance: kia + "/aftersale-data/pdf/maintenance_grid/kia-maintenance_schedule-b8da41f7714a653893871a8dddb7920a.pdf#page=1",
    manual: kia + "/aftersale-data/full_user_manual/K5_%28DL3%29-2020.pdf#page=598",
    pages: { tires: 637, exterior: 680, interior: 686 } },
  { id: "seltos", brand: "Kia", name: "Kia Seltos SP2", years: "2020–2024", version: "1,6 л, 6 АТ, передний привод",
    maintenance: kia + "/aftersale-data/pdf/maintenance_grid/kia-maintenance_schedule-ec45dc1aef5acd3e76f016de36b538ec.pdf#page=1",
    manual: kia + "/aftersale-data/full_user_manual/SP2-2022.pdf#page=611",
    pages: { tires: 658, exterior: 708, interior: 714 } },
  { id: "solaris", brand: "Hyundai", name: "Hyundai Solaris HCR", years: "с 2017 года", version: "1,4 или 1,6 л, бензин",
    maintenance: hyundai + "/assets/pdf/maintenance/maintenance-solaris.pdf#page=1",
    manual: hyundai + "/storage/manual/62020e95e3cf9_file.pdf#page=358",
    pages: { tires: 397, exterior: 440, interior: 447 } },
  { id: "creta", brand: "Hyundai", name: "Hyundai Creta II", years: "с 2021 года",
    maintenance: hyundai + "/media/warranty/NewCreta.pdf#page=10",
    manual: hyundai + "/storage/manual/61a0e3c7a55fa_file.PDF#page=571",
    pages: { tires: 615, exterior: 650, interior: 657 } },
  { id: "tucson", brand: "Hyundai", name: "Hyundai Tucson NX4", years: "с 2021 года",
    maintenance: tucson + "#page=626",
    manual: tucson + "#page=617",
    pages: { tires: 663, exterior: 698, interior: 704 } }
];
