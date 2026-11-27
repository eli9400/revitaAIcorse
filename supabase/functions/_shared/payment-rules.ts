export type PaymentState='paid'|'cancelled'|'failed'|'refunded'
const states:Record<string,PaymentState>={'2':'paid','4':'cancelled','9':'failed','6':'refunded'}
type Fields=Record<string,unknown>
export function verifiedPayment(tx:Fields,notice:Fields,expected:number){
 const transaction=String(tx.transactionId??'')
 const code=String(tx.statusCode??'').trim()
 const state=states[code]
 const raw=String(tx.sum??'')
 const formatted=state==='refunded'?raw.replace(/^-/, ''):raw
 if(!state||!/^\d+$/.test(transaction)||transaction!==String(notice.transactionId)||code!==String(notice.statusCode).trim()||typeof tx.transactionToken!=='string'||tx.transactionToken!==notice.transactionToken||!/^\d{1,8}(\.\d{1,2})?$/.test(formatted))return null
 const [whole,fraction='']=formatted.split('.')
 const total=Number(whole)*100+Number(fraction.padEnd(2,'0'))
 if(total!==expected)return null
 return {transaction,state,eventKey:transaction+':'+code}
}
export function timingMatch(a:string,b:string){
 if(a.length!==b.length)return false
 let mismatch=0
 for(let index=0;index<a.length;index++)mismatch|=a.charCodeAt(index)^b.charCodeAt(index)
 return mismatch===0
}
