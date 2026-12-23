// Bounded repair after a successful production build. Never run on a pull
// request, a local build or the isolated messaging deployment.
import {build} from "esbuild";
import {createRequire} from "node:module";
import {writeFile,unlink} from "node:fs/promises";

if(process.env.VERCEL_ENV==="production" && process.env.VERCEL_GIT_COMMIT_REF==="main"){
  const bundle=".next/seo-posters.cjs";
  try{
    const result=await build({
      stdin:{contents:'export {createVideoThumbnail} from "./lib/server/videoThumbnail"; export {getSupabaseAdmin} from "./lib/supabaseAdmin";',resolveDir:process.cwd()},
      platform:"node",format:"cjs",bundle:true,write:false,tsconfig:"tsconfig.json",
      external:["ffmpeg-static","@supabase/supabase-js"],
      plugins:[{name:"server-build",setup(b){
        b.onResolve({filter:/^server-only$/},()=>({path:"server-only",namespace:"empty"}));
        b.onLoad({filter:/.*/,namespace:"empty"},()=>({contents:""}));
      }}]
    });
    await writeFile(bundle,result.outputFiles[0].contents);
    const {createVideoThumbnail,getSupabaseAdmin}=createRequire(import.meta.url)("../"+bundle);
    const {data,error}=await getSupabaseAdmin().from("public_seo_media").select("id")
      .eq("media_type","video").or("thumbnail_path.is.null,thumbnail_path.eq.").order("id").limit(220);
    if(error)throw Error("lookup");
    const deadline=Date.now()+480000;
    let created=0,failed=0;
    async function worker(){
      while(data.length&&Date.now()<deadline){
        const {id}=data.shift();
        try{if(await createVideoThumbnail(id)==="created")created++;}
        catch{failed++;console.warn("[seo] Poster deferred",id);}
      }
    }
    await Promise.all([worker(),worker(),worker()]);
    console.log("[seo] Poster repair",{created,failed,remaining:data.length});
  }catch{console.warn("[seo] Poster repair deferred to scheduled maintenance");}
  finally{await unlink(bundle).catch(()=>{});}
}
