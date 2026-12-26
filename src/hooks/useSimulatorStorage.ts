import { useEffect, useState } from 'react';
import {
  DEFAULT_SIMULATOR_STATE,
  InvestmentInputs,
  RealEstateInputs,
  RISK_PROFILES,
  RiskProfileId,
  SavedScenario,
  SimulatorState,
} from '../types/simulator';

const STATE_STORAGE_KEY = 'dira_simulator_state_v2';
const LEGACY_STATE_STORAGE_KEY = 'dira_simulator_state_v1';
const SCENARIOS_STORAGE_KEY = 'dira_simulator_scenarios_v1';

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

export function useSimulatorStorage() {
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

  const saveScenario = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const newScenario: SavedScenario = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      savedAt: new Date().toISOString(),
      state: JSON.parse(JSON.stringify(state)),
    };
    setScenarios((prev) => [newScenario, ...prev]);
    setActiveScenarioName(trimmed);
  };

  const loadScenario = (id: string) => {
    const found = scenarios.find((s) => s.id === id);
    if (!found) return;
    setState(mergeWithDefaults(found.state));
    setActiveScenarioName(found.name);
  };

  const deleteScenario = (id: string) => {
    setScenarios((prev) => prev.filter((s) => s.id !== id));
  };

  const resetToDefaults = () => {
    setState(DEFAULT_SIMULATOR_STATE);
    setActiveScenarioName('תרחיש ברירת מחדל');
  };

  return {
    state,
    setState,
    scenarios,
    activeScenarioName,
    setActiveScenarioName,
    saveScenario,
    loadScenario,
    deleteScenario,
    resetToDefaults,
  };
}
