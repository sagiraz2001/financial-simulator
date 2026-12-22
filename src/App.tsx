import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { ActiveTab } from './types/simulator';
import { useSimulatorStorage } from './hooks/useSimulatorStorage';
import { simulateHoldVsSell, simulateRealEstate } from './utils/mortgageEngine';
import { simulateInvestment } from './utils/investmentEngine';
import { simulateComparison } from './utils/comparisonEngine';
import { exportSimulationToExcel } from './utils/exportExcel';
import { exportReportToPdf } from './utils/exportPdf';
import { deflateToToday, formatILS } from './utils/formatters';
import { Header } from './components/Header';
import { RealEstateTab } from './components/RealEstateTab';
import { InvestmentTab } from './components/InvestmentTab';
import { ComparisonTab } from './components/ComparisonTab';
import { MobileSummaryBar } from './components/MobileSummaryBar';
import { PdfReportTemplate } from './components/PdfReportTemplate';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export const App: React.FC = () => {
  const {
    state,
    setState,
    scenarios,
    activeScenarioName,
    saveScenario,
    loadScenario,
    deleteScenario,
    resetToDefaults,
  } = useSimulatorStorage();

  const [activeTab, setActiveTab] = useState<ActiveTab>('realEstate');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const pdfTemplateRef = useRef<HTMLDivElement>(null);
  const chartsSectionRef = useRef<HTMLDivElement>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  };

  const reSummary = useMemo(() => simulateRealEstate(state.realEstate), [state.realEstate]);
  const invInputsSynced = useMemo(
    () => ({ ...state.investment, showRealValues: state.showRealValues }),
    [state.investment, state.showRealValues]
  );
  const invSummary = useMemo(() => simulateInvestment(invInputsSynced), [invInputsSynced]);
  const holdSummary = useMemo(
    () => simulateHoldVsSell(state.realEstate, reSummary, invInputsSynced),
    [state.realEstate, reSummary, invInputsSynced]
  );
  const comparison = useMemo(
    () =>
      simulateComparison(
        state.realEstate,
        reSummary,
        invInputsSynced,
        invSummary,
        state.comparisonMode
      ),
    [state.realEstate, reSummary, invInputsSynced, invSummary, state.comparisonMode]
  );

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await exportSimulationToExcel(
        state,
        reSummary,
        invSummary,
        comparison,
        holdSummary,
        activeScenarioName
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
    chartsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const reNetForMobile = deflateToToday(
    reSummary.netProfit,
    reSummary.totalYears,
    state.investment.annualInflation,
    state.showRealValues
  );

  const mobileBarProps =
    activeTab === 'realEstate'
      ? {
          primaryLabel: state.showRealValues ? 'רווח נקי (ריאלי)' : 'רווח נקי צפוי',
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
            secondaryLabel: 'רווח ריבית דריבית',
            secondaryValue: formatILS(
              state.showRealValues ? invSummary.netProfitReal : invSummary.netProfitNominal,
              true
            ),
          }
        : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        showRealValues={state.showRealValues}
        onToggleRealValues={(showRealValues) =>
          setState((prev) => ({
            ...prev,
            showRealValues,
            investment: { ...prev.investment, showRealValues },
          }))
        }
        annualInflation={state.investment.annualInflation}
        scenarios={scenarios}
        activeScenarioName={activeScenarioName}
        onSaveScenario={(name) => {
          saveScenario(name);
          showToast('success', `התרחיש "${name}" נשמר בהצלחה`);
        }}
        onLoadScenario={(id) => {
          loadScenario(id);
          showToast('success', 'התרחיש נטען בהצלחה');
        }}
        onDeleteScenario={(id) => {
          deleteScenario(id);
          showToast('success', 'התרחיש נמחק');
        }}
        onReset={() => {
          resetToDefaults();
          showToast('success', 'כל הנתונים אופסו לברירת המחדל');
        }}
        onExportExcel={handleExportExcel}
        onExportPdf={handleExportPdf}
        onPrintPdf={() => window.print()}
        isExportingExcel={isExportingExcel}
        isExportingPdf={isExportingPdf}
      />

      <main className="no-print flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-8">
        {activeTab === 'realEstate' && (
          <RealEstateTab
            inputs={state.realEstate}
            summary={reSummary}
            holdSummary={holdSummary}
            invInputs={invInputsSynced}
            showRealValues={state.showRealValues}
            onChange={(realEstate) => setState((prev) => ({ ...prev, realEstate }))}
            chartsSectionRef={chartsSectionRef}
          />
        )}

        {activeTab === 'investment' && (
          <InvestmentTab
            inputs={invInputsSynced}
            summary={invSummary}
            showRealValues={state.showRealValues}
            onChange={(investment) => setState((prev) => ({ ...prev, investment }))}
            chartsSectionRef={chartsSectionRef}
          />
        )}

        {activeTab === 'comparison' && (
          <ComparisonTab
            mode={state.comparisonMode}
            onModeChange={(comparisonMode) =>
              setState((prev) => ({ ...prev, comparisonMode }))
            }
            comparison={comparison}
            reSummary={reSummary}
            showRealValues={state.showRealValues}
            annualInflation={state.investment.annualInflation}
            investmentHorizonYears={state.investment.horizonYears}
            onSyncInvestmentHorizon={(years) => {
              setState((prev) => ({
                ...prev,
                investment: { ...prev.investment, horizonYears: years },
              }));
              showToast('success', `תקופת שוק ההון הותאמה ל-${years} שנים`);
            }}
          />
        )}
      </main>

      <footer className="no-print border-t border-slate-200/80 bg-white py-4 px-4 sm:px-6 text-center text-xs text-slate-500 mb-14 lg:mb-0">
        סימולטור החלטות פיננסיות | הנתונים נשמרים מקומית בדפדפן בלבד ואינם מהווים ייעוץ פיננסי.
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
        scenarioName={activeScenarioName}
        containerRef={pdfTemplateRef}
      />

      {toast && (
        <div className="no-print fixed bottom-18 lg:bottom-5 left-4 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs sm:text-sm font-semibold bg-white border-slate-200 text-slate-800">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default App;
