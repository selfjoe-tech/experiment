import {build} from "esbuild";
import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const out=resolve("services/private-messaging/dist");
const key=process.env.DM_PUBLIC_KEY;
if(!key||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))throw Error("Only a Supabase publishable key may be bundled");
await mkdir(out,{recursive:true});
for(const name of ["index.html","delivery.html","style.css","story-reply.html","story-reply.css","vercel.json"])await copyFile("services/private-messaging/live/"+name,out+"/"+name);
await copyFile("public/icons/logo7.png",out+"/favicon.png");
await build({entryPoints:["services/private-messaging/live/delivery.mjs","services/private-messaging/live/app.mjs","services/private-messaging/live/story-reply.mjs"],bundle:true,platform:"browser",format:"iife",target:["es2022"],minify:true,sourcemap:false,outdir:out,define:{__DM_PUBLIC_KEY__:JSON.stringify(key)}});
await writeFile(out+"/robots.txt","User-agent: *\nDisallow: /\n");

