const $=id=>document.getElementById(id), base='/api/matches/demo/'
let user=JSON.parse(sessionStorage.user||'null'), balls=JSON.parse(localStorage.score||'[]'), last=()=>balls.at(-1), target, socket, messages=[]
async function api(path,body){
 const res=await fetch(path.startsWith('/')?path:base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+user.token}:{})},body:JSON.stringify(body)})
 const data=await res.json()
 if(res.status===401&&user)logout()
 if(!res.ok)throw Error(data.error||'Please retry')
 return data
}
function logout(){user=null;sessionStorage.removeItem('user');render()}
$('account').onclick=()=>user?logout():document.querySelector('dialog').showModal()
$('close').onclick=()=>document.querySelector('dialog').close()
$('toggle').onclick=()=>{
 const n=$('nickname')
 n.hidden=!n.hidden;n.required=!n.hidden
 $('title').textContent=$('submit').textContent=n.hidden?'Sign in':'Create account'
 $('toggle').textContent=n.hidden?'Create account':'Back to sign in'
 $('error').textContent=''
}
$('auth').onsubmit=async e=>{
 e.preventDefault()
 const [name,email,password]=e.target.querySelectorAll('input')
 try{
 user=await api('/api/auth/'+(name.hidden?'login':'signup'),{name:name.value,email:email.value,password:password.value})
 sessionStorage.user=JSON.stringify(user)
 $('close').click();e.target.reset();$('error').textContent='';render()
 }catch(err){$('error').textContent=err.message}
}
function dot(b){
 const el=document.createElement('span')
 el.className='dot e'+b.event;el.textContent=b.event
 el.ariaLabel=b.event==='W'?'Wicket':b.event==='Wd'?'Wide':b.runs+' runs'
 return el
}
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
function feed(){
 $('feed').replaceChildren(...balls.slice(-15).reverse().map(b=>{
 const row=node('div','');row.className='row'
 row.append(node('time',(b.over-1)+'.'+b.ball),dot(b),node('span',b.commentary+(b.highlights?' • '+b.highlights.join(' · '):'')),node('small',b.score+'/'+b.wickets))
 return row
 }))
}
function render(){
 $('account').textContent=user?'Sign out':'Sign in'
 const b=last();if(!b)return
 $('teams').textContent=b.team+'  vs  '+(b.team==='India'?'Australia':'India')
 $('score').replaceChildren(b.score+'/'+b.wickets,node('span','  ('+b.overs+' / 20)'))
 $('detail').textContent=(b.end?(b.target?(b.score>=b.target?'Australia won':b.score===b.target-1?'Match tied':'India won'):'Innings break'):(b.target?'Target '+b.target:'1st innings'))+'   ·   CRR '+b.runRate.toFixed(2)+'   ·   '+b.batsman+' '+b.stats[b.batsman]
 $('recent').replaceChildren(node('small','THIS OVER'),...balls.filter(x=>x.innings===b.innings&&x.over===b.over).map(dot))
 $('live').textContent='INNINGS '+(b.target?2:1)
 feed()
 const innings=b.innings+Number(b.end),over=b.end?1:b.over+1
 const id=[innings,over,user?.user.email].join('/')
 if(target===id)return
 target=id
 $('pick').textContent=over>20?'Predictions reopen at the innings break.':'How many runs in over '+over+'?'
 $('result').textContent=localStorage[id]?'Your pick • '+localStorage[id]:''
 $('choices').replaceChildren()
 if(over>20)return
 for(const bucket of ['0-5','6-10','11+']){
 const btn=node('button',bucket)
 btn.disabled=!!localStorage[id]
 if(localStorage[id]===bucket)btn.className='selected'
 btn.onclick=async()=>{
 if(!user)return $('account').click()
 try{await api('predictions',{innings,over,bucket});localStorage[id]=bucket;target=null;render()}
 catch(err){$('result').textContent=err.message}
 }
 $('choices').append(btn)
 }
}
function board(list){$('rank').textContent=list.map((x,i)=>(i+1)+'.  '+x.name+'   ·   '+x.points+' pts').join('\n')||'No scores yet. Earn 3 points for a neighbouring bucket.'}
function chat(list){
 messages=[...new Map([...messages,...list].map(x=>[x.id,x])).values()].sort((a,b)=>a.id-b.id).slice(-50)
 $('messages').textContent=messages.map(m=>m.name+'   '+m.text).join('\n')||'Be the first to cheer.'
 $('messages').scrollTop=99999
}
for(const id of ['ask','chat']){
 $(id).onsubmit=async e=>{
 e.preventDefault()
 const input=e.target.querySelector('input'),ask=id==='ask'
 if(!ask&&!user)return $('account').click()
 if(ask)$('answer').textContent='Checking the scorecard…'
 try{
 const res=await api(id,ask?{question:input.value}:{text:input.value})
 if(ask)$('answer').textContent=res.answer
 else chat([res])
 input.value=''
 }catch(err){$(ask?'answer':'messages').textContent=err.message}
 }
}
function question(text){$('ask').firstChild.value=text;$('ask').requestSubmit()}
$('chips').onclick=e=>{if(e.target.tagName==='BUTTON')question(e.target.textContent)}
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
if(Speech){
 $('voice').hidden=false
 $('voice').onclick=()=>{
 const mic=new Speech();mic.lang='en-IN'
 mic.onresult=e=>question(e.results[0][0].transcript)
 mic.onerror=()=>$('answer').textContent='Voice unavailable. Type your question.'
 mic.start()
 }
}
async function connect(){
 try{
 const info=await api('/api/matches'),head=info.matches[0]
 $('mode').textContent=info.ai?'AI ENABLED':'STATS MODE'
 if(!last()||last().seq>head.seq||last().ts>head.ts){
 balls=(await api('balls?since='+Math.max(0,head.seq-20))).balls;render()
 }
 socket=new WebSocket((location.protocol==='https:'?'wss':'ws')+'://'+location.host+'/ws?matchId=demo&since='+last().seq)
 socket.onopen=()=>{
 $('status').textContent='● LIVE'
 api('leaderboard').then(d=>board(d.leaderboard)).catch(()=>$('rank').textContent='Unavailable')
 api('chat').then(d=>chat(d.messages)).catch(()=>$('messages').textContent='Unavailable')
 }
 socket.onmessage=e=>{
 const x=JSON.parse(e.data)
 if(x.type==='ball'&&x.seq>last().seq){
 if(x.seq!==last().seq+1)return socket.close()
 balls=balls.slice(-19).concat(x);render();localStorage.score=JSON.stringify(balls)
 }else if(x.type==='commentary'){
 const b=balls.find(b=>b.seq===x.seq);if(b){b.commentary=x.commentary;if(x.highlights)b.highlights=x.highlights;localStorage.score=JSON.stringify(balls);feed()}
 }else if(x.type==='board')board(x.leaderboard)
 else if(x.type==='chat')chat([x])
 }
 socket.onclose=retry
 }catch{retry()}
}
function retry(){$('status').textContent='OFFLINE';if(!last())$('detail').textContent='Cannot reach match. Retrying…';setTimeout(connect,1800)}
render();connect()
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')
