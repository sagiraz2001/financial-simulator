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
  DEFAULT_SIMULATOR_STATE,
  SavedScenario,
  SimulatorState,
} from '../types/simulator';

export type CloudSyncStatus = 'local' | 'loading' | 'saving' | 'synced' | 'error';

export interface CloudStateResult {
  exists: boolean;
  state?: SimulatorState;
  activeScenarioName?: string;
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
    const normalized: SavedScenario = {
      ...s,
      state: normalize(s.state),
    };
    cloudById.set(normalized.id, normalized);
    cloudFingerprints.add(`${normalized.name.trim()}::${normalized.savedAt}`);
  }

  const localOnlyToUpload: SavedScenario[] = [];
  for (const s of localScenarios) {
    if (!s || typeof s.id !== 'string' || typeof s.name !== 'string') continue;
    const fp = `${s.name.trim()}::${s.savedAt}`;
    if (!cloudById.has(s.id) && !cloudFingerprints.has(fp)) {
      const normalized: SavedScenario = {
        ...s,
        state: normalize(s.state),
      };
      cloudById.set(normalized.id, normalized);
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
    activeScenarioName?: string;
  };
  return {
    exists: true,
    state: normalize(data.state ?? null),
    activeScenarioName:
      typeof data.activeScenarioName === 'string' && data.activeScenarioName.trim()
        ? data.activeScenarioName
        : 'תרחיש ברירת מחדל',
  };
}

/**
 * Writes latest simulation state to `users/{uid}/state/current` with `updatedAt: serverTimestamp()`.
 */
export async function saveCloudState(
  firestore: Firestore,
  uid: string,
  state: SimulatorState,
  activeScenarioName: string
): Promise<void> {
  const ref = doc(firestore, 'users', uid, 'state', 'current');
  // Deep-clone via JSON so undefined values are stripped cleanly before Firestore write
  const cleanState = JSON.parse(JSON.stringify(state)) as SimulatorState;
  await setDoc(
    ref,
    {
      state: cleanState,
      activeScenarioName,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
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
    };
    if (typeof data.name === 'string' && data.state) {
      loaded.push({
        id: docSnap.id,
        name: data.name,
        savedAt: typeof data.savedAt === 'string' ? data.savedAt : new Date().toISOString(),
        state: normalize(data.state),
      });
    }
  });

  return loaded.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
}

/**
 * Persists a single named scenario under `users/{uid}/scenarios/{scenarioId}`.
 */
export async function saveCloudScenario(
  firestore: Firestore,
  uid: string,
  scenario: SavedScenario
): Promise<void> {
  const ref = doc(firestore, 'users', uid, 'scenarios', scenario.id);
  const cleanState = JSON.parse(JSON.stringify(scenario.state)) as SimulatorState;
  await setDoc(
    ref,
    {
      name: scenario.name,
      savedAt: scenario.savedAt,
      state: cleanState,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Deletes a saved scenario from `users/{uid}/scenarios/{scenarioId}`.
 */
export async function deleteCloudScenario(
  firestore: Firestore,
  uid: string,
  scenarioId: string
): Promise<void> {
  const ref = doc(firestore, 'users', uid, 'scenarios', scenarioId);
  await deleteDoc(ref);
}
