import {z} from 'npm:zod@4'
import {grow} from '../_shared/grow.ts'
import {account,endpoint,HttpError,limitedBody,service} from '../_shared/http.ts'
const schema=z.object({courseId:z.uuid(),name:z.string().trim().min(3).max(100).regex(/^[\p{L}]+(?: [\p{L}]+)+$/u),phone:z.string().regex(/^05\d{8}$/),accept:z.literal(true)})
endpoint(async req=>{
 const client=service()
 const user=await account(req,client)
 const data=schema.safeParse(JSON.parse(new TextDecoder().decode(await limitedBody(req,2048))))
 if(!data.success||!user.email)throw new HttpError(400)
 const provider=grow()
 const start=await client.rpc('reserve_purchase',{buyer:user.id,target_course:data.data.courseId})
 if(start.error)throw new HttpError(409)
 const order=start.data
 if(order.checkout_url)return {url:order.checkout_url}
 if(!order.is_new)throw new HttpError(409)
 const result=await provider.create({orderId:order.id,price:order.price_agorot,name:data.data.name,phone:data.data.phone,email:user.email})
 const stored=await client.from('purchases').update({provider_process:result.process,provider_token:result.token,checkout_url:result.url,checkout_expires_at:new Date(Date.now()+9*60_000).toISOString()}).eq('id',order.id)
 if(stored.error)throw stored.error
 return {url:result.url}
})
