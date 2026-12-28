import { expect, it, vi } from "vitest";
import { release } from "./capture";

vi.mock("./capture", () => ({ release: vi.fn() }));

it("releases the tab when the popup closes", async () => {
  const onConnect = vi.fn();
  vi.stubGlobal("chrome", { runtime: { onConnect: { addListener: onConnect } } });
  await import("./background");

  const openAndClose = (name: string) => {
    const onDisconnect = vi.fn();
    onConnect.mock.lastCall![0]({ name, onDisconnect: { addListener: onDisconnect } });
    onDisconnect.mock.lastCall?.[0]();
  };
  openAndClose("nope");
  expect(release).not.toHaveBeenCalled();
  openAndClose("7");
  expect(release).toHaveBeenCalledWith(7);
});
