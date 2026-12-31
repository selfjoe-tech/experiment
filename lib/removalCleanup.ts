export async function cleanupPaths(paths:string[],owner:string,keyFromUrl:(path:string)=>string|null,
  removeR2:(key:string)=>Promise<void>,removeLegacy:(key:string)=>Promise<void>){
  const failed:string[]=[];
  for(const path of new Set(paths)){
    try{
      const key=keyFromUrl(path);
      const target=key??path;
      const [folder,user,file,...extra]=target.split("/");
      if(!["videos","images","thumbnails"].includes(folder)||user!==owner||!file||extra.length||
        file==="."||file===".."||/[\\?#%]/.test(file))throw Error("Unrecognized media path");
      if(key)await removeR2(key);
      else await removeLegacy(target);
    }catch{failed.push(path);}
  }
  return failed;
}
