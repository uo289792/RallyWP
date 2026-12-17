// @vitest-environment jsdom
import React from "react";
import { it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  CoordinateFields,
  splitCoordinate,
  joinCoordinate,
} from "../apps/web/src/coordinate-fields";
import { coordinate } from "@rallywp/domain";
afterEach(cleanup);
it("convierte GPX decimal a los tres bloques y conserva hemisferios y precisión", () => {
  for (const [text, axis] of [
    ["-4.3548666667", "lon"],
    ["30.7164500000", "lat"],
    ["-90.0000000000", "lat"],
  ] as const) {
    const parts = splitCoordinate(text, axis);
    expect(coordinate(joinCoordinate(parts), axis)).toBeCloseTo(
      coordinate(text, axis),
      7,
    );
  }
});
it("deja editar tres bloques, elegir Sur/Oeste y mostrar la coordenada completa sin teclear símbolos", () => {
  let latest = "";
  render(
    <CoordinateFields
      value="30°42.987'N"
      axis="lat"
      label="Latitud"
      onChange={(v) => (latest = v)}
    />,
  );
  fireEvent.change(screen.getByLabelText("Latitud: hemisferio"), {
    target: { value: "S" },
  });
  expect(latest).toBe("30°42.987'S");
  expect(screen.getByLabelText("Latitud completa").textContent).toBe(
    "30° 42.987′ S",
  );
});
