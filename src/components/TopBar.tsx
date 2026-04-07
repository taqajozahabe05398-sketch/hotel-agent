import React from 'react';
import { User } from 'firebase/auth';

interface TopBarProps {
  user: User;
}

export function TopBar({ user }: TopBarProps) {
  return (
    <header className="fixed top-0 w-full z-50 bg-white/70 backdrop-blur-xl flex justify-between items-center px-6 py-4 shadow-[0_8px_24px_rgba(25,28,28,0.04)]">
      <div className="flex items-center gap-3">
        <span className="material-symbols-outlined text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>park</span>
        <span className="font-headline font-bold text-lg tracking-tight text-primary">The Sanctuary</span>
      </div>
      <div className="flex items-center gap-4">
        <div className="h-10 w-10 rounded-full overflow-hidden bg-surface-container border border-outline-variant/20">
          <img 
            src={user.photoURL || "https://lh3.googleusercontent.com/aida-public/AB6AXuBcfkccaUmiB74-JvvhmO_yndRaVPGKXCHWWalOFknscUGllrN6Sw0ew6KklbU_C_f0O49YfGSo79eVlPI1TtWFphf9IqGeM-rBA8AX3bl9ylKxkHuRI_0zOeJjupICTsT52DXCO7u6uhQ4G161VR5eQhCdmooOdQrT9PwBRW5AvB3J0u5DXA65cfGlu0sC4kkTWr2ryC2Oqgok78pe3CeE0bp-0dhgt4GRDNshB-SH4PpBNvfLK98UScZp3b194kMdaQpTbOLAMSU"} 
            alt="Profile" 
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    </header>
  );
}
