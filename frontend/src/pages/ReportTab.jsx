import React, { useState } from 'react';
import { apiClient } from '../api/client';
import { useJobPolling } from '../hooks/useJobPolling';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { motion, AnimatePresence } from 'framer-motion';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import * as XLSX from 'xlsx';
import { SESSION_KEYS } from '../utils/sessionState';

export default function ReportTab() {
  const [scope, setScope] = useState('ALL');
  const [timeRange, setTimeRange] = useState('168');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchJobStatus = async (id) => {
    const res = await apiClient.get(`/jobs/${id}/status`);
    return { job: { ...res.job, _attempts: res.attempts } };
  };

  const { jobs, startPolling } = useJobPolling([], fetchJobStatus, SESSION_KEYS.report);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    
    try {
      const res = await apiClient.post('/jobs/report', {
        scope,
        time_range_hours: parseInt(timeRange, 10)
      });
      startPolling([{ ...res.job, _attempts: [] }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const job = jobs[0];
  const result = job?.result;

  const handleExport = (format) => {
    if (!result) return;
    
    const exportData = [{
      TotalJobsAnalyzed: result.total_jobs,
      Successful: result.completed,
      DeadLettered: result.dead_lettered,
      Retrying: result.retrying,
      Pending: result.pending,
      SuccessRatePercent: result.success_rate,
      Scope: result.scope,
      TimeRangeHours: result.time_range_hours,
      GeneratedAt: new Date(result.generated_at).toLocaleString()
    }];

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    
    if (format === 'csv') {
      XLSX.writeFile(wb, "TaskForge_Report.csv");
    } else {
      XLSX.writeFile(wb, "TaskForge_Report.xlsx");
    }
  };

  let chartData = [];
  if (result) {
    chartData = [
      { name: 'Completed', value: result.completed, color: '#16A34A' },
      { name: 'Retrying', value: result.retrying, color: '#D97706' },
      { name: 'Dead-Lettered', value: result.dead_lettered, color: '#DC2626' },
      { name: 'Pending', value: result.pending, color: '#6B7280' },
    ].filter(item => item.value > 0);
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="bg-white rounded-xl p-6 border border-gray-200 shadow-sm mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-6">Generate Activity Report</h2>
        
        {error && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg mb-6 text-sm border border-red-200">
            {error}
          </div>
        )}
        
        <div className="space-y-4 max-w-md">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Scope</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="block w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm bg-white"
            >
              <option value="ALL">All Job Types</option>
              <option value="NOTIFICATION">Notification Only</option>
              <option value="REPORT_GENERATION">Report Generation Only</option>
              <option value="WEBHOOK_DELIVERY">Webhook Delivery Only</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Time Range</label>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="block w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm bg-white"
            >
              <option value="24">Last 24 Hours</option>
              <option value="168">Last 7 Days</option>
              <option value="720">Last 30 Days</option>
            </select>
          </div>
          
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="py-2 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-primary-600 to-blue-500 hover:from-primary-700 hover:to-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
            >
              {submitting ? 'Generating...' : 'Generate Report'}
            </button>
          </div>
        </div>
      </form>

      <AnimatePresence>
        {job && job.status === 'COMPLETED' && result && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <div className="flex justify-between items-center mb-6 border-b border-gray-100 pb-4">
                <h3 className="text-lg font-bold text-gray-900">Report Results</h3>
                <StatusBadge status={job.status} />
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                <StatCard title="Total Jobs Analyzed" value={result.total_jobs} index={0} />
                <StatCard title="Successful" value={result.completed} index={1} />
                <StatCard title="Dead-Lettered" value={result.dead_lettered} index={2} />
                <StatCard title="Success Rate" value={`${result.success_rate}%`} index={3} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                <div>
                  <h4 className="text-sm font-semibold text-gray-900 mb-4">Report Details</h4>
                  <dl className="space-y-4">
                    <div className="flex justify-between border-b border-gray-100 pb-2">
                      <dt className="text-sm text-gray-500">Report Type</dt>
                      <dd className="text-sm font-medium text-gray-900">Job Activity Summary</dd>
                    </div>
                    <div className="flex justify-between border-b border-gray-100 pb-2">
                      <dt className="text-sm text-gray-500">Scope</dt>
                      <dd className="text-sm font-medium text-gray-900">{result.scope}</dd>
                    </div>
                    <div className="flex justify-between border-b border-gray-100 pb-2">
                      <dt className="text-sm text-gray-500">Time Range</dt>
                      <dd className="text-sm font-medium text-gray-900">Last {result.time_range_hours} Hours</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-sm text-gray-500">Generated At</dt>
                      <dd className="text-sm font-medium text-gray-900">{new Date(result.generated_at).toLocaleString()}</dd>
                    </div>
                  </dl>
                  
                  <div className="mt-8">
                    <h4 className="text-sm font-semibold text-gray-900 mb-4">Export Report</h4>
                    <div className="flex gap-4">
                      <button
                        onClick={() => handleExport('csv')}
                        className="py-2 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                      >
                        Export as CSV
                      </button>
                      <button
                        onClick={() => handleExport('xlsx')}
                        className="py-2 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                      >
                        Export as XLSX
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-gray-900 mb-4">Job Outcome Breakdown</h4>
                  <div className="h-64">
                    {chartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={chartData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                          >
                            {chartData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend verticalAlign="bottom" height={36} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-gray-500">
                        No jobs found in this time range.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
        
        {job && job.status !== 'COMPLETED' && job.status !== 'DEAD_LETTERED' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 text-center"
          >
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mb-4"></div>
            <p className="text-gray-600 font-medium">Generating report...</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
