import { useEffect } from "react";
import { pageSeoTags } from "../shared/seo";
import { pagesDemo } from "./pages-mode";

const origin = document.querySelector<HTMLMetaElement>('meta[name="site-origin"]')?.content || window.location.origin;

export function usePageSeo(pathname: string, search: string) {
  useEffect(() => {
    const url = new URL(window.location.href);
    url.pathname = pathname;
    url.search = search;
    const tags = document.createDocumentFragment();
    for (const { name, attrs, text } of pageSeoTags(url, origin, { basePath: import.meta.env.BASE_URL, demo: pagesDemo })) {
      const element = document.createElement(name);
      element.setAttribute("data-seo", "");
      for (const [attribute, value] of Object.entries(attrs ?? {})) {
        element.setAttribute(attribute, value);
      }
      if (text !== undefined) element.textContent = text;
      tags.append(element);
    }
    document.head.querySelectorAll("[data-seo]").forEach(element => element.remove());
    document.head.append(tags);
  }, [pathname, search]);
}
