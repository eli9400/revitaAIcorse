import {createClient} from 'npm:@supabase/supabase-js@2'
export const env=(key:string)=>Deno.env.get(key)??''
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export class HttpError extends Error{ constructor(public status:number){super('Request rejected')} }
export const service=()=>createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}})
export type Service=ReturnType<typeof service>
export async function account(request:Request,client:Service){
 const token=request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
 if(!token)throw new HttpError(401)
 const {data,error}=await client.auth.getUser(token)
 if(error||!data.user?.email_confirmed_at)throw new HttpError(401)
 return data.user
}
export async function limitedBody(req:Request,max:number){
 const reader=req.body?.getReader()
 if(!reader)throw new HttpError(400)
 const chunks:Uint8Array[]=[]
 let total=0
 for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw new HttpError(413)}chunks.push(value)}
 const body=new Uint8Array(total);let offset=0
 for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length}
 return body
}
export function endpoint(handler:(req:Request)=>Promise<unknown>,browser=true){
 Deno.serve(async req=>{
  const headers=new Headers({'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'})
  const origin=req.headers.get('Origin')
  const allowed=env('APP_ORIGIN')
  if(browser&&origin&&origin===allowed){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods','POST, OPTIONS');headers.set('Access-Control-Allow-Headers','authorization, apikey, content-type, x-client-info')}
  const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers})
  if(browser&&origin&&origin!==allowed)return json({error:'Forbidden'},403)
  if(req.method==='OPTIONS'&&browser)return new Response(null,{status:204,headers})
  if(req.method!=='POST')return json({error:'Method not allowed'},405)
  try{return json(await handler(req))}catch(e){return json({error:'Request failed'},e instanceof HttpError?e.status:e instanceof SyntaxError?400:502)}
 })
}
