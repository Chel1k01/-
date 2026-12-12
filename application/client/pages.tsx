import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import "../../base.css";
import "../../home.css";
import { AboutService } from "./AboutService";
import { CustomerFooter, CustomerHeader } from "./CustomerShell";
import { FaqPage } from "./FaqPage";
import { GarageHome } from "./GarageHome";
import { sampleServices } from "./pages-data";
import { usePageSeo } from "./PageSeo";
import { PartsShop, partsShopPath } from "./PartsShop";
import { BookingConditions, PrivacyInformation } from "./ServiceInformation";
import { ServiceConfigurator } from "./ServiceConfigurator";
import "./pages.css";

function Unavailable() {
  return <section className="page pages-unavailable">
    <h1>Раздел полной версии сайта</h1>
    <p>На учебной витрине можно изучить услуги, сравнить запчасти и посмотреть, как устроен автосервис.</p>
    <Link to="/uslugi/">Услуги и цены</Link>
  </section>;
}

function CatalogPreview() {
  const { search } = useLocation();
  const view = new URLSearchParams(search).get("view");
  return view && view !== "catalog" ? <Unavailable /> : <PartsShop viewer={null} />;
}

function PagesApp() {
  const { pathname, search, hash } = useLocation();
  usePageSeo(pathname, search);
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  return <>
    <CustomerHeader viewer={null} onLogout={() => undefined} />
    <main>
      <div className="public-content public-content--garage">
        <aside className="pages-notice" aria-label="Режим работы сайта">
          Учебная витрина. Запись, заказы и CRM работают в полной версии АвтоКонтура.
        </aside>
        <Routes>
          <Route path="/" element={<GarageHome entries={sampleServices} viewer={null} />} />
          <Route path="/uslugi/" element={<ServiceConfigurator entries={sampleServices} viewer={null} full />} />
          <Route path="/ceny/" element={<Navigate to={{ pathname: "/uslugi/", hash, search }} replace />} />
          <Route path={partsShopPath} element={<CatalogPreview />} />
          <Route path="/faq/" element={<FaqPage />} />
          <Route path="/o-servise/" element={<AboutService viewer={null} />} />
          <Route path="/kontakty/" element={<Navigate to="/#kontakty" replace />} />
          <Route path="/usloviya-zapisi/" element={<BookingConditions />} />
          <Route path="/politika-konfidencialnosti/" element={<PrivacyInformation />} />
          <Route path="*" element={<Unavailable />} />
        </Routes>
      </div>
    </main>
    <CustomerFooter homeCatalogReady={pathname === "/"} />
  </>;
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}><PagesApp /></BrowserRouter>
);
