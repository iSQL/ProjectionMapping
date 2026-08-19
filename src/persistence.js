// Scene persistence. A scene is one named layout — quads, objects, figures,
// backgrounds, plane topology — and the library holds all of them under a
// single localStorage key, with a pointer at the one being edited.

const KEY = 'projmap.scenes';
const LEGACY_KEY = 'projmap.profile';
const VERSION = 5;
const PAYLOAD_VERSION = 4;

// Budget the meter measures against, not a limit the browser enforces:
// localStorage quotas differ (Safari is around 5MB, Chrome and Firefox allow
// roughly 10MiB), so this is the smallest one worth designing for. Usage is
// counted in UTF-16 code units, where a character costs two bytes.
// Backgrounds and photos are stored as data URLs, which is where it goes.
export const BUDGET_BYTES = 5 * 1024 * 1024;

export function buildPayload(engine2d, engine3d, mode) {
  return {
    version: PAYLOAD_VERSION,
    mode,
    ...engine2d.getLayout(),
    ...engine3d.getLayout(),
  };
}

export function applyProfile(payload, engine2d, engine3d) {
  if (!payload) return;
  engine2d.setLayout(payload);
  engine3d.setLayout(payload);
}

export function isPayload(payload) {
  return !!payload && typeof payload === 'object' && !!payload.version;
}

// ---- the library -----------------------------------------------------------

let nextId = 1;

export function newSceneId() {
  return `s${Date.now().toString(36)}${(nextId++).toString(36)}`;
}

export function emptyLibrary() {
  return { version: VERSION, activeId: null, scenes: [] };
}

// Reads the library, migrating a single pre-scenes profile into scene one so
// an existing layout survives the upgrade.
export function loadLibrary() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const lib = JSON.parse(raw);
      if (lib?.version === VERSION && Array.isArray(lib.scenes)) return lib;
    }
  } catch {
    // fall through to the legacy read
  }
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (legacy?.version === PAYLOAD_VERSION) {
      const id = newSceneId();
      return { version: VERSION, activeId: id, scenes: [{ id, name: 'SCENE 1', payload: legacy }] };
    }
  } catch {
    // no usable legacy profile either
  }
  return null;
}

export function saveLibrary(lib) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false;
  }
}

export function activeScene(lib) {
  return lib.scenes.find((s) => s.id === lib.activeId) ?? lib.scenes[0] ?? null;
}

// A name no existing scene is using, so the list never shows two the same.
export function uniqueName(lib, base) {
  const taken = new Set(lib.scenes.map((s) => s.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// ---- storage accounting ----------------------------------------------------

export function storageUsage() {
  let chars = 0;
  try {
    for (const key of Object.keys(localStorage)) {
      chars += key.length + (localStorage.getItem(key)?.length ?? 0);
    }
  } catch {
    return { used: 0, total: BUDGET_BYTES, ratio: 0 };
  }
  const used = chars * 2;
  return { used, total: BUDGET_BYTES, ratio: Math.min(1, used / BUDGET_BYTES) };
}

// What a payload contains, for the import confirmation.
export function describeProfile(payload) {
  const objects =
    (payload?.s2d?.objects?.length ?? 0) +
    (payload?.s3d ?? []).reduce((n, s) => n + (s?.objects?.length ?? 0), 0);
  const figures =
    (payload?.runners2d?.length ?? 0) + (payload?.runners3d?.length ?? 0);
  return { objects, figures, mode: payload?.mode ?? '2d' };
}

// One-line summary under a scene's name in the list.
export function describeScene(scene) {
  const { objects, figures, mode } = describeProfile(scene.payload);
  const images =
    (scene.payload?.s2d?.bg ? 1 : 0) +
    (scene.payload?.s3d ?? []).filter((s) => s?.bg).length;
  const parts = [
    mode.toUpperCase(),
    `${objects} object${objects === 1 ? '' : 's'}`,
    `${figures} figure${figures === 1 ? '' : 's'}`,
  ];
  if (images) parts.push(`${images} image${images === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
