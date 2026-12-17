// src/components/admin/analytics/AnalyticsDashboard.tsx
// Main composing component for the Analytics suite
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AnalyticsHeader } from './AnalyticsHeader';
import { AnalyticsKPICards } from './AnalyticsKPICards';
import { AnalyticsCharts } from './AnalyticsCharts';
import { AnalyticsShowcaseEditor } from './AnalyticsShowcaseEditor';
import { useAnalyticsData } from './useAnalyticsData';
import { exportAnalyticsCSV } from './exportUtils';
import { DateRangeFilter, DateRangePreset } from './types';
import { toast } from 'sonner';

const pageTransition = {
  enter: (direction: 1 | -1) => ({ opacity: 0, x: direction * 18 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: 1 | -1) => ({ opacity: 0, x: direction * -18 }),
};

export const AnalyticsDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'bi' | 'showcase'>('bi');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: 'all',
  });

  const {
    stats,
    chartData,
    categoryBreakdown,
    dayOfWeekDistribution,
    isLoading,
    handleRefresh,
  } = useAnalyticsData(dateFilter);

  const handleDateFilterChange = (preset: DateRangePreset) => {
    setDateFilter({ preset });
  };

  const handleTabChange = (tab: 'bi' | 'showcase') => {
    if (tab === activeTab) return;
    setTabDirection(tab === 'showcase' ? 1 : -1);
    setActiveTab(tab);
  };

  const handleExport = () => {
    try {
      exportAnalyticsCSV(stats, chartData, categoryBreakdown);
      toast.success('Analytics report exported as CSV');
    } catch {
      toast.error('Failed to export analytics');
    }
  };

  return (
    <div className="analytics-dashboard space-y-0">
      <AnalyticsHeader
        activeTab={activeTab}
        onTabChange={handleTabChange}
        dateFilter={dateFilter}
        onDateFilterChange={handleDateFilterChange}
        onExport={handleExport}
        onRefresh={handleRefresh}
        isLoading={isLoading}
      />

      <div style={{ position: 'relative', overflowX: 'clip' }}>
      <AnimatePresence mode="popLayout" initial={false} custom={tabDirection}>
        {activeTab === 'bi' ? (
          <motion.div key="bi" custom={tabDirection} variants={pageTransition} initial="enter" animate="center" exit="exit" transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
            <AnalyticsKPICards stats={stats} isLoading={isLoading} />
            <AnalyticsCharts
              chartData={chartData}
              categoryBreakdown={categoryBreakdown}
              dayOfWeekDistribution={dayOfWeekDistribution}
              totalRevenue={stats.grossRevenue}
              totalBookings={stats.totalBookings}
            />
          </motion.div>
        ) : (
          <motion.div key="showcase" custom={tabDirection} variants={pageTransition} initial="enter" animate="center" exit="exit" transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
            <AnalyticsShowcaseEditor />
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  );
};
