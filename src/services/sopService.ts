import { collection, getDocs, setDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';

const DEFAULT_SOPS = [
  {
    id: "sop_large_group",
    trigger: "临时来了大量客人/旅行团/20个客人",
    actions: [
      { department: "前台", task: "增开接待窗口，快速办理入住手续" },
      { department: "礼宾部", task: "协助搬运大量行李，引导客流" },
      { department: "客房部", task: "确认预留客房状态，准备批量房卡和欢迎物品" }
    ]
  },
  {
    id: "sop_medical_emergency",
    trigger: "客人突发疾病/晕倒/需要医疗救助",
    actions: [
      { department: "前台", task: "立即拨打120急救电话，并通知值班经理" },
      { department: "礼宾部", task: "携带急救箱前往现场，维持秩序，引导救护车" },
      { department: "客房部", task: "如在客房发生，协助清理现场并提供必要布草" }
    ]
  },
  {
    id: "sop_equipment_failure",
    trigger: "客房设备损坏（如漏水、空调不制冷）",
    actions: [
      { department: "维修部", task: "携带工具立即前往客房进行排查和维修" },
      { department: "客房部", task: "协助清理现场（如漏水需提供毛巾/吸水机）" },
      { department: "前台", task: "联系客人致歉，必要时准备同房型换房" }
    ]
  }
];

export async function seedSOPsIfEmpty() {
  try {
    const sopsRef = collection(db, 'sops');
    const snapshot = await getDocs(sopsRef);
    
    if (snapshot.empty) {
      console.log("Seeding default SOPs...");
      for (const sop of DEFAULT_SOPS) {
        await setDoc(doc(db, 'sops', sop.id), {
          trigger: sop.trigger,
          actions: sop.actions
        });
      }
      console.log("SOPs seeded successfully.");
    }
  } catch (error) {
    console.error("Error seeding SOPs:", error);
  }
}

export async function getSOPs() {
  try {
    const sopsRef = collection(db, 'sops');
    const snapshot = await getDocs(sopsRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    console.error("Error fetching SOPs:", error);
    return [];
  }
}
