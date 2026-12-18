export class OcrPreparationError extends Error {}
export function createOcrPreparation(
  load: () => Promise<{
    prepareOffline: (report: (text: string) => void) => Promise<void>;
  }>,
) {
  let preparation: Promise<void> | undefined;
  return (report: (text: string) => void = () => {}) => {
    preparation ??= load()
      .then((local) => local.prepareOffline(report))
      .catch((error) => {
        preparation = undefined;
        throw new OcrPreparationError((error as Error).message);
      });
    return preparation;
  };
}
// La carga inicial y la cola comparten una única preparación del mismo motor.
export const ensureLocalReady = createOcrPreparation(
  () => import("./local-ocr"),
);
