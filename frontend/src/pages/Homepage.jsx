import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, BarChart2, Webhook } from 'lucide-react';
import { apiClient } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { motion } from 'framer-motion';

export default function Homepage() {
  const navigate = useNavigate();
  const [recentJobs, setRecentJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchRecentJobs = async () => {
      try {
        const res = await apiClient.get('/jobs?hours=168');
        setRecentJobs(res.jobs.slice(0, 5));
      } catch (error) {
        console.error('Error fetching jobs:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchRecentJobs();
  }, []);

  const getJobName = (job) => {
    if (job.campaign_id && job.campaign?.name) return job.campaign.name;
    if (job.job_type === 'WEBHOOK_DELIVERY') return job.payload?.event_name || 'Webhook';
    if (job.job_type === 'REPORT_GENERATION') return 'Report';
    if (job.job_type === 'NOTIFICATION') return job.payload?.to || 'Notification';
    return 'Job';
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-8 max-w-7xl mx-auto"
    >
      <div className="flex justify-between items-center mb-10">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Welcome back to TaskForge</p>
        </div>
        <div className="text-sm text-gray-500 font-medium">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
        <div className="bg-gradient-to-br from-blue-50 via-blue-50 to-indigo-100/60 rounded-2xl p-6 border border-blue-100 flex flex-col h-full relative overflow-hidden group hover:shadow-lg hover:shadow-blue-900/5 hover:-translate-y-0.5 transition-all duration-200">
          <div className="bg-gradient-to-br from-blue-500 to-indigo-600 w-12 h-12 rounded-xl flex items-center justify-center mb-4 text-white shadow-md shadow-blue-500/30">
            <Mail className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Send Notification Campaign</h3>
          <p className="text-sm text-gray-600 mb-6 flex-grow">Bulk email with automatic retries and live tracking.</p>
          <button
            onClick={() => navigate('/tasks?tab=notification')}
            className="text-blue-700 font-medium text-sm flex items-center hover:text-blue-800 transition-colors"
          >
            Go Now <span className="ml-1 group-hover:translate-x-1 transition-transform">→</span>
          </button>
        </div>

        <div className="bg-gradient-to-br from-green-50 via-green-50 to-emerald-100/60 rounded-2xl p-6 border border-green-100 flex flex-col h-full relative overflow-hidden group hover:shadow-lg hover:shadow-green-900/5 hover:-translate-y-0.5 transition-all duration-200">
          <div className="bg-gradient-to-br from-green-500 to-emerald-600 w-12 h-12 rounded-xl flex items-center justify-center mb-4 text-white shadow-md shadow-green-500/30">
            <BarChart2 className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Generate Activity Report</h3>
          <p className="text-sm text-gray-600 mb-6 flex-grow">Aggregate stats across your jobs, exportable as CSV or Excel.</p>
          <button
            onClick={() => navigate('/tasks?tab=report')}
            className="text-green-700 font-medium text-sm flex items-center hover:text-green-800 transition-colors"
          >
            Go Now <span className="ml-1 group-hover:translate-x-1 transition-transform">→</span>
          </button>
        </div>

        <div className="bg-gradient-to-br from-amber-50 via-amber-50 to-orange-100/60 rounded-2xl p-6 border border-amber-100 flex flex-col h-full relative overflow-hidden group hover:shadow-lg hover:shadow-amber-900/5 hover:-translate-y-0.5 transition-all duration-200">
          <div className="bg-gradient-to-br from-amber-500 to-orange-600 w-12 h-12 rounded-xl flex items-center justify-center mb-4 text-white shadow-md shadow-amber-500/30">
            <Webhook className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Deliver a Webhook</h3>
          <p className="text-sm text-gray-600 mb-6 flex-grow">Reliably call an external URL with automatic retry.</p>
          <button
            onClick={() => navigate('/tasks?tab=webhook')}
            className="text-amber-700 font-medium text-sm flex items-center hover:text-amber-800 transition-colors"
          >
            Go Now <span className="ml-1 group-hover:translate-x-1 transition-transform">→</span>
          </button>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent Activity</h2>
        {loading ? (
          <div className="text-sm text-gray-500">Loading...</div>
        ) : recentJobs.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500 text-sm">
            No recent activity found.
          </div>
        ) : (
          <div className="space-y-4">
            {recentJobs.map((job, idx) => (
              <motion.div 
                key={job.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
                className="bg-white rounded-xl border border-gray-200 p-5 flex items-center justify-between shadow-sm hover:shadow transition-shadow cursor-pointer"
                onClick={() => navigate('/task-log')}
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center text-gray-400 border border-gray-100">
                    {job.job_type === 'NOTIFICATION' && <Mail className="w-5 h-5" />}
                    {job.job_type === 'REPORT_GENERATION' && <BarChart2 className="w-5 h-5" />}
                    {job.job_type === 'WEBHOOK_DELIVERY' && <Webhook className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium text-gray-500 px-1.5 py-0.5 rounded bg-gray-100 border border-gray-200">
                        {job.job_type.replace('_', ' ')}
                      </span>
                      <h4 className="font-semibold text-gray-900">{getJobName(job)}</h4>
                    </div>
                    <p className="text-xs text-gray-500">
                      Created: {new Date(job.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-6">
                  {job.job_type !== 'REPORT_GENERATION' && (
                    <div className="text-right">
                      <div className="text-xs text-gray-500 mb-1">Attempts</div>
                      <div className="text-sm font-medium text-gray-900">{job.attempt_count} / {job.max_attempts}</div>
                    </div>
                  )}
                  <StatusBadge status={job.status} />
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
