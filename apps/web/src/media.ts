export async function decodePhoto(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(
          new Error("No se puede abrir esta imagen. Prueba con JPEG o PNG."),
        );
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function preparePhoto(file: Blob): Promise<Blob> {
  if (file.size > 35 * 1024 * 1024)
    throw new Error("La foto supera 35 MB. Recorta la zona de coordenadas.");
  const img = await decodePhoto(file);
  const ratio = Math.min(
    1,
    4096 / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * ratio);
  canvas.height = Math.round(img.naturalHeight * ratio);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error("No se pudo preparar la foto")),
      "image/png",
    ),
  );
}
export async function dataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("No se pudo leer la foto"));
    r.readAsDataURL(blob);
  });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
