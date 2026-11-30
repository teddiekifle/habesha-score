// Resource bounds shared by provider adapters. Never forward provider exception text.
export function publicError(message,status=502){return Object.assign(new Error(message),{status,safePublicMessage:true})}
export async function boundedJson(response,maxBytes=8*1024*1024,allowArray=false){
  const declared=Number(response.headers.get('content-length'));
  if(Number.isFinite(declared)&&declared>maxBytes)throw publicError('Provider response is too large.');
  if(!response.body)throw publicError('Provider returned an empty response.');
  const type=response.headers.get('content-type')||'';
  if(!/\b(?:application\/json|application\/[\w.+-]+\+json)\b/i.test(type))throw new Error('Unexpected provider response');
  const reader=response.body.getReader();let length=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>maxBytes){await reader.cancel();throw publicError('Provider response is too large.')}chunks.push(Buffer.from(value))}}finally{reader.releaseLock()}
  const result=JSON.parse(Buffer.concat(chunks,length).toString('utf8'));
  if(!result||typeof result!=='object'||(!allowArray&&Array.isArray(result)))throw new Error('Unexpected provider response');
  return result;
}
export function createWindowLimit(max,windowMs=60000){
  let start=0,count=0;
  return (now=Date.now())=>{if(now-start>=windowMs||now<start){start=now;count=0}if(count>=max)return false;count++;return true};
}
