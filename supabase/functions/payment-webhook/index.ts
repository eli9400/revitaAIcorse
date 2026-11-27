import {grow} from '../_shared/grow.ts'
import {endpoint,env,HttpError,limitedBody,service} from '../_shared/http.ts'
import {timingMatch} from '../_shared/payment-rules.ts'
endpoint(async req=>{
 const secret=env('GROW_WEBHOOK_SECRET')
 const path=new URL(req.url).pathname.split('/').at(-1)??''
 if(!/^[a-f0-9]{64}$/.test(secret)||!timingMatch(secret,path))throw new HttpError(401)
 const type=req.headers.get('Content-Type')??''
 if(!/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type))throw new HttpError(415)
 const bytes=await limitedBody(req,16384)
 const fields=await new Response(bytes,{headers:{'Content-Type':type}}).formData()
 const blob=fields.get('data')
 const notice=typeof blob==='string'?JSON.parse(blob):Object.fromEntries([...fields].map(([k,v])=>[k.match(/^data\[([\w]+)\]$/)?.[1]??k,v]))
 if(!notice||typeof notice!=='object')throw new HttpError(400)
 const process=String(notice.processId??'')
 if(!/^\d{1,20}$/.test(process)||typeof notice.processToken!=='string')throw new HttpError(400)
 const client=service()
 const row=await client.from('purchases').select('id,price_agorot,provider_process,provider_token').eq('provider_process',process).eq('provider','grow').maybeSingle()
 if(row.error)throw row.error
 if(!row.data||!timingMatch(row.data.provider_token,notice.processToken))throw new HttpError(404)
 const provider=grow()
 const result=await provider.verify(row.data,notice)
 if(!result)throw new HttpError(400)
 const write=await client.rpc('apply_payment_event',{order_id:row.data.id,event_id:result.eventKey,tx:result.transaction,next_status:result.state})
 if(write.error)throw write.error
 if(result.state==='paid')await provider.acknowledge(notice)
 return {received:true}
},false)
