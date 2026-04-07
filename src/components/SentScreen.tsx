import React, { useState, useRef, useEffect } from 'react';
import { User } from 'firebase/auth';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { processVoiceRequest, AIResponse } from '../services/aiService';

interface SentScreenProps {
  user: User;
}

export function SentScreen({ user }: SentScreenProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [requests, setRequests] = useState<any[]>([]);
  const [micError, setMicError] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const resumeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'requests'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const reqs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter((doc: any) => doc.creatorId === user.uid);
      setRequests(reqs);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'requests');
    });

    return () => {
      unsubscribe();
      if (resumeTimeoutRef.current) {
        clearTimeout(resumeTimeoutRef.current);
      }
      // Ensure we don't leave speech synthesis paused if component unmounts
      if ('speechSynthesis' in window && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    };
  }, [user.uid]);

  const startRecording = async (e?: React.SyntheticEvent) => {
    if (e) e.preventDefault();
    setMicError(null);
    
    if (resumeTimeoutRef.current) {
      clearTimeout(resumeTimeoutRef.current);
      resumeTimeoutRef.current = null;
    }

    // Pause any ongoing broadcast when user starts speaking
    if ('speechSynthesis' in window) {
      window.speechSynthesis.pause();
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
        await handleAudioSubmission(audioBlob);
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

  const handleAudioSubmission = async (audioBlob: Blob) => {
    setIsProcessing(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64data = (reader.result as string).split(',')[1];
        
        // Call Gemini AI
        const aiResult = await processVoiceRequest(base64data, 'audio/webm');
        
        // Extract unique target departments
        const targetDepartments = Array.from(new Set(aiResult.tasks.map(t => t.department)));

        // Save to Firestore
        await addDoc(collection(db, 'requests'), {
          creatorId: user.uid,
          createdAt: serverTimestamp(),
          audioData: base64data,
          duration: 0, // Could calculate actual duration if needed
          status: 'processing',
          transcription: aiResult.transcription,
          summary: aiResult.summary,
          tasks: aiResult.tasks,
          targetDepartments: targetDepartments
        });

        // Resume any paused broadcast after 3 seconds
        resumeTimeoutRef.current = setTimeout(() => {
          if ('speechSynthesis' in window && window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        }, 3000);

      };
    } catch (error) {
      console.error("Error processing audio:", error);
      alert("处理语音请求时出错，请重试。");
      
      // Resume any paused broadcast after 3 seconds even on error
      resumeTimeoutRef.current = setTimeout(() => {
        if ('speechSynthesis' in window && window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      }, 3000);
    } finally {
      setIsProcessing(false);
    }
  };

  const playAudio = (requestId: string, base64Audio: string) => {
    if (playingAudioId === requestId) {
      // Stop playing
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
      }
      setPlayingAudioId(null);
      return;
    }

    // Stop currently playing audio if any
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }

    const audio = new Audio(`data:audio/webm;base64,${base64Audio}`);
    audioPlayerRef.current = audio;
    
    audio.onended = () => {
      setPlayingAudioId(null);
    };

    audio.play().catch(e => console.error("Error playing audio:", e));
    setPlayingAudioId(requestId);
  };

  const activeRequests = requests.filter(r => r.status === 'processing');
  const pastRequests = requests.filter(r => r.status === 'resolved');

  return (
    <div className="pt-24 px-6 max-w-2xl mx-auto space-y-8 pb-48">
      <div className="space-y-1">
        <span className="font-label text-xs uppercase tracking-[0.2em] text-on-surface-variant/60 font-semibold">活跃请求树</span>
        <h2 className="text-3xl font-headline font-extrabold text-primary tracking-tight">我发出的</h2>
      </div>

      {isProcessing && (
        <div className="bg-primary-container text-on-primary-container p-4 rounded-xl flex items-center justify-center gap-3 animate-pulse">
          <span className="material-symbols-outlined animate-spin">progress_activity</span>
          <span className="font-headline font-bold">AI 正在处理您的语音请求...</span>
        </div>
      )}

      {activeRequests.length === 0 && !isProcessing && (
        <div className="text-center py-10 text-on-surface-variant">
          <p>当前没有活跃的请求</p>
        </div>
      )}

      {activeRequests.map((request) => (
        <div key={request.id} className="space-y-6">
          <section className="relative">
            <div className="bg-white/60 backdrop-blur-md rounded-[2rem] p-6 shadow-[0_8px_32px_rgba(30,51,37,0.06)] border border-white/40 relative z-10 overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16 blur-3xl"></div>
              
              <div className="flex justify-between items-start mb-6">
                <div className="space-y-1">
                  <h3 className="text-xl font-headline font-bold text-primary">{request.summary || '语音请求'}</h3>
                  <p className="text-sm text-on-surface-variant flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">schedule</span>
                    {request.createdAt?.toDate ? request.createdAt.toDate().toLocaleTimeString() : '刚刚'}
                  </p>
                </div>
                <span className="px-3 py-1 bg-primary text-white text-[10px] font-bold rounded-full uppercase tracking-widest">正在处理</span>
              </div>

              {request.audioData && (
                <div className="bg-surface-container-low rounded-2xl p-4 flex items-center gap-4">
                  <button 
                    onClick={() => playAudio(request.id, request.audioData)}
                    className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-white transition-transform active:scale-95"
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>
                      {playingAudioId === request.id ? 'stop' : 'play_arrow'}
                    </span>
                  </button>
                  <div className="flex-1 space-y-2">
                    <div className="flex items-end gap-[3px] h-6">
                      {[3,4,2,5,3,6,4,5,3,4,2,4,6,3].map((h, i) => (
                        <div key={i} className={`w-1 bg-primary rounded-full transition-all duration-300`} style={{ height: `${h * 4}px`, opacity: playingAudioId === request.id ? 1 : (i > 5 ? 0.2 : 1) }}></div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <p className="mt-4 text-sm text-on-surface-variant italic">"{request.transcription}"</p>
            </div>

            {request.tasks && request.tasks.length > 0 && (
              <div className="absolute left-10 top-full h-12 w-px bg-gradient-to-b from-primary/30 to-transparent"></div>
            )}
          </section>

          {request.tasks && request.tasks.length > 0 && (
            <div className="space-y-6 pl-10 relative">
              <div className="absolute left-0 top-0 bottom-0 w-px bg-gradient-to-b from-primary/20 via-primary/10 to-transparent"></div>
              
              {request.tasks.map((task: any, idx: number) => {
                const isResolved = task.status === 'resolved';
                const isReceived = task.status === 'received';
                return (
                  <div key={idx} className="relative">
                    <div className="absolute -left-10 top-1/2 w-10 h-px bg-primary/20"></div>
                    <div className={`bg-surface-container-low rounded-2xl p-5 flex items-start gap-4 transition-transform hover:scale-[1.01] ${isResolved ? 'opacity-60' : ''}`}>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isResolved ? 'bg-emerald-100 text-emerald-600' : isReceived ? 'bg-secondary-container text-secondary' : 'bg-primary-container text-primary'}`}>
                        <span className="material-symbols-outlined">{isResolved ? 'check_circle' : isReceived ? 'hearing' : 'assignment'}</span>
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex justify-between items-center">
                          <h4 className="font-headline font-bold text-primary">{task.department}</h4>
                          <span className={`text-[10px] font-label font-bold uppercase ${isResolved ? 'text-emerald-600' : isReceived ? 'text-secondary' : 'text-primary/60'}`}>
                            {isResolved ? '已完成' : isReceived ? '已接收' : '待处理'}
                          </span>
                        </div>
                        <p className={`text-sm ${isResolved ? 'line-through text-on-surface-variant' : 'text-on-surface-variant'}`}>{task.description}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}

      <div className="pt-8 space-y-4">
        <h4 className="text-sm font-headline font-bold text-on-surface-variant/40 uppercase tracking-widest">今日记录</h4>
        <div className="space-y-4">
          {pastRequests.slice(0, 5).map((item) => (
            <div key={item.id} className="bg-white/40 rounded-2xl p-4 flex items-center justify-between border border-outline-variant/10">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700">
                  <span className="material-symbols-outlined text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                </div>
                <div>
                  <p className="text-sm font-bold text-primary">{item.summary}</p>
                  <p className="text-[10px] text-on-surface-variant">已完成 · {item.createdAt?.toDate ? item.createdAt.toDate().toLocaleTimeString() : ''}</p>
                </div>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant/30">chevron_right</span>
            </div>
          ))}
          {pastRequests.length === 0 && (
            <p className="text-sm text-on-surface-variant">暂无记录</p>
          )}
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
          className={`w-full h-16 rounded-full flex items-center justify-center gap-3 text-white shadow-2xl transition-all select-none ${isRecording ? 'scale-95 bg-error' : 'bg-primary/90'} disabled:opacity-50`} 
          style={{ backdropFilter: 'blur(20px)', touchAction: 'none' }}
        >
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${isRecording ? 'bg-white/20' : 'bg-white/10'}`}>
            <span className={`material-symbols-outlined ${isRecording ? 'animate-pulse' : ''}`}>mic</span>
          </div>
          <span className="font-headline font-bold text-base tracking-wide">
            {isRecording ? '松开结束录音' : '长按语音发起'}
          </span>
        </button>
      </div>
    </div>
  );
}
