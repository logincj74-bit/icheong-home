import {validateConfig} from './home-config.js';

export function renderHome(doc, config, images) {
  validateConfig(config);
  const brand = doc.querySelector('h1');
  // Keep the existing motto and brand artwork beside the editable name.
  for (const node of [...brand.childNodes]) if (node.nodeType === 3) node.remove();
  brand.prepend(doc.createTextNode(config.brand));
  const about = doc.querySelector('#about .meaning > div:last-child');
  about.querySelector('h2').textContent = config.introTitle;
  for (const paragraph of about.querySelectorAll('p')) paragraph.remove();
  const paragraph = doc.createElement('p');
  paragraph.textContent = config.introBody;
  paragraph.style.whiteSpace = 'pre-line';
  about.append(paragraph);
  const cards = doc.querySelector('.cards');
  for (const service of config.services) {
    const card = doc.querySelector(`[data-service="${service.id}"]`);
    card.hidden = !service.visible;
    card.style.display = service.visible ? '' : 'none';
    card.querySelector('h3').textContent = service.name;
    card.querySelector('p').textContent = service.description;
    card.querySelector('p').style.whiteSpace = 'pre-line';
    const button = card.querySelector('.btn');
    // Normalize the legacy published Edu label without modifying the saved homepage configuration.
    const label = service.id === 'edu' && /^이청 Edu 체험판 열기(?:\s*›)?$/.test(service.buttonLabel) ? '이청 Edu 열기 ›' : service.buttonLabel;
    button.textContent = label;
    button.href = service.url;
    const shelf = card.querySelector('[data-shelf-link]');
    if (shelf) shelf.href = service.url.replace(/#.*$/, '').replace(/\/?$/, '/') + '#shelf';
    cards.append(card);
    const hero = doc.querySelector(`[data-hero-service="${service.id}"]`);
    hero.textContent = label.replace(/\s*›$/, '');
    hero.href = service.url;
    hero.hidden = !service.visible;
    hero.style.display = service.visible ? '' : 'none';
    hero.parentElement.append(hero);
  }
  // Older two-service history has no Radio entry: hide its card and hero button instead of failing.
  for (const card of doc.querySelectorAll('[data-service]')) if (!config.services.some(s => s.id === card.dataset.service)) {card.hidden = true; card.style.display = 'none';}
  for (const hero of doc.querySelectorAll('[data-hero-service]')) if (!config.services.some(s => s.id === hero.dataset.heroService)) {hero.hidden = true; hero.style.display = 'none';}
  // The first visible service is the main hero button.
  let first = true;
  for (const hero of doc.querySelectorAll('[data-hero-service]')) {if (hero.hidden) continue; hero.classList.toggle('primary', first); hero.classList.toggle('ghost', !first); first = false;}
  const email = doc.querySelector('#contact a');
  email.textContent = config.email;
  email.href = `mailto:${config.email}`;
  const root = doc.documentElement.style;
  root.setProperty('--home-image', `url("${images.desktop}")`);
  root.setProperty('--home-mobile-image', `url("${images.mobile}")`);
  root.setProperty('--home-position', `${config.background.x}% ${config.background.y}%`);
  root.setProperty('--home-fit', config.background.fit);
}
