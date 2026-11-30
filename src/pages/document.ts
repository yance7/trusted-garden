import '../styles/document.css';
import {initNavigation} from './navigation';
import {sceneSelection,updatePageLinks} from '../navigation';
import {getLocale} from '../locale';
initNavigation();
const params=new URLSearchParams(location.search);
const selected=sceneSelection(params);
function syncLinks(){
  updatePageLinks(selected.view,selected.scenario,params.get('station') || undefined);
  for(const link of document.querySelectorAll<HTMLAnchorElement>('.document-main a[href*="index.html"]')){
    const destination=new URL(link.href);
    destination.searchParams.set('lang',getLocale());
    link.href=destination.href;
  }
}
syncLinks();
window.addEventListener('garden:language',syncLinks);
