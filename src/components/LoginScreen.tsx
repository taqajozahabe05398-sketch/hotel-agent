import React, { useState } from 'react';
import { signInAnonymously } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

const DEPARTMENTS = ['前台', '礼宾部', '客房部', '维修部', '餐饮部', '安保部'];

export function LoginScreen() {
  const [department, setDepartment] = useState('前台');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleTestLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('请输入一个测试用户名');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Use anonymous auth as a base for testing
      const result = await signInAnonymously(auth);
      const user = result.user;
      
      // Force update the user document with the chosen username and department
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, {
        uid: user.uid,
        email: `${username}@test.com`, // mock email
        displayName: username,
        role: 'staff',
        department: department
      });
      
    } catch (err: any) {
      console.error(err);
      setError('登录失败，请确保 Firebase 已启用匿名登录 (Anonymous Auth)。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-[2rem] p-8 shadow-[0_8px_32px_rgba(30,51,37,0.06)] border border-outline-variant/20 flex flex-col items-center">
        <div className="w-16 h-16 rounded-2xl bg-surface-container-low flex items-center justify-center text-primary mb-6">
          <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>park</span>
        </div>
        <h1 className="text-3xl font-headline font-bold text-primary mb-2">The Sanctuary</h1>
        <p className="text-on-surface-variant font-label text-sm mb-8">酒店员工端测试版</p>
        
        {error && (
          <div className="w-full bg-error-container text-on-error-container p-4 rounded-xl mb-6 text-sm flex flex-col gap-3">
            <p>{error}</p>
            <a 
              href="https://console.firebase.google.com/project/gen-lang-client-0638075801/authentication/providers" 
              target="_blank" 
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-error text-on-error px-4 py-2 rounded-lg font-bold text-xs hover:bg-error/90 transition-colors"
            >
              <span className="material-symbols-outlined text-sm">open_in_new</span>
              前往 Firebase 控制台开启匿名登录
            </a>
          </div>
        )}

        <form onSubmit={handleTestLogin} className="w-full space-y-4">
          <div>
            <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1">测试用户名</label>
            <input 
              type="text" 
              required
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-3 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
              placeholder="例如：张三"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-1">选择所属部门</label>
            <select 
              value={department}
              onChange={e => setDepartment(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-4 py-3 text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all appearance-none"
            >
              {DEPARTMENTS.map(dept => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
          </div>

          <button 
            type="submit"
            disabled={loading}
            className="w-full py-4 mt-4 rounded-xl font-headline font-bold tracking-wide text-white bg-gradient-to-br from-primary to-primary-container shadow-lg shadow-primary/10 active:scale-95 transition-all flex items-center justify-center gap-3 disabled:opacity-70 disabled:active:scale-100"
          >
            {loading ? (
              <span className="material-symbols-outlined animate-spin">progress_activity</span>
            ) : (
              <span className="material-symbols-outlined">login</span>
            )}
            {loading ? '进入系统中...' : '快速进入测试'}
          </button>
        </form>
        
        <p className="mt-6 text-xs text-on-surface-variant/60 text-center">
          当前为快速测试模式，无需密码即可体验。
        </p>
      </div>
    </div>
  );
}
