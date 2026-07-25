import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import NotificationTab from './NotificationTab';
import ReportTab from './ReportTab';
import WebhookTab from './WebhookTab';

export default function Tasks() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('notification');

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && ['notification', 'report', 'webhook'].includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const tabs = [
    { id: 'notification', label: 'Notification' },
    { id: 'report', label: 'Report Generation' },
    { id: 'webhook', label: 'Webhook Delivery' }
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-8 max-w-6xl mx-auto"
    >
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Tasks</h1>

      <div className="border-b border-gray-200 mb-8">
        <nav className="-mb-px flex space-x-8" aria-label="Tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`
                whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm transition-colors
                ${activeTab === tab.id
                  ? 'border-primary-500 bg-gradient-to-r from-primary-600 to-blue-500 bg-clip-text text-transparent'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }
              `}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      <div className="mt-4">
        {activeTab === 'notification' && <NotificationTab />}
        {activeTab === 'report' && <ReportTab />}
        {activeTab === 'webhook' && <WebhookTab />}
      </div>
    </motion.div>
  );
}
