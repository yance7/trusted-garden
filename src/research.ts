import type { Bilingual, Language, StationId } from './stations.ts';

export type Plot = 'A' | 'B' | 'C';
export type Sample = 'high' | 'fresh' | 'low';
export type Decision = 'irrigate' | 'hold-water' | 'aerate' | 'hold-air' | 'circulate' | 'hold-flow' | 'file-eye' | 'hold-eye';
export type Observation = 'plot-A' | 'plot-B' | 'plot-C' | 'soil-profile' | 'pond-quiet' | 'pond-burst' | 'pond-glare' | 'loop-tank' | 'loop-filter' | 'loop-beds' | 'loop-return' | 'eye-high' | 'eye-fresh' | 'eye-low';
export type EventType = Decision | Observation | 'feed-pulse' | 'signoff';
export interface ResearchEvent { id: string; at: string; type: EventType; station: StationId; sample?: Sample; fromSecondReview?: true }
export interface ResearchSession { version: 1; run: number; events: ResearchEvent[] }
export const researchKey = 'trusted-garden:research:v1';

export const plotNames: Record<Plot, Bilingual> = {
  A: { en: 'Untreated control', zh: '未施用增效剂的对照' },
  B: { en: 'COS treatment', zh: '壳寡糖（COS）处理' },
  C: { en: 'Low input', zh: '低投入处理' }
};

// One fixed teaching case makes a restarted inspection directly comparable.
// Sensor values are scenario observations, not measurements from the original study.
export const plots = {
  A: { shallow: 27.8, deep: 28.6, canopy: 26.1, growth: 8.6 },
  B: { shallow: 29.4, deep: 29.1, canopy: 25.7, growth: 12.8 },
  C: { shallow: 18.2, deep: 20.4, canopy: 28.3, growth: 7.4 }
} as const;
export const pondWindows = [
  { key: 'quiet', from: 0, to: 2, splashes: [0.80], rises: 1, title: { en: 'Quiet surface', zh: '水面平静' }, note: { en: 'One fish rises near a single splash.', zh: '一尾鱼浮到水面，同时出现一个水声脉冲。' } },
  { key: 'burst', from: 2, to: 4, splashes: [2.13, 2.46, 2.94, 3.25, 3.66], rises: 4, title: { en: 'Surface cluster', zh: '水面聚集' }, note: { en: 'Four rises overlap five splashes. Feeding and low oxygen can both draw fish to the surface.', zh: '四次浮头伴随五个水声脉冲。摄食和低溶氧都可能让鱼聚到水面。' } },
  { key: 'glare', from: 4, to: 6, splashes: [4.57, 5.32], rises: 0, title: { en: 'Glare on camera', zh: '画面反光' }, note: { en: 'Two splashes remain audible while reflected light obscures the fish.', zh: '反光遮住鱼体，仍可听见两次水花声。' } }
] as const;
export const loopNodes = [
  { key: 'tank', title: { en: 'Fish tank', zh: '养鱼池' }, note: { en: 'Water carries dissolved waste from the fish tank toward the filter.', zh: '含有鱼类排泄物的水从鱼池流向过滤单元。' } },
  { key: 'filter', title: { en: 'Biofilter', zh: '生物滤池' }, note: { en: 'The filter traps particles. Its biofilm helps convert dissolved ammonia into nitrate.', zh: '过滤单元截留颗粒，滤材上的生物膜促进氨向硝酸盐转化。' } },
  { key: 'beds', title: { en: 'Grow bed', zh: '种植床' }, note: { en: 'Plant roots take up some dissolved nutrients from the circulating water.', zh: '植物根系从循环水中吸收一部分溶解态养分。' } },
  { key: 'return', title: { en: 'Return line', zh: '回水管' }, note: { en: 'The return meter reveals restricted circulation. Compare its flow before and after the virtual pump adjustment.', zh: '回水流量计显示循环受限。可比较虚拟水泵调节前后的回水流量。' } }
] as const;
export const sampleNames: Record<Sample, Bilingual> = {
  high: { en: 'Highly fresh', zh: '高度新鲜' }, fresh: { en: 'Fresh', zh: '新鲜' }, low: { en: 'Not fresh', zh: '不新鲜' }
};

const descriptions: Record<EventType, [StationId, string, string]> = {
  'plot-A': ['crop', 'Sampled reference plot A', '记录 A 区对照样本'],
  'plot-B': ['crop', 'Sampled COS treatment B', '记录 B 区壳寡糖样本'],
  'plot-C': ['crop', 'Sampled low-input plot C', '记录 C 区低投入样本'],
  'soil-profile': ['soil', 'Read plot C at 10 and 30 cm', '读取 C 区 10 和 30 厘米深度的水分'],
  'pond-quiet': ['pond', 'Paired the quiet surface with its sound', '对照平静水面与水声'],
  'pond-burst': ['pond', 'Compared the cluster of rises and splashes', '对照聚集浮头与水花脉冲'],
  'pond-glare': ['pond', 'Marked the camera glare and audible splashes', '标记画面反光与可听水花'],
  'feed-pulse': ['pond','Dispensed one simulated 12 g test portion','投放一份 12 克模拟试料'],
  'loop-tank': ['aquaponics', 'Traced outflow from the fish tank', '追踪养鱼池出水'],
  'loop-filter': ['aquaponics', 'Traced water through the biofilter', '追踪生物滤池水路'],
  'loop-beds': ['aquaponics', 'Traced water through the grow bed', '追踪种植床水路'],
  'loop-return': ['aquaponics', 'Checked the return-line flow meter', '核对回水流量计'],
  'eye-high': ['vision', 'Compared the early-stage photograph and Grad-CAM', '对照早期样本原图与 Grad-CAM'],
  'eye-fresh': ['vision', 'Compared the middle-stage photograph and Grad-CAM', '对照中期样本原图与 Grad-CAM'],
  'eye-low': ['vision', 'Compared the late-stage photograph and Grad-CAM', '对照晚期样本原图与 Grad-CAM'],
  irrigate: ['soil', 'Approved the plot C irrigation pulse', '批准 C 区模拟灌溉'],
  'hold-water': ['soil', 'Deferred the plot C irrigation pulse', '暂缓 C 区模拟灌溉'],
  aerate: ['pond', 'Approved the pond aeration trial', '批准鱼塘模拟增氧'],
  'hold-air': ['pond', 'Deferred the pond aeration trial', '暂缓鱼塘模拟增氧'],
  circulate: ['aquaponics', 'Approved the return-pump adjustment', '批准回水泵模拟调节'],
  'hold-flow': ['aquaponics', 'Deferred the return-pump adjustment', '暂缓回水泵模拟调节'],
  'file-eye': ['vision', 'Filed the imaging result', '已归档图像结果'],
  'hold-eye': ['vision', 'Flagged the imaging result for another reviewer', '图像结果已标记为待复核'],
  signoff: ['log', 'Signed the inspection record', '已签署巡检记录']
};

export const inspectionStages = ['soil', 'pond', 'aquaponics', 'vision', 'log'] as const;
const decisions: Record<string, readonly EventType[]> = {
  soil: ['irrigate', 'hold-water'], pond: ['aerate', 'hold-air'], aquaponics: ['circulate', 'hold-flow'], vision: ['file-eye', 'hold-eye'], log: ['signoff']
};
function blank(run = 1): ResearchSession { return { version: 1, run, events: [] }; }
export function observed(session: ResearchSession, type: EventType) { return session.events.some(event => event.type === type); }
export function stageDecision(session: ResearchSession, station: StationId, sample?: Sample) {
  return session.events.filter(event => decisions[station]?.includes(event.type) && (!sample || event.sample === sample)).at(-1);
}
export function researchProgress(session: ResearchSession) {
  return { done: inspectionStages.filter(station => stageDecision(session, station)).length, total: inspectionStages.length };
}
export function researchOperations(session: ResearchSession) {
  return { irrigating: observed(session, 'irrigate'), aerating: observed(session, 'aerate'), circulating: observed(session, 'circulate') };
}
export function farmReadings(session: ResearchSession) {
  const active = researchOperations(session);
  return { shallow: active.irrigating ? 24.2 : 18.2, deep: active.irrigating ? 22.7 : 20.4, oxygen: active.aerating ? 5.4 : 4.1, flow: active.circulating ? 3.2 : 1.8 };
}
export function decisionReady(session: ResearchSession, station: StationId, sample?: Sample) {
  const has = (type: EventType) => observed(session, type);
  switch (station) {
    case 'soil': return has('plot-A') && has('plot-C') && has('soil-profile');
    case 'pond': return pondWindows.filter(clip => has(`pond-${clip.key}`)).length >= 2;
    case 'aquaponics': return loopNodes.every(node => has(`loop-${node.key}`));
    case 'vision': return !!sample && has(`eye-${sample}`);
    case 'log': return inspectionStages.slice(0, 4).every(station => stageDecision(session, station));
    default: return false;
  }
}
export function canRecord(session: ResearchSession, type: EventType, sample?: Sample) {
  if (observed(session, 'signoff')) return false;
  if(type==='feed-pulse')return observed(session,'aerate')&&!observed(session,'feed-pulse');
  const station = descriptions[type][0];
  if (decisions[station]?.includes(type)) {
    if (!decisionReady(session, station, sample)) return false;
    const previous = stageDecision(session, station, sample);
    if (!previous) return true;
    // A deferred choice may be approved later. Applying one bounded action twice
    // would no longer describe the before/after values in this teaching case.
    return previous.type.startsWith('hold-') && !type.startsWith('hold-');
  }
  return !observed(session, type);
}
export function appendResearch(session: ResearchSession, type: EventType, at: string, sample?: Sample): ResearchSession {
  if (!canRecord(session, type, sample)) return session;
  const subject = type === 'file-eye' || type === 'hold-eye' ? sample : undefined;
  const fromSecondReview = type === 'file-eye' && stageDecision(session, 'vision', subject)?.type === 'hold-eye';
  const event: ResearchEvent = { id: `${session.run}/${type}${subject ? '/'+subject : ''}`, at, type, station: descriptions[type][0], ...(subject ? { sample: subject } : {}), ...(fromSecondReview ? {fromSecondReview:true} : {}) };
  return { ...session, events: [...session.events, event] };
}
export function eventText(event: ResearchEvent, locale: Language) {
  const text = descriptions[event.type][locale === 'zh' ? 2 : 1];
  return event.sample ? `${text} · ${sampleNames[event.sample][locale]}` : text;
}
export function eventComparison(event: ResearchEvent, locale: Language): { label: string; before: string; after: string } | null {
  const zh = locale === 'zh';
  switch (event.type) {
    case 'feed-pulse': return {label:zh?'本轮累计试料':'Trial feed dispensed',before:'0 g',after:'12 g'};
    case 'irrigate': case 'hold-water': return { label: zh ? 'C 区 10 厘米体积含水率' : 'Plot C water content at 10 cm', before: '18.2%', after: event.type === 'irrigate' ? '24.2%' : '18.2%' };
    case 'aerate': case 'hold-air': return { label: zh ? '溶解氧' : 'Dissolved oxygen', before: '4.1 mg/L', after: event.type === 'aerate' ? '5.4 mg/L' : '4.1 mg/L' };
    case 'circulate': case 'hold-flow': return { label: zh ? '回水流量' : 'Return flow', before: '1.8 L/min', after: event.type === 'circulate' ? '3.2 L/min' : '1.8 L/min' };
    case 'file-eye': case 'hold-eye': return { label: zh ? '图像审核' : 'Image review', before: event.fromSecondReview ? (zh ? '待复核' : 'Second review') : (zh ? '待审核' : 'Pending'), after: event.type === 'file-eye' ? (zh ? '已归档' : 'Filed') : (zh ? '待复核' : 'Second review') };
    default: return null;
  }
}

export function readResearch(raw: string | null): ResearchSession {
  if (!raw) return blank();
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Number.isSafeInteger(value.run) || value.run < 1 || !Array.isArray(value.events)) return blank();
    return value.events.reduce((session: ResearchSession, item: Partial<ResearchEvent> | null) => {
      if (!item || !item.type || !Object.hasOwn(descriptions, item.type) || typeof item.at !== 'string' || !Number.isFinite(Date.parse(item.at))) return session;
      const sample = item.sample && Object.hasOwn(sampleNames, item.sample) ? item.sample : undefined;
      return appendResearch(session, item.type, item.at, sample);
    }, blank(value.run));
  } catch { return blank(); }
}

let current: ResearchSession | undefined;
const listeners = new Set<(session: ResearchSession) => void>();
function readStorage(): ResearchSession | undefined {
  try { const raw = globalThis.localStorage.getItem(researchKey); return raw === null ? undefined : readResearch(raw); } catch { return undefined; }
}
function notify() { for (const listener of listeners) listener(getSession()); }
function precedence(event: ResearchEvent) {
  if (event.type === 'signoff') return 4;
  if (event.type === 'feed-pulse') return 3;
  if (event.type.startsWith('hold-')) return 1;
  return decisions[event.station]?.includes(event.type) ? 2 : 0;
}
export function mergeResearch(left: ResearchSession, right: ResearchSession) {
  if (left.run !== right.run) return left.run > right.run ? left : right;
  const unique = new Map<string,ResearchEvent>();
  for (const event of [...left.events,...right.events]) {
    const prior = unique.get(event.id);
    if (!prior || Date.parse(event.at) < Date.parse(prior.at)) unique.set(event.id,event);
  }
  // Equal wall-clock timestamps are possible across two tabs. Replaying
  // observations before deferrals, approvals and signatures preserves their dependencies.
  const sequence = Array.from(unique.values()).sort((a,b) => Date.parse(a.at)-Date.parse(b.at) || precedence(a)-precedence(b) || a.id.localeCompare(b.id));
  return sequence.reduce((session, event) => appendResearch(session, event.type, event.at, event.sample), blank(left.run));
}
function write(session: ResearchSession) {
  current = session;
  try { globalThis.localStorage.setItem(researchKey, JSON.stringify(session)); } catch { /* The current tab retains the inspection when persistence is unavailable. */ }
  notify();
}
export function getSession(): ResearchSession {
  if (!current) {
    current = readStorage() ?? blank();
    if (typeof window !== 'undefined') window.addEventListener('storage', e => {
      if (e.key !== researchKey) return;
      if (e.newValue === null) { current = blank(); notify(); return; }
      const remote = readResearch(e.newValue);
      const merged = mergeResearch(getSession(), remote);
      if (JSON.stringify(merged) !== JSON.stringify(remote)) write(merged);
      else { current = remote; notify(); }
    });
  }
  return current;
}
export function subscribeResearch(listener: (session: ResearchSession) => void) {
  getSession(); listeners.add(listener); return () => { listeners.delete(listener); };
}
export function recordResearch(type: EventType, sample?: Sample) {
  const latest = getSession();
  const disk = readStorage();
  const source = disk ? mergeResearch(latest, disk) : latest;
  const next = appendResearch(source, type, new Date().toISOString(), sample);
  if (next === source) {
    if (JSON.stringify(source) !== JSON.stringify(latest)) { current = source; notify(); }
    return undefined;
  }
  write(next); return next.events.at(-1);
}
export function resetResearch() {
  const run = Math.max(getSession().run, readStorage()?.run ?? 0) + 1;
  write(blank(run));
}
