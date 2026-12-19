/**
 * Client-side profile photo validation, square crop-resize, and JPEG compression
 * keeping output comfortably below Firestore's 140,000-char string ceiling.
 */
export async function compressProfilePhotoFile(file: File): Promise<string> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }

  const maxRawBytes = 12 * 1024 * 1024;
  if (file.size > maxRawBytes) {
    throw new Error('Selected photo is too large (max 12 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected photo.'));
      el.src = objectUrl;
    });

    const targetSize = 192;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const cropSize = Math.min(srcW, srcH);
    const offsetX = Math.max(0, Math.floor((srcW - cropSize) / 2));
    const offsetY = Math.max(0, Math.floor((srcH - cropSize) / 2));

    ctx.fillStyle = '#0B1B12';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(
      img,
      offsetX,
      offsetY,
      cropSize,
      cropSize,
      0,
      0,
      targetSize,
      targetSize
    );

    const qualities = [0.8, 0.68, 0.52];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= 130000) {
        return dataUrl;
      }
    }

    throw new Error('Could not compress this photo small enough. Try another image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
