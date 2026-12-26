import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  ComparisonChartMode,
  DEFAULT_SIMULATOR_STATE,
  SavedScenario,
  SimulatorState,
  ViewState,
} from '../types/simulator';

export type CloudSyncStatus = 'local' | 'loading' | 'saving' | 'synced' | 'error';

export interface CloudStateResult {
  exists: boolean;
  state?: SimulatorState;
  activeScenarioId?: string | null;
  activeScenarioName?: string | null;
  viewState?: Partial<ViewState>;
  clientUpdatedAt?: number;
}

/**
 * Validates and sanitizes a scenario document ID so it can never create an invalid
 * odd-segment Firestore path (e.g. empty string or containing '/').
 */
export function sanitizeScenarioId(id: string): string {
  const cleaned = (typeof id === 'string' ? id : '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  if (cleaned.length > 0) return cleaned;
  return `scn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Validates an ISO date string; falls back to current ISO timestamp if corrupted.
 */
export function sanitizeIsoTimestamp(value: unknown): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

/**
 * Recursively strips `undefined` object keys and replaces non-finite numbers
 * (`NaN`, `Infinity`, `-Infinity`) with `0` so Firestore `setDoc` never throws or persists `null` corruption.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val === undefined) continue;
    if (typeof val === 'number' && !Number.isFinite(val)) {
      output[key] = 0;
    } else if (val !== null && typeof val === 'object') {
      output[key] = sanitizeForFirestore(val);
    } else {
      output[key] = val;
    }
  }
  return output as T;
}

/**
 * Pure canonical check whether a guest user has modified simulator inputs away from defaults.
 */
export function hasNonDefaultLocalState(
  state: SimulatorState,
  normalize: (s: Partial<SimulatorState> | null) => SimulatorState
): boolean {
  try {
    const normalizedCurrent = normalize(state);
    const normalizedDefault = normalize(DEFAULT_SIMULATOR_STATE);
    return JSON.stringify(normalizedCurrent) !== JSON.stringify(normalizedDefault);
  } catch {
    return false;
  }
}

/**
 * Pure helper that merges local & cloud scenarios without overwriting existing cloud scenarios.
 * Returns the merged sorted list plus any local-only scenarios that can be uploaded to cloud.
 */
export function mergeLocalAndCloudScenarios(
  localScenarios: SavedScenario[],
  cloudScenarios: SavedScenario[],
  normalize: (s: Partial<SimulatorState> | null) => SimulatorState
): {
  merged: SavedScenario[];
  localOnlyToUpload: SavedScenario[];
} {
  const cloudById = new Map<string, SavedScenario>();
  const cloudFingerprints = new Set<string>();

  for (const s of cloudScenarios) {
    const safeId = sanitizeScenarioId(s.id);
    const chartMode =
      s.comparisonChartMode === 'realized' || s.comparisonChartMode === 'paper'
        ? s.comparisonChartMode
        : undefined;
    const normalized: SavedScenario = {
      id: safeId,
      name: s.name.trim(),
      savedAt: sanitizeIsoTimestamp(s.savedAt),
      state: normalize(s.state),
      ...(chartMode ? { comparisonChartMode: chartMode } : {}),
    };
    cloudById.set(safeId, normalized);
    cloudFingerprints.add(`${normalized.name}::${normalized.savedAt}`);
  }

  const localOnlyToUpload: SavedScenario[] = [];
  for (const s of localScenarios) {
    if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || !s.name.trim()) continue;
    const safeId = sanitizeScenarioId(s.id);
    const safeSavedAt = sanitizeIsoTimestamp(s.savedAt);
    const fp = `${s.name.trim()}::${safeSavedAt}`;
    if (!cloudById.has(safeId) && !cloudFingerprints.has(fp)) {
      const chartMode =
        s.comparisonChartMode === 'realized' || s.comparisonChartMode === 'paper'
          ? s.comparisonChartMode
          : undefined;
      const normalized: SavedScenario = {
        id: safeId,
        name: s.name.trim(),
        savedAt: safeSavedAt,
        state: normalize(s.state),
        ...(chartMode ? { comparisonChartMode: chartMode } : {}),
      };
      cloudById.set(safeId, normalized);
      localOnlyToUpload.push(normalized);
    }
  }

  const merged = Array.from(cloudById.values()).sort((a, b) =>
    (b.savedAt || '').localeCompare(a.savedAt || '')
  );

  return { merged, localOnlyToUpload };
}

/**
 * Reads `users/{uid}/state/current` and safely normalizes it with `normalize` (`mergeWithDefaults`).
 */
export async function loadCloudState(
  firestore: Firestore,
  uid: string,
  normalize: (s: Partial<SimulatorState> | null) => SimulatorState
): Promise<CloudStateResult> {
  const ref = doc(firestore, 'users', uid, 'state', 'current');
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return { exists: false };
  }
  const data = snap.data() as {
    state?: Partial<SimulatorState>;
    activeScenarioId?: string | null;
    activeScenarioName?: string | null;
    viewState?: Partial<ViewState>;
    clientUpdatedAt?: number;
  };
  const rawId =
    typeof data.activeScenarioId === 'string' && data.activeScenarioId.trim()
      ? sanitizeScenarioId(data.activeScenarioId)
      : null;
  const rawName =
    typeof data.activeScenarioName === 'string' &&
    data.activeScenarioName.trim() &&
    !(data.activeScenarioName.trim() === 'תרחיש ברירת מחדל' && rawId === null)
      ? data.activeScenarioName.trim()
      : null;

  return {
    exists: true,
    state: normalize(data.state ?? null),
    activeScenarioId: rawName ? rawId : null,
    activeScenarioName: rawName,
    viewState: data.viewState && typeof data.viewState === 'object' ? data.viewState : undefined,
    clientUpdatedAt:
      typeof data.clientUpdatedAt === 'number' && Number.isFinite(data.clientUpdatedAt)
        ? data.clientUpdatedAt
        : 0,
  };
}

export interface SaveCloudStateOptions {
  activeScenarioId?: string | null;
  viewState?: ViewState;
  clientUpdatedAt?: number;
}

/**
 * Writes latest simulation state to `users/{uid}/state/current` with `updatedAt: serverTimestamp()`.
 * Overwrites document atomically (no `{ merge: true }`) so removed optional legacy keys never linger.
 */
export async function saveCloudState(
  firestore: Firestore,
  uid: string,
  state: SimulatorState,
  activeScenarioName: string | null,
  options?: SaveCloudStateOptions
): Promise<void> {
  const ref = doc(firestore, 'users', uid, 'state', 'current');
  const cleanState = sanitizeForFirestore(state);
  const safeName =
    typeof activeScenarioName === 'string' && activeScenarioName.trim()
      ? activeScenarioName.trim()
      : null;
  const safeId =
    safeName && typeof options?.activeScenarioId === 'string' && options.activeScenarioId.trim()
      ? sanitizeScenarioId(options.activeScenarioId)
      : null;

  const payload = sanitizeForFirestore({
    state: cleanState,
    activeScenarioId: safeId,
    activeScenarioName: safeName,
    ...(options?.viewState ? { viewState: options.viewState } : {}),
    ...(typeof options?.clientUpdatedAt === 'number' && Number.isFinite(options.clientUpdatedAt)
      ? { clientUpdatedAt: options.clientUpdatedAt }
      : {}),
  });

  await setDoc(ref, {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Loads all saved scenarios from `users/{uid}/scenarios`.
 */
export async function loadCloudScenarios(
  firestore: Firestore,
  uid: string,
  normalize: (s: Partial<SimulatorState> | null) => SimulatorState
): Promise<SavedScenario[]> {
  const colRef = collection(firestore, 'users', uid, 'scenarios');
  const snapshot = await getDocs(colRef);
  const loaded: SavedScenario[] = [];

  snapshot.forEach((docSnap) => {
    const data = docSnap.data() as {
      name?: string;
      savedAt?: string;
      state?: Partial<SimulatorState>;
      comparisonChartMode?: ComparisonChartMode;
    };
    if (typeof data.name === 'string' && data.name.trim() && data.state) {
      loaded.push({
        id: sanitizeScenarioId(docSnap.id),
        name: data.name.trim(),
        savedAt: sanitizeIsoTimestamp(data.savedAt),
        state: normalize(data.state),
        ...(data.comparisonChartMode === 'realized' || data.comparisonChartMode === 'paper'
          ? { comparisonChartMode: data.comparisonChartMode }
          : {}),
      });
    }
  });

  return loaded.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
}

/**
 * Persists a single named scenario under `users/{uid}/scenarios/{scenarioId}`.
 * Preserves original `createdAt` when `isUpdate === true`.
 */
export async function saveCloudScenario(
  firestore: Firestore,
  uid: string,
  scenario: SavedScenario,
  isUpdate = false
): Promise<void> {
  const safeId = sanitizeScenarioId(scenario.id);
  const ref = doc(firestore, 'users', uid, 'scenarios', safeId);
  const cleanState = sanitizeForFirestore(scenario.state);
  const safeSavedAt = sanitizeIsoTimestamp(scenario.savedAt);
  const safeName = scenario.name.trim();
  const chartModeField =
    scenario.comparisonChartMode === 'realized' || scenario.comparisonChartMode === 'paper'
      ? { comparisonChartMode: scenario.comparisonChartMode }
      : {};

  if (isUpdate) {
    await setDoc(
      ref,
      {
        name: safeName,
        savedAt: safeSavedAt,
        state: cleanState,
        ...chartModeField,
        updatedAt: serverTimestamp(),
      },
      {
        mergeFields: [
          'name',
          'savedAt',
          'state',
          ...(scenario.comparisonChartMode ? ['comparisonChartMode'] : []),
          'updatedAt',
        ],
      }
    );
  } else {
    await setDoc(ref, {
      name: safeName,
      savedAt: safeSavedAt,
      state: cleanState,
      ...chartModeField,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

/**
 * Deletes a saved scenario from `users/{uid}/scenarios/{scenarioId}`.
 */
export async function deleteCloudScenario(
  firestore: Firestore,
  uid: string,
  scenarioId: string
): Promise<void> {
  const safeId = sanitizeScenarioId(scenarioId);
  const ref = doc(firestore, 'users', uid, 'scenarios', safeId);
  await deleteDoc(ref);
}
