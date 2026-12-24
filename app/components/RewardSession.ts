"use client";
import {createContext,useContext} from "react";
export type Session={code?:string;sharing?:boolean;until?:string;unopened?:number};
export const Context=createContext<Session>({});
export function useAdFree(){return !!useContext(Context).until}
