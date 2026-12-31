import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { langs, names, tag } from '../packages/ui/languages.mjs';
import { matchesSlots, localizeProse, proseText } from '../packages/ui/prose.mjs';
import { translatedNotes, releaseText } from '../apps/site/src/lib/translated-notes.mjs';

const read = (file) => readFileSync(file,'utf8');
const json = (file) => JSON.parse(read(file));
test('all UI languages have the same keys, names and interpolation tokens',()=>{
  const keys = Object.keys(json('packages/ui/translations/de-de.json')).sort();
  for (const lang of langs) {
    assert.equal(tag(lang).toLowerCase(),lang);
    assert.ok(names[lang]);
    assert.equal(Intl.getCanonicalLocales(tag(lang))[0],tag(lang));
    if (['en-us','zh-cn'].includes(lang)) continue;
    const ui = json('packages/ui/translations/'+lang+'.json');
    assert.deepEqual(Object.keys(ui).sort(),keys);
    for (const [key,text] of Object.entries(ui)) {
      assert.ok(typeof text==='string' && text.trim(),lang+' '+key);
      assert.deepEqual(text.match(/{count}/g), key.match(/{count}/g));
    }
    for(const key of ['Features', 'Docs', 'Plugin Hub','Download','Read original','Machine translation', 'Language','Switch theme','Follow system','Replay this demo']) assert.ok(ui[key],lang+' '+key);
  }
});

test('language choosers accept only local alternates and preserve the full route',()=>{
  const source = read('packages/ui/pick-language.js');
  for(const [languages,stored,cookie,expected] of [
    [['zh-Hant-HK'], undefined, '', 'zh-tw'], [['zh-SG'],null,'','zh-cn'],
    [['zh-Hans-TW'],null,'','zh-cn'], [['zh_Hant_CN'],null,'','zh-tw'],
    [['zh-HK'],null,'','zh-tw'], [['zh-MO'],null,'','zh-tw'],
    [['de-DE-x-hant'],null,'','de-de'], [['zh-CN-x-hant'],null,'','zh-cn'],
    [['!', 'zh-Hant-CN'],null,'','zh-tw'],
    [['it-IT','pt-PT'],undefined,'', 'pt-br'], [['pt-br'],'not-a-language','', 'pt-br'],
    [['en-GB'],'ja-jp','__Secure-td-language=ko-kr','ko-kr'],
    [['nl-NL'],'https://untrusted.invalid','__Secure-td-language=xx-xx','en-us'],
    [['de-AT'],null,'disabled','de-de'],
    [[],null,'','fr-fr'],
  ]){
    let result;
    runInNewContext(source,{
      navigator:{languages,language:'fr-CA'},
      document:{get cookie(){if(cookie==='disabled')throw Error('Denied');return cookie},
        querySelectorAll:()=>langs.map(l=>({hreflang:tag(l),href:'/'+l+'/guide/'}))},
      localStorage:{getItem(){if(cookie==='disabled')throw Error('Denied');return stored}},
      location:{search:'?view=a%2Fb',hash:'#first', replace:url=>{result=url}},
    });
    assert.equal(result,'/'+expected+'/guide/?view=a%2Fb#first');
  }
});

test('404 pages keep explicit routes and use the same preference order without redirecting', () => {
  const source = read('packages/ui/pick-language.js');
  for (const [pathname, cookie, stored, expected] of [
    ['/ja-jp/lost', '__Secure-td-language=zh-cn', 'de-de', 'ja-jp'],
    ['/lost', '__Secure-td-language=ko-kr', 'de-de', 'ko-kr'],
    ['/missing', 'blocked', 'fr-fr', 'fr-fr'],
    ['/missing', '', 'invalid', 'zh-tw'],
  ]) {
    const errors = langs.map((locale) => ({ dataset: { locale }, lang: tag(locale) }));
    const root = {};
    let marked;
    runInNewContext(source, {
      navigator: { languages: ['nl', 'zh-Hant-CN'] },
      document: {
        documentElement: root,
        get cookie() {
          if (cookie === 'blocked') throw Error('Denied');
          return cookie;
        },
        querySelectorAll: (selector) => selector.startsWith('link') ? [] : errors,
        querySelector: (selector) => ({
          setAttribute: (name, value) => { marked = [selector, name, value]; },
        }),
      },
      localStorage: { getItem: () => stored },
      location: { pathname },
    });
    assert.equal(root.lang, tag(expected));
    assert.deepEqual(errors.filter((item) => !item.hidden).map((item) => item.dataset.locale), [expected]);
    assert.deepEqual(marked, ['nav a[hreflang="' + expected + '"]', 'aria-current', 'true']);
  }
});

test('prose localization can reorder links and commands but cannot invent markup or slots',()=>{
  const html='<p>See <a href="/en-us/guide/#first">the guide</a> before <code>ssh example</code>.</p><pre><code>npm install</code></pre>';
  const lookup=s=>({'See [1] before [2].':'Vor [2] siehe [1].','the guide':'<img src=x onerror=alert(1)>'})[s];
  const localized=localizeProse(html,'en-us','de-de',lookup);
  assert.equal(localized,'<p>Vor <code>ssh example</code> siehe <a href="/de-de/guide/#first">&lt;img src=x onerror=alert(1)&gt;</a>.</p><pre><code>npm install</code></pre>');
  for(const word of ['[1] [3]', '[1] [1]','[1]','[1] [2] [3]','  ',null]){
    assert.equal(matchesSlots('[1] [2]',word),false);
  }
  assert.equal(proseText('Do [1] first.', 'fr-fr',()=> 'Do [2] instead.'),'Do [1] first.');
  assert.equal(proseText('  Find hosts \\n','de-de',()=> 'Hosts suchen'),'  Hosts suchen \\n');
  assert.equal(proseText('已经翻译的正文', 'zh-cn',()=> 'wrong'),'已经翻译的正文');
  assert.equal(proseText('更改前询问。', 'de-de',()=> 'Vor Änderungen nachfragen.'),'Vor Änderungen nachfragen.');
  assert.equal(proseText('MCP 访问', 'en-us',()=> 'MCP access'),'MCP access');
  assert.equal(proseText('Open a new session.', 'en-us',()=> 'wrong'),'Open a new session.');
  const literal='<p>See [1] <code>[2]</code> and [3].</p>';
  for(let i=0;i<3;i++)assert.equal(localizeProse(literal,'en-us','pt-br',s=>s),literal);
  const api='<h2 id="example"><a href="#example">example</a></h2><h3 id="method"><a href="#method">example.method</a></h3>';
  assert.equal(localizeProse(api,'en-us','zh-cn',()=> '标题',{api:true}),api);
  assert.equal(localizeProse('<p>See <a href="https://example.org/en-us/">docs</a>.</p>','en-us','es-es',()=>undefined),'<p>See <a href="https://example.org/en-us/">docs</a>.</p>');
});

test('terminal key sequences stay literal even if the dictionary has a misleading entry', () => {
  const keys = [
    'Ctrl+U', 'Ctrl+K', 'Ctrl+A / Ctrl+E', 'Escape+b / Escape+f', 'Command + Backspace',
    'Command + Delete', 'Shift+Tab', 'Ctrl+Alt+Home', 'Tab', 'Escape', 'Ctrl/Cmd+Shift+Z',
    'Command+C/V', 'Shift+Left/Right', 'Shift+F10', 'Ctrl+W', 'Ctrl+1/Ctrl+9',
  ];
  for (const lang of langs) {
    for (const key of keys) assert.equal(proseText(key, lang, () => 'incorrect'), key);
  }
  const html = '<p>Press <strong>Ctrl+Alt+Home</strong> to focus the toolbar.</p>';
  const lookup = (s) =>
    s === 'Press [1] to focus the toolbar.' ? '[1] でツールバーにフォーカスします。' : 'incorrect';
  assert.equal(
    localizeProse(html, 'en-us', 'ja-jp', lookup),
    '<p><strong>Ctrl+Alt+Home</strong> でツールバーにフォーカスします。</p>',
  );
  assert.equal(
    proseText('Shift+Tab moves focus.', 'de-de', () => 'Shift+Tab verschiebt den Fokus.'),
    'Shift+Tab verschiebt den Fokus.',
  );
});

test('reviewed translations preserve technical identifiers and avoid obvious machine artifacts',()=>{
  const names = json('scripts/translation-terms.json');
  const terms = new RegExp('\\b(?:' + names.map(RegExp.escape).join('|') + ')\\b', 'g');
  for (const lang of langs) {
    const dict = json('apps/docs/translations/'+lang+'.json');
    const bad = [];
    for (const [source,value] of Object.entries(dict)) {
      const shapes = source.match(/\{[a-zA-Z_][a-zA-Z0-9_,:{}|?\[\]]*\}/g) ?? [];
      for (const term of [...(source.match(terms) ?? []), ...shapes]) {
        if (!value.includes(term)) bad.push([source, term, value]);
      }
    }
    assert.deepEqual(bad, [], lang + ' missing technical identifiers');
    assert.equal(Object.values(dict).filter(value=>/移民|immigration|移民规则|移住ガイド/.test(value)).length,0,lang+' obvious migration mistranslations');
  }
});

test('release note translations preserve attribution, package coordinates and pull request links',()=>{
  const source=`### 新增 | New

- **hosts:** add a panel ([#45](https://github.com/TunneldeDev/Tunnelde/pull/45)) @author

- **deps:** bump npm from 1.2.3 to 1.2.4 in tooling`;
  const html=translatedNotes(source,'zh-cn', t=>t==='add a panel'?'新增面板':undefined);
  assert.match(html,/<h3>新增<\/h3>/);
  assert.match(html,/新增面板 \(<a href="https:\/\/github\.com\/TunneldeDev\/Tunnelde\/pull\/45">#45<\/a>\) @author/);
  assert.match(html,/npm 1.2.3 → 1.2.4 · tooling/);
  assert.equal(releaseText('7fef2c0','ja-jp',()=> 'incorrect'),'7fef2c0');
  assert.equal(releaseText('hosts: add a panel','fr-fr',()=> 'ajouter un panneau'),'hosts: ajouter un panneau');
});
