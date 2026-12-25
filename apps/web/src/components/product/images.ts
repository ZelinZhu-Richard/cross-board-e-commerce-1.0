/** Catalogue pictures come from an image service that crops on request; uploaded files have one size. */
export const imageAt = (url: string, width: number, height = width) => url.replace(/([?&])w=\d+&h=\d+/, `$1w=${width}&h=${height}`);
export const srcSetOf = (url: string, widths: number[], ratio = 1) => (imageAt(url, 1) === url ? undefined : widths.map((w) => `${imageAt(url, w, Math.round(w * ratio))} ${w}w`).join(', '));
