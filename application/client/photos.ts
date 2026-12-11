export function readPhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 1_000_000) {
    return Promise.reject(new Error("Прикрепите JPEG или PNG размером до 1 МБ."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось открыть фото."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}
