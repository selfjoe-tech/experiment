import ExoDisplayAd from "./ExoDisplayAd";
import {zones} from "./displayPlan";

export default function WatchRecommendationWidget() {
  return <ExoDisplayAd zone={zones.recommendations} />;
}
