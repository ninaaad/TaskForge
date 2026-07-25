import React, { useState } from 'react';
import { apiClient } from '../api/client';
import { useJobPolling } from '../hooks/useJobPolling';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { motion, AnimatePresence } from 'framer-motion';
import { SESSION_KEYS } from '../utils/sessionState';

export default function WebhookTab() {
  const [targetUrl, setTargetUrl] = useState('');
  const [eventName, setEventName] = useState('');
  const [payload, setPayload] = useState('{\n  \n}');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchJobStatus = async (id) => {
    const res = await apiClient.get(`/jobs/${id}/status`);
    return { job: { ...res.job, _attempts: res.attempts } };
  };

  const { jobs, startPolling } = useJobPolling([], fetchJobStatus, SESSION_KEYS.webhook);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    let parsedData;
    try {
      parsedData = JSON.parse(payload);
    } catch (err) {
      setError('Invalid JSON payload');
      return;
    }
    
    setSubmitting(true);
    try {
      const res = await apiClient.post('/jobs/webhook', {
        target_url: targetUrl,
        event_name: eventName,
        data: parsedData
      });
      startPolling([{ ...res.job, _attempts: [] }]);
      setTargetUrl('');
      setEventName('');
      setPayload('{\n  \n}');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const job = jobs[0];

  return (
    <div>
      <form onSubmit={handleSubmit} className="bg-white rounded-xl p-6 border border-gray-200 shadow-sm mb-8">
        <h2 className="text-lg font-semibold text-gray-900 mb-6">Deliver Webhook</h2>
        
        {error && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg mb-6 text-sm border border-red-200">
            {error}
          </div>
        )}
        
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Target URL</label>
            <input
              type="url"
              required
              className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com/webhook"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Event Name</label>
            <input
              type="text"
              required
              className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-primary-500 focus:border-primary-500 sm:text-sm"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder="user.created"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Payload (JSON)</label>
            <textarea
              required
              rows={6}
              className="w-full border border-gray-300 rounded-lg shadow-sm py-2 px-3 font-mono text-sm focus:outline-none focus:ring-primary-500 focus:border-primary-500"
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
            />
          </div>
          
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="py-2 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-primary-600 to-blue-500 hover:from-primary-700 hover:to-blue-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50"
            >
              {submitting ? 'Sending...' : 'Send Webhook'}
            </button>
          </div>
        </div>
      </form>

      <AnimatePresence>
        {job && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <div className="flex justify-between items-center mb-6 border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{job.payload?.event_name}</h3>
                  <p className="text-sm text-gray-500 font-mono mt-1">{job.payload?.target_url}</p>
                </div>
                <StatusBadge status={job.status} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                <StatCard title="Attempts" value={`${job.attempt_count} / ${job.max_attempts}`} index={0} />
                <StatCard 
                  title="Next Retry" 
                  value={
                    job.status === 'COMPLETED' || job.status === 'DEAD_LETTERED' || !job.scheduled_for
                      ? '—'
                      : new Date(job.scheduled_for).toLocaleTimeString()
                  } 
                  index={1} 
                />
              </div>

              {job._attempts && job._attempts.length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold text-gray-900 mb-3">Attempt History</h4>
                  <div className="space-y-3">
                    {job._attempts.map((attempt) => (
                      <div key={attempt.id} className="flex gap-3 text-sm p-3 rounded-lg bg-gray-50 border border-gray-100">
                        <div className="mt-0.5">
                          {attempt.status === 'FAILED' ? '❌' : '✅'}
                        </div>
                        <div className="flex-1">
                          <div className="flex justify-between font-medium text-gray-900 mb-1">
                            <span>Attempt {attempt.attempt_number}</span>
                            <span className="text-gray-500 text-xs">
                              {new Date(attempt.attempted_at).toLocaleString()}
                            </span>
                          </div>
                          {attempt.error_message && (
                            <p className="text-red-600 font-mono text-xs break-all">{attempt.error_message}</p>
                          )}
                        </div>
                      </div>
                    ))}
                    
                    {job.status === 'RETRYING' && job.scheduled_for && (
                      <div className="text-sm text-amber-600 font-medium p-3">
                        ⏳ Next attempt scheduled for {new Date(job.scheduled_for).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
