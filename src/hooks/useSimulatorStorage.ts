import { useEffect, useState } from 'react';
import {
  DEFAULT_SIMULATOR_STATE,
  RISK_PROFILES,
  RiskProfileId,
  SavedScenario,
  SimulatorState,
} from '../types/simulator';

const STATE_STORAGE_KEY = 'dira_simulator_state_v1';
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

function mergeWithDefaults(parsed: Partial<SimulatorState> | null): SimulatorState {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_SIMULATOR_STATE;
  return {
    realEstate: {
      ...DEFAULT_SIMULATOR_STATE.realEstate,
      ...(parsed.realEstate ?? {}),
      contractMilestones:
        Array.isArray(parsed.realEstate?.contractMilestones) &&
        parsed.realEstate.contractMilestones.length > 0
          ? parsed.realEstate.contractMilestones
          : DEFAULT_SIMULATOR_STATE.realEstate.contractMilestones,
      expenses: {
        ...DEFAULT_SIMULATOR_STATE.realEstate.expenses,
        ...(parsed.realEstate?.expenses ?? {}),
      },
      ancillaryBreakdown: {
        ...DEFAULT_SIMULATOR_STATE.realEstate.ancillaryBreakdown,
        ...(parsed.realEstate?.ancillaryBreakdown ?? {}),
      },
    },
    investment: {
      ...DEFAULT_SIMULATOR_STATE.investment,
      ...(parsed.investment ?? {}),
      depositStepUps: Array.isArray(parsed.investment?.depositStepUps)
        ? parsed.investment.depositStepUps
        : [],
      riskProfile: migrateRiskProfile(parsed.investment?.riskProfile),
    },
    comparisonMode: parsed.comparisonMode ?? DEFAULT_SIMULATOR_STATE.comparisonMode,
    showRealValues:
      parsed.showRealValues ??
      parsed.investment?.showRealValues ??
      DEFAULT_SIMULATOR_STATE.showRealValues,
  };
}

export function useSimulatorStorage() {
  const [state, setState] = useState<SimulatorState>(() => {
    try {
      const raw = localStorage.getItem(STATE_STORAGE_KEY);
      if (raw) {
        return mergeWithDefaults(JSON.parse(raw));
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
