import React from 'react';
import { motion } from 'framer-motion';

export default function ProgressBar({ completed, total }) {
  const percentage = total > 0 ? (completed / total) * 100 : 0;
  
  return (
    <div className="w-full">
      <div className="flex justify-between text-sm mb-1.5">
        <span className="font-medium text-gray-700">Progress</span>
        <span className="text-gray-500">{completed} / {total}</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
        <motion.div 
          className="bg-gradient-to-r from-primary-500 to-primary-600 h-2.5 rounded-full"
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}
