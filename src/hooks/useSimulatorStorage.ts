import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SIMULATOR_STATE,
  InvestmentInputs,
  RealEstateInputs,
  RISK_PROFILES,
  RiskProfileId,
  SavedScenario,
  SimulatorState,
} from '../types/simulator';
import { db } from '../lib/firebase';
import {
  CloudSyncStatus,
  deleteCloudScenario,
  hasNonDefaultLocalState,
  loadCloudScenarios,
  loadCloudState,
  mergeLocalAndCloudScenarios,
  saveCloudScenario,
  saveCloudState,
} from '../lib/firestoreSync';
import { AuthUser } from './useAuth';

const STATE_STORAGE_KEY = 'dira_simulator_state_v2';
const LEGACY_STATE_STORAGE_KEY = 'dira_simulator_state_v1';
const SCENARIOS_STORAGE_KEY = 'dira_simulator_scenarios_v1';
const AUTOSAVE_DEBOUNCE_MS = 1200;

const VALID_RISK_IDS = new Set<string>(RISK_PROFILES.map((p) => p.id));

function migrateRiskProfile(id: unknown): RiskProfileId {
  if (typeof id === 'string' && VALID_RISK_IDS.has(id)) {
    return id as RiskProfileId;
  }
  if (id === 'solid') return 'moneyMarket';
  if (id === 'balanced') return 'general';
  if (id === 'msciWorld') return 'generalEquity';
  if (id === 'aggressive') return 'nasdaq100';
  return DEFAULT_SIMULATOR_STATE.investment.riskProfile;
}

export function mergeWithDefaults(parsed: Partial<SimulatorState> | null): SimulatorState {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_SIMULATOR_STATE;
  const re: Partial<RealEstateInputs> = parsed.realEstate ?? {};
  const inv: Partial<InvestmentInputs> = parsed.investment ?? {};
  return {
    realEstate: {
      ...DEFAULT_SIMULATOR_STATE.realEstate,
      ...re,
      contractMilestones:
        Array.isArray(re.contractMilestones) && re.contractMilestones.length > 0
          ? re.contractMilestones
          : DEFAULT_SIMULATOR_STATE.realEstate.contractMilestones,
      expenses: {
        ...DEFAULT_SIMULATOR_STATE.realEstate.expenses,
        ...(re.expenses ?? {}),
      },
      ancillaryBreakdown: {
        ...DEFAULT_SIMULATOR_STATE.realEstate.ancillaryBreakdown,
        ...(re.ancillaryBreakdown ?? {}),
      },
    },
    investment: {
      ...DEFAULT_SIMULATOR_STATE.investment,
      ...inv,
      depositStepUps: Array.isArray(inv.depositStepUps) ? inv.depositStepUps : [],
      riskProfile: migrateRiskProfile(inv.riskProfile),
    },
    comparisonMode: parsed.comparisonMode ?? DEFAULT_SIMULATOR_STATE.comparisonMode,
    showRealValues:
      parsed.showRealValues ??
      inv.showRealValues ??
      DEFAULT_SIMULATOR_STATE.showRealValues,
  };
}

export interface PendingLocalMigration {
  hasStateChanges: boolean;
  localScenariosCount: number;
}

export interface UseSimulatorStorageOptions {
  user?: AuthUser | null;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export function useSimulatorStorage(options?: UseSimulatorStorageOptions) {
  const user = options?.user ?? null;
  const onNotify = options?.onNotify;

  const [state, setState] = useState<SimulatorState>(() => {
    try {
      const rawV2 = localStorage.getItem(STATE_STORAGE_KEY);
      if (rawV2) {
        return mergeWithDefaults(JSON.parse(rawV2));
      }
      const rawLegacy = localStorage.getItem(LEGACY_STATE_STORAGE_KEY);
      if (rawLegacy) {
        return mergeWithDefaults(JSON.parse(rawLegacy));
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SIMULATOR_STATE;
  });

  const [scenarios, setScenarios] = useState<SavedScenario[]>(() => {
    try {
      const raw = localStorage.getItem(SCENARIOS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [activeScenarioName, setActiveScenarioName] = useState<string>('תרחיש ברירת מחדל');
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('local');
  const [pendingLocalMigration, setPendingLocalMigration] =
    useState<PendingLocalMigration | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const scenariosRef = useRef(scenarios);
  scenariosRef.current = scenarios;
  const activeScenarioNameRef = useRef(activeScenarioName);
  activeScenarioNameRef.current = activeScenarioName;

  const hydratedUidRef = useRef<string | null>(null);
  const suppressNextAutoSaveRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  // Always mirror state & scenarios to localStorage (guest mode + offline cache)
  useEffect(() => {
    try {
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  useEffect(() => {
    try {
      localStorage.setItem(SCENARIOS_STORAGE_KEY, JSON.stringify(scenarios));
    } catch {
      // ignore
    }
  }, [scenarios]);

  // Cloud hydration on login & clean teardown on sign-out
  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!user) {
      hydratedUidRef.current = null;
      setPendingLocalMigration(null);
      setSyncStatus('local');
      return;
    }

    // Localhost QA preview mode (no live Firestore instance)
    if (!db) {
      hydratedUidRef.current = user.uid;
      setSyncStatus('synced');
      return;
    }

    const firestore = db;
    const uid = user.uid;
    let cancelled = false;

    setSyncStatus('loading');
    setPendingLocalMigration(null);

    Promise.all([
      loadCloudState(firestore, uid, mergeWithDefaults),
      loadCloudScenarios(firestore, uid, mergeWithDefaults),
    ])
      .then(async ([cloudState, cloudScenarios]) => {
        if (cancelled) return;

        const localStateSnapshot = stateRef.current;
        const localScenariosSnapshot = scenariosRef.current;

        if (cloudState.exists && cloudState.state) {
          suppressNextAutoSaveRef.current = true;
          setState(cloudState.state);
          if (cloudState.activeScenarioName) {
            setActiveScenarioName(cloudState.activeScenarioName);
          }

          const { merged, localOnlyToUpload } = mergeLocalAndCloudScenarios(
            localScenariosSnapshot,
            cloudScenarios,
            mergeWithDefaults
          );
          setScenarios(merged);

          if (localOnlyToUpload.length > 0) {
            await Promise.all(
              localOnlyToUpload.map((s) => saveCloudScenario(firestore, uid, s))
            ).catch((err) => console.warn('Failed to migrate local scenarios:', err));
          }

          hydratedUidRef.current = uid;
          setSyncStatus('synced');
          onNotifyRef.current?.('success', 'הנתונים נטענו מהחשבון שלך');
          return;
        }

        // Cloud account has no state/current yet
        if (cloudScenarios.length > 0) {
          const { merged, localOnlyToUpload } = mergeLocalAndCloudScenarios(
            localScenariosSnapshot,
            cloudScenarios,
            mergeWithDefaults
          );
          setScenarios(merged);
          if (localOnlyToUpload.length > 0) {
            await Promise.all(
              localOnlyToUpload.map((s) => saveCloudScenario(firestore, uid, s))
            ).catch((err) => console.warn('Failed to migrate local scenarios:', err));
          }
          hydratedUidRef.current = uid;
          setSyncStatus('synced');
          onNotifyRef.current?.('success', 'הנתונים נטענו מהחשבון שלך');
          return;
        }

        // Completely fresh cloud account: check if guest has local work worth migrating
        const hasLocalChanges = hasNonDefaultLocalState(localStateSnapshot, mergeWithDefaults);
        if (hasLocalChanges || localScenariosSnapshot.length > 0) {
          hydratedUidRef.current = uid;
          setPendingLocalMigration({
            hasStateChanges: hasLocalChanges,
            localScenariosCount: localScenariosSnapshot.length,
          });
          setSyncStatus('synced');
        } else {
          hydratedUidRef.current = uid;
          setSyncStatus('synced');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to hydrate Firestore state:', err);
        hydratedUidRef.current = uid;
        setSyncStatus('error');
        onNotifyRef.current?.('error', 'לא ניתן היה לטעון נתונים מהענן — עובד על המטמון המקומי');
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  // Debounced auto-save to users/{uid}/state/current (1,200ms)
  useEffect(() => {
    if (!user || !db) return;
    if (hydratedUidRef.current !== user.uid) return;
    if (pendingLocalMigration) return;

    if (suppressNextAutoSaveRef.current) {
      suppressNextAutoSaveRef.current = false;
      return;
    }

    const firestore = db;
    const uid = user.uid;

    setSyncStatus('saving');
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      saveCloudState(firestore, uid, stateRef.current, activeScenarioNameRef.current)
        .then(() => {
          if (hydratedUidRef.current === uid) {
            setSyncStatus('synced');
          }
        })
        .catch((err) => {
          console.error('Auto-save to Firestore failed:', err);
          if (hydratedUidRef.current === uid) {
            setSyncStatus('error');
          }
        });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [state, activeScenarioName, user?.uid, pendingLocalMigration]);

  const migrateLocalToCloud = useCallback(async () => {
    if (!user) return;
    setPendingLocalMigration(null);
    if (!db) {
      setSyncStatus('synced');
      onNotifyRef.current?.('success', 'הנתונים המקומיים נשמרו בחשבון שלך');
      return;
    }
    const firestore = db;
    const uid = user.uid;
    setSyncStatus('saving');
    try {
      await Promise.all([
        saveCloudState(firestore, uid, stateRef.current, activeScenarioNameRef.current),
        ...scenariosRef.current.map((s) => saveCloudScenario(firestore, uid, s)),
      ]);
      setSyncStatus('synced');
      onNotifyRef.current?.('success', 'הנתונים המקומיים נשמרו בהצלחה בחשבון שלך');
    } catch (err) {
      console.error('Failed to migrate local data to cloud:', err);
      setSyncStatus('error');
      onNotifyRef.current?.('error', 'שגיאה בשמירת הנתונים לענן — נסה שוב');
    }
  }, [user]);

  const dismissLocalMigration = useCallback(() => {
    setPendingLocalMigration(null);
  }, []);

  const saveScenario = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newScenario: SavedScenario = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed,
        savedAt: new Date().toISOString(),
        state: JSON.parse(JSON.stringify(stateRef.current)),
      };
      setScenarios((prev) => [newScenario, ...prev]);
      setActiveScenarioName(trimmed);

      if (user && db) {
        setSyncStatus('saving');
        saveCloudScenario(db, user.uid, newScenario)
          .then(() => {
            if (hydratedUidRef.current === user.uid) {
              setSyncStatus('synced');
            }
          })
          .catch((err) => {
            console.error('Failed to save scenario to Firestore:', err);
            if (hydratedUidRef.current === user.uid) {
              setSyncStatus('error');
            }
          });
      }
    },
    [user]
  );

  const loadScenario = useCallback((id: string) => {
    const found = scenariosRef.current.find((s) => s.id === id);
    if (!found) return;
    setState(mergeWithDefaults(found.state));
    setActiveScenarioName(found.name);
  }, []);

  const deleteScenario = useCallback(
    (id: string) => {
      setScenarios((prev) => prev.filter((s) => s.id !== id));
      if (user && db) {
        setSyncStatus('saving');
        deleteCloudScenario(db, user.uid, id)
          .then(() => {
            if (hydratedUidRef.current === user.uid) {
              setSyncStatus('synced');
            }
          })
          .catch((err) => {
            console.error('Failed to delete scenario from Firestore:', err);
            if (hydratedUidRef.current === user.uid) {
              setSyncStatus('error');
            }
          });
      }
    },
    [user]
  );

  const resetToDefaults = useCallback(() => {
    setState(DEFAULT_SIMULATOR_STATE);
    setActiveScenarioName('תרחיש ברירת מחדל');
  }, []);

  return {
    state,
    setState,
    scenarios,
    activeScenarioName,
    setActiveScenarioName,
    syncStatus,
    pendingLocalMigration,
    migrateLocalToCloud,
    dismissLocalMigration,
    saveScenario,
    loadScenario,
    deleteScenario,
    resetToDefaults,
  };
}
