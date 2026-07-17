// Profile persistence: serialize the full layout (2D quad + obstacle rects +
// 3D camera/box) into one localStorage JSON payload; auto-load on startup.

const KEY = 'projmap.profile';
const VERSION = 4;

export function saveProfile(engine2d, engine3d, mode) {
  const payload = {
    version: VERSION,
    mode,
    ...engine2d.getLayout(),
    ...engine3d.getLayout(),
  };
  localStorage.setItem(KEY, JSON.stringify(payload));
  return payload;
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    if (payload?.version !== VERSION) return null;
    return payload;
  } catch {
    return null;
  }
}

export function applyProfile(payload, engine2d, engine3d) {
  if (!payload) return;
  engine2d.setLayout(payload);
  engine3d.setLayout(payload);
}
