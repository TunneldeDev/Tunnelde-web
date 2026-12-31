let lang;
try {
  lang = localStorage.getItem('tunnelde-language');
} catch {}
if (!['zh-cn', 'en-us'].includes(lang)) {
  lang = navigator.language.toLowerCase().startsWith('zh') ? 'zh-cn' : 'en-us';
}
const path = document.querySelector('link[hreflang="' + lang + '"]').href;
location.replace(path + location.search + location.hash);
