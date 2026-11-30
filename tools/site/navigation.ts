import type { Plugin } from 'vite';

const sections = [
  ['farm', 'index', '3D farm', '三维农场'],
  ['story', 'story', 'Research story', '研究故事'],
  ['design', 'design', 'Field design', '场地设计'],
  ['architecture', 'architecture', 'Control systems', '控制系统'],
  ['notes', 'notes', 'Field notes', '田野笔记']
];
export function siteHeader(current: string) {
  const links = sections.map(([key, file, en, zh]) =>
    `<a class="topbtn${key === current ? ' current' : ''}" ${key === current ? 'aria-current="page"' : ''} data-page-link="${key}" href="./${file}.html" data-zh="${zh}">${en}</a>`
  ).join('');
  return `<a class="skip-link" href="#${current === 'farm' ? 'gl' : 'main'}" data-zh="跳至正文">Skip to content</a>
<header class="topbar site-header" id="siteHeader">
  <div class="header-bar">
    <a class="wordmark" href="./index.html" data-page-link="farm"><strong>Trusted Garden</strong></a>
    <div class="header-actions"><button id="gardenLanguage" type="button" aria-label="切换到中文">中文</button>
    <button class="nav-toggle" id="siteMenu" type="button" aria-expanded="false" aria-controls="siteNav"><span data-zh="导航">Explore</span><span aria-hidden="true"> ☰</span></button></div>
  </div>
  <nav class="section-nav" id="siteNav" aria-label="Site sections" data-aria-zh="站点导航"><div class="section-tabs">${links}</div></nav>
</header>`;
}
export function sharedNavigation(): Plugin {
  return { name: 'trusted-garden-navigation', transformIndexHtml(html) {
    return html.replace(/<!-- site-header:(\w+) -->/g, (_, page: string) => siteHeader(page));
  } };
}
