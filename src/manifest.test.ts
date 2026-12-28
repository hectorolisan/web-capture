import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "../public/manifest.json";

it("asks only for the permissions it needs", () => {
  expect(manifest.permissions).toEqual(["debugger", "downloads"]);
  const keys = Object.keys(manifest);
  for (const key of ["optional_permissions", "host_permissions", "content_scripts"]) expect(keys).not.toContain(key);
});

it("ships every icon it declares", () => {
  for (const icon of Object.values(manifest.icons)) expect(existsSync(`public/${icon}`), icon).toBe(true);
});
