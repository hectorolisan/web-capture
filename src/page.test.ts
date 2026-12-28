// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preparePage, restorePage, showScreen } from "./page";

const VIEW = 100;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "performance"] });
  document.body.innerHTML = `
    <header id="header" style="position: fixed; color: red"></header>
    <nav id="nav" style="position: sticky; top: 0"></nav>
    <img id="lazy" loading="lazy" />
    <div id="chat" style="position: fixed"></div>`;
  $("chat").getBoundingClientRect = () => ({ top: 80 }) as DOMRect;
  let scroll = 0;
  vi.stubGlobal("scrollTo", ({ top }: { top: number }) => (scroll = top));
  Object.defineProperties(window, {
    scrollY: { configurable: true, get: () => scroll },
    devicePixelRatio: { configurable: true, value: 2 },
  });
  Object.defineProperties(document.documentElement, {
    clientHeight: { configurable: true, value: VIEW },
    scrollHeight: { configurable: true, value: 250 },
  });
  document.getAnimations = () => [];
  window.scrollTo({ top: 30 });
});

afterEach(() => {
  restorePage();
  vi.useRealTimers();
});

async function prepare() {
  const page = preparePage();
  await vi.runAllTimersAsync();
  return page;
}

it("covers the page to the last pixel with overlapping screens", async () => {
  document.title = "Hola";
  expect(await prepare()).toEqual({ title: "Hola", screens: 3, lastTop: 300 });
  expect([0, 1, 2].map(showScreen)).toEqual([0, 198, 300]);
});

it("shows fixed elements once: headers first, bottom ones last", async () => {
  await prepare();
  const visible = [0, 1, 2].map((index) => {
    showScreen(index);
    return ["header", "chat"].filter((id) => $(id).style.opacity !== "0");
  });
  expect(visible).toEqual([["header"], [], ["chat"]]);
  expect($("nav").style.position).toBe("relative");
});

it("loads lazy content and hides the scroll from the page", async () => {
  const onScroll = vi.fn();
  document.addEventListener("scroll", onScroll);
  await prepare();
  expect($<HTMLImageElement>("lazy").loading).toBe("eager");
  document.dispatchEvent(new Event("scroll"));
  expect(onScroll).not.toHaveBeenCalled();
  restorePage();
  document.dispatchEvent(new Event("scroll"));
  expect(onScroll).toHaveBeenCalledOnce();
});

it("leaves the page as it was, also when nobody asks for it", async () => {
  await prepare();
  showScreen(1);
  vi.advanceTimersByTime(10_000);
  expect($("header").style.cssText).toBe("position: fixed; color: red;");
  expect($("nav").style.position).toBe("sticky");
  expect(window.scrollY).toBe(30);
  expect(document.adoptedStyleSheets).toHaveLength(0);
  expect(() => showScreen(0)).toThrow();
});
