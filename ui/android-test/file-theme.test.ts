// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { expect, it } from "vitest";

const isDark = (color: string) =>
  color
    .match(/\d+/gu)!
    .slice(0, 3)
    .every((channel) => Number(channel) < 128);

it.skipIf(!existsSync(chromium.executablePath()))(
  "follows system theme changes without losing the open Android Files dialog or selection",
  async () => {
    const browser = await chromium.launch({ channel: "chromium" });
    try {
      const page = await browser.newPage({ colorScheme: "light" });
      const socket = "ws://127.0.0.1:12345/files/abc";
      await page.route("http://127.0.0.1/**", async (route) => {
        const { pathname } = new URL(route.request().url());
        await route.fulfill({
          path: join("dist/android-files/main", pathname),
        });
      });
      const replies: Record<string, unknown> = {
        info: {
          root: "/project",
          model: "Pixel",
          serial: "one",
          applicationId: "org.example",
        },
        status: "running",
        list: [{ name: "notes.txt", kind: "file", size: 42, modified: 0 }],
      };
      await page.routeWebSocket(socket, (ws) => {
        ws.onMessage((data) => {
          const { id, action } = JSON.parse(String(data));
          ws.send(JSON.stringify({ id, value: replies[action] }));
        });
      });
      await page.goto("http://127.0.0.1/index.html#" + socket);
      const pane = page.getByRole("region", { name: "This computer" });
      const file = pane.getByRole("checkbox", { name: "Select notes.txt" });
      await file.check();
      await pane.getByRole("button", { name: "New folder" }).click();
      const name = page.getByRole("textbox", { name: "Name" });
      await name.fill("reports");

      for (const colorScheme of ["light", "dark", "light"] as const) {
        await page.emulateMedia({ colorScheme });
        for (const selector of [
          'section[aria-label="This computer"]',
          'section[aria-label="Android storage"]',
          'section[aria-label="This computer"] input[aria-label="Path"]',
          ".entry.selected",
          '[role="dialog"]',
          '[role="dialog"] pre',
          '[role="dialog"] input',
        ]) {
          const { background, text } = await page
            .locator(selector)
            .evaluate((element) => {
              const style =
                element.ownerDocument.defaultView!.getComputedStyle(element);
              return { background: style.backgroundColor, text: style.color };
            });
          expect(isDark(background), selector + " background").toBe(
            colorScheme === "dark",
          );
          expect(isDark(text), selector + " text").toBe(
            colorScheme === "light",
          );
        }
        expect(await name.inputValue()).toBe("reports");
      }
      await page.getByRole("button", { name: "Cancel" }).click();
      expect(await file.isChecked()).toBe(true);
    } finally {
      await browser.close();
    }
  },
);
