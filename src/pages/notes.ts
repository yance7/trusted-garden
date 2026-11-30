import './document';
import { notesSelection, viewForRegion, documentHref, updatePageLinks } from '../navigation';
import { getLocale, localized as t } from '../locale';
import { referenceNote } from '../field-copy';
import { getSession, subscribeResearch, eventText, eventComparison } from '../research';
import { stationById } from '../stations';

const region = document.querySelector<HTMLSelectElement>('#notesRegion')!;
const scenario = document.querySelector<HTMLSelectElement>('#notesScenario')!;
const params = new URLSearchParams(location.search);
let station = stationById(params.get('station'));
const selected = notesSelection(params);
region.value = selected.region;
scenario.value = selected.scenario;
region.disabled = scenario.disabled = false;

function renderJournal() {
  const list = document.querySelector<HTMLElement>('#sessionNotes')!;
  const events = getSession().events;
  list.replaceChildren();
  if (!events.length) {
    const help = document.createElement('p');
    help.textContent = t('Your inspection entries appear here after an observation or a decision in the farm.', '在农场进行观测或作出决定后，巡检记录会出现在这里。');
    list.append(help);
    return;
  }
  const rows = document.createElement('ol');
  rows.className = 'session-list';
  for (const event of [...events].reverse()) {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = event.at;
    time.textContent = new Date(event.at).toLocaleTimeString(getLocale(), {hour:'2-digit',minute:'2-digit'});
    const description = document.createElement('div');
    description.textContent = eventText(event, getLocale());
    row.append(time, description);
    const change = eventComparison(event, getLocale());
    if (change) {
      const comparison = document.createElement('div');
      comparison.className = 'record-change';
      comparison.textContent = `${change.label} · ${t('Before','操作前')} ${change.before} → ${t('After','操作后')} ${change.after}`;
      row.append(comparison);
    }
    const device = stationById(event.station);
    if (device) {
      const a = document.createElement('a');
      a.className = 'field-link';
      a.href = documentHref('farm', device.view, scenario.value, device.id);
      a.textContent = device.title[getLocale()] + ' ↗';
      row.append(a);
    }
    rows.append(row);
  }
  list.append(rows);
}
function render() {
  const selection = notesSelection(new URLSearchParams({region:region.value, scenario:scenario.value}));
  const note = referenceNote(selection.scenario, selection.region);
  for (const [id, value] of Object.entries({notesType:note.type, notesTitle:note.title, notesDesc:note.desc})) document.getElementById(id)!.textContent = value;
  document.getElementById('notesMetrics')!.innerHTML = note.metrics.map(([label,value,detail]) => `<div class="note-metric"><span>${label}</span><b>${value}</b><small>${detail}</small></div>`).join('');
  document.getElementById('notesDecision')!.innerHTML = note.decision;
  document.getElementById('notesTrace')!.innerHTML = note.trace.map(([time,kind,text]) => `<li><time>${time}</time><div><b>${kind}</b> · ${text}</div></li>`).join('');
  const view = viewForRegion(selection.region);
  updatePageLinks(view, selection.scenario, station?.id);
  document.querySelector<HTMLAnchorElement>('#notesFarmLink')!.href = documentHref('farm',view,selection.scenario,station?.id);
  const url = new URL(location.href);
  url.searchParams.set('region', selection.region); url.searchParams.set('scenario', selection.scenario);
  if (!station) url.searchParams.delete('station');
  history.replaceState(history.state,'',url);
  document.querySelector<HTMLAnchorElement>('#siteNav [aria-current="page"]')!.href = url.href;
  renderJournal();
}
region.onchange = () => { station = undefined; render(); };
scenario.onchange = render;
window.addEventListener('garden:language', render);
subscribeResearch(renderJournal);
render();
