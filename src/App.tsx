import React, { useCallback, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, CloudUpload, X } from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useFinancialSimulation } from './hooks/useFinancialSimulation';
import { exportSimulationToExcel } from './utils/exportExcel';
import { exportReportToPdf } from './utils/exportPdf';
import { formatILS } from './utils/formatters';
import { Header } from './components/Header';
import { RealEstateTab } from './components/RealEstateTab';
import { InvestmentTab } from './components/InvestmentTab';
import { ComparisonTab } from './components/ComparisonTab';
import { MobileSummaryBar } from './components/MobileSummaryBar';
import { PdfReportTemplate } from './components/PdfReportTemplate';
import { ResetConfirmModal } from './components/ResetConfirmModal';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export const App: React.FC = () => {
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const hasInteractedTabRef = useRef(false);

  const pdfTemplateRef = useRef<HTMLDivElement>(null);
  const chartsSectionRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 2500);
  }, []);

  const handleAuthError = useCallback(
    (message: string) => {
      showToast('error', message);
    },
    [showToast]
  );

  const handleSignedOut = useCallback(() => {
    showToast('success', 'התנתקת מהחשבון — עובר למצב אורח מקומי');
  }, [showToast]);

  const {
    user,
    authLoading,
    isSigningIn,
    isFirebaseConfigured,
    signInWithGoogle,
    signOut,
  } = useAuth({
    onError: handleAuthError,
    onSignedOut: handleSignedOut,
  });

  const {
    state,
    viewState,
    updateViewState,
    realEstateResult: reSummary,
    capitalMarketResult: invSummary,
    holdVsSellResult: holdSummary,
    comparisonResult: comparison,
    investmentInputsSynced,
    scenarios,
    activeScenarioId,
    activeScenarioName,
    isActiveScenarioDirty,
    syncStatus,
    syncError,
    pendingLocalMigration,
    migrateLocalToCloud,
    dismissLocalMigration,
    retryCloudSync,
    flushPendingCloudSave,
    updateRealEstate,
    updateInvestment,
    setComparisonMode,
    setShowRealValues,
    saveScenario,
    updateActiveScenario,
    loadScenario,
    deleteScenario,
    resetToDefaults,
  } = useFinancialSimulation({
    user,
    authLoading,
    onNotify: showToast,
  });

  const activeTab = viewState.activeTab;

  const handleSignOutWithFlush = useCallback(async () => {
    await flushPendingCloudSave();
    await signOut();
  }, [flushPendingCloudSave, signOut]);

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportSimulationToExcel(
        state,
        reSummary,
        invSummary,
        comparison,
        holdSummary,
        activeScenarioName ?? 'ללא תרחיש טעון'
      );
      showToast('success', 'קובץ ה-Excel (.xlsx) הורד בהצלחה (4 גיליונות RTL)');
    } catch (err) {
      console.error(err);
      showToast('error', 'אירעה שגיאה בייצוא קובץ ה-Excel');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (!pdfTemplateRef.current) return;
    setIsExportingPdf(true);
    try {
      await exportReportToPdf(pdfTemplateRef.current);
      showToast('success', 'דוח ה-PDF הורד בהצלחה (3 עמודי A4)');
    } catch (err) {
      console.error(err);
      showToast('error', 'אירעה שגיאה בייצוא דוח ה-PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const scrollToCharts = () => {
    const target = chartsSectionRef.current;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target.classList.add(
      'ring-2',
      'ring-indigo-500/40',
      'ring-offset-4',
      'rounded-2xl',
      'transition-shadow',
      'duration-300'
    );
    window.setTimeout(() => {
      target.classList.remove('ring-2', 'ring-indigo-500/40', 'ring-offset-4');
    }, 650);
  };

  const reNetForMobile = state.showRealValues ? reSummary.netProfitReal : reSummary.netProfit;

  const mobileBarProps =
    activeTab === 'realEstate'
      ? {
          primaryLabel: state.showRealValues ? 'רווח נקי סופי (ריאלי)' : 'רווח נקי סופי',
          primaryValue: formatILS(reNetForMobile, true),
          primaryPositive: reNetForMobile >= 0,
          secondaryLabel: 'החזר חודשי מלא',
          secondaryValue: formatILS(reSummary.fullMonthlyMortgagePayment),
        }
      : activeTab === 'investment'
        ? {
            primaryLabel: state.showRealValues ? 'שווי נטו (ריאלי)' : 'שווי תיק נטו',
            primaryValue: formatILS(
              state.showRealValues
                ? invSummary.netFinalBalanceReal
                : invSummary.netFinalBalanceNominal
            ),
            primaryPositive: true,
            secondaryLabel: 'רווח נקי אחרי מס',
            secondaryValue: formatILS(
              state.showRealValues ? invSummary.netProfitReal : invSummary.netProfitNominal,
              true
            ),
          }
        : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/80 text-slate-900">
      <Header
        activeTab={activeTab}
        onTabChange={(tab) => {
          hasInteractedTabRef.current = true;
          updateViewState({ activeTab: tab });
        }}
        showRealValues={state.showRealValues}
        onToggleRealValues={setShowRealValues}
        annualInflation={state.investment.annualInflation}
        scenarios={scenarios}
        activeScenarioId={activeScenarioId}
        activeScenarioName={activeScenarioName}
        isActiveScenarioDirty={isActiveScenarioDirty}
        onSaveScenario={saveScenario}
        onUpdateActiveScenario={updateActiveScenario}
        onLoadScenario={loadScenario}
        onDeleteScenario={deleteScenario}
        onReset={() => setResetModalOpen(true)}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        onPrintPdf={() => window.print()}
        isExportingExcel={isExportingExcel}
        isExportingPdf={isExportingPdf}
        user={user}
        authLoading={authLoading}
        isSigningIn={isSigningIn}
        isFirebaseConfigured={isFirebaseConfigured}
        syncStatus={syncStatus}
        syncError={syncError}
        onRetrySync={retryCloudSync}
        onSignInGoogle={signInWithGoogle}
        onSignOut={handleSignOutWithFlush}
      />

      <main className="no-print flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-8">
        {user && pendingLocalMigration && (
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-indigo-50/90 border border-indigo-200/80 text-xs text-indigo-950">
            <div className="flex items-start sm:items-center gap-2.5">
              <CloudUpload className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>נמצאו נתונים שמורים במכשיר זה</strong>
                {pendingLocalMigration.localScenariosCount > 0
                  ? ` (כולל ${pendingLocalMigration.localScenariosCount} תרחישים שמורים)`
                  : ''}
                . האם לשמור אותם בחשבון ה-Google שלך לסנכרון בין מכשירים?
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <button
                type="button"
                onClick={migrateLocalToCloud}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all whitespace-nowrap"
              >
                שמור לענן
              </button>
              <button
                type="button"
                onClick={dismissLocalMigration}
                aria-label="התעלם מהעלאת נתונים מקומיים"
                className="p-1.5 rounded-lg text-indigo-700 hover:bg-indigo-100 cursor-pointer active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div key={activeTab} className={hasInteractedTabRef.current ? 'animate-tab-in' : ''}>
          {activeTab === 'realEstate' && (
            <RealEstateTab
              inputs={state.realEstate}
              summary={reSummary}
              holdSummary={holdSummary}
              invInputs={investmentInputsSynced}
              showRealValues={state.showRealValues}
              onChange={updateRealEstate}
              chartsSectionRef={chartsSectionRef}
              chartView={viewState.realEstateChartView}
              onChartViewChange={(realEstateChartView) => updateViewState({ realEstateChartView })}
            />
          )}

          {activeTab === 'investment' && (
            <InvestmentTab
              inputs={investmentInputsSynced}
              summary={invSummary}
              showRealValues={state.showRealValues}
              onChange={updateInvestment}
              chartsSectionRef={chartsSectionRef}
              chartView={viewState.investmentChartView}
              onChartViewChange={(investmentChartView) => updateViewState({ investmentChartView })}
            />
          )}

          {activeTab === 'comparison' && (
            <ComparisonTab
              mode={state.comparisonMode}
              onModeChange={setComparisonMode}
              comparison={comparison}
              reSummary={reSummary}
              invSummary={invSummary}
              showRealValues={state.showRealValues}
              annualInflation={state.investment.annualInflation}
              investmentHorizonYears={state.investment.horizonYears}
              onSyncInvestmentHorizon={(years) => {
                updateInvestment({ ...investmentInputsSynced, horizonYears: years });
                showToast('success', `תקופת שוק ההון הותאמה ל-${years} שנים`);
              }}
              chartProfitMode={viewState.comparisonChartMode}
              onChartProfitModeChange={(comparisonChartMode) =>
                updateViewState({ comparisonChartMode })
              }
              detailView={viewState.comparisonDetailView}
              onDetailViewChange={(comparisonDetailView) =>
                updateViewState({ comparisonDetailView })
              }
            />
          )}
        </div>
      </main>

      <footer className="no-print border-t border-slate-200/80 bg-white py-4 px-4 sm:px-6 text-center text-xs text-slate-500 mb-14 lg:mb-0">
        {user
          ? 'סימולטור החלטות פיננסיות | הנתונים מסונכרנים לחשבון ה-Google שלך ואינם מהווים ייעוץ פיננסי.'
          : 'סימולטור החלטות פיננסיות | הנתונים נשמרים מקומית בדפדפן בלבד ואינם מהווים ייעוץ פיננסי.'}
      </footer>

      {mobileBarProps && (
        <MobileSummaryBar {...mobileBarProps} onScrollToCharts={scrollToCharts} />
      )}

      <PdfReportTemplate
        state={state}
        reSummary={reSummary}
        invSummary={invSummary}
        holdSummary={holdSummary}
        comparison={comparison}
        scenarioName={activeScenarioName ?? 'ללא תרחיש טעון'}
        containerRef={pdfTemplateRef}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
          className="animate-toast-in no-print fixed bottom-[76px] lg:bottom-5 left-4 z-50 max-w-[calc(100vw-32px)] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs sm:text-sm font-semibold bg-white/95 backdrop-blur-sm border-slate-200 text-slate-800"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
      <ResetConfirmModal
        isOpen={resetModalOpen}
        onCancel={() => setResetModalOpen(false)}
        onConfirm={() => {
          resetToDefaults();
          setResetModalOpen(false);
          showToast('success', 'הנתונים אופסו לברירת המחדל');
        }}
      />
    </div>
  );
};

export default App;
