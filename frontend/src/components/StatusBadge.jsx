import React from 'react';

const statusMap = {
  PENDING: { color: 'bg-gradient-to-r from-gray-100 to-gray-200 text-gray-800', label: 'Pending' },
  PROCESSING: { color: 'bg-gradient-to-r from-blue-100 to-blue-200 text-blue-800', label: 'Processing' },
  COMPLETED: { color: 'bg-gradient-to-r from-green-100 to-emerald-200 text-green-800', label: 'Completed' },
  RETRYING: { color: 'bg-gradient-to-r from-amber-100 to-amber-200 text-amber-800', label: 'Retrying' },
  DEAD_LETTERED: { color: 'bg-gradient-to-r from-red-100 to-red-200 text-red-800', label: 'Dead-Lettered' }
};

export default function StatusBadge({ status }) {
  const config = statusMap[status] || { color: 'bg-gradient-to-r from-gray-100 to-gray-200 text-gray-800', label: status };

  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors duration-200 ${config.color}`}>
      {config.label}
    </span>
  );
}
