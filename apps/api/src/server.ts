import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { z } from "zod";
import { recognize, type RecognitionConfig } from "./recognize";
export interface ServerConfig {
  webRoot: string;
  password?: string;
  publicOrigin?: string;
  production?: boolean;
  recognition?: RecognitionConfig;
  detector?: typeof recognize;
}
const requestSchema = z.object({
  photoId: z.string().uuid(),
  image: z.string().max(12000000),
});
export function validImage(image: string) {
  const match = image.match(
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/,
  );
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length < 32 || bytes.length > 8500000) return false;
  if (match[1] === "jpeg")
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (match[1] === "png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  );
}
export function createAppServer(config: ServerConfig) {
  if (
    config.production &&
    (!config.password || !config.publicOrigin?.startsWith("https://"))
  )
    throw new Error("Producción requiere APP_PASSWORD y PUBLIC_ORIGIN HTTPS");
  const sessions = new Map<string, number>();
  const attempts = new Map<string, { count: number; reset: number }>();
  let active = 0;
  const limited = (key: string, max: number) => {
    const now = Date.now();
    for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
    const item = attempts.get(key) ?? { count: 0, reset: now + 3600000 };
    item.count++;
    attempts.set(key, item);
    return item.count > max;
  };
  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    const json = (status: number, value: unknown) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(value));
    };
    const origin = config.publicOrigin ?? `http://${req.headers.host}`;
    if (req.headers.origin && req.headers.origin !== origin) {
      json(403, { error: "Origen no autorizado" });
      return;
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const now = Date.now();
    for (const [key, expiry] of sessions)
      if (expiry < now) sessions.delete(key);
    const session = req.headers.cookie?.match(
      /(?:^|;\s*)rally_session=([a-f0-9]+)/,
    )?.[1];
    const authenticated =
      !config.password || !!(session && sessions.has(session));
    async function body(max: number) {
      let bytes = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        const b = Buffer.from(chunk);
        bytes += b.length;
        if (bytes > max) throw new Error("PAYLOAD_LIMIT");
        chunks.push(b);
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
    try {
      if (req.method === "GET" && url.pathname === "/api/status") {
        json(200, {
          authenticated,
          requiresLogin: !!config.password,
          detectionAvailable: !!config.recognition?.key,
        });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/session") {
        if (limited(`login:${req.socket.remoteAddress}`, 20)) {
          json(429, {
            error: "Demasiados intentos. Espera antes de volver a intentarlo.",
          });
          return;
        }
        const data = await body(2048);
        const a = Buffer.from(String(data.password ?? ""));
        const b = Buffer.from(config.password ?? "");
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          json(401, { error: "Contraseña incorrecta" });
          return;
        }
        const token = randomBytes(32).toString("hex");
        sessions.set(token, Date.now() + 12 * 3600000);
        res.setHeader(
          "Set-Cookie",
          `rally_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${config.production ? "; Secure" : ""}`,
        );
        json(200, { ok: true });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/detect") {
        if (!authenticated) {
          json(401, { error: "Inicia sesión para analizar fotos" });
          return;
        }
        if (!config.recognition?.key) {
          json(503, {
            error:
              "El reconocimiento aún no está disponible. Puedes guardar la foto y añadir puntos manualmente.",
          });
          return;
        }
        if (req.headers["content-type"] !== "application/json") {
          json(415, { error: "Formato de solicitud no válido" });
          return;
        }
        if (
          active >= 2 ||
          limited(`scan:${session ?? req.socket.remoteAddress}`, 30)
        ) {
          json(429, {
            error: "Límite de análisis alcanzado. Inténtalo más tarde.",
          });
          return;
        }
        const parsed = requestSchema.safeParse(await body(12000000));
        if (!parsed.success || !validImage(parsed.data.image)) {
          json(400, {
            error: "Imagen no válida. Usa una foto JPEG, PNG o WebP.",
          });
          return;
        }
        active++;
        try {
          const result = await (config.detector ?? recognize)(
            parsed.data.image,
            parsed.data.photoId,
            config.recognition,
          );
          json(200, result);
        } catch (e) {
          json(502, {
            error:
              e instanceof z.ZodError
                ? "La lectura no tiene un formato verificable. Repite con una zona más pequeña."
                : (e as Error).message,
          });
        } finally {
          active--;
        }
        return;
      }
      if (url.pathname.startsWith("/api/")) {
        json(404, { error: "No encontrado" });
        return;
      }
      if (req.method !== "GET") {
        json(405, { error: "Método no permitido" });
        return;
      }
      const root = resolve(config.webRoot);
      const path = resolve(
        root,
        "." +
          decodeURIComponent(
            url.pathname === "/" ? "/index.html" : url.pathname,
          ),
      );
      if (!path.startsWith(root + sep)) {
        json(403, { error: "Ruta no válida" });
        return;
      }
      let data: Buffer;
      try {
        data = await readFile(path);
      } catch {
        json(404, {
          error: "Archivo no encontrado. Compila la web antes de arrancar.",
        });
        return;
      }
      const mime: Record<string, string> = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".webmanifest": "application/manifest+json",
        ".wasm": "application/wasm",
        ".gz": "application/gzip",
      };
      res.writeHead(200, {
        "Content-Type": mime[extname(path)] ?? "application/octet-stream",
        "Cache-Control": url.pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      });
      res.end(data);
    } catch (e) {
      json((e as Error).message === "PAYLOAD_LIMIT" ? 413 : 400, {
        error:
          (e as Error).message === "PAYLOAD_LIMIT"
            ? "La imagen es demasiado grande"
            : "Solicitud no válida",
      });
    }
  });
}
