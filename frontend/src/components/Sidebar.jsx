import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Layers, Clock, Settings } from 'lucide-react';

export default function Sidebar() {
  const links = [
    { to: '/', icon: Home, label: 'Home' },
    { to: '/tasks', icon: Layers, label: 'Tasks' },
    { to: '/task-log', icon: Clock, label: 'Task Log' },
  ];

  return (
    <aside className="w-64 bg-white border-r border-gray-200 h-screen flex flex-col fixed left-0 top-0">
      <div className="p-6 border-b border-gray-100 flex items-center gap-3">
        <img src="/logo.png" alt="TaskForge" className="w-8 h-8 object-contain" onError={(e) => { e.target.style.display = 'none' }} />
        <span className="text-xl font-bold text-gray-900 tracking-tight">TaskForge</span>
      </div>

      <nav className="flex-1 p-4 space-y-1">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium border-l-2 transition-colors ${
                isActive
                  ? 'bg-gradient-to-r from-primary-50 to-primary-100/50 text-primary-700 border-primary-600'
                  : 'text-gray-600 border-transparent hover:bg-gray-50 hover:text-gray-900'
              }`
            }
          >
            <link.icon className="w-5 h-5" />
            {link.label}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-100">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg font-medium border-l-2 transition-colors ${
              isActive
                ? 'bg-gradient-to-r from-primary-50 to-primary-100/50 text-primary-700 border-primary-600'
                : 'text-gray-600 border-transparent hover:bg-gray-50 hover:text-gray-900'
            }`
          }
        >
          <Settings className="w-5 h-5" />
          Settings
        </NavLink>
      </div>
    </aside>
  );
}
