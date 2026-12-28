// oxlint-disable unicorn/consistent-function-scoping
// These functions run inside the page: they must not use anything from outside themselves.

interface PageCapture {
  show: (index: number) => number;
  restore: () => void;
}

declare global {
  // lives in the extension's isolated world, the page cannot reach it
  var webCapture: PageCapture | undefined;
}

/** Loads the whole page, freezes it and returns how many screens it takes and where the last one starts. */
export async function preparePage(): Promise<{ title: string; screens: number; lastTop: number }> {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  // a covered window draws no frames: go on without them
  const frame = () => Promise.race([new Promise((resolve) => requestAnimationFrame(resolve)), wait(100)]);
  const jump = (left: number, top: number) => scrollTo({ left, top, behavior: "instant" });
  const root = document.scrollingElement ?? document.documentElement;
  const { scrollX, scrollY } = window;

  for (const lazy of document.querySelectorAll<HTMLImageElement | HTMLIFrameElement>("[loading=lazy]")) {
    lazy.loading = "eager";
  }

  // walk the page so content that appears on scroll loads; the deadline stops infinite feeds
  const deadline = performance.now() + 15_000;
  for (let top = 0; top < root.scrollHeight && performance.now() < deadline; top += root.clientHeight) {
    await frame();
    jump(0, top);
  }
  await frame();
  await frame();
  const images = [...document.images].map(
    (image) =>
      image.complete ||
      new Promise((resolve) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
      }),
  );
  await Promise.race([Promise.all(images), wait(5_000)]);

  jump(0, 0);
  await wait(300);
  const animations = document
    .getAnimations()
    .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
    .map((animation) => animation.finished);
  await Promise.race([Promise.allSettled(animations), wait(1_000)]);

  // from here on the page must not react to the scroll
  const stopScroll = (event: Event) => event.stopImmediatePropagation();
  addEventListener("scroll", stopScroll, true);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*, ::before, ::after { transition: none !important } html, body { scroll-snap-type: none !important }",
  );
  document.adoptedStyleSheets.push(sheet);

  const styles = new Map<HTMLElement, string>();
  const override = (element: HTMLElement, property: string, value: string) => {
    if (!styles.has(element)) styles.set(element, element.style.cssText);
    element.style.setProperty(property, value, "important");
  };
  // shortcut: shadow DOM is not searched, walk shadow roots if a site needs it
  const found = [...document.querySelectorAll<HTMLElement>("body, body *")].flatMap((element) => {
    if (!(element instanceof HTMLElement)) return [];
    const { position, backgroundAttachment } = getComputedStyle(element);
    return [{ element, position, backgroundAttachment }];
  });
  // offsetParent is null only when the element is fixed to the window
  const fixed = found
    .filter(({ element, position }) => position === "fixed" && !element.offsetParent)
    .map(({ element }) => ({ element, atBottom: element.getBoundingClientRect().top >= root.clientHeight / 2 }));
  for (const { element, position, backgroundAttachment } of found) {
    if (position === "sticky") {
      override(element, "position", "relative");
      override(element, "inset", "auto");
    }
    if (backgroundAttachment.includes("fixed")) override(element, "background-attachment", "scroll");
  }

  // one pixel of overlap hides the seams in PDF viewers
  const step = root.clientHeight - 1;
  const end = Math.max(0, root.scrollHeight - root.clientHeight);
  const last = Math.ceil(end / step);
  jump(0, end);
  const lastTop = Math.round(window.scrollY * devicePixelRatio);
  let timer = 0;
  globalThis.webCapture = {
    show(index) {
      // cancelling from the browser's debugging bar leaves nobody to call restore
      clearTimeout(timer);
      timer = window.setTimeout(() => globalThis.webCapture?.restore(), 10_000);
      jump(0, Math.min(index * step, end));
      // fixed elements show once: where the page starts or where it ends
      for (const { element, atBottom } of fixed) {
        if (index === (atBottom ? last : 0)) element.style.removeProperty("opacity");
        else override(element, "opacity", "0");
      }
      return Math.round(window.scrollY * devicePixelRatio);
    },
    restore() {
      clearTimeout(timer);
      removeEventListener("scroll", stopScroll, true);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((own) => own !== sheet);
      for (const [element, style] of styles) element.style.cssText = style;
      jump(scrollX, scrollY);
      globalThis.webCapture = undefined;
    },
  };
  return { title: document.title, screens: last + 1, lastTop };
}

/** Scrolls to a screen and returns its distance from the top of the page, in image pixels. */
export function showScreen(index: number) {
  if (!globalThis.webCapture) throw new Error("Page not prepared");
  return globalThis.webCapture.show(index);
}

export function restorePage() {
  globalThis.webCapture?.restore();
}
