// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React from "react";
import { afterEach, it, expect, vi } from "vitest";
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
  await db.settings.clear();
});
it("introduce un punto manual y exige revisión antes del GPX; corregirlo vuelve a bloquear exportación", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            authenticated: true,
            requiresLogin: false,
            detectionAvailable: false,
          }),
        ),
    ),
  );
  render(<App />);
  await screen.findByText(/El OCR local es gratuito/);
  fireEvent.click(screen.getByText("Añadir manualmente"));
  fireEvent.change(screen.getByLabelText("Número manual"), {
    target: { value: "35" },
  });
  fireEvent.change(screen.getByLabelText("Latitud manual"), {
    target: { value: "30°42.987'N" },
  });
  fireEvent.change(screen.getByLabelText("Longitud manual"), {
    target: { value: "4°21.292'W" },
  });
  fireEvent.click(screen.getByText("Guardar para revisar"));
  await screen.findByRole("button", {
    name: "He comprobado el número, los dígitos y los hemisferios",
  });
  expect(
    (screen.getByRole("button", { name: "Exportar GPX" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(
    screen.getByText("He comprobado el número, los dígitos y los hemisferios"),
  );
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Exportar GPX",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false),
  );
  fireEvent.change(screen.getByLabelText("Latitud"), {
    target: { value: "30°42.993'N" },
  });
  expect(
    (screen.getByRole("button", { name: "Exportar GPX" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await waitFor(async () =>
    expect((await db.points.toArray())[0].verified).toBe(false),
  );
});
