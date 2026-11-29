// DOM 垫片冒烟测试：验证构建产物 (1)加载渲染不崩 (2)完整走通五步精读链
// 用法: node smoke_page.js <html文件路径>
var fs = require('fs');
var file = process.argv[2];
if (!file) { console.error('用法: node smoke_page.js <html>'); process.exit(2); }
var html = fs.readFileSync(file, 'utf8');

function makeEl(){
  return {
    innerHTML: '', textContent: '', value: '', disabled: false, style: {},
    dataset: {}, files: null,
    classList: { add: function(){}, remove: function(){}, contains: function(){ return false; } },
    addEventListener: function(){}, appendChild: function(){}, remove: function(){}, click: function(){},
    closest: function(){ return null; }
  };
}
var appEl = makeEl();
var clickHandlers = [];
global.document = {
  querySelector: function(){ return appEl; },
  querySelectorAll: function(){ return []; },
  createElement: function(){ return makeEl(); },
  addEventListener: function(ev, fn){ if (ev === 'click') clickHandlers.push(fn); },
  body: { appendChild: function(){} }
};
global.window = { scrollTo: function(){}, addEventListener: function(){} };
global.localStorage = { getItem: function(){ return null; }, setItem: function(){} };
global.alert = function(m){ console.log('[alert]', m); };
global.confirm = function(){ return false; };
global.FileReader = function(){};

var scripts = html.match(/<script>([\s\S]*?)<\/script>/g) || [];
if (!scripts.length) { console.error('!! 没有找到脚本'); process.exit(1); }
var code = scripts.map(function(s){
  return s.replace(/^<script>/, '').replace(/<\/script>$/, '');
}).join('\n;\n');
code += '\n;globalThis.__DATA=(typeof DATA!=="undefined")?DATA:null;';
try { eval(code); }
catch (e) { console.error('!! 脚本崩溃:', e.constructor.name, e.message); process.exit(1); }

if (!appEl.innerHTML || appEl.innerHTML.length < 200) {
  console.error('!! 页面渲染为空 (innerHTML=' + appEl.innerHTML.length + ')'); process.exit(1);
}

function click(dataset){
  var btn = {
    dataset: dataset, style: {}, textContent: '',
    classList: { add: function(){}, remove: function(){}, contains: function(){ return false; } }
  };
  clickHandlers.forEach(function(fn){
    fn({ target: { closest: function(sel){ return sel === '[data-act]' ? btn : null; } } });
  });
}
function phase(name, fn){
  try { fn(); }
  catch (e) { console.error('!! 五步链在[' + name + ']崩溃:', e.constructor.name, e.message); process.exit(1); }
}

var s0 = globalThis.__DATA && globalThis.__DATA.stories[0];
if (!s0) { console.error('!! 拿不到内置故事数据'); process.exit(1); }

phase('进入故事页', function(){ click({ act: 'story', k: s0.id }); });
phase('①通读-进入', function(){ click({ act: 'go', k: 'read', s: s0.id }); });
phase('①通读-完成', function(){ click({ act: 'read-done', k: s0.id }); });
phase('②点读-进入', function(){ click({ act: 'go', k: 'deep', s: s0.id }); });
phase('②点读-逐字点完', function(){
  var para = s0.deepText || s0.text[s0.deepPara] || s0.text[0];
  for (var i = 0; i < para.length; i++) click({ act: 'tapch', i: String(i) });
});
phase('②点读-完成', function(){ click({ act: 'deep-done', k: s0.id }); });
phase('③答题-进入', function(){ click({ act: 'go', k: 'quiz', s: s0.id }); });
phase('③答题-全部答对', function(){
  var n = Math.min(4, s0.questions.length);
  for (var q = 0; q < n; q++) click({ act: 'qopt', oi: String(s0.questions[q].a) });
});
phase('③答题-过关', function(){ click({ act: 'quiz-pass', k: s0.id }); });
phase('④宝藏-进入', function(){ click({ act: 'go', k: 'hunt', s: s0.id }); });
phase('④宝藏-选2句+每句挑个理由+点一句我的依据', function(){
  click({ act: 'hunt-pick', i: '0' });
  click({ act: 'hunt-why', i: '0', w: '好词' });
  click({ act: 'hunt-pick', i: '1' });
  click({ act: 'hunt-why', i: '1', w: '好比喻' });
  click({ act: 'hunt-ev', i: '2' });
});
phase('④宝藏-过关', function(){ click({ act: 'hunt-done', k: s0.id }); });
phase('⑤誊抄-进入', function(){ click({ act: 'go', k: 'copy', s: s0.id }); });
phase('⑤誊抄-领星', function(){ click({ act: 'copy-done', k: s0.id }); });

if (appEl.innerHTML.indexOf('案件告破') < 0) {
  console.error('!! 五步走完但未出现通关页(案件告破)，链路断在中间'); process.exit(1);
}
console.log('冒烟OK: 首屏渲染 + 五步精读链全通(通读→点读→答题→宝藏→誊抄→案件告破)');
process.exit(0);
