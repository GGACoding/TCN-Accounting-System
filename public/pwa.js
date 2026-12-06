/* Registers the service worker so the app can be installed to a phone's home screen. Needs https (or localhost). */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'openChat' && typeof ACTIONS !== 'undefined' && ACTIONS.chatNoteOpen && e.data.id) ACTIONS.chatNoteOpen({ dataset: { id: e.data.id } }); });
