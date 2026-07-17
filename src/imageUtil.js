// Image helpers: file picking (with downscaling so profiles stay small
// enough for localStorage) and a decode cache for data-URL images.

const cache = new Map();

// Returns a (possibly still-loading) HTMLImageElement for a data URL.
export function getImage(src) {
  let img = cache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    cache.set(src, img);
  }
  return img;
}

export function imageReady(img) {
  return img.complete && img.naturalWidth > 0;
}

// Open a file picker and resolve with a downscaled data URL (null if the
// user cancels). PNGs keep transparency; everything else becomes JPEG.
export function pickImage(maxDim = 1280) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    let changed = false;
    input.addEventListener('change', () => {
      changed = true;
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(
            file.type === 'image/png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', 0.85)
          );
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    // If the dialog is dismissed, `change` never fires; resolve on refocus.
    window.addEventListener(
      'focus',
      () => setTimeout(() => { if (!changed) resolve(null); }, 500),
      { once: true }
    );
    input.click();
  });
}
