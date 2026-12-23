"use client";

import {createContext, useContext, type ReactNode} from "react";

// Render the same public document before the interactive app and its ad
// inventory start. Never start playback, count views or load ads in this mode.
export const PublicMode = createContext(false);
export function Interactive({children, fallback=null}:{children:ReactNode;fallback?:ReactNode}){
  return useContext(PublicMode) ? fallback : children;
}
