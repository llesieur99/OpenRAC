// Exercise the real iOS WebKit bridge with a synthetic catalogue and no game files.
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { expect, it } from "vitest";

it("opens Files from the mobile shelf and hands the selected ISO to UIKit", async () => {
  const server = await createServer({
    configFile: "vite.config.ts",
    logLevel: "error",
    server: { port: 0, strictPort: false },
  });

  await server.listen();
  const browser = await chromium.launch({
    executablePath: import.meta.env.OPENRAC_E2E_CHROMIUM as string | undefined,
  });

  try {
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 1194, height: 834 },
    ]) {
      const page = await browser.newPage({ viewport });
      const errors: string[] = [];
      const calls: string[] = [];

      page.on("pageerror", (e) => errors.push(e.message));
      await page.exposeFunction("recordCall", (name: string) => calls.push(name));
      // Import through the page's Vite server, outside Vitest's SSR transform.
      await page.addInitScript('window.loadMock = () => import("/src/lib/mock.ts")');
      await page.addInitScript(() => {
        const host = window as typeof window & {
          loadMock: () => Promise<typeof import("../src/lib/mock")>;
          recordCall: (name: string) => Promise<void>;
          __openracReply: (id: number, ok: boolean, value: unknown) => void;
        };
        let cancel = true;

        async function postMessage(request: {
          id: number;
          command: string;
          args: Record<string, unknown>;
        }) {
          const { id, command, args } = request;

          await host.recordCall(command);
          const { mockCall } = await host.loadMock();
          let result: unknown;

          if (command === "dialog_open") {
            result = cancel ? null : "openrac-selection://test/disc.iso";
            cancel = false;
          } else if (command === "scan_discs" && location.search.includes("existingISO")) {
            result = {
              found: [{ game: "rac1", version: "rac1/ntsc", path: "openrac-installed://disc.iso" }],
              choices: [],
            };
          } else if (command === "install_game") {
            await host.recordCall(String(args.image));
            result = { id: 1, title: "Setup", command: "Setup", output: null, detached: false };
          } else if (command === "install_places" || command === "put_game") {
            host.__openracReply(id, false, "No drive picker on iOS");

            return;
          } else {
            result = await mockCall(command, args);
            if (command === "app_info")
              Object.assign(result as object, {
                platform: "ios",
                capabilities: { folderScan: false, mods: false, updates: false },
              });
          }

          host.__openracReply(id, true, result);
        }

        Object.assign(window, {
          __OPENRAC_IOS__: true,
          webkit: { messageHandlers: { openrac: { postMessage } } },
        });
      });
      await page.goto(
        (server.resolvedUrls?.local[0] ?? "") + "?fresh&latest&version=rac1/ntsc&page=library",
      );
      const setup = page.locator('html[data-platform="ios"] .acts .go');

      await setup.waitFor({ timeout: 10000 });
      expect(await setup.innerText()).toMatch(/setup from your disc/i);
      await setup.click();
      await page.waitForFunction(() => document.querySelector(".acts .go:not(:disabled)"));
      await expect.poll(() => calls.includes("dialog_open")).toBe(true);
      expect(calls).not.toContain("install_game");
      await setup.click();
      await expect.poll(() => calls.includes("openrac-selection://test/disc.iso")).toBe(true);
      expect(calls.filter((c) => c === "install_game")).toHaveLength(1);
      expect(calls).not.toContain("install_places");
      expect(calls).not.toContain("put_game");
      calls.length = 0;
      await page.goto(page.url() + "&existingISO");
      await page.getByRole("button", { name: /prepare existing iso/i }).click({ timeout: 10000 });
      await expect.poll(() => calls.includes("openrac-installed://disc.iso")).toBe(true);
      expect(calls).not.toContain("dialog_open");
      expect(errors).toEqual([]);
      await page.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
});
