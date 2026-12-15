export const REELS_SHORTCUTS = [
  { key: "F", label: "Toggle fullscreen" },
  { key: "M", label: "Mute / unmute" },
  { key: "ArrowUp", label: "Previous video" },
  { key: "ArrowDown", label: "Next video" },
  { key: "Escape", label: "Exit fullscreen" },
] as const;
export function isReelsShortcut(key:string){return REELS_SHORTCUTS.some(item=>item.key.toLowerCase()===key.toLowerCase());}
