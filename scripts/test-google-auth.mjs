// node scripts/test-google-auth.mjs (Node 22.13+). No network or live accounts.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {createHash,randomBytes} from "node:crypto";

const source = readFileSync(new URL("../app/api/auth/google/route.ts",import.meta.url),"utf8");
const implementation = stripTypeScriptTypes(source.replace(/^import .*;$/gm,"").replace(/^export /gm,""));
let claims, profile, user, otpCount=0, legacy, lookupFailure, imports=0;
const exampleHash = "$2b$10$"+"x".repeat(53);
const compare = async (password,hash) => password==="proof" && hash===exampleHash;
const origin="https://www.goongram.com";
const email="member@gmail.com";
const admin={
  from:()=>({select:()=>({eq:(key)=>({maybeSingle:async()=>({data:key==="email"?profile:key==="id"?legacy:null})})})}),
  auth:{admin:{
    createUser:async input=>{
      assert.deepEqual(input.user_metadata,{username:"tester"});
      if(input.id){
        imports++;
        assert.equal(input.id,profile.id);
        assert.equal(input.password_hash,exampleHash);
        assert.equal(input.app_metadata,undefined);
        lookupFailure=null;
      } else profile={id:"1"};
      user={app_metadata:{},...input,...profile};
      return {data:{user}};
    },
    getUserById:async()=>lookupFailure?{data:{user:null},error:lookupFailure}:{data:{user}},
    updateUserById:async(id,fields)=>{assert.equal(id,user.id);Object.assign(user,fields);return {};},
    generateLink:async()=>({data:{user,properties:{hashed_token:"example"}}}),
  }},
};
const client={auth:{
  verifyOtp:async input=>{assert.equal(input.token_hash,"example");otpCount++;return {data:{user,session:{}}};},
  signInWithPassword:async input=>input.password==="proof"?{data:{user}}:{error:true},
}};
const response={json:(body,{status})=>({body,status,cookies:{set:(key,value)=>{response.cookie=value;}}})};
const env={GOOGLE_CLIENT_ID:"123-example.apps.googleusercontent.com",NODE_ENV:"production"};
const route=new Function("compare","process","createHash","randomBytes","NextResponse","createRemoteJWKSet","jwtVerify","getSupabaseAdmin","createClient",
  implementation+"\nreturn {GET,POST}")(compare,{env},createHash,randomBytes,response,()=>({}),async(token,keys,options)=>{
    assert.equal(options.audience,env.GOOGLE_CLIENT_ID);
    assert.deepEqual(options.algorithms,["RS256"]);
    if(token!=="valid")throw Error("signature");
    return {payload:claims};
  },()=>admin,async()=>client);
const request={nextUrl:new URL(origin),headers:new Headers({origin,"Content-Type":"application/json"}),cookies:{get:()=>({value:response.cookie})}};
async function begin(){
  const {body}=await route.GET(request);
  claims={sub:"123",email,email_verified:true,nonce:body.nonce};
}
const send=(fields={})=>route.POST({...request,json:async()=>({credential:"valid",...fields})});
await begin();
assert.equal((await send({credential:"bad"})).status,401);
request.headers.set("origin","https://example.org");
assert.equal((await send()).status,403);
request.headers.set("origin",origin);
claims.nonce="wrong";
assert.equal((await send()).status,401);
await begin();
claims.email_verified=false;
assert.equal((await send()).status,401);
claims.email_verified=true;
claims.email="someone@example.org";
assert.equal((await send()).status,400);
await begin();
assert.equal((await send()).body.step,"create");
assert.equal((await send({step:"create",username:"tester"})).status,400);
assert.equal((await send({step:"create",username:"tester",adult:true})).body.step,"done");
assert.equal((await send()).status,401);
await begin();
assert.equal((await send()).body.step,"done");
await begin();
claims.sub="other";
assert.equal((await send()).status,403);
assert.equal(otpCount,2);
user.app_metadata={};
assert.equal((await send()).body.step,"link");
assert.equal((await send({step:"link",password:"wrong"})).status,403);
assert.deepEqual(user.app_metadata,{});
assert.equal((await send({step:"link",password:"proof"})).body.step,"done");
assert.ok(user.app_metadata.gg_google);
await begin();
profile={id:"original-id"};
user=null;
legacy={email,username:"tester",hash:exampleHash,created_at:"2026-11-03T10:00:00Z"};
lookupFailure={status:500,message:"Temporary failure"};
assert.equal((await send({step:"link",password:"proof"})).status,503);
lookupFailure={status:404,code:"user_not_found"};
assert.equal((await send()).body.step,"link");
assert.equal((await send({step:"link",password:"wrong"})).status,403);
legacy.created_at="2026-12-18T00:00:00Z";
assert.equal((await send({step:"link",password:"proof"})).status,409);
legacy.created_at="2026-11-03T10:00:00Z";
assert.equal(imports,0);
assert.equal((await send({step:"link",password:"proof"})).body.step,"done");
assert.equal(imports,1);
assert.equal(user.id,"original-id");
assert.ok(user.app_metadata.gg_google);
await begin();
assert.equal((await send()).body.step,"done");
assert.equal(imports,1);
console.log("Google route tests passed with simulated Google and account services.");
