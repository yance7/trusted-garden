import translations from './content-zh.json';
import content from './content.json';
import { getLocale } from './locale';
const zh: Record<string, string> = translations;

export function fieldText(text: string): string {
  if (getLocale() === 'en') return text;
  return zh[text.trim()] ?? text;
}

function translatedMarkup(html: string) {
  return html.split(/(<[^>]*>)/).map(part => {
    if (part.startsWith('<') || !part.trim()) return part;
    return part.replace(part.trim(), fieldText(part.trim()));
  }).join('');
}

interface ReferenceNote {
  type: string; title: string; desc: string;
  metrics: string[][]; decision: string; trace: string[][];
}
const records: Record<string, Record<string, ReferenceNote>> = content.scenarios;
export function referenceNote(scenario: string, region: string): ReferenceNote {
  const data = (records[scenario] || records.normal)[region] || records.normal.overview;
  if (getLocale() === 'en') return data;
  return {
    type: fieldText(data.type), title: fieldText(data.title), desc: fieldText(data.desc),
    metrics: data.metrics.map(row => row.map(fieldText)),
    decision: translatedMarkup(data.decision), trace: data.trace.map(row => row.map(fieldText))
  };
}
