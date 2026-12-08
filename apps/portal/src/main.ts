// Portal statik sahifa: faqat tema (saqlangan tanlov / tizim) qo'llanadi.
const stored = localStorage.getItem('barff-theme');
const dark =
  stored === 'dark' ||
  (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.dataset.theme = dark ? 'dark' : 'light';
