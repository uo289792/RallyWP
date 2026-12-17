import { createAppServer } from "./server";
try {
  process.loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
const production = process.env.NODE_ENV === "production";
const host = process.env.HOST ?? "127.0.0.1";
if (host !== "127.0.0.1" && !process.env.APP_PASSWORD)
  throw new Error(
    "Configura APP_PASSWORD antes de exponer el servidor a la red",
  );
const server = createAppServer({
  webRoot: "apps/web/dist",
  password: process.env.APP_PASSWORD,
  production,
  publicOrigin: process.env.PUBLIC_ORIGIN || undefined,
  recognition: process.env.OPENAI_API_KEY
    ? {
        key: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
        verifyModel: process.env.OPENAI_VERIFY_MODEL || undefined,
      }
    : undefined,
});
server.requestTimeout = 120000;
server.listen(Number(process.env.PORT ?? 8788), host, () =>
  console.log(
    `RallyWP: http://${host}:${process.env.PORT ?? 8788}\nOCR local gratuito disponible. OpenAI opcional: ${process.env.OPENAI_API_KEY ? "configurado" : "sin configurar"}`,
  ),
);
