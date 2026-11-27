import {account,endpoint,HttpError,limitedBody,service,uuid} from '../_shared/http.ts'
endpoint(async req=>{
 const client=service()
 const user=await account(req,client)
 const {lessonId,resourceId}=JSON.parse(new TextDecoder().decode(await limitedBody(req,1024)))
 if(typeof lessonId!=='string'||!uuid.test(lessonId)||resourceId!==undefined&&(typeof resourceId!=='string'||!uuid.test(resourceId)))throw new HttpError(400)
 const lesson=await client.from('lessons').select('course_id').eq('id',lessonId).eq('published',true).maybeSingle()
 if(lesson.error)throw lesson.error
 if(!lesson.data)throw new HttpError(404)
 const access=await client.from('enrollments').select('id').eq('user_id',user.id).eq('course_id',lesson.data.course_id).eq('active',true).maybeSingle()
 if(access.error)throw access.error
 if(!access.data)throw new HttpError(403)
 if(resourceId){
  const resource=await client.from('lesson_resources').select('object_path,name').eq('id',resourceId).eq('lesson_id',lessonId).maybeSingle()
  if(resource.error)throw resource.error
  if(!resource.data)throw new HttpError(404)
  const signed=await client.storage.from('course-resources').createSignedUrl(resource.data.object_path,90,{download:resource.data.name})
  if(signed.error)throw signed.error
  return {url:signed.data.signedUrl}
 }
 const media=await client.from('lesson_media').select('provider,asset').eq('lesson_id',lessonId).maybeSingle()
 if(media.error)throw media.error
 if(!media.data)return {source:null}
 const {provider,asset}=media.data
 if(provider==='youtube'&&/^[\w-]{11}$/.test(asset))return {source:{kind:'youtube',url:'https://www.youtube-nocookie.com/embed/'+asset}}
 if(provider!=='storage')throw new HttpError(400)
 const signed=await client.storage.from('course-video').createSignedUrl(asset,900)
 if(signed.error)throw signed.error
 return {source:{kind:'video',url:signed.data.signedUrl}}
})
