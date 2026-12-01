import { getLocale, setLocale } from './locale';
import { getSession, recordResearch, resetResearch, subscribeResearch, type EventType, type Plot, type Sample } from './research.ts';
import { loadEyeEvidence, researchAsset, type EyeEvidence } from './station-evidence.ts';
import { nearbyStations, stationById, stations, type Station, type StationId } from './stations.ts';
import { stationView } from './station-views.ts';
import './styles/stations.css';

interface ConsoleOptions {
  onFocus?: (station: Station) => void;
  onOpenInPlace?: (station: Station) => void;
  onClose?: () => void;
  onWatchFeed?: (replay:boolean) => void;
  getSound?: () => { muted:boolean; volume:number };
}
type Position = { x: number; z: number };

export function mountStationConsole(options: ConsoleOptions = {}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'stationConsole'; dialog.className = 'station-console';
  dialog.setAttribute('aria-labelledby','sc-title');
  const near = document.createElement('div');
  near.className = 'station-near'; near.id = 'stationNearby'; near.hidden = true;
  const status = document.createElement('div'); status.className = 'sc-announcement';
  status.setAttribute('role','status');
  dialog.innerHTML = '<header class="sc-head"><div><small id="sc-location"></small><h2 id="sc-title" tabindex="-1"></h2></div><div class="sc-header-actions"><button type="button" data-language></button><button type="button" data-close></button></div></header><nav class="sc-toolbar"><label><span></span><select data-instrument></select></label><span class="sc-origin"></span></nav><div class="sc-scroll"><div class="sc-body"></div></div>';
  dialog.append(status);
  document.body.append(dialog);
  document.getElementById('hudPrompts')!.append(near);
  const body = dialog.querySelector<HTMLDivElement>('.sc-body')!;
  const scroll = dialog.querySelector<HTMLDivElement>('.sc-scroll')!;
  const selector = dialog.querySelector<HTMLSelectElement>('[data-instrument]')!;
  const heading = dialog.querySelector<HTMLElement>('#sc-title')!;
  const closeButton = dialog.querySelector<HTMLButtonElement>('[data-close]')!;
  const languageButton = dialog.querySelector<HTMLButtonElement>('[data-language]')!;
  const loc = dialog.querySelector<HTMLElement>('#sc-location')!;
  const toolbarLabel = dialog.querySelector<HTMLElement>('.sc-toolbar label span')!;
  const origin = dialog.querySelector<HTMLElement>('.sc-origin')!;
  let active: StationId = 'control', plot: Plot = 'A', clip = 0, node = 0, sample: Sample = 'high', split = 50;
  let evidence: EyeEvidence | undefined, evidenceError = false, loadingEvidence = false, confirmReset = false;
  let nearPosition: Position | null = null, nearKey = '', chosenNear: StationId | undefined;
  let currentAudio: HTMLAudioElement | undefined, audioFrame = 0;
  let trigger: HTMLElement | null = null, disposed = false;
  const t = (en: string, zh: string) => getLocale() === 'zh' ? zh : en;
  const sound = () => options.getSound?.() ?? {muted:false,volume:.55};
  function audioButton(playing: boolean) {
    const button = dialog.querySelector<HTMLElement>('[data-play]');
    if (button) button.textContent = playing ? t('Stop cue','停止播放') : sound().muted || sound().volume === 0 ? t('Play 2 s cue (muted)','播放 2 秒片段（静音）') : t('Play 2 s cue','播放 2 秒片段');
  }
  function syncSound() {
    const prefs = sound();
    if (currentAudio) { currentAudio.muted = prefs.muted; currentAudio.volume = Math.max(0,Math.min(1,prefs.volume)); }
    audioButton(!!currentAudio);
  }
  function stopAudio() {
    currentAudio?.pause(); currentAudio = undefined; cancelAnimationFrame(audioFrame);
    dialog.querySelector('.sc-playhead')?.setAttribute('visibility','hidden'); audioButton(false);
  }
  function playCue() {
    if (currentAudio) { stopAudio(); return; }
    const key = ['quiet','burst','glare'][clip];
    const audio = new Audio(researchAsset(`pond-${key}.wav`));
    currentAudio = audio; syncSound();
    const playhead = dialog.querySelector<SVGLineElement>('.sc-playhead');
    function tick() {
      if (currentAudio !== audio) return;
      if (playhead) {
        const x = String(16 + Math.min(audio.currentTime / 2,1)*368);
        playhead.setAttribute('x1', x); playhead.setAttribute('x2', x); playhead.setAttribute('visibility','visible');
      }
      audioFrame = requestAnimationFrame(tick);
    }
    audio.addEventListener('ended', () => { if (currentAudio === audio) stopAudio(); }, {once:true});
    void audio.play().then(() => { if (currentAudio === audio) { audioButton(true); tick(); } }).catch(() => {
      if (currentAudio === audio) {
        stopAudio(); status.textContent = t('Sound is unavailable. The timeline and counts show the same cues.','声音暂无法播放。时间线和计数可用于查看同一组水声。');
      }
    });
  }
  function loadEvidence() {
    if (loadingEvidence || evidence) return;
    loadingEvidence = true; evidenceError = false;
    void loadEyeEvidence().then(data => { evidence = data; }).catch(() => { evidenceError = true; }).finally(() => {
      loadingEvidence = false;
      if (!disposed && dialog.open && active === 'vision') render();
    });
  }
  function render() {
    const language = getLocale(), station = stationById(active)!;
    const focused = document.activeElement;
    const identity = focused instanceof HTMLElement && body.contains(focused) ? Object.entries(focused.dataset)[0] : undefined;
    const top = scroll.scrollTop;
    stopAudio();
    heading.textContent = station.title[language]; loc.textContent = station.location[language];
    closeButton.textContent = t('Close','关闭');
    languageButton.textContent = t('中文','English'); languageButton.lang = t('zh-CN','en');
    languageButton.setAttribute('aria-label',t('切换到中文','Switch to English'));
    toolbarLabel.textContent = t('Instrument','仪器');
    selector.innerHTML = stations.map(s=>`<option value="${s.id}"${s.id===active ? ' selected' : ''}>${s.title[language]}</option>`).join('');
    origin.textContent = active === 'vision' ? t('Recorded model output','预计算模型结果') : active === 'log' ? t('Local inspection record','本地巡检记录') : t('Farm simulation','农场模拟');
    body.innerHTML = stationView({ language, session:getSession(), station:active, plot, clip, node, sample, split, evidence, evidenceError, confirmReset });
    if (active === 'pond') audioButton(false);
    scroll.scrollTop = top;
    if (identity) {
      const restored = Array.from(body.querySelectorAll<HTMLElement>('[data-record],[data-plot],[data-clip],[data-node],[data-sample],[data-split],[data-reset],[data-cancel],[data-confirm],[data-go],[data-retry],[data-play]')).find(el => el.dataset[identity[0]] === identity[1]);
      if (restored && !(restored instanceof HTMLButtonElement && restored.disabled)) restored.focus({preventScroll:true});
      else if (restored?.parentElement) { restored.parentElement.tabIndex = -1; restored.parentElement.focus({preventScroll:true}); }
    }
    if (active === 'vision' && !evidence && !evidenceError) loadEvidence();
  }
  function updateNearby(position: Position | null) {
    nearPosition = position ? { x:position.x, z:position.z } : null;
    const ids = position ? nearbyStations(position) : [], language = getLocale();
    const key = `${language}:${ids.join(',')}:${dialog.open}`;
    if (key === nearKey) return;
    nearKey = key;
    if (dialog.open) { near.hidden = true; return; }
    if (!ids.length) { near.hidden = true; chosenNear = undefined; return; }
    chosenNear = chosenNear && ids.includes(chosenNear) ? chosenNear : ids[0];
    const keycap = '<kbd aria-hidden="true">E</kbd>';
    near.innerHTML = ids.length === 1
      ? `<button type="button" data-near-open aria-keyshortcuts="E">${keycap}${t('Inspect','查看')} · ${stationById(chosenNear)!.title[language]}</button>`
      : `<select aria-label="${t('Nearby instruments','附近仪器')}" data-near-select>${ids.map(id=>`<option value="${id}" ${id===chosenNear ? 'selected' : ''}>${stationById(id)!.title[language]}</option>`).join('')}</select><button type="button" data-near-open aria-keyshortcuts="E">${keycap}${t('Inspect','查看')}</button>`;
    near.hidden = false;
  }
  function open(id: StationId = 'control', focus = true) {
    const station = stationById(id);
    if (!station) return;
    if (!dialog.open) {
      trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (document.pointerLockElement) document.exitPointerLock();
      dialog.showModal();
    }
    active = id; confirmReset = false; status.textContent = '';
    render(); scroll.scrollTop = 0; heading.focus({preventScroll:true});
    chosenNear = id;
    if (focus) { options.onFocus?.(station); updateNearby({x:station.eye[0],z:station.eye[2]}); }
    else { options.onOpenInPlace?.(station); updateNearby(nearPosition); }
  }
  const close = () => {
    if (!dialog.open) return;
    stopAudio();
    dialog.close();
  };
  dialog.addEventListener('close', () => {
    // Native close events are queued. A new instrument can already be open.
    if (dialog.open) return;
    stopAudio(); confirmReset = false; updateNearby(nearPosition);
    if (trigger?.isConnected && !trigger.closest('[hidden]')) trigger.focus({preventScroll:true});
    options.onClose?.();
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('keyup', event => event.stopPropagation());
  dialog.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
    if (!button) {
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
      }
      return;
    }
    const d = button.dataset;
    if ('close' in d) { close(); return; }
    if ('language' in d) { setLocale(getLocale() === 'en' ? 'zh' : 'en'); return; }
    if (d.go) { open(d.go as StationId); return; }
    if ('watchFeed' in d) { close();options.onWatchFeed?.(true);return; }
    if (d.record) {
      const event=recordResearch(d.record as EventType, sample);
      status.textContent = t('Saved to your inspection record.','已保存至巡检记录。');
      if(event?.type==='feed-pulse'){close();options.onWatchFeed?.(false);}
      return;
    }
    if ('play' in d) { playCue(); return; }
    if (d.plot) plot = d.plot as Plot;
    else if (d.clip !== undefined) clip = Number(d.clip);
    else if (d.node !== undefined) node = Number(d.node);
    else if (d.sample) { sample = d.sample as Sample; split = 50; }
    else if ('retry' in d) loadEvidence();
    else if ('reset' in d) confirmReset = true;
    else if ('cancel' in d) confirmReset = false;
    else if ('confirm' in d) { confirmReset = false; plot = 'A'; clip = 0; node = 0; sample = 'high'; split = 50; resetResearch(); open('control'); return; }
    else return;
    render();
    if (d.reset !== undefined) dialog.querySelector<HTMLElement>('[data-cancel]')?.focus();
  });
  dialog.addEventListener('input', event => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.hasAttribute('data-split')) return;
    split = Number(event.target.value);
    dialog.querySelector<HTMLElement>('.sc-comparison')?.style.setProperty('--split',`${split}%`);
    const output = dialog.querySelector('output'); if (output) output.textContent = `${split}%`;
  });
  selector.addEventListener('change', () => open(selector.value as StationId));
  near.addEventListener('change', event => { if (event.target instanceof HTMLSelectElement) chosenNear = event.target.value as StationId; });
  near.addEventListener('click', event => { if (event.target instanceof Element && event.target.closest('[data-near-open]') && chosenNear) open(chosenNear, false); });
  function keyNearby(event: KeyboardEvent) {
    if (event.code !== 'KeyE' || event.repeat || event.isComposing || event.defaultPrevented || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!chosenNear || near.hidden || !document.body.matches('.hd-entered.hd-walking:not(.guide-open):not(.hd-photo)') || document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest('input,select,textarea,button,a,form,[contenteditable]:not([contenteditable="false"])')) return;
    event.preventDefault(); open(chosenNear, false);
  }
  const unsubscribe = subscribeResearch(() => { if (dialog.open) render(); });
  const languageChange = () => { if (dialog.open) render(); updateNearby(nearPosition); };
  const visibility = () => { if (document.hidden) stopAudio(); };
  window.addEventListener('garden:language',languageChange);
  window.addEventListener('garden:soundchange',syncSound); document.addEventListener('visibilitychange',visibility);
  window.addEventListener('keydown',keyNearby);
  return {
    open, close, updateNearby, isOpen: () => dialog.open,
    dispose() { disposed = true; stopAudio(); unsubscribe(); window.removeEventListener('garden:language',languageChange); window.removeEventListener('garden:soundchange',syncSound); window.removeEventListener('keydown',keyNearby); document.removeEventListener('visibilitychange',visibility); dialog.remove(); near.remove(); }
  };
}
