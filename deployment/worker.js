const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const clean=value=>typeof value==="string"?value.trim():"";
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path==="/api/results"&&request.method==="GET"){
   await env.DB.prepare("UPDATE numbers SET is_assigned=CASE WHEN EXISTS (SELECT 1 FROM draws WHERE draws.number_id=numbers.id) THEN 1 ELSE 0 END").run();
   const results=await env.DB.prepare("SELECT p.full_name AS fullName,n.number_value AS number FROM draws d JOIN participants p ON p.id=d.participant_id JOIN numbers n ON n.id=d.number_id ORDER BY d.created_at ASC,d.id ASC").all();
   const counts=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM draws) AS completed,(SELECT COUNT(*) FROM numbers) - (SELECT COUNT(*) FROM draws) AS remaining").first();
   return json({results:results.results||[],completed:counts.completed,remaining:counts.remaining});
  }
  if(path==="/api/draw"&&request.method==="POST"){
   let body;try{body=await request.json()}catch{return json({error:"Please enter your registered full name."},400)}
   const fullName=clean(body?.fullName);
   if(!fullName)return json({error:"Your registered full name is required."},400);
   const participant=await env.DB.prepare("SELECT id,original_number AS originalNumber FROM participants WHERE full_name=?").bind(fullName).first();
   if(!participant)return json({error:"You are not eligible. Your name must exactly match the registered list."},403);
   const previous=await env.DB.prepare("SELECT 1 AS found FROM draws WHERE participant_id=? LIMIT 1").bind(participant.id).first();
   if(previous)return json({error:"This name has already completed its draw. Each person can draw only once."},409);
   try{
    const remaining=await env.DB.prepare("SELECT COUNT(*) AS total FROM participants p WHERE NOT EXISTS (SELECT 1 FROM draws d WHERE d.participant_id=p.id)").first();
    let finalGuard="";
    if(remaining.total===2){
     const other=await env.DB.prepare("SELECT original_number FROM participants p WHERE p.id<>? AND NOT EXISTS (SELECT 1 FROM draws d WHERE d.participant_id=p.id) LIMIT 1").bind(participant.id).first();
     if(other?.original_number) finalGuard=" AND number_value<>?";
     const stmt=env.DB.prepare("INSERT INTO draws(participant_id,number_id) SELECT ?,n.id FROM numbers n WHERE n.is_assigned=0 AND n.number_value<>? AND NOT EXISTS (SELECT 1 FROM draws d WHERE d.number_id=n.id)"+finalGuard+" ORDER BY RANDOM() LIMIT 1 RETURNING number_id");
     const insert=finalGuard?stmt.bind(participant.id,participant.originalNumber,other.original_number):stmt.bind(participant.id,participant.originalNumber);
     const batch=await env.DB.batch([insert,env.DB.prepare("UPDATE numbers SET is_assigned=1 WHERE id IN (SELECT number_id FROM draws)")]);
     const inserted=batch?.[0]?.results?.[0];
     if(!inserted)return json({error:"No valid gift number remains for this draw. Please contact the organizer."},409);
     const result=await env.DB.prepare("SELECT number_value AS number FROM numbers WHERE id=?").bind(inserted.number_id).first();
     if(!result)return json({error:"Your draw could not be confirmed. Please refresh and check the results."},500);
     return json({alreadyDrawn:false,number:result.number});
    }
    const batch=await env.DB.batch([
     env.DB.prepare("INSERT INTO draws(participant_id,number_id) SELECT ?,n.id FROM numbers n WHERE n.is_assigned=0 AND n.number_value<>? AND NOT EXISTS (SELECT 1 FROM draws d WHERE d.number_id=n.id) ORDER BY RANDOM() LIMIT 1 RETURNING number_id").bind(participant.id,participant.originalNumber),
     env.DB.prepare("UPDATE numbers SET is_assigned=1 WHERE id IN (SELECT number_id FROM draws)")
    ]);
    const inserted=batch?.[0]?.results?.[0];
    if(!inserted)return json({error:"No valid gift number remains for this draw."},409);
    const result=await env.DB.prepare("SELECT number_value AS number FROM numbers WHERE id=?").bind(inserted.number_id).first();
    if(!result)return json({error:"Your draw could not be confirmed. Please refresh and check the results."},500);
    return json({alreadyDrawn:false,number:result.number});
   }catch{
    return json({error:"This name has already completed its draw, or no valid gift number is available. Each person can draw only once."},409);
   }
  }
  return env.ASSETS.fetch(request);
 }
};
