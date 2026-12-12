type PageMetadata = { title: string; description: string };

const publicPages: Record<string, PageMetadata> = {
  "/": {
    title: "АвтоКонтур — автосервис Hyundai и Kia в Москве",
    description: "Диагностика, ТО и ремонт Hyundai и Kia в Москве. Посмотрите услуги и цены, подберите запчасти или запишитесь на обслуживание онлайн."
  },
  "/uslugi/": {
    title: "Услуги и цены автосервиса Hyundai и Kia — АвтоКонтур",
    description: "Прайс-лист на обслуживание, диагностику и ремонт Hyundai и Kia. Выберите работы и узнайте ориентировочную стоимость и длительность визита."
  },
  "/avtozapchasti/": {
    title: "Автозапчасти для Hyundai и Kia — АвтоКонтур",
    description: "Каталог запчастей для Hyundai и Kia. Поиск по названию и артикулу, оригинальные детали и аналоги, сравнение предложений поставщиков."
  },
  "/zapis/": {
    title: "Онлайн-запись в автосервис Hyundai и Kia — АвтоКонтур",
    description: "Запишитесь на диагностику, ТО или ремонт Hyundai и Kia в Москве. Подберите работы и выберите свободное время для визита."
  },
  "/faq/": {
    title: "FAQ об обслуживании и запчастях — АвтоКонтур",
    description: "Ответы на вопросы о записи в сервис, ремонте и покупке запчастей для Hyundai и Kia. Адрес сервиса, карта и форма обратной связи."
  },
  "/o-servise/": {
    title: "Об автосервисе и отзывы о ремонте Hyundai и Kia — АвтоКонтур",
    description: "Познакомьтесь с автосервисом Hyundai и Kia в Москве. Фотографии мастерской, отзывы клиентов и оценка обслуживания."
  },
  "/usloviya-zapisi/": {
    title: "Условия записи на обслуживание — АвтоКонтур",
    description: "Как проходит онлайн-запись в АвтоКонтур, когда подтверждается визит и как перенести или отменить заявку."
  },
  "/politika-konfidencialnosti/": {
    title: "Политика конфиденциальности — АвтоКонтур",
    description: "Какие персональные данные используются для записи, работы личного кабинета и заказов в АвтоКонтуре."
  }
};

const redirects = new Map([
  ["/ceny/", "/uslugi/"],
  ["/kontakty/", "/#kontakty"]
]);

const accountTitles = new Map([
  ["/vhod/", "Вход"],
  ["/kabinet/", "Личный кабинет"],
  ["/garazh/", "Мой гараж"],
  ["/otzyv/", "Оставить отзыв"]
]);

const shopTitles = new Map([
  ["cart", "Корзина"],
  ["checkout", "Оформление заказа"],
  ["garage", "Мой гараж"],
  ["orders", "Мои заказы"]
]);

const sharingImage = "/images/autocontour-social.jpg";
const siteName = "АвтоКонтур";
export const publicSeoPaths = Object.keys(publicPages);
export const privateSeoPaths = [
  ...accountTitles.keys(), "/ruchnaya-zapis/", "/zhurnal/", "/klienty/", "/kalendar/", "/otchety/", "/sotrudniki/",
  "/spravochniki/", "/instruktsii/", "/prays-list/", "/posty/", "/grafik-raboty/", "/zhurnal-deystviy/", "/import/",
  "/voprosy-klientov/", "/otzyvy-klientov/", "/magazin-crm/", "/magazin-crm/zakazy/", "/magazin-crm/zapchasti/",
  "/magazin-crm/postavshchiki/", "/magazin-crm/brendy/", "/magazin-crm/punkty-vydachi/", "/magazin-crm/zapchasti-dlya-smet/"
];
const knownSeoPaths = new Set([...publicSeoPaths, ...privateSeoPaths, ...redirects.keys()]);

type SeoTag = {
  name: "link" | "meta" | "title";
  attrs?: Record<string, string>;
  text?: string;
};

function normalizedPath(pathname: string) {
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

export function publicSeoRedirect(pathname: string) {
  return redirects.get(normalizedPath(pathname));
}

export function isSeoPagePath(pathname: string) {
  const path = normalizedPath(pathname);
  return knownSeoPaths.has(path) || /^\/(?:zakaz-naryad|istoriya)\/\d+\/$/.test(path);
}

type SeoOptions = { basePath?: string; demo?: boolean };

export function getPageSeo(url: URL, origin: string, { basePath = "/", demo = false }: SeoOptions = {}) {
  const path = normalizedPath(url.pathname);
  const redirect = redirects.get(path);
  const canonicalPath = redirect ? new URL(redirect, origin).pathname : path;
  const publicPage = publicPages[canonicalPath];
  const shopView = canonicalPath === "/avtozapchasti/" ? url.searchParams.get("view") : null;
  const privateShop = shopView && shopView !== "catalog";
  if (!publicPage || privateShop || (demo && path === "/zapis/")) {
    const section = privateShop ? shopTitles.get(shopView) : accountTitles.get(path);
    const title = section ? `${section} — ${siteName}` : privateShop ? publicPages["/avtozapchasti/"].title :
      demo ? `Учебная витрина — ${siteName}` : `${siteName} CRM`;
    return { title, robots: "noindex, nofollow" };
  }
  const siteRoot = new URL(basePath, origin);
  return {
    ...publicPage,
    title: demo ? publicPage.title + " · Учебная витрина" : publicPage.title,
    description: demo && path === "/" ? "Учебная витрина АвтоКонтура. Услуги для Hyundai и Kia, примеры карточек запчастей и сравнение предложений." : publicPage.description,
    canonical: new URL(canonicalPath.slice(1), siteRoot).href,
    image: new URL(sharingImage.slice(1), siteRoot).href
  };
}

export function pageSeoTags(url: URL, origin: string, options?: SeoOptions): SeoTag[] {
  const page = getPageSeo(url, origin, options);
  const tags: SeoTag[] = [{ name: "title", text: page.title }];
  if (!("description" in page)) return [...tags, { name: "meta", attrs: { name: "robots", content: page.robots } }];

  const social = {
    "og:type": "website",
    "og:site_name": siteName,
    "og:locale": "ru_RU",
    "og:title": page.title,
    "og:description": page.description,
    "og:url": page.canonical,
    "og:image": page.image,
    "og:image:type": "image/jpeg",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": "Kia Sorento в мастерской АвтоКонтур"
  };
  return [
    ...tags,
    { name: "meta", attrs: { name: "description", content: page.description } },
    { name: "link", attrs: { rel: "canonical", href: page.canonical } },
    ...Object.entries(social).map(([property, content]): SeoTag => ({ name: "meta", attrs: { property, content } }))
  ];
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);
}

export function renderSeoHtml(template: string, url: URL, origin: string, options?: SeoOptions) {
  const tags = pageSeoTags(url, origin, options).map(({ name, attrs = {}, text }) => {
    const attributes = Object.entries(attrs).map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join("");
    const opening = `<${name} data-seo${attributes}>`;
    return text === undefined ? opening : `${opening}${escapeHtml(text)}</${name}>`;
  });
  tags.push(`<meta name="site-origin" content="${escapeHtml(origin)}">`);
  if (url.pathname === "/") {
    const assetRoot = escapeHtml(options?.basePath ?? "/") + "images/";
    tags.push(
      `<link rel="preload" as="image" href="${assetRoot}sorento-workshop-mobile.webp" type="image/webp" media="(max-width: 740px)" fetchpriority="high">`,
      `<link rel="preload" as="image" href="${assetRoot}sorento-workshop.webp" type="image/webp" media="(width &gt; 740px)" fetchpriority="high">`
    );
  }
  return template.replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/, () => tags.join("\n    "));
}
