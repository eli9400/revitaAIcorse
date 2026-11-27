import {env,HttpError} from './http.ts'
import {verifiedPayment} from './payment-rules.ts'
type Order={id:string;price_agorot:number;provider_process:string;provider_token:string}
type Fields=Record<string,unknown>
type Start={orderId:string;price:number;name:string;phone:string;email:string}
export interface PaymentProvider {
 create(input:Start):Promise<{url:string;process:string;token:string}>
 verify(order:Order,notice:Fields):Promise<ReturnType<typeof verifiedPayment>>
 acknowledge(notice:Fields):Promise<void>
}
const sandbox='https://sandbox.meshulam.co.il/api/light/server/1.0/'
const live='https://secure.meshulam.co.il/api/light/server/1.0/'
export function grow():PaymentProvider{
 const mode=env('GROW_MODE')
 const userId=env('GROW_USER_ID'),pageCode=env('GROW_PAGE_CODE'),secret=env('GROW_WEBHOOK_SECRET')
 const app=env('APP_ORIGIN'),project=env('PUBLIC_SUPABASE_URL')
 const approval=env('GROW_APPROVAL_PATH')
 if(!userId||!pageCode||!/^[a-f0-9]{64}$/.test(secret)||!/^https:\/\/[^/]+$/.test(app)||!/^https:\/\/[^/]+$/.test(project)||!/^approveTransaction(?:-1)?$/.test(approval))throw new HttpError(503)
 if(mode!=='live'&&!(mode==='sandbox'&&env('APP_ENV')==='staging'))throw new HttpError(503)
 if(mode==='live'&&env('APP_ENV')!=='production')throw new HttpError(503)
 async function call(path:string,params:Record<string,string>){
  const body=new FormData()
  for(const [k,v] of Object.entries({pageCode,...params}))body.append(k,v)
  const r=await fetch((mode==='sandbox'?sandbox:live)+path,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw new HttpError(502)
  const result=await r.json()
  if(String(result.status)!=='1')throw new HttpError(502)
  return result.data as Fields
 }
 return {
 async create(input){
  const data=await call('createPaymentProcess',{userId,chargeType:'1',sum:(input.price/100).toFixed(2),paymentNum:'1',description:'Revita AI Course',
   successUrl:app+'/checkout?order='+input.orderId,cancelUrl:app+'/checkout?cancelled=1',
   notifyUrl:project+'/functions/v1/payment-webhook/'+secret,
   'pageField[fullName]':input.name,'pageField[phone]':input.phone,'pageField[email]':input.email,cField1:input.orderId.replaceAll('-','')})
  const url=new URL(String(data.url)),expectedHost=env('GROW_CHECKOUT_HOST')
  if(!expectedHost||url.protocol!=='https:'||url.host!==expectedHost||url.username||url.password)throw new HttpError(502)
  const process=String(data.processId??''),token=String(data.processToken??'')
  if(!/^\d+$/.test(process)||!/^\w{16,128}$/.test(token))throw new HttpError(502)
  return {url:url.href,process,token}
 },
 async verify(order,notice){
  const info=await call('getPaymentProcessInfo',{processId:order.provider_process,processToken:order.provider_token})
  if(String(info.processId)!==order.provider_process||info.processToken!==order.provider_token||!Array.isArray(info.transactions))throw new HttpError(502)
  for(const tx of info.transactions){const result=verifiedPayment(tx,notice,order.price_agorot);if(result)return result}
  return null
 },
 async acknowledge(notice){
  const keys=['transactionId','transactionToken','transactionTypeId','paymentType','sum','firstPaymentSum','periodicalPaymentSum','paymentsNum','allPaymentsNum','paymentDate','asmachta','description','fullName','payerPhone','payerEmail','cardSuffix','cardType','cardTypeCode','cardBrand','cardBrandCode','cardExp','processId','processToken']
  await call(approval,Object.fromEntries(keys.map(k=>[k,String(notice[k]??'')])))
 }
 }
}
