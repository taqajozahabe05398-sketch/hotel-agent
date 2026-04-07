/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { ProfileScreen } from './components/ProfileScreen';
import { SentScreen } from './components/SentScreen';
import { RecordsScreen } from './components/RecordsScreen';
import { ReceivedScreen } from './components/ReceivedScreen';
import { LoginScreen } from './components/LoginScreen';
import { seedSOPsIfEmpty } from './services/sopService';

type Tab = 'sent' | 'received' | 'records' | 'profile';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('sent');
  const [user, setUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [highlightRecordId, setHighlightRecordId] = useState<string | null>(null);

  useEffect(() => {
    // Seed SOPs on app load
    seedSOPsIfEmpty();

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setLoading(false);
        setUserData(null);
      }
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (user) {
      const unsubscribeDoc = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
        if (docSnap.exists()) {
          setUserData(docSnap.data());
        }
        setLoading(false);
      });
      return () => unsubscribeDoc();
    }
  }, [user]);

  const navigateToRecord = (recordId: string) => {
    setHighlightRecordId(recordId);
    setActiveTab('records');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <span className="material-symbols-outlined text-primary text-4xl animate-spin">progress_activity</span>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <div className="min-h-screen bg-surface">
      <TopBar user={user} />
      
      {activeTab === 'profile' && <ProfileScreen user={user} userData={userData} />}
      {activeTab === 'sent' && <SentScreen user={user} />}
      {activeTab === 'records' && <RecordsScreen user={user} userData={userData} highlightRecordId={highlightRecordId} />}
      {activeTab === 'received' && <ReceivedScreen user={user} userData={userData} onNavigateToRecord={navigateToRecord} />}

      <BottomNav activeTab={activeTab} onChangeTab={setActiveTab} />
    </div>
  );
}
