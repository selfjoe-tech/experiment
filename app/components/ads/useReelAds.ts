"use client";

import {createContext, useContext, useRef} from "react";
import {createFeedAdSchedule, type FeedAdSchedule} from "./feedAdSchedule";
import {homeBreakDue} from "./displayPlan";
import {useFeedPreroll} from "./useFeedPreroll";

export const createReelAdSchedule = () => createFeedAdSchedule(homeBreakDue);
export const ReelAdContext = createContext<FeedAdSchedule | null>(null);

export function useReelAds(active: boolean, mediaId: number) {
  const schedule = useContext(ReelAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const key = schedule && active && Number.isSafeInteger(mediaId) ? String(mediaId) : null;
  const preroll = useFeedPreroll(schedule, key, slot, "reelPreroll");
  return {slot, preroll};
}
