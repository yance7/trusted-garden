import { canRecord, eventComparison, eventText, farmReadings, inspectionStages, loopNodes, observed, plotNames, plots, pondWindows, researchProgress, sampleNames, stageDecision, type Decision, type EventType, type Plot, type ResearchSession, type Sample } from './research.ts';
import { researchAsset, score, type EyeEvidence } from './station-evidence.ts';
import { stationById, type Language, type StationId } from './stations.ts';
import { documentHref, sceneSelection } from './navigation.ts';

export interface StationView {
  language: Language;
  session: ResearchSession;
  station: StationId;
  plot: Plot;
  clip: number;
  node: number;
  sample: Sample;
  split: number;
  evidence?: EyeEvidence;
  evidenceError: boolean;
  confirmReset: boolean;
}
type Translate = (en: string, zh: string) => string;
const tr = (language: Language): Translate => (en, zh) => language === 'zh' ? zh : en;
const plotKeys: Plot[] = ['A', 'B', 'C'];
const sampleKeys: Sample[] = ['high', 'fresh', 'low'];
const stageTitles = {
  soil: { en: 'Compare the maize plots', zh: '对照玉米小区' }, pond: { en: 'Read the pond signals', zh: '判读鱼塘声像' },
  aquaponics: { en: 'Trace the water loop', zh: '追踪水循环' }, vision: { en: 'Review a fish eye', zh: '复核鱼眼图像' }, log: { en: 'Sign the field record', zh: '签署田间记录' }
};
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const go = (id: StationId, label: string) => `<button type="button" class="sc-link" data-go="${id}">${label} <span aria-hidden="true">↗</span></button>`;
const metric = (label: string, value: string) => `<div><span>${label}</span><strong>${value}</strong></div>`;
function recordButton(v: StationView, type: EventType, label: string, locked = false) {
  const t = tr(v.language);
  const known = observed(v.session, type);
  return `<button type="button" class="sc-record" data-record="${type}" ${known || locked || !canRecord(v.session,type,v.sample) ? 'disabled' : ''}>${known ? t('Recorded ✓','已记录 ✓') : label}</button>`;
}
function decisionPanel(v: StationView, apply: Decision, defer: Decision, applyLabel: string, deferLabel: string, instruction: string, projection: string) {
  const t = tr(v.language);
  const prior = stageDecision(v.session, v.station, v.station === 'vision' ? v.sample : undefined);
  const comparison = prior && eventComparison(prior, v.language);
  const canApply = canRecord(v.session, apply, v.sample), canDefer = canRecord(v.session, defer, v.sample);
  const nextStage = inspectionStages[inspectionStages.findIndex(stage => stage === v.station) + 1];
  return `<section class="sc-decision" aria-label="${t('Operator review','人工审核')}"><div class="sc-decision-copy"><h3>${t('Operator review','人工审核')}</h3>
    ${prior ? `<p class="sc-result">${eventText(prior,v.language)} · ${comparison ? `${comparison.before} → ${comparison.after}` : ''}</p>` : `<p>${canApply ? projection : instruction}</p>`}
    </div>${!prior || canApply ? `<div class="sc-actions"><button type="button" class="sc-apply" data-record="${apply}" ${canApply ? '' : 'disabled'}>${applyLabel}</button>
    <button type="button" data-record="${defer}" ${canDefer ? '' : 'disabled'}>${deferLabel}</button></div>` : ''}</section>
    ${prior && nextStage ? `<div class="sc-step-link">${go(nextStage,stageTitles[nextStage][v.language])}</div>` : ''}`;
}
function metricsView(v: StationView) {
  const t = tr(v.language), r = farmReadings(v.session);
  return `<div class="sc-metrics">${metric(t('Plot C · 10 cm','C 区 · 10 厘米'), `${r.shallow}%`)}${metric(t('Pond oxygen','鱼塘溶解氧'), `${r.oxygen} <small>mg/L</small>`)}${metric(t('Return flow','回水流量'), `${r.flow} <small>L/min</small>`)}</div>`;
}
function desk(v: StationView) {
  const t = tr(v.language), progress = researchProgress(v.session);
  const route: Record<typeof inspectionStages[number], StationId> = { soil:'crop', pond:'pond', aquaponics:'aquaponics', vision:'vision', log:'log' };
  return `<p class="sc-intro">${t('Walk a five-stop inspection, or open any instrument. After the rain, the pond pump maintains a gentle flow. Review the evidence before adding aeration, irrigating a row or changing the return flow.','可按五站巡检路线操作，也可自由使用仪器。雨后鱼塘水泵仍维持低速水流。先查看证据，再决定是否加强增氧、灌溉小区或调节回水。')}</p>
    ${metricsView(v)}<div class="sc-section-heading"><h3>${t('Inspection route','巡检路线')}</h3><span>${t('5–8 min','约 5–8 分钟')} · ${progress.done}/${progress.total}</span></div>
    <ol class="sc-route">${inspectionStages.map(id => {
      const decision = stageDecision(v.session,id);
      return `<li><button type="button" data-go="${route[id]}"><span>${stageTitles[id][v.language]}</span><small>${decision ? t('Reviewed ✓','已审核 ✓') : stationById(route[id])!.title[v.language]}</small><b aria-hidden="true">↗</b></button></li>`;
    }).join('')}</ol>`;
}
function crop(v: StationView) {
  const t = tr(v.language), water = farmReadings(v.session), selected = plots[v.plot];
  const read = (p: Plot) => p === 'C' ? water : plots[p];
  return `<p class="sc-intro">${t('Which row needs water? Compare the two probe depths with the control before opening the plot C valve.','哪一行玉米需要补水？先用对照小区核对两个深度的读数，再审核 C 区阀门。')}</p>
    <div class="sc-dataframe"><table><caption>${t('Three plots at the same inspection time · simulated','同一巡检时刻的三个小区 · 模拟读数')}</caption><thead><tr><th scope="col">${t('Plot','小区')}</th><th scope="col">10 cm</th><th scope="col">30 cm</th><th scope="col">${t('Canopy','冠层温度')}</th></tr></thead><tbody>
    ${plotKeys.map(p => `<tr class="${p === v.plot ? 'sc-selected-row' : ''}"><th scope="row"><b>${p}</b> ${plotNames[p][v.language]}</th><td>${read(p).shallow.toFixed(1)}%</td><td>${read(p).deep.toFixed(1)}%</td><td>${plots[p].canopy.toFixed(1)} °C</td></tr>`).join('')}</tbody></table></div>
    <div class="sc-tabs" aria-label="${t('Select a plot','选择小区')}">${plotKeys.map(p => `<button type="button" data-plot="${p}" aria-pressed="${p === v.plot}">${t('Plot','小区')} ${p}${observed(v.session,`plot-${p}`) ? ' ✓' : ''}</button>`).join('')}</div>
    <div class="sc-observation"><div><h3>${v.plot} · ${plotNames[v.plot][v.language]}</h3><p>${t('Seven-day height change','七天株高变化')} <strong>+${selected.growth}%</strong>. ${v.plot === 'A' ? t('Keep this row as the untreated reference.','保留此行作为未施用增效剂的参照。') : v.plot === 'B' ? t('The COS row is taller. Look at both soil depths before interpreting that difference.','壳寡糖处理区长得较快，也要结合两个深度的含水率解释这一差异。') : t('Compare the low-input row with A at both depths.','在两个深度将低投入小区与 A 区比较。')}</p></div>
    ${recordButton(v,`plot-${v.plot}`,t(`Record plot ${v.plot}`,`记录 ${v.plot} 区`))}</div>
    <div class="sc-step-link">${go('soil',t('Inspect the irrigation valve','检查灌溉阀'))}</div>`;
}
function soil(v: StationView) {
  const t = tr(v.language), r = farmReadings(v.session);
  return `<p class="sc-intro">${t('Compare volumetric water content beside the roots. The irrigation proposal targets only the low-input row.','比较根区两个深度的体积含水率，本次灌溉提案仅针对低投入小区。')}</p>
    <div class="sc-depth"><div class="sc-section-heading"><h3>${t('Plot C · soil profile','C 区 · 土壤剖面')}</h3><small>${t('Simulated probe','模拟探针')}</small></div>
    ${[[10,r.shallow,plots.A.shallow],[30,r.deep,plots.A.deep]].map(([depth,value,ref]) => `<div class="sc-probe"><span>${depth} cm</span><div><i style="width:${value*2.5}%"></i><b style="left:${ref*2.5}%"></b></div><strong>${value.toFixed(1)}%</strong></div>`).join('')}
    <p class="sc-key"><i></i>${t('C · low input','C · 低投入')} <b></b>${t('A · control','A · 对照')}</p></div>
    <div class="sc-observation"><div><h3>${t('Pair the probes','配对深浅层读数')}</h3><p>${t('At intake, plot C read 18.2% at 10 cm and 20.4% at 30 cm. The control read 27.8% and 28.6%.','巡检初始，C 区 10 厘米与 30 厘米读数为 18.2% 和 20.4%，对照区为 27.8% 和 28.6%。')}</p></div>
    ${recordButton(v,'soil-profile',t('Record both depths','记录两个深度'))}</div>
    <div class="sc-step-link">${go('crop',t('Sample plots A and C','采集 A 区和 C 区样本'))}</div>
    ${decisionPanel(v,'irrigate','hold-water',t('Apply one pulse','执行一次灌溉'),t('Defer irrigation','暂缓灌溉'),t('Record the reference A, low-input C and the paired depths to review this pulse.','完成 A 区、C 区及双深度记录后，可审核本次灌溉。'),t('One simulated pulse raises shallow VWC to 24.2% and deeper VWC to 22.7% at the next reading.','在本次模拟中，灌溉一次后浅层与深层的下一次读数分别为 24.2% 和 22.7%。'))}`;
}
function pond(v: StationView) {
  const t = tr(v.language), cue = pondWindows[v.clip], r = farmReadings(v.session);
  const x = (time: number) => 16 + (time-cue.from)*184;
  const ticks = Array.from({ length: 85 }, (_, i) => {
    const time = cue.from + i/42;
    const energy = cue.splashes.reduce<number>((sum, onset) => sum + (time >= onset ? Math.exp(-(time-onset)*14) : 0),0);
    const level = 1.6 + energy*(16+11*Math.abs(Math.sin(i*1.7)));
    return `M ${16+i*4.38} ${66-level} v ${level*2}`;
  }).join(' ');
  const mark = (position: number) => `<g transform="translate(${position} 22)" fill="currentColor"><path d="M-9 0 Q-2-7 7 0 Q-2 6-9 0 L-14 4 L-14-4 Z"/><circle cx="4" cy="-1" r="1" fill="#d6ece4"/></g>`;
  return `<p class="sc-intro">${t('Listen for splashes and check whether the camera sees fish rising at the same moments. Compare at least two windows before reviewing aeration.','听水花声，再核对同一时刻是否有鱼浮到水面。至少比较两个时间窗，再审核增氧。')}</p>
    <div class="sc-tabs">${pondWindows.map((c,i) => `<button type="button" data-clip="${i}" aria-pressed="${i===v.clip}">${c.from}–${c.to} s${observed(v.session,`pond-${c.key}`) ? ' ✓' : ''}</button>`).join('')}</div>
    <div class="sc-signal"><div class="sc-section-heading"><h3>${cue.title[v.language]}</h3><small>${t('Synthesized sound + reconstructed view','合成水声与示意画面')}</small></div>
      <div class="sc-track"><div><span>${t('Surface','水面')}</span><span>${t('Sound','水声')}</span></div><svg viewBox="0 0 400 98" preserveAspectRatio="none" role="img" aria-label="${cue.note[v.language]}">
      <defs><pattern id="sc-glare" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M2 0 V11" stroke="#a9c4b8" stroke-width="4"/></pattern></defs>
      <path d="M12 44 H388" stroke="#aac8bb"/>${cue.rises ? cue.splashes.slice(0,cue.rises).map(at=>mark(x(at))).join('') : '<rect x="16" y="8" width="368" height="27" fill="url(#sc-glare)"/>'}
      <path d="${ticks}" stroke="#275f58" stroke-width="2.7"/><line class="sc-playhead" x1="16" x2="16" y1="0" y2="96" stroke="#954721" stroke-width="2" visibility="hidden"/></svg></div>
      <div class="sc-audio-row"><button type="button" data-play>${t('Play 2 s cue','播放 2 秒片段')}</button><span>${cue.splashes.length} ${t('splashes','次水花')} · ${cue.key === 'glare' ? t('camera obscured','画面受遮挡') : `${cue.rises} ${t('visible rises','次可见浮头')}`}</span></div>
    </div><div class="sc-observation"><div><h3>${t('Paired observation','声像对照')}</h3><p>${cue.note[v.language]}</p></div>${recordButton(v,`pond-${cue.key}`,t('Record window','记录时间窗'))}</div>
    <div class="sc-metrics sc-two">${metric(t('Dissolved oxygen','溶解氧'),`${r.oxygen} <small>mg/L</small>`)}${metric(t('Water temperature','水温'),'25.6 <small>°C</small>')}</div>
    <p class="sc-pump">${observed(v.session,'aerate') ? t('Pump state · Post-rain circulation continues with the aeration boost you approved.','水泵状态 · 雨后低速循环持续运行，并已叠加你批准的模拟增氧。') : t('Pump state · The standby pump keeps water moving after the rain. Low oxygen prompts review of a separate aeration boost.','水泵状态 · 雨后水泵以低速维持水流。溶氧偏低时，可另行审核是否加强增氧。')}</p>
    ${decisionPanel(v,'aerate','hold-air',t('Run aeration trial','执行模拟增氧'),t('Defer aeration','暂缓增氧'),t('Record two sound and camera windows before reviewing the oxygen reading.','记录两个声像时间窗后，可结合溶解氧读数进行审核。'),t('Dissolved oxygen starts at 4.1 mg/L. A simulated aeration trial gives a 5.4 mg/L follow-up reading.','初始溶解氧为 4.1 mg/L。模拟增氧后，复测值为 5.4 mg/L。'))}
    <section class="sc-signal"><div class="sc-section-heading"><h3>${t('Weigh feeder','定量投喂机')}</h3><small>FD–01</small></div>
    <p>${observed(v.session,'feed-pulse')?t('12 g logged. Watch the fish move toward the outlet and disperse.','已登记 12 克试料。可回看鱼群靠近落点、取食和散开的过程。'):r.oxygen<5?t('The simulated low-oxygen interlock is holding the auger. Review the two observation windows and the aeration trial.','模拟低氧联锁已暂停下料。请先核对两个声像时间窗并完成增氧试验。'):t('Oxygen follow-up received. Dispense one test portion and watch the outlet from the bank.','已收到溶氧复测值。投放一份模拟试料，即可在池岸观察落料和鱼群响应。')}</p>
    ${observed(v.session,'feed-pulse')?`<button type="button" class="sc-record" data-watch-feed>${t('Replay at the bank','在池岸回看')}</button>`:recordButton(v,'feed-pulse',t('Dispense 12 g and watch','投放 12 克并观察'))}</section>`;
}
function aquaponics(v: StationView) {
  const t = tr(v.language), node = loopNodes[v.node], r = farmReadings(v.session);
  return `<p class="sc-intro">${t('Follow a parcel of water from the fish tank and back. Open each part of the loop to trace its role.','沿一份水样的路径从鱼池出发，再回到鱼池。逐个查看环节并记录其作用。')}</p>
    <div class="sc-loop"><ol>${loopNodes.map((n,i)=>`<li><button type="button" data-node="${i}" aria-pressed="${i===v.node}"><span>${i+1}</span>${n.title[v.language]}${observed(v.session,`loop-${n.key}`) ? ' ✓' : ''}</button></li>`).join('')}</ol><div class="sc-loop-return"><span>← ${t('Water returns to the tank','净化水回到鱼池')}</span></div></div>
    <div class="sc-observation"><div><h3>${node.title[v.language]}</h3><p>${node.note[v.language]}</p></div>${recordButton(v,`loop-${node.key}`,t('Record this part','记录该环节'))}</div>
    <div class="sc-metrics sc-two">${metric(t('Return flow','回水流量'),`${r.flow} <small>L/min</small>`)}${metric(t('Loop water pH','循环水 pH'),'6.8')}</div>
    ${decisionPanel(v,'circulate','hold-flow',t('Adjust the pump','调节模拟水泵'),t('Defer adjustment','暂缓调节'),t('Record all four parts before changing the return pump.','记录全部四个环节后，可审核回水泵调节。'),t('The virtual pump moves return flow from 1.8 to 3.2 L/min in this circulation trial.','在本次循环试验中，虚拟回水泵将流量从 1.8 调节至 3.2 L/min。'))}
    <small class="sc-source">${t('Loop reference','循环原理参考')} · <a href="https://www.fao.org/family-farming/detail/en/c/1743021/" target="_blank" rel="noopener">FAO · ${t('Integrated fish and plant farming','鱼菜综合种养')}</a></small>`;
}
function vision(v: StationView) {
  const t = tr(v.language), item = v.evidence?.samples.find(s => s.id === v.sample);
  const text = {
    high: t('The strongest activation surrounds the dark pupil and the lower rim of the eye.','最强响应围绕深色瞳孔与眼球下缘分布。'),
    fresh: t('The warmest patch extends below the eye onto the cheek. Compare that region with the original photo.','最暖区域从眼球下方延伸到面颊，可与原图核对。'),
    low: t('The irregular warm region covers textured tissue above the pupil and part of the eye rim.','暖色不规则区域涵盖瞳孔上方的纹理组织和一部分眼缘。')
  };
  const predictedIndex = item && v.evidence ? v.evidence.classOrder.indexOf(item.predictedClass) : -1;
  const predicted = predictedIndex >= 0 ? sampleNames[sampleKeys[predictedIndex]][v.language] : '';
  return `<p class="sc-intro">${t('Compare a post-harvest photograph with the regions that influenced FishFreshNetV1. These are recorded results from the original model.','对照采后鱼眼照片与影响 FishFreshNetV1 判断的区域。下列结果由原模型预先计算。')}</p>
    <div class="sc-tabs">${sampleKeys.map(id=>`<button type="button" data-sample="${id}" aria-pressed="${id===v.sample}">${sampleNames[id][v.language]}${observed(v.session,`eye-${id}`) ? ' ✓' : ''}</button>`).join('')}</div>
    ${item ? `<div class="sc-eye"><figure><div class="sc-comparison" style="--split:${v.split}%"><img src="${researchAsset(item.photo)}" alt="${t('Original fish-eye photograph','鱼眼原始照片')} · ${sampleNames[v.sample][v.language]}" width="224" height="224"><img class="sc-heat" src="${researchAsset(item.overlay)}" alt="${t('Recorded Grad-CAM overlay','预计算 Grad-CAM 叠图')}" width="224" height="224"><i></i></div>
    <figcaption><span>Grad-CAM</span><span>${t('Photograph','原图')}</span></figcaption><label class="sc-range">${t('Heatmap coverage','热力图覆盖比例')} <output>${v.split}%</output><input type="range" data-split min="0" max="100" step="1" value="${v.split}" aria-label="${t('Heatmap coverage','热力图覆盖比例')}"></label><small class="sc-eye-credit">Ce Yan · MFED v2 · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></small></figure>
    <div class="sc-eye-reading"><small>FishFreshNetV1</small><h3>${predicted}</h3><p>${t('Model score','模型分数')} <strong>${score(item.probabilities[predictedIndex])}</strong></p><p>${t('Dataset label','数据集标签')} · ${sampleNames[v.sample][v.language]}</p><p>${text[v.sample]}</p>
    ${recordButton(v,`eye-${v.sample}`,t('Record comparison','记录图像对照'))}</div></div>` : `<div class="sc-wait">${v.evidenceError ? t('The image notes could not load.','图像记录加载失败。') : t('Loading the original image notes…','正在读取原始图像记录…')}${v.evidenceError ? ` <button type="button" data-retry>${t('Retry','重试')}</button>` : ''}</div>`}
    ${decisionPanel(v,'file-eye','hold-eye',t('File reviewed result','归档审核结果'),t('Request second review','标记待复核'),t('Record the photo and heatmap comparison to review this sample.','记录原图与热力图对照后，可审核该样本。'),t('File this visual classification or flag the attention pattern for another reviewer.','可归档此次视觉分类，也可将模型关注区域交由他人复核。'))}
    <details class="sc-sources"><summary>${t('Photograph, model and reuse','照片、模型与使用许可')}</summary><p>Ce Yan · MFED v2 · DOI 10.17632/67nmx3mhwh.2. ${t('Each original was resized to the model’s 224 × 224 input. Warmer colors show stronger influence on the predicted class. A model score describes this image classification.','原图缩放至模型输入所用的 224 × 224 像素。暖色表示对预测类别的相对影响较强，模型分数描述该图的分类结果。')}</p>
      <p>${t('Image path','图像路径')} · <code>${escape(item?.archiveMember ?? '…')}</code></p><div><a href="https://data.mendeley.com/datasets/67nmx3mhwh/2" target="_blank" rel="noopener">MFED v2</a><a href="https://github.com/yance7/FishFreshNetV1" target="_blank" rel="noopener">FishFreshNetV1</a><a href="https://huggingface.co/spaces/andreas777/fresheye/blob/main/src/storage/fishfreshnet_v1.pth" target="_blank" rel="noopener">${t('Model weights','模型权重')}</a><a href="${researchAsset('provenance.json')}" target="_blank" rel="noopener">${t('Recorded inputs & outputs','输入输出记录')}</a></div></details>`;
}
function log(v: StationView) {
  const t = tr(v.language);
  const events = [...v.session.events].reverse();
  const signed = observed(v.session,'signoff');
  const scenario = sceneSelection(new URLSearchParams(location.search)).scenario;
  const notes = escape(documentHref('notes','control',scenario,'log') + '&lang=' + v.language);
  const format = new Intl.DateTimeFormat(v.language === 'zh' ? 'zh-CN' : 'en-GB',{ hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false });
  return `<p class="sc-intro">${t('Follow the evidence from each observation to the operator’s choice. Sign after all four cases have a recorded decision.','沿记录查看每次观察与人工选择。四项案例均记录决策后，即可签署巡检。')}</p>
    ${metricsView(v)}<div class="sc-section-heading"><h3>${t('Inspection record','巡检记录')} ${String(v.session.run).padStart(2,'0')}</h3><small>${events.length} ${t('entries','条记录')}</small></div>
    ${events.length ? `<ol class="sc-ledger">${events.map(event => { const c = eventComparison(event,v.language); return `<li><time datetime="${escape(event.at)}">${format.format(new Date(event.at))}</time><div><strong>${eventText(event,v.language)}</strong>${c ? `<small>${c.label} · ${c.before} → ${c.after}</small>` : ''}</div></li>`; }).join('')}</ol>` : `<p class="sc-empty">${t('Your first recorded observation will appear here.','完成第一项观察后，记录会显示在这里。')} ${go('crop',t('Visit the plots','前往玉米小区'))}</p>`}
    <div class="sc-actions sc-log-actions"><button class="sc-apply" type="button" data-record="signoff" ${canRecord(v.session,'signoff') ? '' : 'disabled'}>${signed ? t('Inspection signed ✓','巡检已签署 ✓') : t('Sign inspection','签署巡检')}</button><a href="${notes}">${t('Field notes','田间笔记')} ↗</a>
      ${!v.confirmReset ? `<button type="button" data-reset>${t('Start a new inspection','重新巡检')}</button>` : ''}</div>
    ${v.confirmReset ? `<div class="sc-reset"><h3>${t('Replace this local inspection?','替换本地巡检记录？')}</h3><p>${t('The new inspection starts with the same readings and an empty record.','新巡检将从相同的初始读数开始，当前记录将被清空。')}</p><div class="sc-actions"><button type="button" data-confirm>${t('Start new inspection','开始新巡检')}</button><button type="button" data-cancel>${t('Keep current record','保留当前记录')}</button></div></div>` : ''}`;
}
const renderers: Record<StationId, (view: StationView)=>string> = { control:desk, crop, soil, pond, aquaponics, vision, log };
export function stationView(view: StationView) { return renderers[view.station](view); }
