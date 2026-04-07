import React, { useState } from 'react';
import { User, signOut } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

interface ProfileScreenProps {
  user: User;
  userData: any;
}

const DEPARTMENTS = ["客房部", "礼宾部", "维修部", "餐饮部", "前台", "未分配"];

export function ProfileScreen({ user, userData }: ProfileScreenProps) {
  const [isUpdating, setIsUpdating] = useState(false);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const handleDepartmentChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newDept = e.target.value;
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        department: newDept
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="pt-24 px-6 max-w-2xl mx-auto pb-32">
      <section className="mb-10">
        <div className="flex items-end justify-between mb-8">
          <div>
            <h1 className="text-3xl font-headline font-bold tracking-tight text-primary mb-1">{user.displayName || 'Staff Member'}</h1>
            <p className="text-on-surface-variant font-label text-sm uppercase tracking-widest mb-2">{user.email}</p>
            
            <div className="flex items-center gap-2 mt-3">
              <span className="text-xs font-semibold text-on-surface-variant">所属部门:</span>
              <select 
                value={userData?.department || '未分配'} 
                onChange={handleDepartmentChange}
                disabled={isUpdating}
                className="bg-surface-container-low border border-outline-variant/30 text-primary text-sm rounded-lg focus:ring-primary focus:border-primary block p-1.5 font-semibold"
              >
                {DEPARTMENTS.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
              {isUpdating && <span className="material-symbols-outlined text-sm animate-spin text-primary">progress_activity</span>}
            </div>
          </div>
          <div className="bg-primary-container text-on-primary-container px-4 py-2 rounded-xl flex items-center gap-2">
            <span className="material-symbols-outlined text-sm">radio_button_checked</span>
            <span className="font-label text-xs font-semibold uppercase tracking-wider">频道 4</span>
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-surface-container-lowest p-6 rounded-xl custom-shadow relative overflow-hidden group">
            <div className="absolute -right-2 -top-2 opacity-5 group-hover:scale-110 transition-transform duration-500">
              <span className="material-symbols-outlined text-8xl">assignment_late</span>
            </div>
            <p className="text-on-surface-variant font-label text-xs uppercase tracking-widest mb-1">待处理任务</p>
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-headline font-extrabold text-primary">3</span>
              <span className="text-on-surface-variant text-sm font-medium">个单元</span>
            </div>
          </div>
          
          <div className="bg-surface-container-lowest p-6 rounded-xl custom-shadow relative overflow-hidden group">
            <div className="absolute -right-2 -top-2 opacity-5 group-hover:scale-110 transition-transform duration-500">
              <span className="material-symbols-outlined text-8xl">cell_tower</span>
            </div>
            <p className="text-on-surface-variant font-label text-xs uppercase tracking-widest mb-1">设备状态</p>
            <div className="flex items-center gap-2 mt-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
              <span className="text-primary font-bold tracking-tight">已连接</span>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-on-surface-variant font-label text-xs uppercase tracking-widest ml-1 mb-2">系统控制</h2>
        
        <div className="bg-surface-container-low rounded-xl p-5 flex items-center justify-between group cursor-pointer hover:bg-surface-container-high transition-colors">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-surface-container-lowest flex items-center justify-center text-primary">
              <span className="material-symbols-outlined">switch_account</span>
            </div>
            <div>
              <p className="font-headline font-semibold text-primary">身份切换</p>
              <p className="text-xs text-on-surface-variant font-label">在员工模式与个人模式之间切换</p>
            </div>
          </div>
          <div className="relative inline-flex items-center cursor-pointer">
            <div className="w-11 h-6 bg-primary-container rounded-full peer"></div>
            <div className="absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform translate-x-5 shadow-sm"></div>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-1 rounded-2xl custom-shadow">
          <div className="flex flex-col">
            {[
              { icon: 'settings', label: '系统设置' },
              { icon: 'shield_person', label: '隐私与安全' },
              { icon: 'help_center', label: '帮助中心' }
            ].map((item, i) => (
              <div key={i} className="flex items-center justify-between p-4 hover:bg-surface-container-low rounded-xl transition-colors cursor-pointer">
                <div className="flex items-center gap-4">
                  <span className="material-symbols-outlined text-on-surface-variant">{item.icon}</span>
                  <span className="font-headline font-medium text-primary">{item.label}</span>
                </div>
                <span className="material-symbols-outlined text-outline-variant">chevron_right</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mt-12 mb-8">
        <div className="relative h-48 rounded-2xl overflow-hidden group">
          <img 
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuDo9ulgN1AmXDgpdQLUtUZ7FPDwoW4VAH3Fu94CSFJSvOZSZaDoSYNgSQx-yAW-iX3tqzc8LJhF2QT7X9fjxrbad6BmoLC-kBxT_DjPyLNU9XQcES3axC-AjI-B5q7Cqudetmg3azz-Y198CfM2II7e2J974jSInhaiAW7z2QQluXiQKLTkO47XoAhOg2bwu3Zuk9U-zK1XkMK92uYfNOD3D-hm8VWJzHYWBFGuvjOffxezcCAOGHTQbk-UuBZNwUprnxPCSjym8zw" 
            alt="Mountain Sanctuary" 
            className="w-full h-full object-cover grayscale opacity-20 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-700"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/60 to-transparent flex flex-col justify-end p-6">
            <p className="text-primary font-headline font-bold text-lg italic">“在森林的宁静中，你会找到灵魂的回响。”</p>
          </div>
        </div>
      </section>

      <button 
        onClick={handleLogout}
        className="w-full py-4 rounded-xl font-headline font-bold tracking-wide text-white bg-gradient-to-br from-primary to-primary-container shadow-lg shadow-primary/10 active:scale-95 transition-all"
      >
        退出登录
      </button>
    </div>
  );
}
