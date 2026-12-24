"use client";

export default function RotateVideo({rotated,toggle}:{rotated:boolean;toggle:()=>void}){
 const label=rotated?"Restore video orientation":"Rotate video";
 return <button type="button" title={label} aria-label={label} aria-pressed={rotated}
  className="absolute left-3 top-3 z-30 grid size-11 touch-manipulation place-items-center rounded-full bg-black/55 text-white shadow-md hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white"
  onClick={event=>{event.stopPropagation();toggle()}}>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{transform:rotated?"scaleX(-1)":undefined}}>
   <rect x="5.25" y="8" width="13.5" height="8" rx="1.6" transform="rotate(45 12 12)"/>
   <path d="M12 2a10 10 0 0 1 10 10m-3-3 3 3 1-4M12 22A10 10 0 0 1 2 12m3 3-3-3-1 4"/>
  </svg>
 </button>
}
