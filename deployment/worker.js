const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const clean=value=>typeof value==="string"?value.trim():"";
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path==="/api/results"&&request.method==="GET"){
   // Repair stale assignment flags left behind if draw rows were cleared separately.
   // Draw records remain the source of truth; this never deletes or changes a draw.
   await env.DB.prepare("UPDATE numbers SET is_assigned=CASE WHEN EXISTS (SELECT 1 FROM draws WHERE draws.number_id=numbers.id) THEN 1 ELSE 0 END").run();
   const results=await env.DB.prepare("SELECT p.full_name AS fullName,n.number_value AS number FROM draws d JOIN participants p ON p.id=d.participant_id JOIN numbers n ON n.id=d.number_id ORDER BY d.created_at ASC,d.id ASC").all();
   const counts=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM draws) AS completed,(SELECT COUNT(*) FROM numbers) - (SELECT COUNT(*) FROM draws) AS remaining").first();
   return json({results:results.results||[],completed:counts.completed,remaining:counts.remaining});
  }
  if(path==="/api/draw"&&request.method==="POST"){
   let body;try{body=await request.json()}catch{return json({error:"Please enter your registered full name."},400)}
   const fullName=clean(body?.fullName);
   if(!fullName)return json({error:"Your registered full name is required."},400);
   const participant=await env.DB.prepare("SELECT id FROM participants WHERE full_name=?").bind(fullName).first();
   if(!participant)return json({error:"You are not eligible. Your name must exactly match the registered list."},403);
   try{
    // D1 batch runs these statements atomically. Each request inserts one currently
    // unassigned number; the unique number_id constraint prevents duplicate allocation.
    const batch=await env.DB.batch([
     env.DB.prepare("INSERT INTO draws(participant_id,number_id) SELECT ?,id FROM numbers WHERE is_assigned=0 ORDER BY RANDOM() LIMIT 1 RETURNING number_id").bind(participant.id),
     env.DB.prepare("UPDATE numbers SET is_assigned=1 WHERE id=(SELECT number_id FROM draws ORDER BY id DESC LIMIT 1)")
    ]);
    const inserted=batch?.[0]?.results?.[0];
    if(!inserted)return json({error:"All gift numbers have been drawn."},409);
    const result=await env.DB.prepare("SELECT number_value AS number FROM numbers WHERE id=?").bind(inserted.number_id).first();
    if(!result)return json({error:"Your draw could not be confirmed. Please refresh and check the results."},500);
    return json({alreadyDrawn:false,number:result.number});
   }catch{return json({error:"Your draw could not be completed. Please try again."},409)}
  }
  return env.ASSETS.fetch(request);
 }
};
