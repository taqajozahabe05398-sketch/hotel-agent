import { GoogleGenAI, Type } from '@google/genai';
import { getSOPs } from './sopService';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface ParsedTask {
  department: string;
  description: string;
  status: string;
}

export interface AIResponse {
  transcription: string;
  summary: string;
  tasks: ParsedTask[];
}

export async function processVoiceRequest(base64Audio: string, mimeType: string): Promise<AIResponse> {
  const sops = await getSOPs();
  const sopContext = sops.length > 0 
    ? `\n\nHere are the hotel's Standard Operating Procedures (SOPs) for specific triggers. If the user's request matches a trigger, you MUST generate tasks according to the SOP actions:\n${JSON.stringify(sops, null, 2)}`
    : '';

  const prompt = `
You are an AI assistant for a luxury resort called "The Sanctuary".
A staff member has recorded a voice request. 
Please listen to the audio and provide:
1. A full transcription of what was said.
2. A short summary of the request.
3. A breakdown of the tasks required, assigning each to a specific department. 
   MUST use one of these exact Chinese department names: "客房部", "礼宾部", "维修部", "餐饮部", "前台".
${sopContext}

Return the result as a JSON object matching the requested schema.
`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: [
        {
          inlineData: {
            data: base64Audio,
            mimeType: mimeType
          }
        },
        prompt
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcription: { type: Type.STRING, description: "Full transcription of the audio" },
            summary: { type: Type.STRING, description: "Short summary of the request" },
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  department: { type: Type.STRING, description: "The department responsible for the task (e.g. 客房部)" },
                  description: { type: Type.STRING, description: "Description of the task" },
                  status: { type: Type.STRING, description: "Initial status, usually 'processing'" }
                },
                required: ["department", "description", "status"]
              }
            }
          },
          required: ["transcription", "summary", "tasks"]
        }
      }
    });

    const text = response.text || "{}";
    return JSON.parse(text) as AIResponse;
  } catch (error) {
    console.error("Error processing voice request:", error);
    throw error;
  }
}

export interface VoiceCommandResponse {
  transcription: string;
  intent: 'complete_task' | 'receive_task' | 'suspend_task' | 'read_tasks' | 'repeat_task' | 'unknown';
  targetTaskIndexes: number[];
}

export async function processCompletionVoice(base64Audio: string, mimeType: string, activeTasks: any[], lastBroadcastedTaskIndex: number | null = null): Promise<VoiceCommandResponse> {
  try {
    const defaultIndex = lastBroadcastedTaskIndex !== null ? lastBroadcastedTaskIndex : 0;
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: [
        {
          inlineData: {
            data: base64Audio,
            mimeType: mimeType,
          }
        },
        `You are an AI assistant helping a hotel staff member. The user just spoke a voice command.
        Here is the list of their current active tasks in JSON format:
        ${JSON.stringify(activeTasks.slice(0, 20).map((t, i) => ({ index: i, room: t.summary, task: t.description, status: t.status })))}
        
        The user was just broadcasted the task at index ${defaultIndex}.
        
        Listen to the audio and transcribe it.
        Determine the user's intent:
        - If they report completing a task (e.g., "305任务已完成", "做完了", "搞定了"), set intent to 'complete_task' and return its index in targetTaskIndexes.
        - If they acknowledge/receive a task (e.g., "收到", "明白", "去处理", "接收"), set intent to 'receive_task' and return its index.
        - If they want to put a task on hold (e.g., "挂起", "稍后处理", "现在没空", "等一下"), set intent to 'suspend_task' and return its index.
        - If they ask to read tasks (e.g., "请讲任务", "有什么任务", "播报任务"), set intent to 'read_tasks' and leave targetTaskIndexes empty.
        - If they didn't hear clearly or ask to repeat (e.g., "没听清", "再说一遍", "什么任务"), set intent to 'repeat_task' and leave targetTaskIndexes empty.
        - CRITICAL: If they just say "收到", "挂起", or "完成了" without specifying a room, ASSUME they mean the task at index ${defaultIndex}, so return [${defaultIndex}].
        - Otherwise, set intent to 'unknown'.`
      ],
      config: {
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcription: { type: Type.STRING },
            intent: { type: Type.STRING, description: "Must be 'complete_task', 'receive_task', 'suspend_task', 'read_tasks', 'repeat_task', or 'unknown'" },
            targetTaskIndexes: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER }
            }
          },
          required: ["transcription", "intent", "targetTaskIndexes"]
        }
      }
    });

    const jsonText = response.text || '{}';
    return JSON.parse(jsonText) as VoiceCommandResponse;
  } catch (error) {
    console.error("Error processing voice completion:", error);
    throw error;
  }
}

