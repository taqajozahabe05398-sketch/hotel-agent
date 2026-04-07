import React, { useState, useEffect, useRef } from 'react';
import { User } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { processCompletionVoice } from '../services/aiService';

interface ReceivedScreenProps {
  user: User;
  userData: any;
  onNavigateToRecord?: (recordId: string) => void;
}

export function ReceivedScreen({ user, userData, onNavigateToRecord }: ReceivedScreenProps) {
  const [requests, setRequests] = useState<any[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [activeBroadcastKey, setActiveBroadcastKey] = useState<string | null>(null);
  
  const previousRequestsRef = useRef<any[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const lastBroadcastedTaskIndexRef = useRef<number | null>(null);
  const announcedTasksRef = useRef<Set<string>>(new Set());
  const resumeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Show guide on first visit
  useEffect(() => {
    if (!localStorage.getItem('hasSeenVoiceGuide')) {
      setShowGuide(true);
    }
  }, []);

  const closeGuide = () => {
    localStorage.setItem('hasSeenVoiceGuide', 'true');
    setShowGuide(false);
    // Unlock audio on user interaction
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance('');
      window.speechSynthesis.speak(utterance);
      window.speechSynthesis.resume();
    }
  };

  useEffect(() => {
    if (!userData?.department || userData.department === '未分配') return;

    const q = query(
      collection(db, 'requests'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reqs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter((doc: any) => doc.targetDepartments && doc.targetDepartments.includes(userData.department));
      
      // We don't need the old notification logic here anymore, 
      // as we have a dedicated active push useEffect below.
      previousRequestsRef.current = reqs;
      setRequests(reqs);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'requests');
    });

    return () => {
      unsubscribe();
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
    };
  }, [userData?.department]);

  // Active Push for New Tasks
  useEffect(() => {
    if (showGuide || !userData?.department || requests.length === 0) return;
    
    let unannouncedTask = null;
    let unannouncedIdx = -1;
    
    let flatIndex = 0;
    for (const req of requests) {
      for (let i = 0; i < req.tasks.length; i++) {
        const t = req.tasks[i];
        if (t.department === userData.department && t.status !== 'resolved') {
          const taskKey = `${req.id}-${i}`;
          if (t.status === 'processing' && !announcedTasksRef.current.has(taskKey)) {
            unannouncedTask = { ...t, summary: req.summary, reqId: req.id, originalIndex: i };
            unannouncedIdx = flatIndex;
            announcedTasksRef.current.add(taskKey);
            break;
          }
          flatIndex++;
        }
      }
      if (unannouncedTask) break;
    }

    if (unannouncedTask) {
      const key = `${unannouncedTask.reqId}-${unannouncedTask.originalIndex}`;
      setActiveBroadcastKey(key);
      lastBroadcastedTaskIndexRef.current = unannouncedIdx;
      speak(`呼叫${userData.department}。新任务：${unannouncedTask.summary}，需要${unannouncedTask.description}。请回复。`);
    }
  }, [requests, showGuide, userData?.department]);

  // Active Push for Suspended Tasks Timeout
  useEffect(() => {
    if (showGuide || !userData?.department) return;
    
    const interval = setInterval(() => {
      let flatIndex = 0;
      for (const req of requests) {
        for (let i = 0; i < req.tasks.length; i++) {
          const t = req.tasks[i];
          if (t.department === userData.department && t.status !== 'resolved') {
            if (t.status === 'suspended' && t.suspendedAt) {
              const suspendedTime = t.suspendedAt;
              if (Date.now() - suspendedTime > 15 * 60 * 1000) { // 15 minutes
                const taskKey = `${req.id}-${i}-timeout`;
                const realKey = `${req.id}-${i}`;
                if (!announcedTasksRef.current.has(taskKey)) {
                  announcedTasksRef.current.add(taskKey);
                  lastBroadcastedTaskIndexRef.current = flatIndex;
                  setActiveBroadcastKey(realKey);
                  speak(`超时提醒：${req.summary}，需要${t.description}，已挂起超过15分钟。请回复。`);
                  return; // Only speak one at a time
                }
              }
            }
            flatIndex++;
          }
        }
      }
    }, 60000); // Check every minute
    
    return () => clearInterval(interval);
  }, [requests, showGuide, userData?.department]);

  const speak = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      window.speechSynthesis.speak(utterance);
      window.speechSynthesis.resume(); // Crucial for iOS Safari async speech
    }
  };

  const getNextTaskDesc = (excludeReqId?: string, excludeTaskIdx?: number) => {
    for (const req of requests) {
      for (let i = 0; i < req.tasks.length; i++) {
        const t = req.tasks[i];
        if (t.department === userData.department && t.status === 'processing') {
          if (req.id === excludeReqId && i === excludeTaskIdx) continue;
          return { desc: `${req.summary}，需要${t.description}`, key: `${req.id}-${i}` };
        }
      }
    }
    return null;
  };

  const handleListen = async (requestId: string, taskIndex: number, currentTasks: any[], summary: string) => {
    try {
      const updatedTasks = currentTasks.map(t => ({...t}));
      updatedTasks[taskIndex].status = 'received';
      
      const requestRef = doc(db, 'requests', requestId);
      await updateDoc(requestRef, {
        tasks: updatedTasks
      });

      const nextTask = getNextTaskDesc(requestId, taskIndex);
      if (nextTask) {
        setActiveBroadcastKey(nextTask.key);
        speak(`已接收。下一个任务：${nextTask.desc}。请回复收到、已完成或稍后处理。`);
      } else {
        setActiveBroadcastKey(null);
        speak(`已接收。所有任务已播报完毕。`);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
    }
  };

  const handleSuspendTask = async (requestId: string, taskIndex: number, currentTasks: any[]) => {
    try {
      const updatedTasks = currentTasks.map(t => ({...t}));
      updatedTasks[taskIndex].status = 'suspended';
      updatedTasks[taskIndex].suspendedAt = Date.now();
      
      const requestRef = doc(db, 'requests', requestId);
      await updateDoc(requestRef, {
        tasks: updatedTasks
      });

      const nextTask = getNextTaskDesc(requestId, taskIndex);
      if (nextTask) {
        setActiveBroadcastKey(nextTask.key);
        speak(`已挂起。下一个任务：${nextTask.desc}。请回复。`);
      } else {
        setActiveBroadcastKey(null);
        speak(`已挂起。当前无其他待处理任务。`);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
    }
  };

  const handleCompleteTask = async (requestId: string, taskIndex: number, currentTasks: any[]) => {
    try {
      const updatedTasks = currentTasks.map(t => ({...t}));
      updatedTasks[taskIndex].status = 'resolved';
      
      const allResolved = updatedTasks.every(t => t.status === 'resolved');
      
      const requestRef = doc(db, 'requests', requestId);
      await updateDoc(requestRef, {
        tasks: updatedTasks,
        status: allResolved ? 'resolved' : 'processing',
        updatedAt: serverTimestamp()
      });

      const nextTask = getNextTaskDesc(requestId, taskIndex);
      if (nextTask) {
        setActiveBroadcastKey(nextTask.key);
        speak(`已完成。下一个任务：${nextTask.desc}。请回复收到、已完成或稍后处理。`);
      } else {
        setActiveBroadcastKey(null);
        speak(`已完成。所有任务已播报完毕。`);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
    }
  };

  const startRecording = async (e?: React.SyntheticEvent) => {
    if (e) e.preventDefault();
    setMicError(null);
    
    if (resumeTimeoutRef.current) {
      clearTimeout(resumeTimeoutRef.current);
      resumeTimeoutRef.current = null;
    }

    // Interrupt current broadcast when user starts speaking
    if ('speechSynthesis' in window) {
      window.speechSynthesis.pause();
      window.speechSynthesis.cancel();
    }
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError("当前环境不支持麦克风，请点击右上角在新标签页中打开应用。");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await handleVoiceCompletion(audioBlob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error: any) {
      console.error("Error accessing microphone:", error);
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        setMicError("麦克风权限被拒绝，请在浏览器设置中允许访问。");
      } else {
        setMicError("无法访问麦克风: " + error.message);
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const handleVoiceCompletion = async (audioBlob: Blob) => {
    setIsProcessing(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        try {
          const base64data = (reader.result as string).split(',')[1];
          
          // Gather all active tasks for this department
          const activeTasksList: any[] = [];
          let currentBroadcastIndex: number | null = null;
          
          requests.forEach(req => {
            req.tasks.forEach((task: any, idx: number) => {
              if (task.department === userData.department && task.status !== 'resolved') {
                const key = `${req.id}-${idx}`;
                if (key === activeBroadcastKey) {
                  currentBroadcastIndex = activeTasksList.length;
                }
                activeTasksList.push({
                  requestId: req.id,
                  taskIndex: idx,
                  summary: req.summary,
                  description: task.description,
                  status: task.status,
                  allTasks: req.tasks,
                  key: key
                });
              }
            });
          });

          if (activeTasksList.length === 0) {
            setIsProcessing(false);
            return;
          }

          // Call Gemini AI to identify intent and tasks
          const aiResult = await processCompletionVoice(base64data, 'audio/webm', activeTasksList, currentBroadcastIndex);
          
          const getNextProcessingTaskIndex = (excludeIndexes: number[] = []) => {
            return activeTasksList.findIndex((t, i) => t.status === 'processing' && !excludeIndexes.includes(i));
          };

          if (aiResult.intent === 'repeat_task') {
            if (currentBroadcastIndex !== null && currentBroadcastIndex < activeTasksList.length) {
              const t = activeTasksList[currentBroadcastIndex];
              setActiveBroadcastKey(t.key);
              speak(`重复播报：${t.summary}，需要${t.description}。请回复。`);
            } else {
              speak(`当前没有可重复播报的任务。`);
            }
          } else if (aiResult.intent === 'read_tasks') {
            const nextTaskIndex = getNextProcessingTaskIndex();
            if (nextTaskIndex !== -1) {
              const nextTask = activeTasksList[nextTaskIndex];
              setActiveBroadcastKey(nextTask.key);
              speak(`待处理任务：${nextTask.summary}，需要${nextTask.description}。请回复。`);
            } else {
              setActiveBroadcastKey(null);
              speak(`当前没有未接收的任务。`);
            }
          } else if (aiResult.intent === 'receive_task' || aiResult.intent === 'complete_task' || aiResult.intent === 'suspend_task') {
            const newStatus = aiResult.intent === 'complete_task' ? 'resolved' : aiResult.intent === 'suspend_task' ? 'suspended' : 'received';
            
            for (const index of aiResult.targetTaskIndexes) {
              if (index >= 0 && index < activeTasksList.length) {
                const taskToComplete = activeTasksList[index];
                // Deep copy to avoid mutating local state
                const updatedTasks = taskToComplete.allTasks.map((t: any) => ({...t}));
                updatedTasks[taskToComplete.taskIndex].status = newStatus;
                if (newStatus === 'suspended') {
                  updatedTasks[taskToComplete.taskIndex].suspendedAt = Date.now();
                }
                
                const allResolved = updatedTasks.every((t: any) => t.status === 'resolved');
                
                const requestRef = doc(db, 'requests', taskToComplete.requestId);
                await updateDoc(requestRef, {
                  tasks: updatedTasks,
                  status: allResolved ? 'resolved' : 'processing',
                  updatedAt: serverTimestamp()
                });
              }
            }

            const prefix = newStatus === 'resolved' ? '已完成。' : newStatus === 'suspended' ? '已挂起。' : '已接收。';
            const nextTaskIndex = getNextProcessingTaskIndex(aiResult.targetTaskIndexes);
            
            if (nextTaskIndex !== -1) {
              const nextTask = activeTasksList[nextTaskIndex];
              setActiveBroadcastKey(nextTask.key);
              speak(`${prefix}下一个任务：${nextTask.summary}，需要${nextTask.description}。请回复。`);
            } else {
              setActiveBroadcastKey(null);
              speak(`${prefix}当前无其他待处理任务。`);
            }
          } else {
            speak(`未能识别您的指令，请重试。`);
            resumeTimeoutRef.current = setTimeout(() => {
              if (currentBroadcastIndex !== null && currentBroadcastIndex < activeTasksList.length) {
                const t = activeTasksList[currentBroadcastIndex];
                speak(`继续播报：${t.summary}，需要${t.description}。请回复。`);
              }
            }, 3000);
          }
        } catch (error) {
          console.error("Error inside voice processing:", error);
          speak("处理语音时出错，请重试。");
          resumeTimeoutRef.current = setTimeout(() => {
            if (currentBroadcastIndex !== null && currentBroadcastIndex < activeTasksList.length) {
              const t = activeTasksList[currentBroadcastIndex];
              speak(`继续播报：${t.summary}，需要${t.description}。请回复。`);
            }
          }, 3000);
        } finally {
          setIsProcessing(false);
        }
      };
    } catch (error) {
      console.error("Error processing voice completion:", error);
      speak("处理语音时出错，请重试。");
      setIsProcessing(false);
    }
  };

  if (!userData?.department || userData.department === '未分配') {
    return (
      <div className="pt-24 px-6 max-w-2xl mx-auto flex flex-col items-center justify-center min-h-[60vh] text-center">
        <span className="material-symbols-outlined text-6xl text-on-surface-variant/30 mb-4">domain_disabled</span>
        <h2 className="text-xl font-headline font-bold text-primary mb-2">尚未分配部门</h2>
        <p className="text-on-surface-variant">请前往“个人中心”设置您的所属部门，以便接收相关任务。</p>
      </div>
    );
  }

  const allMyTasks: any[] = [];
  requests.forEach(req => {
    req.tasks.forEach((task: any, idx: number) => {
      if (task.department === userData.department) {
        allMyTasks.push({
          requestId: req.id,
          taskIndex: idx,
          summary: req.summary,
          description: task.description,
          status: task.status,
          createdAt: req.createdAt,
          updatedAt: req.updatedAt,
          suspendedAt: task.suspendedAt,
          allTasks: req.tasks,
          key: `${req.id}-${idx}`
        });
      }
    });
  });

  const activeBroadcastTask = allMyTasks.find(t => t.key === activeBroadcastKey);
  const otherTasks = allMyTasks.filter(t => t.key !== activeBroadcastKey);

  const pendingTasks = otherTasks.filter(t => t.status === 'processing' || t.status === 'suspended');
  const receivedTasks = otherTasks.filter(t => t.status === 'received');
  const completedTasks = otherTasks.filter(t => t.status === 'resolved');

  const renderTaskCard = (task: any, isHighlighted: boolean = false) => {
    const isResolved = task.status === 'resolved';
    const isReceived = task.status === 'received';
    const isSuspended = task.status === 'suspended';
    
    return (
      <div 
        key={task.key} 
        className={`p-4 rounded-2xl flex flex-col gap-3 transition-all duration-300 ${
          isHighlighted 
            ? 'bg-primary-container border-2 border-primary shadow-lg scale-[1.02] ring-4 ring-primary/20' 
            : isResolved 
              ? 'bg-surface-container-low opacity-60' 
              : isSuspended 
                ? 'bg-amber-50 border border-amber-200' 
                : isReceived 
                  ? 'bg-secondary-container/30 border border-secondary/20' 
                  : 'bg-surface-container-lowest border border-outline-variant/20 custom-shadow'
        }`}
      >
        <div className="flex justify-between items-start">
          <div>
            <h3 className={`text-base font-headline font-bold ${isHighlighted ? 'text-on-primary-container' : 'text-primary'}`}>
              {task.summary}
            </h3>
            <span className="font-label text-[10px] uppercase tracking-widest text-on-surface-variant/70">
              {task.createdAt?.toDate ? task.createdAt.toDate().toLocaleTimeString() : ''}
            </span>
          </div>
          <span className={`px-2 py-1 text-[10px] font-bold rounded-full uppercase tracking-widest ${
            isResolved ? 'bg-emerald-100 text-emerald-700' :
            isSuspended ? 'bg-amber-100 text-amber-700' :
            isReceived ? 'bg-secondary-container text-on-secondary-container' :
            'bg-error-container text-on-error-container'
          }`}>
            {isResolved ? '已完成' : isSuspended ? '已挂起' : isReceived ? '已接收' : '待处理'}
          </span>
        </div>
        
        <div className="flex items-center gap-3">
          <span className={`material-symbols-outlined ${
            isHighlighted ? 'text-primary' :
            isResolved ? 'text-emerald-600' : 
            isSuspended ? 'text-amber-600' : 
            isReceived ? 'text-secondary' : 
            'text-primary'
          }`}>
            {isResolved ? 'check_circle' : isSuspended ? 'schedule' : isReceived ? 'hearing' : 'notifications_active'}
          </span>
          <span className={`text-sm font-medium flex-1 ${
            isResolved ? 'line-through text-on-surface-variant' : 
            isHighlighted ? 'text-on-primary-container' : 'text-on-surface'
          }`}>
            {task.description}
          </span>
        </div>

        <div className="flex justify-end gap-2 mt-1">
          {!isResolved && !isReceived && !isSuspended && (
            <>
              <button 
                onClick={() => handleSuspendTask(task.requestId, task.taskIndex, task.allTasks)}
                className="px-4 py-2 bg-surface-container-high text-on-surface text-xs font-bold rounded-xl active:scale-95 transition-transform"
              >
                挂起
              </button>
              <button 
                onClick={() => handleListen(task.requestId, task.taskIndex, task.allTasks, task.summary)}
                className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl active:scale-95 transition-transform flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">hearing</span>
                接收
              </button>
            </>
          )}
          {(isReceived || isSuspended) && !isResolved && (
            <button 
              onClick={() => handleCompleteTask(task.requestId, task.taskIndex, task.allTasks)}
              className="px-5 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl active:scale-95 transition-transform flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[14px]">check</span>
              完成
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="pt-24 px-6 max-w-7xl mx-auto space-y-8 pb-48">
      <div className="space-y-1">
        <span className="font-label text-xs uppercase tracking-[0.2em] text-on-surface-variant/60 font-semibold">部门任务池</span>
        <h2 className="text-3xl font-headline font-extrabold text-primary tracking-tight">我接到的</h2>
        <p className="text-sm text-on-surface-variant font-medium">当前部门：<span className="text-primary font-bold">{userData.department}</span></p>
      </div>

      {isProcessing && (
        <div className="bg-primary-container text-on-primary-container p-4 rounded-xl flex items-center justify-center gap-3 animate-pulse">
          <span className="material-symbols-outlined animate-spin">progress_activity</span>
          <span className="font-headline font-bold">正在识别完成指令...</span>
        </div>
      )}

      {allMyTasks.length === 0 && !isProcessing && (
        <div className="text-center py-10 text-on-surface-variant">
          <p>当前没有需要处理的任务</p>
        </div>
      )}

      <div className="space-y-8">
        {activeBroadcastTask && (
          <div className="mb-8 animate-fade-in">
            <h4 className="text-sm font-headline font-bold text-primary uppercase tracking-widest mb-3 flex items-center gap-2">
              <span className="material-symbols-outlined animate-pulse">volume_up</span>
              正在播报
            </h4>
            {renderTaskCard(activeBroadcastTask, true)}
          </div>
        )}

        {/* Section 1: 待处理 / 已挂起 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          <div className="flex flex-col">
            <h4 className="text-sm font-headline font-bold text-on-surface-variant/60 uppercase tracking-widest mb-3">待处理 / 已挂起 ({pendingTasks.length})</h4>
            <div className="space-y-3 flex-1">
              {pendingTasks.map(task => renderTaskCard(task))}
              {pendingTasks.length === 0 && <p className="text-xs text-on-surface-variant/40">暂无任务</p>}
            </div>
          </div>

          {/* Section 2: 已接收 (处理中) */}
          <div className="flex flex-col">
            <h4 className="text-sm font-headline font-bold text-secondary uppercase tracking-widest mb-3">已接收 (处理中) ({receivedTasks.length})</h4>
            <div className="space-y-3 flex-1">
              {receivedTasks.map(task => renderTaskCard(task))}
              {receivedTasks.length === 0 && <p className="text-xs text-on-surface-variant/40">暂无任务</p>}
            </div>
          </div>

          {/* Section 3: 已完成 */}
          <div className="flex flex-col">
            <h4 className="text-sm font-headline font-bold text-emerald-600 uppercase tracking-widest mb-3">已完成 ({completedTasks.length})</h4>
            <div className="space-y-3 flex-1">
              {completedTasks.slice(0, 10).map(task => renderTaskCard(task))}
              {completedTasks.length === 0 && <p className="text-xs text-on-surface-variant/40">暂无任务</p>}
            </div>
          </div>
        </div>
      </div>

      <div className="fixed bottom-32 left-1/2 -translate-x-1/2 w-[calc(100%-3rem)] max-w-lg z-40 flex flex-col items-center gap-2">
        {micError && (
          <div className="bg-error-container text-on-error-container text-xs px-4 py-2 rounded-lg shadow-lg text-center w-full animate-fade-in">
            {micError}
          </div>
        )}
        <button 
          onPointerDown={startRecording}
          onPointerUp={stopRecording}
          onPointerLeave={stopRecording}
          onPointerCancel={stopRecording}
          onContextMenu={(e) => e.preventDefault()}
          disabled={isProcessing}
          className={`w-full h-16 rounded-full flex items-center justify-center gap-3 text-white shadow-2xl transition-all select-none ${isRecording ? 'scale-95 bg-secondary' : 'bg-secondary/90'} disabled:opacity-50`} 
          style={{ backdropFilter: 'blur(20px)', touchAction: 'none' }}
        >
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${isRecording ? 'bg-white/20' : 'bg-white/10'}`}>
            <span className={`material-symbols-outlined ${isRecording ? 'animate-pulse' : ''}`}>mic</span>
          </div>
          <span className="font-headline font-bold text-base tracking-wide">
            {isRecording ? '松开结束录音' : '按住回复"收到"或"稍后处理"'}
          </span>
        </button>
      </div>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-6 animate-fade-in">
          <div className="bg-surface rounded-3xl p-8 max-w-sm w-full custom-shadow">
            <div className="w-16 h-16 bg-primary-container text-primary rounded-full flex items-center justify-center mb-6 mx-auto">
              <span className="material-symbols-outlined text-3xl">hearing</span>
            </div>
            <h3 className="text-2xl font-headline font-bold text-on-surface text-center mb-4">欢迎使用智能对讲机</h3>
            <div className="space-y-4 text-on-surface-variant text-sm mb-8">
              <p>系统会像真实对讲机一样，<strong className="text-primary">主动播报</strong>派发给您的任务。</p>
              <p>当您听到任务播报后，请按住下方麦克风按钮回复：</p>
              <ul className="list-disc pl-5 space-y-2">
                <li>说 <strong className="text-secondary">"收到"</strong>：接收该任务</li>
                <li>说 <strong className="text-amber-600">"稍后处理"</strong>：挂起任务，系统会在15分钟后再次提醒</li>
                <li>说 <strong className="text-emerald-600">"做完了"</strong>：完成该任务</li>
                <li>说 <strong className="text-primary">"没听清"</strong>：系统会再播报一遍</li>
              </ul>
            </div>
            <button 
              onClick={closeGuide}
              className="w-full py-4 bg-primary text-white rounded-xl font-bold tracking-wide active:scale-95 transition-transform"
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
