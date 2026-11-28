export async function validSignature(secret:string,time:string,nonce:string,body:Uint8Array,sig:string,now=Date.now()){
 if(!/^[a-f0-9]{64}$/i.test(secret)||!/^\d{10}$/.test(time)||Math.abs(now/1000-Number(time))>300||! /^[a-f0-9]{64}$/i.test(sig))return false
 const encoder=new TextEncoder()
 const prefix=encoder.encode(time+'.'+nonce+'.')
 const bytes=new Uint8Array(prefix.length+body.length)
 bytes.set(prefix);bytes.set(body,prefix.length)
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const signature=Uint8Array.from(sig.match(/../g)!,pair=>parseInt(pair,16))
 return crypto.subtle.verify('HMAC',key,signature,bytes)
}
