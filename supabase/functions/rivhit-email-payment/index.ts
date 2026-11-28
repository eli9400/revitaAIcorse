import {z} from 'npm:zod@4'
import {endpoint,env,HttpError,limitedBody,service,uuid} from '../_shared/http.ts'
import {validSignature} from './signature.ts'
const schema=z.discriminatedUnion('source',[
 z.object({source:z.literal('connection-check')}).strict(),
 z.object({
 source:z.enum(['rivhit-gmail','rivhit-review']),gmail_message_id:z.string().regex(/^[a-f\d]{8,32}$/i),
 voucher_number:z.string().regex(/^[0-9]{1,24}$/),terminal_number:z.string().regex(/^[0-9]{1,20}$/),
 transaction_timestamp:z.iso.datetime(),customer_email:z.email().max(254),
 product_name:z.string().trim().min(1).max(160),amount_agorot:z.number().int().min(0).max(1000000000),
 currency:z.string().regex(/^[A-Z]{3}$/),retry_review:z.literal(true).optional()
 }).strict()
])
endpoint(async req=>{
 const time=req.headers.get('x-rivhit-timestamp')??'',nonce=req.headers.get('x-rivhit-nonce')??'',sig=req.headers.get('x-rivhit-signature')??''
 if(!uuid.test(nonce))throw new HttpError(401)
 const bytes=await limitedBody(req,4096)
 if(!await validSignature(env('RIVHIT_EMAIL_WEBHOOK_SECRET'),time,nonce,bytes,sig))throw new HttpError(401)
 const parsed=schema.safeParse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
 if(!parsed.success)throw new HttpError(400)
 const data=parsed.data
 if(data.source!=='connection-check'&&env('RIVHIT_PROCESSING_MODE')!=='enabled')throw new HttpError(503)
 const result=await service().rpc('ingest_rivhit_receipt',{request_nonce:nonce,payload:data})
 if(result.error)throw result.error
 if(result.data==='replay')throw new HttpError(409)
 return {status:result.data}
},false)
