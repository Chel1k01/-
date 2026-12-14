export const publicPhone = import.meta.env.VITE_SERVICE_PHONE?.trim() || "+7 999 999-99-99";
const phoneDigits = publicPhone.replace(/[\s()-]/g, "");
export const phoneLink = /^\+?\d{7,15}$/.test(phoneDigits) ? `tel:${phoneDigits}` : null;
const defaultAddress = "Одинцово, Сосновая улица, 34";
const lat = "55.662891";
const lon = "37.291660";
export const publicAddress = import.meta.env.VITE_SERVICE_ADDRESS?.trim() || defaultAddress;
const defaultLocation = publicAddress === defaultAddress;
const mapSearch = { text: publicAddress, mode: "search" };
const mapCenter = defaultLocation ? { ll: `${lon},${lat}`, z: "16", pt: `${lon},${lat},pm2rdm` } : mapSearch;
const configuredEmbed = import.meta.env.VITE_SERVICE_MAP_EMBED_URL?.trim();
export const serviceMap = "/faq/#kak-nas-nayti";
export const serviceMapEmbed = configuredEmbed && /^https:\/\/yandex\.ru\/map-widget\//i.test(configuredEmbed)
  ? configuredEmbed : `https://yandex.ru/map-widget/v1/?${new URLSearchParams(mapCenter)}`;
export const serviceRoute = `https://yandex.ru/maps/?${new URLSearchParams({
  mode: "routes", rtext: defaultLocation ? `~${lat},${lon}` : `~${publicAddress}`, rtt: "auto"
})}`;
