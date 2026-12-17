import { it, expect } from "vitest";
import {
  createAppServer,
  validImage,
  type ServerConfig,
} from "../apps/api/src/server";
async function serve(config: Partial<ServerConfig> = {}) {
  const server = createAppServer({ webRoot: "apps/web/dist", ...config });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return {
    url,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
it("sin clave no simula detección y conserva entrada manual disponible", async () => {
  const s = await serve();
  try {
    const status = await fetch(`${s.url}/api/status`).then((r) => r.json());
    expect(status.detectionAvailable).toBe(false);
    expect(
      (await fetch(`${s.url}/api/detect`, { method: "POST" })).status,
    ).toBe(503);
  } finally {
    await s.close();
  }
});
it("protege la API por sesión y rechaza orígenes ajenos", async () => {
  const s = await serve({
    password: "local-test-password",
    recognition: { key: "fake", model: "fake" },
  });
  try {
    expect(
      (await fetch(`${s.url}/api/detect`, { method: "POST" })).status,
    ).toBe(401);
    expect(
      (
        await fetch(`${s.url}/api/status`, {
          headers: { Origin: "https://other.invalid" },
        })
      ).status,
    ).toBe(403);
    const login = await fetch(`${s.url}/api/session`, {
      method: "POST",
      body: JSON.stringify({ password: "local-test-password" }),
    });
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie")).toContain("HttpOnly");
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    expect(
      (
        await fetch(`${s.url}/api/status`, { headers: { cookie } }).then((r) =>
          r.json(),
        )
      ).authenticated,
    ).toBe(true);
  } finally {
    await s.close();
  }
});
it("rechaza datos que no son una imagen aunque el MIME lo afirme", () => {
  expect(
    validImage(
      "data:image/jpeg;base64," +
        Buffer.from("x".repeat(100)).toString("base64"),
    ),
  ).toBe(false);
});
it("producción exige protección y HTTPS", () => {
  expect(() => createAppServer({ webRoot: ".", production: true })).toThrow(
    "APP_PASSWORD",
  );
});
