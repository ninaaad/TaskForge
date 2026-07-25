import React, { useState, useEffect } from 'react';
import { apiClient } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { motion } from 'framer-motion';

export default function TaskLog() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [jobType, setJobType] = useState('ALL');
  const [timeRange, setTimeRange] = useState('168');

  useEffect(() => {
    const fetchJobs = async () => {
      setLoading(true);
      try {
        let url = '/jobs?';
        const params = new URLSearchParams();
        if (jobType !== 'ALL') params.append('job_type', jobType);
        if (timeRange !== 'ALL') params.append('hours', timeRange);
        
        const res = await apiClient.get(url + params.toString());
        setJobs(res.jobs);
      } catch (error) {
        console.error('Error fetching task log:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchJobs();
  }, [jobType, timeRange]);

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
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Task Log</h1>
        
        <div className="flex gap-4">
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="block w-48 border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm bg-white"
          >
            <option value="ALL">All Job Types</option>
            <option value="NOTIFICATION">Notification</option>
            <option value="REPORT_GENERATION">Report Generation</option>
            <option value="WEBHOOK_DELIVERY">Webhook Delivery</option>
          </select>
          
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="block w-48 border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm bg-white"
          >
            <option value="24">Last 24 Hours</option>
            <option value="168">Last 7 Days</option>
            <option value="720">Last 30 Days</option>
            <option value="ALL">All Time</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-gray-500">Loading...</div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-gray-500">No jobs found matching the criteria.</div>
        ) : (
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name / Target</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Created At</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Attempts</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-xs font-medium text-gray-500 px-2 py-1 rounded bg-gray-100 border border-gray-200">
                      {job.job_type.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {getJobName(job)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <StatusBadge status={job.status} />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {job.job_type === 'REPORT_GENERATION' ? '-' : `${job.attempt_count} / ${job.max_attempts}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </motion.div>
  );
}
