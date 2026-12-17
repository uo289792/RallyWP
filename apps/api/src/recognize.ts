import {
  readingSchema,
  readingJsonSchema,
  extractionPrompt,
  compareReadings,
  type Reading,
} from "@rallywp/recognition";
export interface RecognitionConfig {
  key: string;
  model: string;
  verifyModel?: string;
  fetcher?: typeof fetch;
}
export async function readImage(
  image: string,
  config: RecognitionConfig,
  second = false,
): Promise<Reading> {
  const response = await (config.fetcher ?? fetch)(
    "https://api.openai.com/v1/responses",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.key}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: second ? (config.verifyModel ?? config.model) : config.model,
        store: false,
        instructions:
          extractionPrompt +
          (second
            ? " Realiza una lectura independiente, revisa especialmente el número rodeado, los decimales y los hemisferios de cada bloque."
            : ""),
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Transcribe los bloques de coordenadas de esta foto. No hay resultados previos que debas seguir.",
              },
              { type: "input_image", image_url: image, detail: "high" },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "roadbook_coordinates",
            strict: true,
            schema: readingJsonSchema,
          },
        },
        max_output_tokens: 12000,
      }),
    },
  );
  if (!response.ok)
    throw new Error(
      `El servicio de reconocimiento no pudo completar la lectura (${response.status}).`,
    );
  const data = (await response.json()) as {
    status?: string;
    output?: { content?: { type: string; text?: string }[] }[];
  };
  if (data.status !== "completed")
    throw new Error("Lectura incompleta. Repite con una zona más pequeña.");
  const content = data.output?.flatMap((o) => o.content ?? []);
  if (content?.some((c) => c.type === "refusal"))
    throw new Error("El servicio no pudo analizar esta imagen.");
  const text = content
    ?.filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
  if (!text) throw new Error("La lectura no contiene resultados.");
  return readingSchema.parse(JSON.parse(text));
}
export async function recognize(
  image: string,
  photoId: string,
  config: RecognitionConfig,
) {
  const [a, b] = await Promise.all([
    readImage(image, config),
    readImage(image, config, true),
  ]);
  return compareReadings(a, b, photoId);
}
