const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const clean=value=>typeof value==="string"?value.trim():"";
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname;
  if(path==="/api/results"&&request.method==="GET"){
   const results=await env.DB.prepare("SELECT p.full_name AS fullName,n.number_value AS number FROM draws d JOIN participants p ON p.id=d.participant_id JOIN numbers n ON n.id=d.number_id ORDER BY d.created_at ASC,d.id ASC").all();
   const counts=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM draws) AS completed,(SELECT COUNT(*) FROM numbers WHERE is_assigned=0) AS remaining").first();
   return json({results:results.results||[],completed:counts.completed,remaining:counts.remaining});
  }
  if(path==="/api/draw"&&request.method==="POST"){
   let body;try{body=await request.json()}catch{return json({error:"Please enter your registered full name."},400)}
   const fullName=clean(body?.fullName);
   if(!fullName)return json({error:"Your registered full name is required."},400);
   const participant=await env.DB.prepare("SELECT id FROM participants WHERE full_name=?").bind(fullName).first();
   if(!participant)return json({error:"You are not eligible. Your name must exactly match the registered list."},403);
   const previous=await env.DB.prepare("SELECT n.number_value AS number FROM draws d JOIN numbers n ON n.id=d.number_id WHERE d.participant_id=?").bind(participant.id).first();
   if(previous)return json({alreadyDrawn:true,number:previous.number});
   try{
    await env.DB.batch([
     env.DB.prepare("INSERT INTO draws(participant_id,number_id) SELECT ?,id FROM numbers WHERE is_assigned=0 ORDER BY RANDOM() LIMIT 1").bind(participant.id),
     env.DB.prepare("UPDATE numbers SET is_assigned=1 WHERE id=(SELECT number_id FROM draws WHERE participant_id=?)").bind(participant.id)
    ]);
   }catch{return json({error:"Your draw could not be completed. Please try again."},409)}
   const result=await env.DB.prepare("SELECT n.number_value AS number FROM draws d JOIN numbers n ON n.id=d.number_id WHERE d.participant_id=?").bind(participant.id).first();
   if(!result)return json({error:"All gift numbers have been drawn."},409);
   return json({alreadyDrawn:false,number:result.number});
  }
  return env.ASSETS.fetch(request);
 }
};