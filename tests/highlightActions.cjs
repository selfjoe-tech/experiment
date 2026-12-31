// Exercise the server-side authorization and copy boundaries with in-memory dependencies.
// Run with node --test tests/highlightActions.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');

async function fixture(){
  const owner=crypto.randomUUID(), other=crypto.randomUUID();
  const state={viewer:owner,admin:false,copies:[],tables:{
    profiles:[{id:owner,username:"creator"}],
    console_publishers:[{owner_id:owner,enabled:true}],
    stories:[],story_highlights:[],highlight_likes:[],highlight_cleanup:[]
  }};
  const story=(owner_id,published,expires_at)=>{
    const id=crypto.randomUUID();
    return {owner_id,id,published,expires_at,object_key:'stories/'+owner_id+'/'+id+'.jpg',kind:'image',background:'#222222',body:null,created_at:new Date().toISOString()};
  };
  const later=new Date(Date.now()+3600000).toISOString();
  state.tables.stories=[story(owner,true,later),story(other,true,later),story(owner,false,later),story(owner,true,new Date(0).toISOString())];
  state.db={from(table){
    const rows=state.tables[table];
    let result=rows;
    const query={
      select(){return this},order(){return this},
      eq(k,v){result=result.filter(x=>x[k]===v);return this},
      gt(k,v){result=result.filter(x=>x[k]>v);return this},
      in(k,v){result=result.filter(x=>v.includes(x[k]));return this},
      insert(v){result=[v].flat().map(x=>({id:crypto.randomUUID(),...x}));rows.push(...result);return this},
      single(){return {data:result.length===1?result[0]:null}}, maybeSingle(){return this.single()},
      then(ok){return Promise.resolve({data:result}).then(ok)}
    };
    return query;
  }};
  const result=await esbuild.build({entryPoints:['lib/actions/highlights.ts'],platform:'node',format:'cjs',bundle:true,write:false,
    plugins:[{name:"dependencies",setup(b){
      b.onResolve({filter:/^@\/lib\/(server\/|supabase)/},({path})=>({path,namespace:'stub'}));
      b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:`
        export function getSupabaseAdmin(){return state.db}
        export async function createClient(){return {auth:{getUser:async()=>({data:{user:state.viewer?{id:state.viewer}:null}})}}}
        export async function requireAdmin(){if(!state.admin)throw Error("Admin required")}
        export const presignR2=({key})=>"https://private.test/"+key;
        export const copyHighlightMedia=async(from,to)=>state.copies.push([from,to]);
        export const cleanHighlightFiles=async()=>{};
      `}))
    }}]});
  const mod={exports:{}};
  new Function('state','module',result.outputFiles[0].text)(state,mod);
  return {owner,other,state,actions:mod.exports};
}
test("only authenticated owners or an authorized console managing an enabled publisher can edit",async()=>{
 const {state,actions,other}=await fixture();
 state.viewer=null;
 await assert.rejects(actions.listHighlights("creator"),/Sign in/);
 state.viewer=other;
 assert.equal((await actions.listHighlights("creator")).canEdit,false);
 await assert.rejects(actions.highlightChoices("creator"),/Owner access/);
 await assert.rejects(actions.highlightChoices("creator",true),/Admin required/);
 state.admin=true;
 assert.equal((await actions.highlightChoices("creator",true)).length,1);
 state.tables.console_publishers[0].enabled=false;
 await assert.rejects(actions.highlightChoices("creator",true),/Publisher unavailable/);
});
test("a saved Highlight survives expiry, without copying foreign, draft or expired Stories",async()=>{
 const {state,actions,owner}=await fixture();
 const [story,...others]=state.tables.stories;
 const save=id=>actions.saveHighlight("creator",false,{title:"Beach",items:[{id}]});
 for(const s of others)await assert.rejects(save(s.id),/Story unavailable/);
 assert.equal(state.copies.length,0);
 await save(story.id);
 assert.equal(state.copies[0][0],story.object_key);
 assert.ok(state.copies[0][1].startsWith('highlights/'+owner+'/'));
 state.tables.stories=[];
 const {groups}=await actions.listHighlights("creator");
 assert.equal(groups[0].items[0].src,'https://private.test/'+state.copies[0][1]);
 assert.equal(groups[0].items[0].object_key,undefined);
});
