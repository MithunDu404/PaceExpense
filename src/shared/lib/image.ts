/** A photo as a JPEG data URL no larger than `maxSide` on its long edge:
 * small enough to send quickly, sharp enough to read a receipt. */
export async function imageToDataUrl(file: Blob, maxSide = 1600, quality = 0.82): Promise<string> {
    let bitmap: ImageBitmap;
    try {
        bitmap = await createImageBitmap(file);
    } catch (err) {
        throw new Error(`This image can't be opened here (${err instanceof Error ? err.message : String(err)}). Try a JPEG or PNG, or a screenshot.`, { cause: err });
    }
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error("The browser couldn't prepare the image.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', quality);
}
