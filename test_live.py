import os, asyncio, time, unittest
os.environ['DB']=':memory:'
os.environ.pop('LLM_KEY',None)
os.environ.pop('LOCAL_MODEL',None)
from aiohttp.test_utils import TestClient,TestServer
import server as s

class Cricket(unittest.IsolatedAsyncioTestCase):
    def test_rules(self):
        b=s.delivery({},'Wd')
        self.assertEqual((b['score'],b['overs'],b['legalBalls']),(1,'0.0',0))
        for _ in range(6):b=s.delivery(b,1)
        self.assertEqual((b['score'],b['overs'],b['runRate'],b['overRuns']),(7,'1.0',7,7))
        for _ in range(10):b=s.delivery(b,'W')
        self.assertTrue(b['end'])
        self.assertEqual(s.delivery(b,1)['target'],8)
    async def test_guardrails(self):
        from unittest.mock import patch, AsyncMock
        b=s.delivery({},4)
        b['seq']=999999
        with patch.object(s,'model',AsyncMock(return_value='Made up 999 runs')):
            await s.narrate(b)
            self.assertNotIn('999',b['commentary'])
            self.assertNotIn('999',await s.answer('Score?',b))
        with patch.object(s,'model',AsyncMock(return_value='Four! Boundary! Four runs.')):
            await s.narrate(b)
            self.assertEqual(b['commentary'],'Four! Boundary! Four runs.')

    async def test_summary(self):
        from unittest.mock import patch, AsyncMock
        b=s.delivery({},4)
        b.update(seq=999998,end=True,highlights=['score','leader','rate'])
        with patch.object(s,'model',AsyncMock(side_effect=['','[2,0,1]'])):
            await s.narrate(b)
            self.assertEqual(b['highlights'],['rate','score','leader'])
        with patch.object(s,'model',AsyncMock(side_effect=['','[99,0,1]'])):
            await s.narrate(b)
            self.assertEqual(b['highlights'],['rate','score','leader'])
        with patch.object(s,'model',AsyncMock(return_value='1')):
            self.assertIn("can't",await s.answer('Who won the world cup?',b))

    async def test_local_inference(self):
        from unittest.mock import patch, AsyncMock
        b=s.delivery({},6)
        b['seq']=999998
        with patch.object(s,'local',object()), patch.object(s,'local_choice',AsyncMock(return_value='B')):
            await s.narrate(b)
            self.assertEqual(b['commentary'],'Over the rope for six!')
            self.assertIn('6/0',await s.answer('Score?',b))
            self.assertIn("can't",await s.answer('Next wicket?',b))
            self.assertEqual(await s.choose('moderate','x',['allow','block'],'allow'),'block')

    async def test_contract(self):
        asyncio.get_running_loop().set_debug(False)
        s.app[s.auto_simulate]=False
        async with TestClient(TestServer(s.app)) as c:
            self.assertEqual((await c.get('/')).status,200)
            self.assertEqual((await c.get('/app.js')).status,200)
            base='/api/matches/demo/'
            async def post(path,data,status=200,headers=None):
                r=await c.post(path if path.startswith('/') else base+path,json=data,headers=headers)
                self.assertEqual(r.status,status,await r.text())
                return await r.json()
            self.assertEqual(await (await c.get('/api/health')).json(),{'status':'ok'})
            d=dict(email='a@example.org',password='testing123',name='Test',role='admin')
            self.assertEqual((await post('/api/auth/signup',d))['user']['role'],'fan')
            h={'Authorization':'Bearer '+(await post('/api/auth/login',d))['token']}
            await post('simulate',{},403,h)
            await post('simulate',{},401)
            p=dict(innings=1,over=2,bucket='6-10')
            await post('predictions',p,200,h)
            await post('predictions',p,409,h)
            while s.last['legalBalls']<6:s.tick(0)
            s.tick('Wd')
            await post('predictions',p,409,h)
            for _ in range(6):s.tick(1)
            self.assertEqual((await (await c.get(base+'leaderboard')).json())['leaderboard'][0]['points'],10)
            await post('chat',dict(text='you idiot'),422,h)
            for _ in range(5):await post('chat',dict(text='great shot'),200,h)
            await post('chat',dict(text='hello'),429,h)
            self.assertIn('with',(await post('ask',dict(question='Who is the top scorer?')))['answer'])
            self.assertIn("can't",(await post('ask',dict(question='Who wins tomorrow?')))['answer'])
            n=s.last['seq']
            w=await c.ws_connect('/ws?matchId=demo&since=3')
            s.tick(4)
            for seq in range(4,n+2):self.assertEqual((await w.receive_json())['seq'],seq)
            await w.close()
            self.assertEqual(len((await (await c.get(base+f'balls?since={n}')).json())['balls']),1)
            with s.db:s.db.execute("update users set role='admin'")
            await post('simulate',{},200,h)
            sockets=await asyncio.gather(*(c.ws_connect(f"/ws?matchId=demo&since={s.last['seq']}") for _ in range(50)))
            ready=s.last["seq"]
            self.assertEqual(len(s.clients),50)
            async def sample(w):
                delays=[]
                for _ in range(3):
                    b=await w.receive_json(timeout=4)
                    while b['seq']<=ready:b=await w.receive_json(timeout=4)
                    delays.append((b['seq'],time.time()-b['ts']))
                return delays
            async def publish():
                for event in [0,4,'W']:
                    await asyncio.sleep(.2)
                    s.tick(event)
            publisher=asyncio.create_task(publish())
            results=await asyncio.gather(*(sample(w) for w in sockets))
            await publisher
            self.assertEqual([i for i,t in results[0]],list(range(ready+1,ready+4)))
            self.assertEqual(len({tuple(i for i,t in r) for r in results}),1)
            worst=max(t for r in results for i,t in r)
            print('50 clients x 3 deliveries, worst ms',round(worst*1000,2))
            self.assertLess(worst,1)
            await asyncio.gather(*(w.close() for w in sockets))

if __name__=='__main__':unittest.main()
