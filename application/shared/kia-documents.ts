const cdn = "https://cdn.kia.ru";

export const kiaModels = [
  { id: "rio", name: "Kia Rio FB PE", years: "2021–2023", engine: "1,4 л, 6 МТ, передний привод",
    maintenance: cdn + "/site-data/pdf/maintenance_grid/kia-maintenance_schedule-f936f8b60af97743925d036557700e82.pdf#page=1",
    manual: cdn + "/aftersale-data/full_user_manual/FB_PE-2021.pdf#page=1",
    pages: { tires: 474, exterior: 542, interior: 548 } },
  { id: "sportage", name: "Kia Sportage QLe FL", years: "2019–2021", engine: "2,0 л, 6 АТ, полный привод",
    maintenance: cdn + "/site-data/pdf/maintenance_grid/kia-maintenance_schedule-789162be95feee4aa1210332647c3481.pdf#page=1",
    manual: cdn + "/aftersale-data/full_user_manual/QLe-2019.pdf#page=17",
    pages: { tires: 693, exterior: 759, interior: 766 } },
  { id: "sorento", name: "Kia Sorento Prime UM PE", years: "2018–2020", engine: "2,2 л, дизель, 8 АТ, полный привод",
    maintenance: cdn + "/aftersale-data/pdf/maintenance_grid/kia-maintenance_schedule-99556ce1c342f46dca4c24f9647d0621.pdf#page=1",
    manual: cdn + "/aftersale-data/full_user_manual/UM-18_OM.pdf#page=581",
    pages: { tires: 650, exterior: 710, interior: 715 } }
] as const;
