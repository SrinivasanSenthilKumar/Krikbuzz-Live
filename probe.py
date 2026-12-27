"""Run against a running demo with python probe.py http://127.0.0.1:8000"""
import asyncio, sys, time
from aiohttp import ClientSession

async def main(url):
    async with ClientSession(base_url=url.rstrip('/')+'/') as c:
        async def head():
            async with c.get('api/matches') as r:
                return (await r.json())['matches'][0]['seq']
        start=await head()
        sockets=await asyncio.gather(*(c.ws_connect(f'ws?matchId=demo&since={start}') for _ in range(50)))
        ready=await head()
        async def measure(ws):
            seq=start
            samples=[]
            while seq<ready+3:
                msg=await ws.receive_json(timeout=6)
                if msg['type']!='ball':continue
                seq+=1
                assert msg['seq']==seq
                if seq>ready:samples.append(time.time()-msg['ts'])
            return samples
        try:
            readings=await asyncio.gather(*(measure(ws) for ws in sockets))
            worst=max(map(max,readings))
            print('150 ordered receptions. Worst server timestamp to receipt (ms)',round(worst*1000,2))
            assert worst<1 and min(map(min,readings))>=0,'Check clock sync and latency'
        finally:
            await asyncio.gather(*(ws.close() for ws in sockets))
asyncio.run(main(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8000'))
