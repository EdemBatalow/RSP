/** Подготовка загруженного фото крыши: уменьшение и перекодирование. */

const MAX_SIDE = 1600;
const QUALITY = 0.82;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * Уменьшает изображение до 1600 px по большей стороне и кодирует в JPEG.
 * Фото с телефона весит 4–8 МБ — на канве это лишняя нагрузка, а для раскладки
 * панелей такого разрешения более чем достаточно.
 */
export function prepareImage(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Файл не похож на изображение'));
      image.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
        const width = Math.round(image.width * scale);
        const height = Math.round(image.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Браузер не поддерживает работу с canvas'));
          return;
        }

        context.drawImage(image, 0, 0, width, height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', QUALITY), width, height });
      };
      image.src = String(reader.result);
    };

    reader.readAsDataURL(file);
  });
}

/** Приблизительный размер data URL в байтах. */
export function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.round((base64.length * 3) / 4);
}
