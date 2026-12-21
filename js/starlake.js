/* 3.0 · UI integration. The original router, store, modal and sync transport remain authoritative. */
const Lake = (() => {
  const by = id => document.getElementById(id);
  const daily = () => Store.get('cc_daily', []) || [];
  const here = () => document.querySelector('.page.active');
  const newEntry = () => openDailyModal();
  const binKey = 'cc_device_daily_bin_v3';
  const shelfKey = 'cc_lake_shelf';
  const icons = ['手记','相机','星星瓶','来信','小团子','礼盒'];
  const icon = n => '<i class="lake-piece-'+n+'" aria-hidden="true" style="--x:'+(n%3*50)+'%;--y:'+(n>2?100:0)+'%"></i>';
  const keep = () => {
    const exp = Date.now()-30*86400000, all = Store.get(binKey,[]) || [];
    const current = all.filter(x=>x.when>exp);
    if (current.length !== all.length) safeStoreSet(binKey,current);
    return current;
  };
  function archive(r) {
    if(!r) return false;
    const saved = safeStoreSet(binKey,[{when:Date.now(),record:r},...keep().filter(x=>x.record.id!==r.id)]);
    if(!saved){Store.invalidate();toast('回收站空间不足，未删除原记录');}
    return saved;
  }
  function bin() {
    const entries=keep();
    openModal('日常回收站', '<p class="hm-tip">仅保留这台设备上最近 30 天单独删除的日常。恢复时会创建一条新的记录。</p>'+
      (entries.map((x,i)=>'<button class="lake-row" data-recover="'+i+'"><b>'+esc(x.record.title)+'</b><small>恢复 ↗</small></button>').join('')||'<p>回收站是空的。</p>'),()=>true);
    by('modalBody').querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>{
      const old=entries[+b.dataset.recover].record;
      if(!confirm('把这篇日常恢复到时间线？'))return;
      const list=[{...old,id:uid(),updatedAt:Date.now()},...daily()];
      if(!safeStoreSet('cc_daily',list)){Store.invalidate();return;}
      Sync.push('cc_daily',list);
      safeStoreSet(binKey,keep().filter(x=>x.record.id!==old.id));
      closeModal(true);render('home');toast('已恢复到日常');
    });
  }
  function compactEditor(){
    const body=by('modalBody'),details=document.createElement('details');
    details.innerHTML='<summary>更多选项 · 标题、地点、心情等</summary>';
    for(const id of ['f_date','f_title','f_emojis','f_authors','f_place','f_tags'])details.append(by(id).closest('.f-field'));
    body.append(details);
    by('f_text').setAttribute('aria-label','写点什么');
    by('f_title').placeholder='可选，默认取正文第一行';
    const label=by('f_text').closest('.f-field').querySelector('label');
    label.htmlFor='f_text'; label.textContent=meName()+'  ·  '+fmtDate(todayStr());
    by('f_date').onchange=()=>label.textContent=modalState.author+'  ·  '+fmtDate(by('f_date').value||todayStr());
    by('f_authors').addEventListener('click',()=>by('f_date').onchange());
    modalSnap=modalFormState();
    by('modal').scrollTop=0;
  }
  function latest(){
    const list=daily().slice().sort((a,b)=>b.date.localeCompare(a.date));
    const past=list.filter(r=>r.date<todayStr()&&r.date.slice(4)===todayStr().slice(4));
    const selected=past.length?past.slice(0,2):list.slice(0,2);
    by('lakeNew').innerHTML='<h3>'+(past.length?'那年今天':'最近的日常')+'</h3>'+
      (selected.length?selected.map((r,i)=>'<button class="lake-row" data-story="'+i+'">'+
       (r.img?'<img loading="lazy" src="'+escAttr(r.img)+'" alt="">':'<span>'+esc(r.emoji||'♡')+'</span>')+
       '<b>'+esc(r.title)+'</b><small>'+esc(fmtDate(r.date))+' ›</small></button>').join(''):
       '<button class="lake-blank" data-compose><i class="lake-icon"></i><span>今天，想记住哪一刻？<br><small>一句话，一张照片，都可以是故事的开始。</small></span></button>');
    by('lakeNew').querySelectorAll('[data-story]').forEach(b=>b.onclick=()=>{
      const r=selected[+b.dataset.story];
      openModal(r.title,'<p class="hm-tip">'+esc([fmtDate(r.date),r.place,r.author].filter(Boolean).join(' · '))+'</p>'+
      (r.img?'<img class="f-preview" alt="日常照片" src="'+escAttr(r.img)+'">':'')+
      (r.vid?'<video controls style="width:100%" src="'+escAttr(r.vid)+'"></video>':'')+'<p style="white-space:pre-wrap">'+esc(r.text)+'</p>',()=>true);
    });
  }
  function question(rec,ds){
    const who=meCode(),both=!!(rec.cc&&rec.girl);
    for(const k of ['cc','girl']){
      const field=by(k==='cc'?'dqCc':'dqGirl'),visible=both||who===k;
      field.closest('.dq-row').hidden=!visible;
      field.readOnly=k!==who;
      if(!visible||field.dataset.day!==ds||field.dataset.who!==who||field.dataset.dirty!=='1'||field.value===rec[k]) {
        field.value=visible?rec[k]||'':'';
        field.dataset.dirty='0';
      }
      field.dataset.day=ds; field.dataset.who=who;
      field.oninput=()=>{field.dataset.dirty='1'};
    }
    by('dqSave').dataset.day=ds;
    by('dqSave').textContent=!who?'选择身份':rec[who]?'更新我的回答':'写好啦 ♡';
    by('dqTip').textContent=both?'两个人的答案都到了 ♡':!who?'先选一下你是谁':rec[who]?'等另一份答案到来':'双方写好后一起揭晓';
  }
  function refresh(page){
    document.querySelectorAll('.lake-dock a').forEach(a=>{
      if(a.hash==='#'+page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    });
    setDot(document.querySelector('.lake-dock a[href="#notes"]'),unreadCount('notes'));
    const fab=here()?.querySelector('.fab');
    by('lakeAdd').setAttribute('aria-label',fab?.getAttribute('aria-label')||'记一笔');
    if(page!=='home')return;
    latest(); keep();
    const n=(Store.get('cc_notes',[])||[]).filter(x=>x.kind==='miss'&&x.created===todayStr()&&x.from===meName()).length;
    by('lakeMiss').textContent='♡ 想你了'+(n?' · '+n:'');
    const decor=Store.get(shelfKey,[])||[];
    const old=by('lakeKeepsakes');if(old)old.remove();
    if(decor.length){
      const d=document.createElement('div');d.id='lakeKeepsakes';
      d.innerHTML=decor.filter(n=>Number.isInteger(n)&&icons[n]).map(icon).join('');
      document.querySelector('.lake').append(d);
    }
  }
  function miss(){
    if(!meCode())return openMePicker(false);
    const now=new Date(),time=now.toTimeString().slice(0,5);
    const item={id:uid(),kind:'miss',from:meName(),to:otherName(),created:todayStr(),text:time+'，突然很想你 ♡'};
    const notes=[item,...(Store.get('cc_notes',[])||[])];
    if(!safeStoreSet('cc_notes',notes)){Store.invalidate();return;}
    Sync.push('cc_notes',notes);refresh('home');
    toast('想念已放进悄悄话 ♡');
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)celebrate(10);
    const btn=by('lakeMiss'); btn.disabled=true;setTimeout(()=>btn.disabled=false,1100);
  }
  function room(){
    let a=[...(Store.get(shelfKey,[])||[])];
    const wishes=Store.get('cc_wishes',[])||[];
    const unlocked=[true,daily().some(r=>r.img),wishes.length>0,(Store.get('cc_letters',[])||[]).length>0,true,wishes.some(r=>r.done)];
    openModal('布置小屋','<p class="hm-tip">选三件以内的摆饰，放在这台设备的小屋窗边。上传照片、写信、许愿和实现愿望能解锁新的摆饰。</p><div class="lake-shelf"></div><div class="lake-choices"></div>',()=>{
      if(!safeStoreSet(shelfKey,a))return false;
      refresh('home');return true;
    });
    function paint(){
      document.querySelector('.lake-shelf').innerHTML=a.map(icon).join('')||'窗边还有空位';
      const box=document.querySelector('.lake-choices');
      box.innerHTML=icons.map((t,n)=>'<button aria-pressed="'+a.includes(n)+'" data-item="'+n+'">'+(unlocked[n]||a.includes(n)?'':'🔒 ')+t+'</button>').join('');
      box.querySelectorAll('button').forEach(b=>b.onclick=()=>{
        const n=+b.dataset.item;
        if(a.includes(n))a=a.filter(k=>k!==n);
        else if(!unlocked[n])return toast(['','在日常添加一张照片','许下一个心愿','写一封情书','','完成一个心愿'][n]);
        else if(a.length>=3)return toast('窗边满啦，先取下一件吧');
        else a.push(n);
        paint();
      });
    }
    paint();
  }
  async function printBook(){
    if(!daily().length)return toast('记下第一篇日常后，就能打印纪念册啦');
    if(by('lakeBook'))return;
    const el=document.createElement('section');el.id='lakeBook';
    el.innerHTML='<h1>CC 与小汤圆 · 我们的纪念册</h1><p>从 '+esc(fmtDate(startDate()))+' 开始</p>'+
      daily().slice().sort((a,b)=>a.date.localeCompare(b.date)).map(r=>'<article><small>'+esc([fmtDate(r.date),r.place,r.author].filter(Boolean).join(' · '))+'</small><h2>'+esc(r.title)+'</h2>'+esc(r.text||'')+(r.img?'<img alt="日常照片" src="'+escAttr(r.img)+'">':'')+'</article>').join('');
    document.body.append(el);
    try{
      await Promise.allSettled([...el.querySelectorAll('img')].map(i=>i.decode()));
      document.body.classList.add('lake-print');window.print();
    }finally{document.body.classList.remove('lake-print');el.remove()}
  }
  document.addEventListener('click',e=>{if(e.target.closest('[data-compose]')) newEntry()});
  by('lakeAdd').onclick=()=>{const b=here()?.querySelector('.fab');if(b)b.click();else newEntry()};
  by('lakeWho').onclick=by('lakeMe').onclick=()=>openMePicker(false);
  by('lakeRoom').onclick=room;by('lakeMiss').onclick=miss;
  by('lakePrint').onclick=printBook;by('lakeBin').onclick=bin;
  return {refresh,compactEditor,question,archive};
})();
