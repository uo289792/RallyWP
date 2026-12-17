// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React from "react";
import { it, expect, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { App } from "../apps/web/src/main";
import { db } from "../apps/web/src/db";
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await db.points.clear();
  await db.photos.clear();
  await db.projects.clear();
  await db.settings.clear();
});
it("permite editar y exportar sin validaciones; los archivos aíslan sus puntos", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}")),
  );
  render(<App />);
  const add = screen.getByRole("button", { name: "Añadir punto" });
  await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(add);
  fireEvent.change(await screen.findByLabelText("Latitud del punto 1"), {
    target: { value: "30°42.987'N" },
  });
  fireEvent.change(screen.getByLabelText("Longitud del punto 1"), {
    target: { value: "4°21.292'W" },
  });
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Exportar GPX",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  expect(
    screen.queryByText(
      "He comprobado el número, los dígitos y los hemisferios",
    ),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Nuevo archivo" }));
  await screen.findByText("Este archivo todavía no tiene puntos");
  expect(await db.points.count()).toBe(1);
  expect(await db.projects.count()).toBe(2);
});
