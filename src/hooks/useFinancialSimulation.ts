import { useCallback, useMemo } from 'react';
import {
  ComparisonMode,
  ComparisonSummary,
  GlobalSimulationSettings,
  HoldVsSellSummary,
  InvestmentInputs,
  InvestmentSummary,
  RealEstateInputs,
  RealEstateSummary,
  ViewState,
} from '../types/simulator';
import { calculateHoldVsSell, calculateRealEstate } from '../utils/mortgageEngine';
import { calculateCapitalMarket } from '../utils/investmentEngine';
import { calculateComparison } from '../utils/comparisonEngine';
import { CloudSyncStatus } from '../lib/firestoreSync';
import {
  PendingLocalMigration,
  UseSimulatorStorageOptions,
  useSimulatorStorage,
} from './useSimulatorStorage';

export interface FinancialSimulationStore {
  state: ReturnType<typeof useSimulatorStorage>['state'];
  setState: ReturnType<typeof useSimulatorStorage>['setState'];
  viewState: ViewState;
  updateViewState: ReturnType<typeof useSimulatorStorage>['updateViewState'];
  globalSettings: GlobalSimulationSettings;
  realEstateResult: RealEstateSummary;
  capitalMarketResult: InvestmentSummary;
  holdVsSellResult: HoldVsSellSummary;
  comparisonResult: ComparisonSummary;
  investmentInputsSynced: InvestmentInputs;
  scenarios: ReturnType<typeof useSimulatorStorage>['scenarios'];
  activeScenarioId: string | null;
  activeScenarioName: string | null;
  isActiveScenarioDirty: boolean;
  syncStatus: CloudSyncStatus;
  syncError: string | null;
  pendingLocalMigration: PendingLocalMigration | null;
  migrateLocalToCloud: () => Promise<void>;
  dismissLocalMigration: () => void;
  retryCloudSync: () => void;
  flushPendingCloudSave: () => Promise<void>;
  updateRealEstate: (updated: RealEstateInputs) => void;
  updateInvestment: (updated: InvestmentInputs) => void;
  setComparisonMode: (mode: ComparisonMode) => void;
  setShowRealValues: (showRealValues: boolean) => void;
  saveScenario: (name: string) => void;
  updateActiveScenario: () => void;
  loadScenario: (id: string) => void;
  deleteScenario: (id: string) => void;
  resetToDefaults: () => void;
}

/**
 * Single Source of Truth (SSOT) Simulation Store / Hook.
 * Holds canonical inputs (backed by localStorage in guest mode and Firestore when signed in)
 * and computes memoized results ONCE for Tab 1, Tab 2, Tab 3, live disclaimers, Excel (.xlsx),
 * and PDF (.pdf) exports — guaranteeing ZERO duplicated math and ZERO stale state.
 */
export function useFinancialSimulation(
  storageOptions?: UseSimulatorStorageOptions
): FinancialSimulationStore {
  const storage = useSimulatorStorage(storageOptions);
  const { state, setState } = storage;

  const globalSettings = useMemo<GlobalSimulationSettings>(
    () => ({
      showRealValues: state.showRealValues,
      annualInflation: state.investment.annualInflation,
    }),
    [state.showRealValues, state.investment.annualInflation]
  );

  const investmentInputsSynced = useMemo<InvestmentInputs>(
    () => ({
      ...state.investment,
      showRealValues: state.showRealValues,
    }),
    [state.investment, state.showRealValues]
  );

  const realEstateResult = useMemo<RealEstateSummary>(
    () => calculateRealEstate(state.realEstate, globalSettings),
    [state.realEstate, globalSettings]
  );

  const capitalMarketResult = useMemo<InvestmentSummary>(
    () => calculateCapitalMarket(investmentInputsSynced, globalSettings),
    [investmentInputsSynced, globalSettings]
  );

  const holdVsSellResult = useMemo<HoldVsSellSummary>(
    () =>
      calculateHoldVsSell(
        state.realEstate,
        realEstateResult,
        investmentInputsSynced,
        globalSettings
      ),
    [state.realEstate, realEstateResult, investmentInputsSynced, globalSettings]
  );

  const comparisonResult = useMemo<ComparisonSummary>(
    () =>
      calculateComparison(
        realEstateResult,
        capitalMarketResult,
        state.realEstate,
        investmentInputsSynced,
        state.comparisonMode,
        globalSettings
      ),
    [
      realEstateResult,
      capitalMarketResult,
      state.realEstate,
      investmentInputsSynced,
      state.comparisonMode,
      globalSettings,
    ]
  );

  const updateRealEstate = useCallback(
    (realEstate: RealEstateInputs) => {
      setState((prev) => ({ ...prev, realEstate }));
    },
    [setState]
  );

  const updateInvestment = useCallback(
    (investment: InvestmentInputs) => {
      setState((prev) => ({
        ...prev,
        investment: { ...investment, showRealValues: prev.showRealValues },
      }));
    },
    [setState]
  );

  const setComparisonMode = useCallback(
    (comparisonMode: ComparisonMode) => {
      setState((prev) => ({ ...prev, comparisonMode }));
    },
    [setState]
  );

  const setShowRealValues = useCallback(
    (showRealValues: boolean) => {
      setState((prev) => ({
        ...prev,
        showRealValues,
        investment: { ...prev.investment, showRealValues },
      }));
    },
    [setState]
  );

  return {
    state,
    setState,
    viewState: storage.viewState,
    updateViewState: storage.updateViewState,
    globalSettings,
    realEstateResult,
    capitalMarketResult,
    holdVsSellResult,
    comparisonResult,
    investmentInputsSynced,
    scenarios: storage.scenarios,
    activeScenarioId: storage.activeScenarioId,
    activeScenarioName: storage.activeScenarioName,
    isActiveScenarioDirty: storage.isActiveScenarioDirty,
    syncStatus: storage.syncStatus,
    syncError: storage.syncError,
    pendingLocalMigration: storage.pendingLocalMigration,
    migrateLocalToCloud: storage.migrateLocalToCloud,
    dismissLocalMigration: storage.dismissLocalMigration,
    retryCloudSync: storage.retryCloudSync,
    flushPendingCloudSave: storage.flushPendingCloudSave,
    updateRealEstate,
    updateInvestment,
    setComparisonMode,
    setShowRealValues,
    saveScenario: storage.saveScenario,
    updateActiveScenario: storage.updateActiveScenario,
    loadScenario: storage.loadScenario,
    deleteScenario: storage.deleteScenario,
    resetToDefaults: storage.resetToDefaults,
  };
}
