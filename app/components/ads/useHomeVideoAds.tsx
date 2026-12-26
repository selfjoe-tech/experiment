"use client";

import {createContext, useContext, useRef} from "react";
import {createFeedAdSchedule, type FeedAdSchedule} from "./feedAdSchedule";
import {homeBreakDue} from "./displayPlan";
import {useFeedPreroll} from "./useFeedPreroll";

export const createHomeAdSession = () => createFeedAdSchedule(homeBreakDue);
export const HomeAdContext = createContext<FeedAdSchedule | null>(null);

export function useHomeVideoAds(postId: number, active: boolean) {
  const session = useContext(HomeAdContext);
  const slot = useRef<HTMLDivElement>(null);
  // Only visible videos reach the scheduler. Replays and extra slides in
  // the same carousel reuse the post's reservation instead of counting again.
  const key = session && active ? String(postId) : null;
  const preroll = useFeedPreroll(session, key, slot, "homePreroll");
  return {
    preroll,
    overlay: preroll && (
      <div ref={slot} role="group" aria-label="Advertisement"
        className="absolute inset-0 z-[15] flex items-center justify-center bg-black text-white empty:bg-transparent"/>
    ),
  };
}
