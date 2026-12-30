(function () {
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxbuidDCBeJf3MNA1uLJjJkUttQt7Z0kaa_Rz9DsOZ4iUcJcd8TBHsayeMhZvQCU1_R8Q/exec';
  const KLUCZ = 'gr2027-9f4k2m8x';

  if (!ENDPOINT) return;
  const host = window.location.hostname;
  const forceTest = new URLSearchParams(window.location.search).get('test_licznik') === '1';
  if (!forceTest && (!host || host === '127.0.0.1' || host === 'localhost')) return;

  const file = (window.location.pathname.split('/').pop() || 'index.html')
    .replace(/\.html$/i, '')
    .toLowerCase();
  const allowed = {
    '': 'index',
    index: 'index',
    plan: 'plan',
    menu: 'menu',
    stoliki: 'stoliki',
    zdjecia: 'zdjecia'
  };
  const page = allowed[file];
  if (!page) return;

  let newSiteVisitor = false;
  let newPageVisitor = false;
  try {
    if (!localStorage.getItem('gr_odw_site')) {
      newSiteVisitor = true;
      localStorage.setItem('gr_odw_site', '1');
    }
    const pageKey = 'gr_odw_' + page;
    if (!localStorage.getItem(pageKey)) {
      newPageVisitor = true;
      localStorage.setItem(pageKey, '1');
    }
  } catch {
    // Brak dostępu do localStorage — liczymy samą odsłonę.
  }

  try {
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'visit',
        key: KLUCZ,
        origin: window.location.origin,
        page,
        newPageVisitor,
        newSiteVisitor
      }),
      redirect: 'follow',
      keepalive: true
    }).catch(() => {});
  } catch {
    // Licznik nigdy nie zakłóca działania strony.
  }
})();
