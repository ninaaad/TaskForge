import React from 'react';
import { motion } from 'framer-motion';

export default function StatCard({ title, value, index = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
      className="bg-gradient-to-br from-white to-gray-50 rounded-xl border border-gray-200 p-5 shadow-sm hover:shadow-md transition-shadow duration-200"
    >
      <h3 className="text-sm font-medium text-gray-500">{title}</h3>
      <p className="mt-2 text-3xl font-semibold text-gray-900 bg-gradient-to-br from-gray-900 to-gray-600 bg-clip-text text-transparent">{value}</p>
    </motion.div>
  );
}
