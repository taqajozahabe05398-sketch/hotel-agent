import React from 'react';

type Tab = 'sent' | 'received' | 'records' | 'profile';

interface BottomNavProps {
  activeTab: Tab;
  onChangeTab: (tab: Tab) => void;
}

export function BottomNav({ activeTab, onChangeTab }: BottomNavProps) {
  const tabs = [
    { id: 'sent', icon: 'outbox', label: '我发出的' },
    { id: 'received', icon: 'inbox', label: '我接到的' },
    { id: 'records', icon: 'history', label: '服务记录' },
    { id: 'profile', icon: 'person', label: '个人中心' },
  ] as const;

  return (
    <nav className="fixed bottom-0 left-0 w-full z-50 flex justify-around items-center px-4 pt-3 pb-8 bg-white/80 backdrop-blur-2xl shadow-[0_-4px_20px_rgba(0,0,0,0.03)] rounded-t-[2rem]">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onChangeTab(tab.id as Tab)}
            className={`flex flex-col items-center justify-center px-5 py-2 transition-all duration-300 ${
              isActive 
                ? 'bg-primary-fixed text-on-primary-fixed rounded-2xl scale-95' 
                : 'text-emerald-700/50 hover:text-emerald-900'
            }`}
          >
            <span 
              className="material-symbols-outlined mb-1" 
              style={{ fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0" }}
            >
              {tab.icon}
            </span>
            <span className="font-headline text-[10px] font-medium tracking-wide">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
