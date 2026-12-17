import { it, expect, vi } from "vitest";
import {
  readingSchema,
  compareReadings,
  type Reading,
} from "@rallywp/recognition";
import { readImage, recognize } from "../apps/api/src/recognize";
const reading: Reading = {
  points: [
    {
      number: 35,
      noteNumber: 136,
      latitudeText: "30°42.987'N",
      longitudeText: "4°21.292'W",
      rawText: "35 30°42.987'N 4°21.292'W",
      quality: "clear",
      box: { x: 700, y: 200, width: 150, height: 60 },
    },
    {
      number: null,
      noteNumber: 137,
      latitudeText: "30°42.873'N",
      longitudeText: "4°20.529'W",
      rawText: "30°42.873 N / 4°20.529 W",
      quality: "clear",
      box: { x: 700, y: 360, width: 150, height: 60 },
    },
  ],
  warnings: [],
};
it("dos lecturas iguales siguen exigiendo revisión y no convierten una nota en WP", () => {
  const result = compareReadings(reading, reading, "photo");
  expect(result.drafts.every((p) => !p.verified)).toBe(true);
  expect(result.drafts[1].number).toBeNull();
  expect(result.drafts[1].issues.join()).toContain("nota 137");
});
it("una discrepancia de un dígito se muestra sin corregirla silenciosamente", () => {
  const other = structuredClone(reading);
  other.points[0].latitudeText = "30°42.937'N";
  const p = compareReadings(reading, other, "photo").drafts[0];
  expect(p.latitudeText).toBe(reading.points[0].latitudeText);
  expect(p.issues.join()).toContain("42.937");
});
it("conserva bloques encontrados solo por la segunda lectura y avisa de omisiones", () => {
  const result = compareReadings(
    { points: [], warnings: [] },
    reading,
    "photo",
  );
  expect(result.drafts).toHaveLength(2);
  expect(result.warnings.join()).toContain("distinto número");
});
it("rechaza resultados mal formados", () => {
  expect(() => readingSchema.parse({ points: [{ number: 35 }] })).toThrow();
});
it("envía imágenes con detalle alto, esquema estricto, sin almacenar y realiza dos solicitudes aisladas", async () => {
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          status: "completed",
          output: [
            {
              content: [{ type: "output_text", text: JSON.stringify(reading) }],
            },
          ],
        }),
        { status: 200 },
      ),
  );
  const result = await recognize("data:image/jpeg;base64,abc", "photo", {
    key: "test",
    model: "test-model",
    fetcher: fetcher as typeof fetch,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const call of fetcher.mock.calls as unknown as [string, RequestInit][]) {
    const body = JSON.parse(String(call[1].body));
    expect(body.store).toBe(false);
    expect(body.text.format.strict).toBe(true);
    expect(body.input[0].content[1].detail).toBe("high");
  }
  expect(result.drafts).toHaveLength(2);
});
it("no acepta una respuesta truncada como una detección válida", async () => {
  await expect(
    readImage("x", {
      key: "test",
      model: "test",
      fetcher: (async () =>
        new Response(
          JSON.stringify({ status: "incomplete", output: [] }),
        )) as typeof fetch,
    }),
  ).rejects.toThrow("incompleta");
});
it("no acepta una negativa del proveedor como lista vacía", async () => {
  await expect(
    readImage("x", {
      key: "test",
      model: "test",
      fetcher: (async () =>
        new Response(
          JSON.stringify({
            status: "completed",
            output: [{ content: [{ type: "refusal" }] }],
          }),
        )) as typeof fetch,
    }),
  ).rejects.toThrow("no pudo analizar");
});
