(function(){
'use strict';
/* ============ 数据 ============ */
var STORIES = DATA.stories;
var KEY='detective_v1';
var prog, imported=[];
try{ prog = JSON.parse(localStorage.getItem(KEY)) || {}; }catch(e){ prog={}; }
prog.st = prog.st||{}; prog.treasures = prog.treasures||[]; prog.review = prog.review||{};
/* 旧进度里已经读完的课，补一个「读过」标记，免得重读时又白给一次结案大分 */
(function(){ var n=0; Object.keys(prog.st).forEach(function(k){ var s=prog.st[k]; if(s&&s.done&&!s.ever){ s.ever=1; n++; } }); if(n) save(); })();
prog.readlog = prog.readlog||[];
prog.xp = prog.xp||0; prog.seenLv = prog.seenLv||0; prog.stickers = prog.stickers||[]; prog.sets = prog.sets||{};
prog.best = prog.best||{};
prog.stickers = prog.stickers.map(function(s){ if(!s.key){ s.key='legacy_'+s.v; s.book=s.book||'初始收藏'; } return s; });
try{ imported = JSON.parse(localStorage.getItem(KEY+'_books')) || []; }catch(e){ imported=[]; }
/* 迁移旧版扁平条目 → 整本结构 {id,title,source,chapters:[单元]} */
imported = imported.map(function(b){
  if(b && b.chapters) return b;
  if(b && b.text) return {id:b.id, title:b.title||'导入', source:b.source||'', chapters:[b]};
  return null;
}).filter(Boolean);
/* ============ 存储可靠性（2026-11-28）：写失败不再静默丢进度 ============ */
var _storeWarned = {};
function _isQuota(e){
  if(!e) return false;
  return e.name==='QuotaExceededError' || e.name==='NS_ERROR_DOM_QUOTA_REACHED' || e.code===22 || e.code===1014;
}
function showStoreWarn(msg, key){
  if(_storeWarned[key]) return;   /* 同一类只提示一次，不打断流程 */
  _storeWarned[key]=1;
  try{
    var el=document.getElementById('storewarn');
    if(!el){
      el=document.createElement('div'); el.id='storewarn';
      el.addEventListener('click',function(){ el.style.display='none'; });
      document.body.appendChild(el);
    }
    el.textContent=msg+'（点这里关闭）';
    el.style.display='block';
  }catch(_e){}
}
function save(){
  try{ localStorage.setItem(KEY, JSON.stringify(prog)); return true; }
  catch(e){
    showStoreWarn(_isQuota(e)
      ? '⚠️ 本机存储已满，这次的进度没能保存。请到家长中心删掉几本导入过的书再继续。'
      : '⚠️ 进度保存失败（无痕/隐私模式常见），关掉页面就没了。', 'prog');
    return false;
  }
}
function saveBooks(){
  try{ localStorage.setItem(KEY+'_books', JSON.stringify(imported)); return true; }
  catch(e){
    showStoreWarn(_isQuota(e)
      ? '⚠️ 存储空间不够，这本书没存进去。请先删掉几本已导入的书再试。'
      : '⚠️ 导入的书没能保存（无痕/隐私模式常见）。', 'books');
    return false;
  }
}
/* 本地存储余量预估：iPad/Safari 的 localStorage 上限约 5MB，每字按两字节算，
   这里取 200 万字（约 4MB）当软上限，留 1MB 余量给进度和浏览器其它数据。 */
var STORE_CHAR_LIMIT=2000000;
var _importMsg='';
function storeChars(){
  try{
    return (localStorage.getItem(KEY)||'').length + (localStorage.getItem(KEY+'_books')||'').length;
  }catch(e){ return 0; }
}
function wan(n){ return (Math.round(n/1000)/10).toFixed(1)+' 万字'; }
function quizStat(b){
  var q=0, weak=0;
  b.chapters.forEach(function(c){ var n=unitQuestions(c).length; q+=n; if(n<3) weak++; });
  return {q:q, weak:weak};
}
function allStories(){ var out=STORIES.slice(); imported.forEach(function(b){ out=out.concat(b.chapters); }); builtinBooks.forEach(function(b){ out=out.concat(b.chapters); }); return out; }
function storyById(id){
  var a=STORIES; 
  for(var i=0;i<a.length;i++) if(a[i].id===id) return a[i];
  for(var j=0;j<imported.length;j++){
    var ch=imported[j].chapters;
    for(var k=0;k<ch.length;k++) if(ch[k].id===id) return ch[k];
  }
  for(var b=0;b<builtinBooks.length;b++){
    var ch2=builtinBooks[b].chapters;
    for(var k2=0;k2<ch2.length;k2++) if(ch2[k2].id===id) return ch2[k2];
  }
  return null;
}
function bookById(id){
  for(var i=0;i<imported.length;i++) if(imported[i].id===id) return imported[i];
  for(var j=0;j<builtinBooks.length;j++) if(builtinBooks[j].id===id) return builtinBooks[j];
  return null;
}
function spOf(id){ if(!prog.st[id]) prog.st[id]={step:0, done:0, stars:0}; return prog.st[id]; }
function spPeek(id){ return prog.st[id]||{step:0, done:0, stars:0}; }   /* 只看不写：渲染时别把 4200 课全塞进存储 */
/* 内置 258 本书 / 家长导入的书，每一「课」都属于某一本「书」。以前存东西只存到课名（chapter 的形状里没有「我属于哪本书」），
   于是宝藏本、侦探图鉴、阅读打卡、复习卡顶栏全把「第2篇 猴子遇干旱」这类课名当成书名用：
   老师要求的是「书名 + 页码」，家长要的是「按书收集」——一课一组，按书看就读一本书碎成几十组，眼睛一看就废。
   下面这两个函数专门用来现推真正的书名：新的存对，老数据（book 里写着课名的）也能显示对，不用清库、不丢进度。 */
function bookOfStory(st){   /* 存的时候用：从这一「课」推出它所属的「书」 */
  if(!st) return '';
  if(!st.imported) return st.title;                                   /* 教材课文：课文本身就是那一「本」 */
  var iid=String(st.id||''), p=iid.lastIndexOf('_u'), bkId=p>0?iid.slice(0,p):'';
  var b=bkId?bookById(bkId):null;
  if(b&&b.title) return b.title;
  return st.source||st.title;
}
function bookNameOfTreasure(t){   /* 显示 / 打卡的时候用：老条目 book 里写的是课名，也从 sid 现推一遍，别跟着课名碎 */
  if(!t) return '';
  var sid=String(t.sid||''), p=sid.lastIndexOf('_u'), bkId=p>0?sid.slice(0,p):'';
  var b=bkId?bookById(bkId):null;
  if(b&&b.title) return b.title;
  return t.book||'';
}

/* ============ 工具 ============ */
function $(s,el){ return (el||document).querySelector(s); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function shuffle(a){ a=a.slice(); for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i];a[i]=a[j];a[j]=t; } return a; }
function sample(a,n){ return shuffle(a).slice(0,n); }
function todayStr(){ var d=new Date(); return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2); }
/* ============ 可玩性引擎：音效/连击/等级/图鉴（调研：juice即时反馈+收集缺口+剧情钩子） ============ */
var AC=null;
function tone(f,d,type,vol,when){
  try{
    AC=AC||new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended'){ AC.resume(); }
    var o=AC.createOscillator(), g=AC.createGain();
    o.type=type||'sine'; o.frequency.value=f;
    g.gain.value=vol||.12; o.connect(g); g.connect(AC.destination);
    var t=AC.currentTime+(when||0);
    o.start(t); g.gain.setValueAtTime(g.gain.value,t);
    g.gain.exponentialRampToValueAtTime(.001,t+d); o.stop(t+d);
  }catch(e){}
}
var SND={
  tick:function(){ tone(880,.05,'triangle',.05); },
  hit:function(c){ tone(440*Math.pow(1.059,Math.min(c,24)),.11,'sine',.11); },
  miss:function(){ tone(150,.18,'sawtooth',.05); },
  good:function(){ tone(660,.1,'sine',.11); tone(880,.13,'sine',.11,.09); },
  bad:function(){ tone(220,.18,'square',.04); },
  fanfare:function(){ tone(523,.14,'sine',.13); tone(659,.14,'sine',.13,.14); tone(784,.32,'sine',.15,.28); },
  pop:function(){ tone(520,.07,'triangle',.1); }
};
var CF_COLORS=['#F39C12','#2ECC71','#54A0FF','#F368A0','#FFC93C','#9B59B6'];
function confetti(n){
  for(var i=0;i<(n||26);i++){
    var d=document.createElement('div'); d.className='cf';
    d.style.left=(Math.random()*100)+'vw';
    d.style.background=CF_COLORS[i%CF_COLORS.length];
    d.style.animationDelay=(Math.random()*.3)+'s';
    d.style.animationDuration=(1.2+Math.random()*.9)+'s';
    document.body.appendChild(d);
    (function(el){ setTimeout(function(){ try{el.remove();}catch(e){} },2600); })(d);
  }
}
/* ============ 无限等级：第 L→L+1 级需 30L 经验，累积 C(L)=15L(L-1)；称号每5级一换 ============ */
var LV_TITLES=[['实习侦探','🔍'],['见习侦探','🔎'],['正式侦探','🕵️'],['金牌侦探','🎖️'],['神探','🏆'],['名侦探','👑'],['传说侦探','🌟'],['传奇侦探','💫'],['侦探大师','🥇'],['侦探宗师','🎓'],['侦探传说','🌌']];
function levelFor(xp){ return Math.max(1, Math.floor((1+Math.sqrt(1+4*Math.max(xp,0)/15))/2)); }
function lvTitle(L){ return LV_TITLES[Math.min(L,LV_TITLES.length)-1]; }
function lvNeed(L){ return 15*L*(L+1); }
function lvBase(L){ return 15*(L-1)*L; }
function addXP(n){
  var lv0=levelFor(prog.xp);
  prog.xp+=n; save();
  var lv1=levelFor(prog.xp);
  if(lv1>lv0 && lv1>(prog.seenLv||0)){
    prog.seenLv=lv1; save();
    var T=lvTitle(lv1);
    SND.fanfare(); confetti(40);
    var ov=document.createElement('div'); ov.className='overlay';
    ov.innerHTML='<div class="sheet" style="text-align:center"><div class="grab"></div>'
      +'<div style="font-size:70px" class="pop">'+T[1]+'</div>'
      +'<div class="score">Lv.'+lv1+' '+T[0]+'！</div>'
      +'<div class="praise">'+(lv1-lv0>1?('连升 '+(lv1-lv0)+' 级！'):'')+'侦探档案里又添一枚徽章 🔖</div>'
      +'<button class="btn-main" data-act="close-ov">继续查案</button></div>';
    document.body.appendChild(ov);
  }
}
var STORY_EMOJI=[['乌鸦','🐦'],['龟兔','🐢'],['狼来了','🐺'],['狐狸和乌鸦','🦊'],['北风','🌬️'],['蚂蚁','🐜'],
  ['守株','🐇'],['亡羊','🐑'],['狐假','🐯'],['雨点','💧'],['月亮','🌙'],['石头','🪨'],
  ['青蛙王子','🐸'],['灰姑娘','👗'],['白雪公主','🍎'],['小红帽','🧢'],['糖果屋','🍭'],['快乐王子','👑'],
  ['巨人的花园','🌸'],['猴王','🐒'],['龙宫','🔱'],['大闹天宫','🌀'],['盗铃','🔔'],['蛇','🐍'],
  ['竽','🎶'],['矛盾','🛡️'],['舟','⛵'],['苗','🌾'],['蛙','🐸'],['珠','💎'],['辕','🐴'],['天','🌥️'],
  ['渔夫','🐟'],['阿里巴巴','🐪'],['阿拉丁','🧞']];
function storyEmoji(s){ var t=s.title||''; for(var i=0;i<STORY_EMOJI.length;i++){ if(t.indexOf(STORY_EMOJI[i][0])>=0) return STORY_EMOJI[i][1]; } return '📖'; }
function streakDays(){
  var set={}; prog.readlog.forEach(function(r){ set[r.day]=1; });
  var n=0, d=new Date();
  if(!set[todayStr()]) d.setDate(d.getDate()-1);
  for(;;){
    var k=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
    if(set[k]){ n++; d.setDate(d.getDate()-1); } else break;
  }
  return n;
}
function speakCN(text){
  if(!('speechSynthesis' in window)) return;
  try{ var u=new SpeechSynthesisUtterance(text); u.lang='zh-CN'; u.rate=.75; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); }catch(e){}
}
function stopCN(){ if('speechSynthesis' in window){ try{ window.speechSynthesis.cancel(); }catch(e){} } }
/* 轻声词表（小迪工单 V4 第四节 P2 第 1 条：标音时「罐子/肚子」的「子」被标成本调 zǐ，
   可普通话里这些词的「子」读轻声 zi。拼音库是按字给音的，它不知道「罐子」是一个词，
   所以这里维护一张「收尾该读轻声的词」表，命中就把末字「子」的音改成 zi（不带调）。
   只收我有把握的：词表外的「子」（孔子的子、女子的子、种子的种）一律不动，照旧的音走。
   要加新词只要往这个数组里添两个字，不碰别的逻辑。 */
var QINGRONG=['罐子','肚子','孩子','桌子','椅子','镜子','帽子','袜子','鞋子','杯子','盘子','勺子','筷子','鼻子','脖子','窗子','房子','院子','鸽子','燕子','兔子','儿子','种子','例子','垫子','毯子'];
function qingRongOf(chars,py,text){
  if(!py||!py.length) return;
  for(var w=0; w<QINGRONG.length; w++){
    var word=QINGRONG[w], L=word.length, at=0;
    if(L<2) continue;
    while((at=text.indexOf(word,at))>=0){
      var last=at+L-1;
      if(chars[last]==='子'&&py[last]&&py[last]!=='zi') py[last]='zi';
      at=at+L;
    }
  }
}
function rubyHTML(text){
  var chars=text.split(''), py=null;
  try{
    if(window.pinyinPro&&pinyinPro.pinyin) py=pinyinPro.pinyin(text,{type:'array'});
  }catch(e){ py=null; }
  /* 库还在但结果长度对不上（不同版本/生僻字回别的形状）：宁可不注音，也别错位注错字 */
  if(py&&(!py.length||py.length!==chars.length)) py=null;
  if(!py) showStoreWarn('⚠️ 拼音库没加载成功，字上面不标音（不影响读、做题、领星）。','pinyin');
  qingRongOf(chars,py,text);
  return chars.map(function(ch,i){
    if(!/^[\u4e00-\u9fa5]$/.test(ch)) return esc(ch);
    var p=(py&&py[i])?py[i]:'';
    if(!p||p===ch) return esc(ch);   /* 注不上就出干净的字，不留「字压着字」的怪相 */
    return '<ruby>'+esc(ch)+'<rt>'+esc(p)+'</rt></ruby>';
  }).join('');
}

/* ============ 自动出题（导入书用） ============ */
var ONOMATOPOEIA=['哗哗','咕咚','呼呼','扑通','叽叽喳喳','轰隆隆','滴答','嗡嗡','啪嗒','哗啦','呱呱','喵','汪汪','咩咩','呜呜','嘿嘿','哈哈','咯咯'];
function isPunct(ch){ return '，。！？、；：“”‘’（）《》…—,.!?;: ()"\''.indexOf(ch)>=0; }
function sentences(para){ return (para.match(/[^。！？]+[。！？]?/g)||[]).map(function(s){ return s.trim(); }).filter(function(s){ return s.length>1; }); }
function genTips(story){
  var tips=[], seen={};
  story.text.forEach(function(para,pi){
    sentences(para).forEach(function(s){
      s=(s||'').trim(); if(!s||s.length<6) return;
      var tag=null;
      if(/像|好像|仿佛|犹如|宛如/.test(s)) tag='比喻';
      else if(/(.)\1./.test(s)&&/(.)\1./.exec(s)[0].length===3) tag='叠词';
      else{
        for(var i=0;i<ONOMATOPOEIA.length;i++){ if(s.indexOf(ONOMATOPOEIA[i])>=0){ tag='拟声'; break; } }
      }
      if(tag && !seen[s]){ seen[s]=1; tips.push(s+'〔'+tag+'〕'); }
    });
  });
  if(tips.length<2){
    story.text.forEach(function(para){
      sentences(para).forEach(function(s){ s=s.trim(); if(s.length>=14&&tips.length<4&&!seen[s]){ seen[s]=1; tips.push(s); } });
    });
  }
  return tips.slice(0,5);
}
function contentWords(text){
  var FUNC='的了着在是有和与就也都还很更最把被让给向从对一不没你我他她它们个像';
  var out=[], seen={};
  text.split(/[，。！？、；：“”‘’（）《》…—,\s]/).forEach(function(tok){
    if(!tok) return;
    var buf='';
    for(var i=0;i<=tok.length;i++){
      var ch=tok[i];
      if(i===tok.length||FUNC.indexOf(ch)>=0){
        if(buf.length>=2&&buf.length<=4&&!seen[buf]){ seen[buf]=1; out.push(buf); }
        buf='';
      } else buf+=ch;
    }
  });
  return out;
}
function genCloze(story){
  var full=story.text.join(''), cands=[];
  story.text.forEach(function(para,pi){
    sentences(para).forEach(function(s){
      s=(s||'').trim();
      if(s.length>=12&&s.length<=42) cands.push({pi:pi,s:s});
    });
  });
  cands=shuffle(cands).slice(0,10);
  var qs=[];
  var used={};   /* 同一考点（同一个被挖的空词）在一节课里最多出现一次：以前 4 道挖空题会连着两道考古同一个词，练习面白窄了一半（小迪 P2 第 3 条） */
  for(var ci=0; ci<cands.length && qs.length<4; ci++){
    var c=cands[ci];
    var words=shuffle(contentWords(c.s));
    if(!words.length) continue;
    var hole=null;
    for(var wi=0; wi<words.length; wi++){ if(!used[words[wi]]){ hole=words[wi]; break; } }
    if(!hole) continue;
    used[hole]=1;
    var pool=shuffle(contentWords(full).filter(function(w){ return w!==hole && w.indexOf(hole)<0 && hole.indexOf(w)<0; }));
    var same=pool.filter(function(w){ return w.length===hole.length; });
    var dis=same.slice(0,3);
    while(dis.length<3&&pool.length) dis.push(pool.pop());
    if(dis.length<3) continue;
    var blanked=c.s.replace(hole,'＿＿＿');
    var opts=shuffle([hole].concat(dis));
    qs.push({q:'课文原句：'+blanked, options:opts, a:opts.indexOf(hole), cloze:true});
  }
  return qs;
}
/* ============ 整本导入：TXT解析引擎 ============ */
var JUNK=/^(www\.|https?:|更多|请收藏|本章完|【|\[|笔趣|转载|首发|更新于|书客|啃书|天才一秒|记住本书|txt下载|电子书|下载网址|版权归|如有侵权|加入书签|最新章节)/i;
var CHRE=/^(第[0-9一二三四五六七八九十百千两]+[章回节课篇则]|Chapter\s*\d+|[Cc]hap\.\s*\d+|序章|楔子|尾声|番外)/;
function isHeading(l){
  if(l.length>30||/[。！？…，]/.test(l)) return false;
  return CHRE.test(l)||/^[0-9]{1,3}[、.．]\s*\S{1,20}$/.test(l)||/^[一二三四五六七八九十]{1,3}[、.．]\s*\S{1,20}$/.test(l);
}
function cleanLines(raw){
  return String(raw).replace(/\r/g,'').split('\n').map(function(s){ return s.trim(); })
    .filter(function(s){ return s && !JUNK.test(s); });
}
function chunkParas(paras, max){
  var out=[],cur=[],len=0;
  paras.forEach(function(p){
    if(len+p.length>max && cur.length){ out.push(cur); cur=[]; len=0; }
    cur.push(p); len+=p.length;
  });
  if(cur.length) out.push(cur);
  return out;
}
function makeUnit(bId, seq, chapterName, paras){
  var deep=0,ml=0;
  paras.forEach(function(p,i){ if(p.length>ml){ ml=p.length; deep=i; } });
  var deepText=null;
  if(ml>200){
    var t=paras[deep].slice(0,190);
    var cut=Math.max(t.lastIndexOf('。'),t.lastIndexOf('！'),t.lastIndexOf('？'));
    deepText=cut>60?t.slice(0,cut+1):t;
  }
  return {id:bId+'_u'+seq, title:chapterName, text:paras, deepPara:deep, deepText:deepText,
          lazy:true, imported:true};
}
function parseBook(title, source, raw, idSeed){
  var lines=cleanLines(raw);
  if(!lines.length) return null;
  var meta=null;
  /* 首行是不是书目的元数据（书名|作者|版本），不看长度上限：第二段超长的 8 本以前剥不掉，元数据变成第 1 课 */
  if(lines.length>=8 && lines[0].indexOf('|')>=0 && !isHeading(lines[0])){
    var mp=lines[0].split('|');
    if((mp[0]||'').trim()) meta=mp;
  }
  if(meta){
    if(!title) title=meta[0].trim();
    if(!source && (meta[1]||'').trim()) source=meta[1].trim();
    lines=lines.slice(1);
    if(lines.length<3) lines=cleanLines(raw);
  }
  var chapters=[], cur=null, nHead=0;
  lines.forEach(function(l){
    if(isHeading(l)){ nHead++; cur={name:l, paras:[]}; chapters.push(cur); }
    else{ if(!cur){ cur={name:'',paras:[]}; chapters.push(cur); } cur.paras.push(l); }
  });
  chapters=chapters.filter(function(c){ return c.paras.join('').length>=30; });
  if(!chapters.length) return null;
  if(nHead<2){ chapters=[{name:'', paras:lines}]; }
  /* idSeed：内置书用书名派生固定ID，进度跨刷新不丢；手动导入用时间戳 */
  var bId=idSeed||('b'+Date.now().toString(36)+Math.floor(Math.random()*99));
  var units=[], seq=0;
  chapters.forEach(function(c){
    var total=c.paras.join('').length;
    var parts = total>1600 ? chunkParas(c.paras,1100) : [c.paras];
    parts.forEach(function(pp,pi){
      seq++;
      var name = c.name ? (c.name+(parts.length>1?('（'+(pi+1)+'）'):'')) : ('第'+seq+'课');
      units.push(makeUnit(bId, seq, name, pp));
    });
  });
  var chars=units.reduce(function(n,u){ return n+u.text.join('').length; },0);
  units.forEach(function(u){ u.source=title||'未命名'; });
  return {id:bId, title:title||'未命名', source:source||'整本导入', chapters:units, totalChars:chars};
}

/* ============ 导航 ============ */
var app=$('#app'), view=null, navStack=[];
function sameArgs(a,b){
  if(a===b) return true;
  if(a===null||a===undefined) return (b===null||b===undefined);
  if(b===null||b===undefined) return false;
  return String(a)===String(b);
}
function show(fn,args,push){
  if(RD&&RD.timer){ clearInterval(RD.timer); RD.timer=null; }
  var a=(args===undefined)?null:args;
  /* 重复点同一本书/同一课：不把同页面叠两层，否则「返回」要连点 N 次、看着像卡住 */
  if(push!==false && view && !(view.fn===fn && sameArgs(view.args,a))) navStack.push({fn:view.fn,args:view.args});
  view={fn:fn,args:a}; fn(args); window.scrollTo(0,0);
}
function back(){ if(RD&&RD.timer){ clearInterval(RD.timer); RD.timer=null; } var p=navStack.pop(); if(p){ view=p; p.fn(p.args); } else show(renderHome,null,false); window.scrollTo(0,0); }
function topbar(title,sub){
  var Lv=levelFor(prog.xp), T=lvTitle(Lv);
  return '<div class="topbar">'
    +(navStack.length?'<button class="btn-back" data-act="back">‹</button>':'<span style="width:40px;flex:none"></span>')
    +'<div><div class="title">'+title+'</div>'+(sub?'<div class="sub2">'+sub+'</div>':'')+'</div>'
    +'<span class="chip">'+T[1]+' '+T[0]+' Lv.'+Lv+'</span></div>';
}

/* ============ 主页 ============ */
function xpBarHTML(){
  var Lv=levelFor(prog.xp), T=lvTitle(Lv);
  var base=lvBase(Lv), need=lvNeed(Lv);
  var pct=Math.max(0,Math.min(100,Math.round(100*(prog.xp-base)/Math.max(1,need-base))));
  var label='距 Lv.'+(Lv+1)+' '+lvTitle(Lv+1)[0]+' 还差 '+(need-prog.xp)+' 经验';
  return '<div style="background:#fff;border-radius:16px;padding:10px 14px;box-shadow:0 2px 8px rgba(0,0,0,.06);margin-top:12px">'
    +'<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;flex-wrap:wrap;gap:4px"><span>'+T[1]+' '+T[0]+' Lv.'+Lv+' · 累计 '+prog.xp+' 经验</span><span style="color:var(--muted)">'+label+'</span></div>'
    +'<div style="height:12px;border-radius:8px;background:#E8EFF7;margin-top:6px;overflow:hidden"><div style="height:100%;width:'+pct+'%;border-radius:8px;background:linear-gradient(90deg,#54A0FF,#2E86DE)"></div></div></div>';
}
function renderHome(){
  var all=allStories();
  var doneUnits=0;
  all.forEach(function(u){ if(spPeek(u.id).done) doneUnits++; });
  var treN=prog.treasures.length;
  app.innerHTML = topbar('精读小侦探','像侦探一样，一个字都不放过')
    +'<div class="stats-row">'
    +'<div class="stat"><div class="n">'+doneUnits+'/'+all.length+'</div><div class="l">读完的课</div></div>'
    +'<div class="stat"><div class="n">'+treN+'</div><div class="l">我的宝藏</div></div>'
    +'<div class="stat"><div class="n">'+(prog.review[todayStr()]||0)+'</div><div class="l">今日复习</div></div>'
    +'</div>'
    +xpBarHTML()
    +'<div class="foot" style="margin:10px 0 0;font-weight:800">🔥 连续出勤 '+streakDays()+' 天 — 每天读书打卡，火焰只会越烧越旺</div>'
    +'<div class="home2">'
    +'<button class="big2" data-act="treasures" style="background:linear-gradient(135deg,#F39C12,#D68910)"><span class="em">💎</span>宝藏本<span class="sub">我摘抄的好词好句</span><span class="hint">'+treN+' 条</span></button>'
    +'<button class="big2" data-act="review" style="background:linear-gradient(135deg,#9B59B6,#7D3C98)"><span class="em">📅</span>今日复习<span class="sub">到期的宝藏一键清空</span><span class="hint">'+(function(){ var n=dueList().length; return n?(n+' 张待复习'):'今日无到期'; })()+'</span></button>'
    +'<button class="big2" data-act="log" style="background:linear-gradient(135deg,#4A90D9,#2E86DE)"><span class="em">📔</span>阅读打卡<span class="sub">每天的书名和页码</span></button>'
    +'<button class="big2" data-act="gs" style="background:linear-gradient(135deg,#546E7A,#37474F)"><span class="em">🧩</span>句子排排队<span class="sub">把打乱的句子排回故事</span><span class="hint">'+(prog.best.gs!=null?('最佳 '+prog.best.gs+'/5'):'新玩法')+'</span></button>'
    +'<button class="big2" data-act="dex" style="background:linear-gradient(135deg,#16A085,#138D75)"><span class="em">🎴</span>侦探图鉴<span class="sub">贴纸·线索·档案</span></button>'
    +'</div>'
    +'<div class="shelf">'
    +STORIES.map(function(s){
      var sp=spPeek(s.id);
      return '<button class="storycard'+(sp.done?' done':'')+'" data-act="story" data-k="'+s.id+'">'
        +'<span class="ic">'+storyEmoji(s)+'</span>'
        +'<span class="tt"><b>'+esc(s.title)+'</b><i>'+esc(s.source)+' · '+s.text.length+'段</i></span>'
        +'<span class="sc">'+(sp.done?'⭐':'')+'</span></button>';
    }).join('')
    +'</div>'
    +(!all.length?'<div class="empty" style="padding:22px 0;margin-top:14px">还没有课文可读——<br>到家长中心导入整本 TXT，系统会自动切课、选精读段、挖空出题<button class="btn-main" data-act="parent" style="display:block;margin:12px auto 0">📥 去家长中心导入</button></div>':'')
    +(builtinBooks.length
      ?'<div class="lvl-head" style="margin-top:18px;font-weight:800">📕 经典书库</div><div class="shelf">'
       +builtinBooks.map(function(b){
          var dn=0; b.chapters.forEach(function(c){ if(spPeek(c.id).done) dn++; });
          return '<button class="storycard'+(dn>=b.chapters.length?' done':'')+'" data-act="book" data-k="'+b.id+'">'
            +'<span class="ic">'+(dn>=b.chapters.length?'✅':'📚')+'</span>'
            +'<span class="tt"><b>'+esc(b.title)+'</b><i>'+esc(b.source||'')+' · '+b.chapters.length+' 课 · '+(dn+'/'+b.chapters.length+' 完成')+'</i></span>'
            +'<span class="sc">▶️</span></button>';
        }).join('')+'</div>'
      :'')
    +(imported.length
      ?'<div class="lvl-head" style="margin-top:18px;font-weight:800">📚 整本书（导入）</div><div class="shelf">'
       +imported.map(function(b){
          var dn=0; b.chapters.forEach(function(c){ if(spPeek(c.id).done) dn++; });
          return '<button class="storycard'+(dn>=b.chapters.length?' done':'')+'" data-act="book" data-k="'+b.id+'">'
            +'<span class="ic">'+(dn>=b.chapters.length?'✅':'📚')+'</span>'
            +'<span class="tt"><b>'+esc(b.title)+'</b><i>'+esc(b.source||'')+' · '+b.chapters.length+' 课 · '+(dn+'/'+b.chapters.length+' 完成')+'</i></span>'
            +'<span class="sc">▶️</span></button>';
        }).join('')+'</div>'
      :'')
    +'<div class="foot" style="margin-top:18px"><button data-act="parent" style="text-decoration:underline">家长中心 · 整本导入</button></div>'
    +'<div class="foot" style="margin-top:6px;font-size:11px;line-height:1.7">内置读物许可：StoryWeaver（CC-BY 4.0，Pratham Books）· Cloze-RC（CC-BY-SA 4.0，ymcui/Chinese-Cloze-RC）· 伊索寓言（林纾译本，公有领域）<br>拼音与复习组件：pinyin-pro（MIT）· ts-fsrs（MIT）· 应用代码：MIT</div>';
}

/* ============ 书页（整本书的章节列表） ============ */
function renderBook(bid){
  var b=bookById(bid); if(!b){ back(); return; }
  var dn=0; b.chapters.forEach(function(c){ if(spPeek(c.id).done) dn++; });
  var show=b._show||120;
  app.innerHTML=topbar(esc(b.title),esc(b.source||'')+' · '+(dn+'/'+b.chapters.length)+' 课完成')
    +'<div class="banner">📖 每课都要走完五步精读链。一课一课来，读完一本就是一次大冒险！</div>'
    +'<div class="shelf" style="margin-top:12px">'
    +b.chapters.slice(0,show).map(function(c,i){
      var sp=spPeek(c.id);
      return '<button class="storycard'+(sp.done?' done':'')+'" data-act="story" data-k="'+c.id+'">'
        +'<span class="ic">'+(sp.done?'✅':('' + (i+1)))+'</span>'
        +'<span class="tt"><b>'+esc(c.title)+'</b><i>'+c.text.join('').length+' 字 · '+(sp.done?'已完成':(sp.step>0?('进行到第'+(sp.step+1)+'步'):'未开始'))+'</i></span>'
        +'<span class="sc">'+(sp.done?'⭐':'▶️')+'</span></button>';
    }).join('')+'</div>'
    +(b.chapters.length>show?'<div class="play-row"><button class="btn-ghost" data-act="book-more" data-k="'+bid+'">📖 加载更多（共 '+b.chapters.length+' 课）</button></div>':'')
    +'<div class="play-row" style="margin-top:14px">'+(b.builtin?'':'<button class="btn-ghost" data-act="del-book2" data-k="'+bid+'">🗑 家长删除此书</button>')+'</div>';
}

/* ============ 任务链首页 ============ */
var STEPS=[
  {k:'read',n:'① 通读全文',i:'按顺序读完整个故事'},
  {k:'deep',n:'② 精读点认',i:'手指点着读精读段，一个字都不许跳'},
  {k:'quiz',n:'③ 细节侦探',i:'回答细节问题，抓住每一个线索'},
  {k:'hunt',n:'④ 宝藏猎人',i:'必须摘抄至少 2 个好词好句'},
  {k:'copy',n:'⑤ 誊抄领星',i:'把宝藏抄进摘抄本，领星星'}
];
function renderStory(id){
  var s=storyById(id); if(!s){ back(); return; }
  var sp=spPeek(id);
  var steps=STEPS.map(function(st,i){
    var ok=sp.step>i||sp.done;
    var cur=!sp.done&&sp.step===i;
    return '<button class="step'+(ok?' ok':'')+(cur?'':' locked')+'" '+(ok||cur?'data-act="go" data-k="'+st.k+'" data-s="'+id+'"':'disabled')+'>'
      +'<span class="num">'+(ok?'✓':(i+1))+'</span>'
      +'<span class="st"><b>'+st.n+'</b><i>'+st.i+'</i></span>'
      +(cur?'<span class="mark">▶️</span>':'')+'</button>';
  }).join('');
  app.innerHTML = topbar(esc(s.title),esc(s.source)+(sp.done?(' · 已完成'+'⭐'.repeat(sp.stars||1)):''))
    +'<div class="banner">🕵️ 侦探规则：五步全过才算读完一本。跳步？门都没有！</div>'
    +'<div class="checklist">'+steps+'</div>'
    +(sp.done?'<button class="btn-main ghost" data-act="redo" data-k="'+id+'">🔁 再来一轮（换新的精读段）</button>':'');
}

/* ============ ① 通读 ============ */
var RD=null;
function renderRead(id){
  var s=storyById(id); if(!s){ back(); return; }
  RD={id:id, t0:Date.now(), scrolled:false, pyOn:false, timer:null};
  app.innerHTML = topbar('① 通读全文 · '+esc(s.title),'读完后点下面的按钮')
    +'<div class="readwrap">'
    +'<div class="scene">'+storyEmoji(s)+'</div>'
    +'<button class="btn-ghost" id="pybtn" data-act="read-py" data-k="'+id+'" style="display:block;margin:8px auto 0">🔤 难字注音</button>'
    +'<div class="readpage" id="readpage">'
    +s.text.map(function(p,i){ return '<p>'+esc(p)+'</p>'; }).join('')
    +'</div>'
    +'<div class="readbar"><div class="readcount" id="readcount">还要读 25 秒</div>'
    +'<button class="btn-main" id="rdone" data-act="read-done" data-k="'+id+'" disabled>我读完了</button></div>'
    +'</div>';
  RD.timer=setInterval(function(){
    if(!RD||RD.id!==id) return;
    var left=Math.max(0,Math.ceil((25000-(Date.now()-RD.t0))/1000));
    var c=$('#readcount'), b=$('#rdone');
    if(left>0){ if(c) c.textContent='还要读 '+left+' 秒'; if(b){ b.disabled=true; b.textContent='我读完了'; } }
    else { if(c) c.textContent='读满 25 秒啦'; if(b){ b.disabled=false; b.textContent='✅ 我读完了'; }
      if(RD.timer){ clearInterval(RD.timer); RD.timer=null; } }
  },250);
  window.onscroll=function(){
    if(!RD) return;
    if((window.innerHeight+window.scrollY)>=document.body.scrollHeight-80) RD.scrolled=true;
  };
}
/* ============ ② 精读点认 ============ */
var DP=null;
function renderDeep(id){
  var s=storyById(id); if(!s){ back(); return; }
  var para=s.deepText||s.text[s.deepPara]||s.text[0];
  var chars=para.split('');
  DP={id:id, chars:chars, seq:[], seqIdx:0, t0:Date.now(), combo:0};
  chars.forEach(function(ch,i){ if(!isPunct(ch)) DP.seq.push(i); });
  var html='';
  chars.forEach(function(ch,i){
    if(isPunct(ch)){ html+='<span class="ch punct">'+esc(ch)+'</span>'; }
    else{ html+='<span class="ch" data-act="tapch" data-i="'+i+'">'+esc(ch)+'</span>'; }
  });
  app.innerHTML = topbar('② 精读点认 · '+esc(s.title),'用手指一个字一个字点着读')
    +'<div class="deepinfo">这一段是精读段。手指按顺序点每个字，点一个亮一个；点错顺序不亮。跳读小侦探可当不了！</div>'
    +'<div class="deepgrid">'+html+'</div>'
    +'<div class="deepbar"><span class="deepcnt">已点 <b id="dc">0</b> / '+DP.seq.length+' 字</span><span class="combo" id="combo">🎯 连击 0</span></div>'
    +'<button class="btn-main" id="ddone" data-act="deep-done" data-k="'+id+'" disabled style="display:none">点读完成，进入下一步</button>';
}
function tapCh(el){
  if(!DP) return;
  var i=+el.dataset.i;
  if(i!==DP.seq[DP.seqIdx]){
    el.classList.add('missed'); SND.miss();
    DP.combo=0; var cb=$('#combo'); if(cb){ cb.textContent='🎯 连击 0'; }
    setTimeout(function(){ el.classList.remove('missed'); },250); return;
  }
  el.classList.add('lit');
  DP.combo++; SND.hit(DP.combo);
  var cb2=$('#combo'); if(cb2){ cb2.textContent='🎯 连击 '+DP.combo; if(DP.combo>0&&DP.combo%10===0){ confetti(20); SND.good(); } }
  DP.seqIdx++;
  var c=$('#dc'); if(c) c.textContent=DP.seqIdx;
  if(DP.seqIdx>=DP.seq.length){
    var secs=Math.round((Date.now()-DP.t0)/1000);
    var b=$('#ddone');
    if(b){ b.disabled=false; b.style.display='block'; b.textContent='点读完成（用时 '+secs+' 秒），进入下一步'; }
    SND.good(); confetti(24);
  }
}
/* ============ FSRS 复习调度（ts-fsrs UMD，MIT） ============ */
var F4=null;
function fsrsLib(){
  try{
    if(!window.FSRS) return null;
    if(!F4){ var p=window.FSRS.generatorParameters({enable_fuzz:true}); F4=window.FSRS.fsrs(p); }
    return F4;
  }catch(e){ return null; }
}
function normCard(c){
  var o={};
  ['due','stability','difficulty','scheduled_days','reps','lapses','state','last_review'].forEach(function(k){ if(c[k]!==undefined) o[k]=c[k]; });
  try{ if(o.due) o.due=new Date(o.due).toISOString(); }catch(e){}
  try{ if(o.last_review) o.last_review=new Date(o.last_review).toISOString(); }catch(e){}
  return o;
}
function rateCard(f, rating){
  var L=window.FSRS, lib=fsrsLib();
  if(!L||!lib) return null; /* 库缺失时降级：只计数不改调度 */
  var card;
  if(f){ card={}; for(var k in f) card[k]=f[k]; if(card.due) card.due=new Date(card.due); if(card.last_review) card.last_review=new Date(card.last_review); }
  else card=L.createEmptyCard(new Date());
  var r=lib.next(card, new Date(), rating);
  return normCard(r.card);
}
/* ============ ③ 细节侦探 ============ */
/* 大书库性能：题目/宝藏候选懒生成（首次用到才算） */
function unitQuestions(u){ if(!u._q){ u._q=genCloze({text:u.text}); } return u._q; }
function unitTips(u){ if(!u._t){ u._t=genTips({text:u.text}); } return u._t; }
var QZ=null;
function renderQuiz(id){
  var s=storyById(id); if(!s){ back(); return; }
  var qs;
  if(s.lazy){ var qq=unitQuestions(s); qs=qq.length>=3?qq.slice(0,4):[]; }
  else{ qs=(s.questions&&s.questions.length>=3)?s.questions.slice(0,4):[]; }
  if(!qs.length){ advance(id,'quiz'); return; }
  QZ={id:id,qs:qs,i:0,score:0,wrong:[]};
  nextQuizQ();
}
function nextQuizQ(){
  if(QZ.i>=QZ.qs.length){
    var pass=QZ.score>=Math.ceil(QZ.qs.length*0.75);
    app.innerHTML=topbar('细节侦探 · 战报','')
      +'<div class="result"><div class="bigstars">'+(pass?'⭐⭐⭐':'⭐☆☆')+'</div>'
      +'<div class="score">'+QZ.score+' / '+QZ.qs.length+'</div>'
      +'<div class="praise">'+(pass?'细节都逃不过你的眼睛！':'有线索漏掉了，再试一次才能过关哦')+'</div></div>'
      +(pass?'<button class="btn-main green" data-act="quiz-pass" data-k="'+QZ.id+'">继续寻宝 💎</button>'
            :'<button class="btn-main" data-act="quiz-retry" data-k="'+QZ.id+'">🔁 重查此案</button>');
    return;
  }
  var q=QZ.qs[QZ.i];
  QZ.locked=false;
  app.innerHTML=topbar('③ 细节侦探 · 第 '+(QZ.i+1)+'/'+QZ.qs.length+' 题','抓住文中的线索')
    +'<div class="progress-dots">'+QZ.qs.map(function(x,j){ return '<span class="dot'+(j<QZ.i?(QZ.res&&QZ.res[j]?' hit':' miss'):'')+'"></span>'; }).join('')+'</div>'
    +'<div class="qa"><div class="qp">'+esc(q.q)+'</div>'
    +'<div class="opt-grid">'+q.options.map(function(o,oi){
      return '<button class="opt" data-act="qopt" data-oi="'+oi+'">'+esc(o)+'</button>';
    }).join('')+'</div></div>';
  QZ.res=QZ.res||[];
}
function qOpt(el){
  if(!QZ||QZ.locked) return; QZ.locked=true;
  var q=QZ.qs[QZ.i], oi=+el.dataset.oi, ok=oi===q.a;
  QZ.res[QZ.i]=ok;
  if(ok){ el.classList.add('ok'); QZ.score++; SND.good(); addXP(2); }
  else{ el.classList.add('bad'); SND.bad(); var co=document.querySelector('.opt[data-oi="'+q.a+'"]'); if(co) co.classList.add('ok'); }
  QZ.i++;
  setTimeout(nextQuizQ, ok?800:1500);
}
/* ============ ④ 宝藏猎人（强制摘抄≥2） ============ */
var HN=null;
var WHY=['好词','好比喻','有趣','想学来用'];
function renderHunt(id){
  var s=storyById(id); if(!s){ back(); return; }
  var sp=spPeek(id);
  if(sp.step<3){ renderStory(id); return; }
  var cands=[];
  s.text.forEach(function(p){
    sentences(p).forEach(function(x){ x=(x||'').trim(); if(x.length>=8&&x.length<=60) cands.push(x); });
  });
  var tips = s.lazy ? unitTips(s) : (s.tips||[]);
  if(tips.length){
    var rank={};
    tips.forEach(function(t){
      var body=t.replace(/〔[^〕]*〕$/,'');
      var m=t.match(/〔([^〕]*)〕$/); if(m) rank[body]=m[1];
      if(cands.indexOf(body)<0) cands.unshift(body);
    });
    HN={id:id, cands:cands.slice(0,10), rank:rank, picked:{}, why:{}, ev:null};
  }else{
    HN={id:id, cands:cands.slice(0,10), rank:{}, picked:{}, why:{}, ev:null};
  }
  if(HN.cands.length<2){ advance(id,'hunt'); return; }
  huntView();
}
function huntView(whyOpen){
  var pickedN=Object.keys(HN.picked).length;
  var missWhy=0; Object.keys(HN.picked).forEach(function(i){ if(!HN.why[i]) missWhy++; });
  /* 依据行（竞品调研推荐第 1 条，DODO/Newsela 的「找出能说明你想法的那几行」）：摘下来的句子要在原文里留一句「这就是我的依据」，
     「为什么」跟原文之间从此有硬链接，糊弄不过去。已摘的句子不能当自己的依据（自己证明自己没意思）。
     极端情况：候选句子除了已摘的以外一条不剩，那就不要求（不能把孩子卡死）。 */
  var canEv=0; HN.cands.forEach(function(c,i){ if(!HN.picked[i]) canEv++; });
  var hasEv=HN.ev!=null&&HN.picked[HN.ev]==null;
  var needEv=canEv>=1;
  var ready=pickedN>=2&&!missWhy&&(!needEv||hasEv);
  var showEv=pickedN>=2&&!missWhy&&needEv&&!hasEv;
  app.innerHTML=topbar('④ 宝藏猎人 · '+esc(storyById(HN.id).title),'选中 ≥2 句、每句都要挑个理由、最后点一句「我的依据」，才过关')
    +'<div class="deepinfo">🕵️ 把你最喜欢的句子点选中（金色）。老师要求的摘抄，在这里完成挑选！至少 2 句，每一句都要说清「为什么选它」——挑一个理由就行；挑完还要在原文里点一句「这就是我的依据」。</div>'
    +'<div class="sentlist">'+HN.cands.map(function(c,i){
      return '<button class="sentchip'+(HN.picked[i]?' sel':'')+'" data-act="hunt-pick" data-i="'+i+'">'+esc(c)
        +(HN.rank[c]?'<span class="tag">'+esc(HN.rank[c])+'</span>':'')
        +(HN.picked[i]?('<span class="tag">'+(HN.why[i]?'已选 · 理由已写':'没写理由')+'</span>'):'')
        +(hasEv&&HN.ev===i?'<span class="tag">我的依据 ✓</span>':'')+'</button>';
    }).join('')+'</div>'
    +(whyOpen!==undefined&&HN.picked[whyOpen]
      ?'<div class="qp" style="margin-top:16px">为什么选它？（挑一个理由）</div><div class="whyrow">'+WHY.map(function(w){
          return '<button class="whybtn'+(HN.why[whyOpen]===w?' on':'')+'" data-act="hunt-why" data-i="'+whyOpen+'" data-w="'+w+'">'+w+'</button>';
        }).join('')+'</div>'
      :'')
    +(showEv
      ?'<div class="qp" style="margin-top:16px">🕵️ 最后一步：你摘的这几句，原文里哪一句能说明它们？点一句当「我的依据」就行（这一句不用抄，它只是给摘抄上一个保险；不点这句就不能领星）。</div>'
        +'<div class="sentlist">'+HN.cands.map(function(c,i){
            if(HN.picked[i]) return '';
            return '<button class="sentchip" data-act="hunt-ev" data-i="'+i+'">'+esc(c)+'</button>';
          }).filter(function(x){ return x; }).slice(0,5).join('')+'</div>'
      :'')
    +'<div class="tcount">已选 '+pickedN+' / 至少 2 句'+(hasEv?' · 依据句已绑':(needEv&&pickedN>=2&&!missWhy?' · 最后还差「我的依据」':''))+'</div>'
    +'<button class="btn-main gold" data-act="hunt-done" data-k="'+HN.id+'" '+(ready?'':'disabled')+'>'+(
        pickedN<2?('再选 '+(2-pickedN)+' 句才能继续')
        :(missWhy?('还有 '+missWhy+' 句没挑理由（点它挑一个「为什么选它」）')
        :(!hasEv&&needEv?('最后一步：点一句「这就是我的依据」'):'带走宝藏，去誊抄 ✍️')))+'</button>';
}
function huntPick(el){
  var i=+el.dataset.i;
  if(HN.picked[i]){ delete HN.picked[i]; if(HN.ev===i) HN.ev=null; huntView(); }
  else{ HN.picked[i]=1; huntView(i); }
}
function huntEv(el){
  var i=+el.dataset.i;
  if(!HN||HN.picked[i]) return;   /* 已摘的句子不能当自己的依据（自己证明自己没意思） */
  HN.ev=i; huntView();
}
/* ============ ⑤ 誊抄领星 ============ */
function renderCopy(id){
  var s=storyById(id); if(!s){ back(); return; }
  var sp=spPeek(id);
  if(sp.step<4){ renderStory(id); return; }
  var picks=Object.keys(HN&&HN.id===id?HN.picked:{}).map(function(i){ return HN.cands[i]; });
  if(!picks.length){
    picks=(prog.treasures.filter(function(t){ return t.sid===id; })||[]).map(function(t){ return t.text; });
  }
  app.innerHTML=topbar('⑤ 誊抄领星 · '+esc(s.title),'抄进纸质摘抄本后，领星星')
    +picks.map(function(p,i){
      return '<div class="copytext">'+esc(p)+'</div>'
        +(i===0?'<div class="copywhy">👉 把这些抄到摘抄本上（抄第一句就能领星）</div>':'');
    }).join('')
    +'<div class="play-row"><button class="btn-ghost" data-act="say-sent">🔊 听读一遍</button></div>'
    +'<button class="btn-main gold" data-act="copy-done" data-k="'+id+'">✍️ 我抄好了，领星星！</button>';
}
function advance(id,stepKey){
  var sp=spOf(id);
  var idx=STEPS.map(function(s){return s.k;}).indexOf(stepKey);
  if(idx>=0 && sp.step<idx+1) sp.step=idx+1;
  save();
  renderStory(id);
}
/* ============ 句子排排队（H5P sort-paragraphs 式拼句，练写作衔接） ============ */
var GS=null;
function gsPool(){
  var doneTot=0; Object.keys(prog.st).forEach(function(k){ var sp=prog.st[k]; if(sp) doneTot+=(sp.done||0)+(sp.step||0); });
  var sig=Object.keys(prog.st).length+'|'+imported.length+'|'+builtinBooks.length+'|'+doneTot;   /* 进度或书单一变就重算：不然孩子刚读完一课，排排队还在排旧课 */
  if(gsPool._c&&gsPool._sig===sig) return gsPool._c;
  /* 只排孩子亲自读完/正在做的那一课（小迪 P2 第 4 条的再加严）：
   轮14 我只收窄到「读过这本书」，可一本书里他只做了一课，别课的段落他照样没见过——
   排不出还是「没读过」，不是「顺序感差」，被误判照样白丢分。现在按课算。
   教材课文（STORIES）是学校要读的，一律算必读。一本/一课都还没读时退回全库（cold），否则新孩子打开小游戏直接没题可出。 */
  var hot=[],cold=[],chapters=[];
  function add(list,s){
    s.text.forEach(function(pm){
      var ss=sentences(pm);
      if(ss.length>=3&&ss.length<=5&&pm.length<=340) list.push({title:s.title,ss:ss,sid:s.id});
    });
  }
  STORIES.forEach(function(s){ add(hot,s); });
  imported.forEach(function(b){ chapters=chapters.concat(b.chapters); });
  builtinBooks.forEach(function(b){ chapters=chapters.concat(b.chapters); });
  chapters.forEach(function(c){
    var sp=spPeek(c.id);
    add((sp&&(sp.done||sp.step>0||sp.ever))?hot:cold, c);
  });
  gsPool._c={hot:hot,cold:cold}; gsPool._sig=sig; return gsPool._c;
}
function renderGS(){
  GS={i:0,total:5,score:0,res:[],used:{}};
  nextGS();
}
function nextGS(){
  if(GS.i>=GS.total){
    if((prog.best.gs||0)<GS.score){ prog.best.gs=GS.score; save(); }
    var st=GS.score>=5?3:GS.score>=3?2:GS.score>=2?1:0;
    app.innerHTML=topbar('排句战报')
      +'<div class="result pop"><div class="bigstars">'+'★★★'.slice(0,st)+'☆☆☆'.slice(0,3-st)+'</div>'
      +'<div class="score">'+GS.score+' / '+GS.total+'</div>'
      +'<div class="praise">'+(st>=2?'顺序感一流，写作的好苗子！':'多练几轮，句子的顺序感就出来了')+'</div>'
      +'<div class="play-row" style="margin-top:16px">'
      +'<button class="btn-main" data-act="gs">再来一轮</button>'
      +'<button class="btn-main ghost" data-act="home2">回书架</button></div></div>';
    return;
  }
  var gs=gsPool();
  var pool0=(gs.hot&&gs.hot.length)?gs.hot:gs.cold;
  var fresh=[];   /* 一轮 5 题不许重样（同一段落连着出两次，第二遍就是白送分）；可排的段落不够 5 段时才允许重样 */
  pool0.forEach(function(x){ if(!GS.used[x.title+'#'+x.ss[0].slice(0,20)]) fresh.push(x); });
  var pool=fresh.length?fresh:pool0;
  if(!pool.length){ GS.i=GS.total; nextGS(); return; }
  GS.i++; GS.done=false;
  var it=sample(pool,1)[0];
  GS.used[it.title+'#'+it.ss[0].slice(0,20)]=1;
  GS.cur={ss:it.ss, order:shuffle(it.ss.map(function(_,i){ return i; })), picked:[], used:{}, title:it.title};
  gsView();
}
function gsView(){
  var c=GS.cur;
  var dots='';
  for(var i=0;i<GS.total;i++) dots+='<span class="dot '+(i<GS.res.length?(GS.res[i]?'hit':'miss'):'')+'"></span>';
  var cards=c.order.map(function(oi,i){
    return '<button class="sentchip'+(c.used[i]?' used':'')+'" data-act="gs-tap" data-i="'+i+'"'+(c.used[i]?' disabled':'')+'>'+esc(c.ss[oi])+'</button>';
  }).join('');
  var slots=c.picked.map(function(oi){
    return '<div class="wrow" style="margin-bottom:6px"><span class="ww" style="font-size:15px;font-weight:600">'+esc(c.ss[oi])+'</span></div>';
  }).join('');
  app.innerHTML=topbar('句子排排队 🧩','第 '+GS.i+'/'+GS.total+' 题 · 《'+esc(c.title)+'》')
    +'<div class="progress-dots">'+dots+'</div>'
    +'<div class="banner">📖 这段故事被剪碎了。按原来的顺序，从第一句开始点回来！</div>'
    +'<div class="sentlist">'+cards+'</div>'
    +'<div class="qp" style="margin-top:12px">你排的：</div>'+(slots||'<div class="praise2">点上面的句子开始排</div>')
    +'<div class="play-row"><button class="btn-ghost" data-act="gs-reset">↺ 重排</button></div>';
}
function gsTap(el){
  if(!GS||GS.done) return;
  var c=GS.cur, i=+el.dataset.i;
  if(c.used[i]) return;
  c.used[i]=1; c.picked.push(+c.order[i]);
  if(c.picked.length>=c.ss.length) gsCheck(el);
  else gsView();
}
function gsCheck(el){
  var c=GS.cur, ok=true;
  for(var i=0;i<c.picked.length;i++){ if(c.picked[i]!==i){ ok=false; break; } }
  GS.done=true; GS.res.push(ok);
  if(ok){
    GS.score++; addXP(1); SND.good(); confetti(16);
    el.classList.add('ok');
    setTimeout(nextGS,1100);
  }else{
    SND.bad(); el.classList.add('bad');
    setTimeout(gsReveal,900);
  }
}
function gsReveal(){
  var c=GS.cur;
  app.innerHTML=topbar('顺序揭晓 · '+esc(c.title),'正确顺序如下，看一眼记住它')
    +'<div class="readpage" style="text-indent:0">'+c.ss.map(function(s,i){ return '<p>'+(i+1)+'. '+esc(s)+'</p>'; }).join('')+'</div>'
    +'<button class="btn-main" data-act="gs-next">记住了，下一题</button>';
}
function gsReset(){ if(GS&&GS.cur){ GS.cur.used={}; GS.cur.picked=[]; gsView(); } }
/* ============ 宝藏入库/完成 ============ */
/* 精读课折算虚拟页码：所属书中第几课 → 每课按2页计；内置单篇按1-2页 */
function lessonPages(st){
  var books=[];
  imported.forEach(function(b){ books.push({t:b.title, ch:b.chapters}); });
  builtinBooks.forEach(function(b){ books.push({t:b.title, ch:b.chapters}); });
  for(var i=0;i<books.length;i++){
    for(var k=0;k<books[i].ch.length;k++){
      if(books[i].ch[k].id===st.id){ var p1=k*2+1; return {book:books[i].t, p1:p1, p2:p1+1}; }
    }
  }
  return {book:st.title, p1:1, p2:2};
}
function finishStory(id){
  var sp=spOf(id);
  var firstDone=!sp.ever;   /* 同一课重读（再来一轮）不再白刷结案大分、也不重抄同一句进宝藏本 */
  /* 摘抄与原文的硬链接（竞品调研推荐第 1 条）：第④步挑完理由还要点一句「这就是我的依据」，存下来时把那句一起带走（e 字段）。
   老数据里没有 e 的旧摘抄照旧能用、照旧显示，不会崩也不会丢。 */
  var evTxt=(HN&&HN.id===id&&HN.ev!=null&&HN.cands[HN.ev]!=null)?String(HN.cands[HN.ev]):'';
  var picks=Object.keys(HN&&HN.id===id?HN.picked:{}).map(function(i){ return {t:HN.cands[i], w:HN.why[i]||'', e:evTxt}; });
  var st=storyById(id);
  var book=bookOfStory(st);   /* 存进宝藏本/打卡的是「书名」，不是课名（见上面 bookOfStory 的注释） */
  var have={}; prog.treasures.forEach(function(t){ have[t.sid+''+t.text]=1; });
  var added=0;
  picks.forEach(function(p,i){
    if(have[id+''+p.t]) return;
    prog.treasures.push({sid:id, text:p.t, why:p.w, e:p.e, book:book, day:todayStr(), stars:1});
    have[id+''+p.t]=1; added++;
  });
  sp.done=1; sp.ever=1; sp.stars=Math.max(sp.stars||0,1); sp.step=5;
  if(firstDone){ addXP(10); } else { addXP(1); }
  SND.fanfare(); confetti(36);
  /* 自动阅读打卡：结案即记录 书名+页码（老师要求的每日记录就是精读记录） */
  var lp=lessonPages(st);
  var dup=prog.readlog.some(function(r){ return r.day===todayStr()&&r.book===lp.book&&r.p1===lp.p1; });
  if(!dup){ prog.readlog.push({day:todayStr(), book:lp.book, p1:lp.p1, p2:lp.p2, auto:true, lesson:st.title}); }
  var JUDGE=['本侦探破案神速，佩服佩服！','线索一个不漏，档案里记一大功！','火眼金睛，实至名归！','证据链完美闭合，铁案如案！'];
  var judge=JUDGE[Math.floor(Math.random()*JUDGE.length)];
  save();
  var tre=prog.treasures.length;
  app.innerHTML=topbar('🎉 案件告破')
    +'<div class="result"><div class="stamp">结案</div>'
    +'<div class="bigstars">⭐⭐⭐</div>'
    +'<div class="score">'+esc(st.title)+' 读完！</div>'
    +'<div class="praise">判词：'+judge+'</div>'
    +'<div class="praise2" style="margin-top:6px">宝藏本新增 '+added+' 条（现在共 '+tre+' 条）· 经验 +'+(firstDone?10:1)+(firstDone?'':'（这一课之前已读完，重读不再计大分）')+'</div></div>'
    +'<div class="play-row">'
    +'<button class="btn-main gold" data-act="open-box" data-k="'+id+'">🎁 开结案盲盒</button>'
    +'<button class="btn-main ghost" data-act="home2">回书架</button></div>';
}
/* ============ 结案盲盒（随机惊喜） ============ */
/* 贴纸池=动态绑定每篇文章（书库扩容图鉴自动变大）；4款隐藏款固定 */
var FIXED_RARES=[
  {t:'sticker',v:'🌈',n:'彩虹徽章·隐藏款',key:'spec_rainbow',book:'特别珍藏',rare:1},
  {t:'sticker',v:'🦄',n:'独角兽·隐藏款',key:'spec_unicorn',book:'特别珍藏',rare:1},
  {t:'sticker',v:'👑',n:'黄金王冠·隐藏款',key:'spec_crown',book:'特别珍藏',rare:1},
  {t:'sticker',v:'🐉',n:'神龙·隐藏款',key:'spec_dragon',book:'特别珍藏',rare:1}
];
function stickerPool(){
  var pool=[], seen={};
  allStories().forEach(function(s){
    var book=s.source||'经典短篇';
    var key=book+'|'+s.title;
    if(seen[key]) return; seen[key]=1;
    pool.push({t:'sticker', v:storyEmoji(s), n:s.title, key:key, book:book});
  });
  FIXED_RARES.forEach(function(p){ pool.push(p); });
  return pool;
}
function rollPrize(){
  var r=Math.random();
  if(r<0.35){ var xp=[2,3,5][Math.floor(Math.random()*3)]; return {t:'xp', v:xp, n:'经验 +'+xp}; }
  var rare=r>0.88;
  var pool=stickerPool();
  var cands = rare ? pool.filter(function(p){return p.rare;}) : pool.filter(function(p){return !p.rare;});
  if(!cands.length) cands=FIXED_RARES;
  var p=cands[Math.floor(Math.random()*cands.length)];
  return {t:'sticker', v:p.v, n:p.n+(rare?'（隐藏款！）':''), key:p.key, book:p.book};
}
function openBox(id){
  BXD=false;
  app.innerHTML=topbar('🎁 结案盲盒','三选一——但只有一个是真的奖品哦')
    +'<div class="boxgrid">'
    +'<button class="box" data-act="pick-box" data-i="0" data-k="'+id+'">🎁</button>'
    +'<button class="box" data-act="pick-box" data-i="1" data-k="'+id+'">🎁</button>'
    +'<button class="box" data-act="pick-box" data-i="2" data-k="'+id+'">🎁</button>'
    +'</div>'
    +'<div class="praise" style="margin-top:14px" id="boxmsg">点一个盒子！里面可能是珍藏贴纸，也可能是经验。</div>'
    +'<div class="play-row" id="boxafter"></div>';
}
var BXD=false;
function pickBox(el){
  if(BXD) return; BXD=true;
  var p=rollPrize(), msg='';
  SND.fanfare(); confetti(30);
  if(p.t==='sticker'){
    var has=prog.stickers.some(function(s){ return s.key===p.key; });
    if(has){ addXP(2); msg='<div style="font-size:60px" class="pop">'+p.v+'</div><div class="score">'+p.n+'</div><div class="praise">已经是老朋友啦，自动换成经验 +2</div>'; }
    else{ prog.stickers.push({v:p.v, n:p.n, key:p.key, book:p.book, rare:!!p.rare, day:todayStr()}); save();
      msg='<div style="font-size:60px" class="pop">'+p.v+'</div><div class="score">'+p.n+'</div><div class="praise">新的贴纸入册！去侦探图鉴看看你的收藏</div>'; }
  }else{
    addXP(p.v); msg='<div style="font-size:60px" class="pop">⚡</div><div class="score">'+p.n+'</div><div class="praise">经验到手，离升级更近一步</div>';
  }
  var others=document.querySelectorAll('.box');
  for(var i=0;i<others.length;i++){
    if(others[i]!==el){ others[i].textContent='📭'; others[i].style.background='#EEF2F7'; others[i].dataset.done='1'; }
  }
  el.textContent=p.t==='sticker'?p.v:'⚡';
  el.style.background='linear-gradient(135deg,#FFF3D9,#FFE0A3)';
  $('#boxmsg').innerHTML=msg;
  $('#boxafter').innerHTML='<button class="btn-main" data-act="dex">🎴 去侦探图鉴</button><button class="btn-main ghost" data-act="home2">回书架</button>';
}
/* ============ 侦探图鉴 ============ */
function renderDex(){
  var Lv=levelFor(prog.xp), T=lvTitle(Lv);
  var closedN=0, all=allStories();
  all.forEach(function(s){ if(spPeek(s.id).done) closedN++; });
  var stickerHTML='';
  var have={};
  prog.stickers.forEach(function(s){ have[s.key]=1; });
  var pool=stickerPool();
  /* 我的收藏：已收集卡片全部直达展示（最新在前），旧版贴纸也在此可见 */
  var myCollected=prog.stickers.slice().sort(function(a,b){ return String(b.day||'').localeCompare(String(a.day||'')); });
  var mineHTML = myCollected.length
    ? '<div class="stickgrid">'+myCollected.map(function(s){
        return '<div class="stick got'+(s.rare?' rare':'')+'"><div class="sv">'+s.v+'</div><div class="sn">'+esc(s.n||'')+'</div></div>';
      }).join('')+'</div>'
    : '<div class="empty" style="padding:18px 0">还没有收藏——结案后开盲盒就能得到第一张！</div>';
  var bybook={};
  pool.forEach(function(p){ (bybook[p.book]=bybook[p.book]||[]).push(p); });
  var groupsHTML='';
  Object.keys(bybook).sort().forEach(function(bk){
    var arr=bybook[bk].slice().sort(function(a,b){ return (have[b.key]?1:0)-(have[a.key]?1:0); });
    var got=arr.filter(function(p){ return have[p.key]; }).length;
    var complete=got>=arr.length&&arr.length>0;
    if(complete&&!prog.sets[bk]){ prog.sets[bk]=1; save(); addXP(10); confetti(20); }
    var setTag=complete?'<span class="w" style="background:#E9FBF2;color:#1B9455">🏆 套装集齐 +10经验</span>':('<span class="w">'+got+'/'+arr.length+'</span>');
    groupsHTML+='<div class="qp" style="margin-top:12px">'+esc(bk)+' '+setTag+'</div><div class="stickgrid">'
      +arr.slice(0,36).map(function(p){
        return '<div class="stick'+(have[p.key]?' got':'')+(p.rare?' rare':'')+'"><div class="sv">'+(have[p.key]?p.v:'❓')+'</div><div class="sn">'+esc(have[p.key]?p.n:'未收集')+'</div></div>';
      }).join('')
      +(arr.length>36?'<div class="stick" style="pointer-events:none"><div class="sv">…</div><div class="sn">还有 '+(arr.length-36)+' 张</div></div>':'')
      +'</div>';
  });
  app.innerHTML=topbar('侦探图鉴 🎴','侦探档案 · 贴纸收集')
    +'<div class="tcard"><div class="tx">'+T[1]+' '+T[0]+' · Lv.'+Lv+'</div>'
    +'<div class="meta"><span class="w">'+prog.xp+' 经验</span><span class="w">破案 '+closedN+' 桩</span><span class="w">宝藏 '+prog.treasures.length+' 条</span><span class="w">贴纸 '+prog.stickers.length+'/'+pool.length+'</span><span class="w">🔥 连续出勤 '+streakDays()+' 天</span></div>'
    +xpBarHTML()+'</div>'
    +'<div class="banner">每精读一篇，就能开出它专属的贴纸。书库越大，图鉴越大——集齐一套还有大奖励！</div>'
    +'<div class="qp" style="margin-top:12px">🎒 我的收藏（'+prog.stickers.length+' 张）</div>'
    +mineHTML
    +'<div class="qp" style="margin-top:16px">📖 分书图鉴（灰色是还没收集到的）</div>'
    +groupsHTML
    +'<div class="qp" style="margin-top:14px">线索卡（摘抄的宝藏）</div>'
    +(prog.treasures.length?prog.treasures.slice().reverse().slice(0,12).map(function(t){
      return '<div class="tcard"><div class="tx">「'+esc(t.text)+'」</div>'+(t.e?'<div class="copywhy">🕵️ 依据：「'+esc(t.e)+'」</div>':'')+'<div class="meta"><span class="w">'+esc(t.why||'好句')+'</span><span class="s">《'+esc(bookNameOfTreasure(t)||'')+'》</span></div></div>';
    }).join(''):'<div class="empty">还没有线索卡<br>去书架办案吧 🕵️</div>');
}
/* ============ 宝藏本 ============ */
function renderTreasures(){
  var list=prog.treasures.slice().reverse();
  app.innerHTML=topbar('我的宝藏本','共 '+list.length+' 条')
    +(list.length?list.map(function(t){
      return '<div class="tcard"><div class="tx">「'+esc(t.text)+'」</div>'
        +(t.e?'<div class="copywhy">🕵️ 我的依据当时是从这一句看出来的：「'+esc(t.e)+'」</div>':'')
        +'<div class="meta"><span class="w">'+esc(t.why||'好句')+'</span><span class="s">《'+esc(bookNameOfTreasure(t)||'')+'》 '+esc(t.day||'')+'</span>'
        +'<button class="btn-ghost" data-act="say-sent2" data-w="'+esc(t.text)+'" style="margin-left:auto">🔊</button></div></div>';
    }).join(''):'<div class="empty">还没有宝藏<br>去书架读完一本书就有啦 💎</div>');
}
/* ============ 今日复习（FSRS 调度：ts-fsrs，MIT） ============ */
function dueList(){
  var now=Date.now(), arr=[];
  prog.treasures.forEach(function(t){
    if(!t.f){ arr.push({t:t, isNew:true}); return; }
    try{ if(new Date(t.f.due).getTime()<=now) arr.push({t:t, isNew:false}); }catch(e){}
  });
  return arr;
}
var RV=null;
function renderReview(){
  var due=dueList();
  var doneToday=prog.review[todayStr()]||0;
  if(!due.length){
    var nextDue=null;
    prog.treasures.forEach(function(t){ try{ if(t.f){ var d=new Date(t.f.due); if(!nextDue||d<nextDue) nextDue=d; } }catch(e){} });
    var nd=nextDue?fmtDay(nextDue.getFullYear()+'-'+('0'+(nextDue.getMonth()+1)).slice(-2)+'-'+('0'+nextDue.getDate()).slice(-2)):'';
    app.innerHTML=topbar('今日复习 🔁','全部清空！')
      +'<div class="result pop"><div class="bigstars">✅</div>'
      +'<div class="score">今日已复习 '+doneToday+' 张</div>'
      +(nd?'<div class="praise">下一批到期：'+nd+'</div>':'')
      +'<button class="btn-main" data-act="home2">回书架</button></div>';
    return;
  }
  RV={list:due, i:0};
  nextReview();
}
function nextReview(){
  if(RV.i>=RV.list.length){
    SND.fanfare(); confetti(24);
    app.innerHTML=topbar('复习完成')
      +'<div class="result pop"><div class="bigstars">⭐⭐⭐</div><div class="score">'+RV.list.length+' 张复习完</div>'
      +'<div class="praise">明天记得来看到期提醒</div></div>'
      +'<button class="btn-main" data-act="home2">回书架</button>';
    return;
  }
  var t=RV.list[RV.i].t, isNew=RV.list[RV.i].isNew;
  var overdue=isNew?'新宝藏，第一次复习':(Math.max(1,Math.round((Date.now()-new Date(t.f.due).getTime())/86400000))+' 天前就该复习啦');
  app.innerHTML=topbar('今日复习 🔁','第 '+(RV.i+1)+'/'+RV.list.length+' 张 · 《'+esc(bookNameOfTreasure(t)||'')+'》')
    +'<div class="reviewitem"><div class="copywhy">'+esc(t.day)+' 捡到的 · '+overdue+'</div>'
    +'<div class="tx">「'+esc(t.text)+'」</div>'
    +'<div class="play-row"><button class="btn-ghost" data-act="say-sent2" data-w="'+esc(t.text)+'">🔊 听一听</button></div>'
    +'<div class="whyrow" style="margin-top:14px">'
    +'<button class="whybtn" style="background:#FFE3E3;border-color:#FFB3B3" data-act="rv-rate" data-r="1">😵 忘了</button>'
    +'<button class="whybtn" data-act="rv-rate" data-r="2">🙂 想了想</button>'
    +'<button class="whybtn on" data-act="rv-rate" data-r="3">😄 记得牢</button>'
    +'</div></div>';
}
function rvRate(el){
  var item=RV.list[RV.i], t=item.t, r=+el.dataset.r;
  var card=rateCard(t.f, r);
  if(card) t.f=card;
  prog.review[todayStr()]=(prog.review[todayStr()]||0)+1;
  addXP(r===3?2:1);
  SND.pop(); save();
  RV.i++;
  nextReview();
}
/* ============ 阅读打卡（老师要求：书名+页码） ============ */
function knownBooks(){
  var names={}, arr=[];
  prog.readlog.forEach(function(r){ if(!names[r.book]){ names[r.book]=1; arr.push(r.book); } });
  prog.treasures.forEach(function(t){ var nm=bookNameOfTreasure(t); if(nm&&!names[nm]){ names[nm]=1; arr.push(nm); } });   /* 老师要的是「书名」：以前会把课名当书名记进打卡 */
  imported.forEach(function(b){ if(!names[b.title]){ names[b.title]=1; arr.push(b.title); } });
  return arr;
}
function monthStats(){
  var m=todayStr().slice(0,7), days={}, pages=0;
  prog.readlog.forEach(function(r){
    if((r.day||'').slice(0,7)===m){ days[r.day]=1; pages+=(r.p2-r.p1+1); }
  });
  return {days:Object.keys(days).length, pages:pages};
}
function fmtDay(d){ var p=(d||'').split('-'); return p.length===3?((+p[1])+'月'+(+p[2])+'日'):d; }
function buildLogText(){
  var byday={};
  prog.readlog.forEach(function(r){ (byday[r.day]=byday[r.day]||[]).push(r); });
  return Object.keys(byday).sort().map(function(d){
    var bybook={};
    byday[d].forEach(function(r){ (bybook[r.book]=bybook[r.book]||[]).push([r.p1,r.p2]); });
    return fmtDay(d)+' '+Object.keys(bybook).map(function(bk){
      var rs=bybook[bk].sort(function(a,b){ return a[0]-b[0]; });
      var merged=[rs[0].slice()];
      for(var i=1;i<rs.length;i++){
        var last=merged[merged.length-1];
        if(rs[i][0]<=last[1]+1){ last[1]=Math.max(last[1],rs[i][1]); }
        else merged.push(rs[i].slice());
      }
      return '《'+bk+'》'+merged.map(function(m){ return m[0]===m[1]?('第'+m[0]+'页'):('第'+m[0]+'-'+m[1]+'页'); }).join('、');
    }).join('，');
  }).join('\n');
}
var INP='width:100%;font-size:16px;padding:10px;border:2px solid #E2E8F0;border-radius:12px';
function renderLog(){
  var kb=knownBooks(), ms=monthStats();
  var list=prog.readlog.slice().reverse().slice(0,20);
  app.innerHTML=topbar('阅读打卡 📔','每天读完书：书名+从第几页到第几页')
    +'<div style="background:#fff;border-radius:18px;padding:14px;box-shadow:0 2px 8px rgba(0,0,0,.06)">'
    +'<input id="lg-book" list="booklist" placeholder="书名（点输入框可选以前的书）" style="'+INP+'">'
    +'<datalist id="booklist">'+kb.map(function(n){ return '<option value="'+esc(n)+'">'; }).join('')+'</datalist>'
    +'<div style="display:flex;gap:8px;margin-top:8px">'
    +'<input id="lg-p1" type="number" min="1" placeholder="第几页" style="'+INP+';flex:1">'
    +'<input id="lg-p2" type="number" min="1" placeholder="到第几页" style="'+INP+';flex:1">'
    +'<input id="lg-day" type="date" value="'+todayStr()+'" style="'+INP+';flex:1.3">'
    +'</div>'
    +'<button class="btn-main green" data-act="log-save" style="max-width:260px">✅ 完成打卡</button>'
    +'</div>'
    +'<div class="stats-row" style="margin-top:12px">'
    +'<div class="stat"><div class="n">'+ms.days+'</div><div class="l">本月打卡天</div></div>'
    +'<div class="stat"><div class="n">'+ms.pages+'</div><div class="l">本月读了(页)</div></div>'
    +'<div class="stat"><div class="n">'+prog.readlog.length+'</div><div class="l">累计打卡</div></div>'
    +'</div>'
    +'<div class="qp" style="margin-top:14px">最近记录</div>'
    +(list.length?list.map(function(r){
      var idx=prog.readlog.length-1-prog.readlog.indexOf(r);
      return '<div class="tcard"><div class="tx">'+fmtDay(r.day)+' 《'+esc(r.book)+'》</div>'
        +'<div class="meta"><span class="w">第 '+r.p1+' - '+r.p2+' 页</span>'
        +(r.auto?'<span class="w" style="background:#E8F6FF;color:#2E86DE">精读自动 · '+esc(r.lesson||'')+'</span>':'')
        +'<button class="btn-ghost" data-act="log-del" data-day="'+esc(r.day)+'" data-b="'+esc(r.book)+'" data-p1="'+r.p1+'" data-p2="'+r.p2+'" style="margin-left:auto">删除</button></div></div>';
    }).join(''):'<div class="empty">还没有打卡记录<br>每天精读完一课会自动记一条；纸质书也可手动补记</div>')
    +'<div class="qp" style="margin-top:14px">发给老师的打卡文本（自动汇总）</div>'
    +'<textarea id="lg-copy" readonly rows="6" style="'+INP+';background:#F7FAFF">'+esc(buildLogText())+'</textarea>'
    +'<button class="btn-main" data-act="log-copy" style="max-width:260px">📋 复制打卡文本</button>';
}
function logSave(){
  var b=($('#lg-book')||{}).value||'', p1=+($('#lg-p1')||{}).value||0, p2=+($('#lg-p2')||{}).value||0, d=($('#lg-day')||{}).value||todayStr();
  if(!b.trim()){ alert('先填书名哦'); return; }
  if(!p1||!p2){ alert('填上从第几页到第几页'); return; }
  if(p1>p2){ var t=p1; p1=p2; p2=t; }
  prog.readlog.push({day:d, book:b.trim(), p1:p1, p2:p2}); save();
  SND.pop(); addXP(2);
  renderLog();
}
function renderParent(){
  app.innerHTML=topbar('家长中心 · 整本导入','整本 TXT → 自动切课出题')
    +'<div class="banner">把整本书的 TXT（或从 PDF/Word 复制的全文）粘贴到下面，或选 txt 文件（可多选）。系统自动：清理广告杂质 → 识别章节（第一章/1、/序章…）→ 超长章节切成 课（每课约1100字）→ 每课自动选精读段+挖空出题+宝藏候选。版权书仅限家庭自用。</div>'
    +'<div style="background:#fff;border-radius:18px;padding:14px;margin-top:12px;box-shadow:0 2px 8px rgba(0,0,0,.06)">'
    +'<input id="p-title" placeholder="书名（可留空=自动取文件名/首行）" style="width:100%;font-size:16px;padding:10px;border:2px solid #E2E8F0;border-radius:12px;margin-bottom:8px">'
    +'<input id="p-src" placeholder="作者/版本（可留空）" style="width:100%;font-size:16px;padding:10px;border:2px solid #E2E8F0;border-radius:12px;margin-bottom:8px">'
    +'<textarea id="p-text" placeholder="粘贴整本书正文…（每行一个自然段；章节标题单独一行）" style="width:100%;height:220px;font-size:16px;padding:10px;border:2px solid #E2E8F0;border-radius:12px;resize:vertical"></textarea>'
    +'<div class="play-row" style="margin-top:10px">'
    +'<button class="btn-main" data-act="import-file">📄 选 txt 文件（可多选）</button>'
    +'<button class="btn-main green" data-act="import-do">✅ 导入整本</button>'
    +'</div>'
    +'<input type="file" id="p-file" accept=".txt" multiple style="display:none">'
    +'</div>'
    +'<div class="qp" style="margin-top:14px">本地存储：已用 '+wan(storeChars())+' / 软上限 '+wan(STORE_CHAR_LIMIT)+'</div>'
    +(imported.length?'<div class="qp" style="margin-top:14px">已导入的书</div><div class="shelf">'+imported.map(function(b){
      var dn=0; b.chapters.forEach(function(c){ if(spPeek(c.id).done) dn++; });
      var qs=quizStat(b);
      return '<div class="storycard"><span class="ic">📚</span><span class="tt"><b>'+esc(b.title)+'</b><i>'+b.chapters.length+' 课 · '+(dn+'/'+b.chapters.length)+' 完成 · 自动出题 '+qs.q+' 道'+(qs.weak?(' · '+qs.weak+' 课出题不足'):'')+'</i></span>'
        +'<button class="btn-ghost" data-act="del-book2" data-k="'+b.id+'">删除</button></div>';
    }).join('')+'</div>':'');
}
function importOneBook(title, source, raw){
  var b=parseBook(title, source, raw);
  if(!b||!b.chapters.length) return null;
  _importMsg='';
  var need=(JSON.stringify(b)||'').length;
  var used=storeChars();
  if(used+need>STORE_CHAR_LIMIT){
    _importMsg='空间预估不足：《'+b.title+'》要占约 '+wan(need)+'，已用 '+wan(used)+'，软上限约 '+wan(STORE_CHAR_LIMIT)+'。请先删几本旧书再导入。';
    _storeWarned['books']=1;
    return null;
  }
  imported.push(b);
  if(!saveBooks()){ imported.pop(); return null; }   /* 存不下就当导入失败，不留在内存里制造假成功 */
  return b;
}
function importDo(){
  var title=($('#p-title')||{}).value||'', src=($('#p-src')||{}).value||'', text=($('#p-text')||{}).value||'';
  if(!text.trim()){ alert('请先粘贴整本书正文，或用"选 txt 文件"导入。'); return; }
  var b=importOneBook(title,src,text);
  if(!b){
    if(_importMsg){ alert('❌ 没存下：'+_importMsg); _importMsg=''; }
    else if(_storeWarned['books']) alert('❌ 没存下：本地存储空间不够。\n请到家长中心删掉几本已导入的书（或清掉旧书）再导入。');
    else alert('导入失败：没有识别到有效正文（至少几段文字）。');
    return;
  }
  var stt=quizStat(b);
  alert('✅《'+b.title+'》导入成功！\n切成 '+b.chapters.length+' 课，共 '+b.totalChars+' 字\n自动出题 '+stt.q+' 道'+(stt.weak?('（其中 '+stt.weak+' 课出题不足 3 道：这些课的「细节侦探」会自动跳过，你可以自己口头提问）'):'')+'、宝藏候选已按课标注。');
  show(renderBook,b.id);
}
/* ============ 事件 ============ */
document.addEventListener('click',function(e){  var el=e.target.closest('[data-act]');
  if(!el) return;
  var act=el.dataset.act, k=el.dataset.k;
  switch(act){
    case 'back': back(); break;
    case 'story': show(renderStory,k); break;
    case 'book': show(renderBook,k); break;
    case 'book-more': { var bb=bookById(k); if(bb){ bb._show=(bb._show||120)+200; renderBook(k); } break; }
    case 'go': show(GO[k],el.dataset.s); break;
    case 'read-done': if(RD&&RD.timer){ clearInterval(RD.timer); RD.timer=null; } advance(k,'read'); break;
    case 'read-py': {
      if(!RD) break;
      RD.pyOn=!RD.pyOn;
      var s2=storyById(RD.id), rp=$('#readpage'), pb=$('#pybtn');
      if(rp&&s2){
        rp.innerHTML = RD.pyOn
          ? s2.text.map(function(p){ return '<p>'+rubyHTML(p)+'</p>'; }).join('')
          : s2.text.map(function(p){ return '<p>'+esc(p)+'</p>'; }).join('');
      }
      if(pb) pb.textContent = RD.pyOn?'🔠 关闭注音':'🔤 难字注音';
      break;
    }
    case 'tapch': tapCh(el); break;
    case 'deep-done': advance(k,'deep'); break;
    case 'qopt': qOpt(el); break;
    case 'quiz-pass': advance(k,'quiz'); break;
    case 'quiz-retry': show(renderQuiz,k); break;
    case 'hunt-pick': huntPick(el); break;
    case 'hunt-why': HN.why[+el.dataset.i]=el.dataset.w; huntView(+el.dataset.i); break;
    case 'hunt-ev': huntEv(el); break;
    case 'hunt-done': {
      var pw=Object.keys(HN&&HN.id===k?HN.picked:{});
      if(pw.length<2){ alert('至少选中 2 句好词好句才能过关。'); break; }
      var mw=0; pw.forEach(function(i){ if(!HN.why[i]) mw++; });
      if(mw){ alert('还有 '+mw+' 句没说清「为什么选它」。\n点那句好句，再在下面挑一个理由就行了——不用写长篇，老师要的是「挑一个理由」级别的理由。'); huntView(+pw[0]); break; }
      var canEv2=0; HN.cands.forEach(function(c,ci){ if(!HN.picked[ci]) canEv2++; });
      if(canEv2>=1&&(HN.ev==null||HN.picked[HN.ev]!=null)){
        alert('还差最后一步：在原文里点一句「这就是我的依据」。\n这一句不用抄，它就是给摘抄上一个保险：以后翻回宝藏本，能一眼看见「你这当时是从哪句看出来的」。');
        huntView(); break;
      }
      advance(k,'hunt'); break;
    }
    case 'copy-done': finishStory(k); break;
    case 'say-sent': { var cs=document.querySelectorAll('.copytext'), allT=''; for(var ci=0;ci<cs.length;ci++) allT+=cs[ci].textContent+'　'; if(allT.trim()) speakCN(allT.trim()); break; }
    case 'say-sent2': speakCN(el.dataset.w); break;
    case 'treasures': show(renderTreasures); break;
    case 'review': show(renderReview); break;
    case 'dex': show(renderDex); break;
    case 'gs': show(renderGS); break;
    case 'gs-tap': gsTap(el); break;
    case 'gs-reset': gsReset(); break;
    case 'gs-next': nextGS(); break;
    case 'open-box': openBox(k); break;
    case 'pick-box': pickBox(el); break;
    case 'close-ov': { var topOv=document.querySelector('.overlay:last-child')||document.querySelector('.overlay'); if(topOv) topOv.remove(); break; }
    case 'log': show(renderLog); break;
    case 'log-save': logSave(); break;
    case 'log-del':
      prog.readlog=prog.readlog.filter(function(r){ return !(r.day===el.dataset.day&&r.book===el.dataset.b&&String(r.p1)===el.dataset.p1&&String(r.p2)===el.dataset.p2); });
      save(); renderLog(); break;
    case 'log-copy': {
      var ta=$('#lg-copy');
      if(ta&&navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(ta.value).then(function(){ alert('已复制到剪贴板'); },function(){ ta.select(); alert('请长按文本框手动复制'); }); }
      else if(ta){ ta.select(); alert('请长按文本框手动复制'); }
      break;
    }
    case 'rv-rate': rvRate(el); break;
    case 'parent': show(renderParent); break;
    case 'import-file': { var ff=$('#p-file'); if(ff) ff.click(); break; }
    case 'import-do': importDo(); break;
    case 'del-book2':
      if(confirm('删除整本书和它的所有课时任务？（已得的宝藏和打卡记录保留）')){
        var bk=null; imported.forEach(function(b){ if(b.id===k) bk=b; });
        imported=imported.filter(function(b){ return b.id!==k; });
        var cleared=0;
        if(bk){ bk.chapters.forEach(function(c){ if(prog.st[c.id]){ delete prog.st[c.id]; cleared++; } }); }
        saveBooks(); save();
        alert('已删除《'+((bk&&bk.title)||'这本书')+'》'+(cleared?('，并清掉它 '+cleared+' 课的任务记录'):'')+'。\n本地存储：已用 '+wan(storeChars())+' / 软上限 '+wan(STORE_CHAR_LIMIT)+'。');
        navStack=[]; show(renderHome,null,false);
      }
      break;
    case 'redo': { var sp=spOf(k); sp.done=0; sp.step=0; save(); show(renderStory,k); break; }
    case 'home2': stopAll(); navStack=[]; show(renderHome,null,false); break;
  }
});
var GO={read:renderRead,deep:renderDeep,quiz:renderQuiz,hunt:renderHunt,copy:renderCopy};
function stopAll(){ if('speechSynthesis' in window){ try{window.speechSynthesis.cancel();}catch(e){} } }
document.addEventListener('change',function(e){
  if(e.target&&e.target.id==='p-file'&&e.target.files&&e.target.files.length){
    var files=Array.prototype.slice.call(e.target.files), doneN=0, fails=[], qTot=0, weakTot=0;
    var qi=0;
    function next(){
      if(qi>=files.length){
        var hint=_importMsg?('\n'+_importMsg):''; _importMsg='';
        if(doneN && weakTot) hint += '\n自动共 ' + qTot + ' 道题，其中 ' + weakTot + ' 课出题不足 3 道：这些课的「细节侦探」会自动跳过，你可以自己口头提问（家长中心每本书都标了哪几课出题不足）。';
        if(doneN) alert('✅ 成功导入 '+doneN+' 本书'+(fails.length?('；失败 '+fails.length+' 个：'+fails.join('、')):'')+'。到主页书架查看。'+hint);
        else alert('全部导入失败：'+fails.join('、')+hint);
        if(doneN){ navStack=[]; show(renderHome,null,false); }
        return;
      }
      var f=files[qi++], r=new FileReader();
      r.onload=function(){
        var name=f.name.replace(/\.txt$/i,'');
        var b=importOneBook(name,'',r.result);
        if(b){ doneN++; var s3=quizStat(b); qTot+=s3.q; weakTot+=s3.weak; }
        else fails.push(name+(_importMsg?'(空间不足)':(_storeWarned['books']?'(存满)':'')));
        next();
      };
      r.onerror=function(){ fails.push(f.name); next(); };
      r.readAsText(f,'utf-8');
    }
    next();
  }
});
/* ============ 内置书库：build.py 把 books/*.txt 烤进 DATA.books，启动时解析 ============ */
/* 等级系统 v2 迁移：旧 seenLv 是索引制，改为无限等级制后按经验重算 */
if(prog.lvlInit!==2){ prog.seenLv=levelFor(prog.xp); prog.lvlInit=2; save(); }
var builtinBooks=[];
(DATA.books||[]).forEach(function(bk){
  if(imported.some(function(b){ return b.title===bk.title; })) return; /* 手动导入过同名书则不重复 */
  var b=parseBook(bk.title, bk.source||'', bk.raw||'', 'bk_'+(bk.title||'x').replace(/\s+/g,''));
  if(b&&b.chapters.length){ b.builtin=true; builtinBooks.push(b); }
});

/* 测试钩子（只读、给护栏用；孩子点不到它，也不改任何东西的行为）：
   app.js 整个包在一个立即执行函数里，外面拿不到任何函数，所以 Playwright 护栏只能靠点按钮测。
   这道钩子把几个纯函数挂出去，让 tools/check_genquiz_guard.py 能直接量「一节课里的考点重不重复」。
   删掉它那条护栏会自己红（不是悄悄失效）。 */
window.__SH_HOOKS={genCloze:genCloze,genTips:genTips,parseBook:parseBook,unitQuestions:unitQuestions,unitTips:unitTips,storyById:storyById,bookById:bookById,gsPool:gsPool,allStories:allStories,rubyHTML:rubyHTML,QINGRONG:QINGRONG};

show(renderHome,null,false);
})();
