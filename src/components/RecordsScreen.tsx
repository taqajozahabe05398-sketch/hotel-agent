import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

interface RecordsScreenProps {
  user: User;
  userData: any;
  highlightRecordId?: string | null;
}

export function RecordsScreen({ user, userData, highlightRecordId }: RecordsScreenProps) {
  const [requests, setRequests] = useState<any[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const q = query(
      collection(db, 'requests'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reqs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter((doc: any) => doc.creatorId === user.uid || (doc.targetDepartments && doc.targetDepartments.includes(userData?.department)));
      setRequests(reqs);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'requests');
    });

    return () => unsubscribe();
  }, [user.uid, userData?.department]);

  useEffect(() => {
    if (highlightRecordId && requests.length > 0) {
      setExpandedIds(prev => new Set(prev).add(highlightRecordId));
      
      // Scroll to the highlighted record
      setTimeout(() => {
        const el = document.getElementById(`record-${highlightRecordId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('ring-2', 'ring-primary', 'ring-offset-2', 'ring-offset-surface');
          setTimeout(() => {
            el.classList.remove('ring-2', 'ring-primary', 'ring-offset-2', 'ring-offset-surface');
          }, 2000);
        }
      }, 300);
    }
  }, [highlightRecordId, requests.length]);

  const toggleExpand = (id: string) => {
    setExpandedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  return (
    <div className="pt-24 px-6 max-w-2xl mx-auto pb-32">
      <section className="mb-10">
        <h1 className="text-2xl font-headline font-bold tracking-tight text-primary mb-2">服务记录</h1>
        <p className="text-sm text-on-surface-variant font-medium">追踪客人请求与 AI 转录记录</p>
      </section>

      {requests.length === 0 && (
        <div className="text-center py-10 text-on-surface-variant">
          <p>暂无服务记录</p>
        </div>
      )}

      <div className="space-y-4">
        {requests.map((request) => {
          const isExpanded = expandedIds.has(request.id);
          return (
            <div 
              key={request.id} 
              id={`record-${request.id}`}
              className="bg-surface-container-lowest rounded-xl custom-shadow overflow-hidden transition-all duration-500"
            >
              <div 
                className="p-4 flex justify-between items-center cursor-pointer hover:bg-surface-container-low/30"
                onClick={() => toggleExpand(request.id)}
              >
                <div className="flex-1 pr-4">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-variant/70">
                      {request.createdAt?.toDate ? request.createdAt.toDate().toLocaleString() : ''}
                    </span>
                    <div className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${request.status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : 'bg-primary-container text-on-primary-container'}`}>
                      {request.status === 'resolved' ? '已解决' : '处理中'}
                    </div>
                  </div>
                  <h2 className="text-base font-headline font-semibold text-primary truncate">{request.summary || '语音请求'}</h2>
                </div>
                <span className={`material-symbols-outlined text-on-surface-variant transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}>
                  expand_more
                </span>
              </div>

              {isExpanded && (
                <div className="p-4 pt-0 border-t border-outline-variant/20 bg-surface-container-lowest/50">
                  <div className="space-y-6 relative mt-4">
                    <div className="absolute left-[15px] top-4 bottom-4 w-[2px] bg-surface-container-high rounded-full"></div>
                    
                    <div className="relative flex gap-4">
                      <div className="z-10 w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-primary border-4 border-surface-container-lowest">
                        <span className="material-symbols-outlined text-sm">mic</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-xs font-semibold text-primary">原始请求</span>
                        </div>
                        <div className="bg-surface-container-low/50 rounded-lg p-3 flex items-center gap-2">
                          <span className="material-symbols-outlined text-primary text-sm">play_arrow</span>
                          <div className="flex-1 h-4 flex items-center gap-[2px]">
                            {[3,5,7,4,6,8,5,2,4,6,3,5,7,4,6].map((h, i) => (
                              <div key={i} className={`w-[2px] bg-primary rounded-full`} style={{ height: `${h * 2}px`, opacity: i > 6 ? 0.2 : 1 }}></div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="relative flex gap-4">
                      <div className="z-10 w-8 h-8 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container border-4 border-surface-container-lowest">
                        <span className="material-symbols-outlined text-sm">auto_awesome</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-xs font-semibold text-primary">AI 摘要</span>
                        </div>
                        <div className="bg-secondary-container/30 rounded-lg p-3">
                          <p className="text-xs text-on-secondary-container leading-relaxed mb-2">
                            {request.transcription}
                          </p>
                          <div className="flex flex-col gap-1.5">
                            {request.tasks && request.tasks.map((task: any, idx: number) => (
                              <div key={idx} className="flex items-start gap-1.5 text-[11px] text-on-surface-variant">
                                <span className="material-symbols-outlined text-[12px] mt-0.5">task_alt</span>
                                <div>
                                  <span className="font-semibold">{task.department}:</span> {task.description}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {request.status === 'resolved' && (
                      <div className="relative flex gap-4">
                        <div className="z-10 w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-on-primary-container border-4 border-surface-container-lowest">
                          <span className="material-symbols-outlined text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                        </div>
                        <div className="flex-1">
                          <div className="flex justify-between items-center mb-1">
                            <span className="text-xs font-semibold text-primary">执行回执</span>
                          </div>
                          <div className="bg-surface-container-low/50 rounded-lg p-3 flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary text-sm">check</span>
                            <span className="text-xs text-on-surface-variant">所有部门任务已完成</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex justify-center">
        <button className="flex items-center gap-2 text-primary font-semibold text-xs hover:underline decoration-primary-fixed-dim decoration-2 underline-offset-4 transition-all">
          <span className="material-symbols-outlined text-sm">download</span>
          导出日报
        </button>
      </div>
    </div>
  );
}
