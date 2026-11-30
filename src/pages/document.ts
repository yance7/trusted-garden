import '../styles/document.css';
import {initNavigation} from './navigation';
import {sceneSelection,updatePageLinks} from '../navigation';
initNavigation();
const params=new URLSearchParams(location.search);
const selected=sceneSelection(params);
updatePageLinks(selected.view,selected.scenario,params.get('station') || undefined);
