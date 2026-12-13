import {publicRpc, imageUrls} from './home-config.js';
import {renderHome} from './home-render.js';

let loading = false;
async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const publication = await publicRpc('home_public_read');
    const images = await imageUrls(publication.asset);
    // Resolve and validate the complete publication before changing the page.
    renderHome(document, publication.config, images);
    document.documentElement.dataset.homeVersion = publication.version;
  } catch {
    // Initial static HTML and the last successful render remain available.
  } finally {
    loading = false;
  }
}
// Administrator previews import the same renderer without any public refresh.
if (!window.parent || window.parent === window || !location.search.includes('admin-preview')) {
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
}
