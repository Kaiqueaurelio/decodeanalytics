import idle from "@/assets/mascot/ella-idle.webp.asset.json";
import walking from "@/assets/mascot/ella-walking.webp.asset.json";
import running from "@/assets/mascot/ella-running.webp.asset.json";
import crouch from "@/assets/mascot/ella-crouch.webp.asset.json";
import happy from "@/assets/mascot/ella-happy.webp.asset.json";
import front from "@/assets/mascot/ella-front.webp.asset.json";
import threeQuarterFront from "@/assets/mascot/ella-three-quarter-front.webp.asset.json";
import threeQuarterBack from "@/assets/mascot/ella-three-quarter-back.webp.asset.json";
import back from "@/assets/mascot/ella-back.webp.asset.json";
import angry from "@/assets/mascot/ella-angry.webp.asset.json";
import neutral from "@/assets/mascot/ella-neutral.webp.asset.json";
import thoughtful from "@/assets/mascot/ella-thoughtful.webp.asset.json";
import profile from "@/assets/mascot/ella-profile.png.asset.json";
import blink from "@/assets/mascot/ella-blink.webp.asset.json";
import jumping from "@/assets/mascot/ella-jumping.webp.asset.json";
import serious from "@/assets/mascot/ella-serious.webp.asset.json";
import smiling from "@/assets/mascot/ella-smiling.webp.asset.json";
import surprised from "@/assets/mascot/ella-surprised.webp.asset.json";

/** Official Ella photos. Never replace with generated or mirrored versions. */
export const MASCOT_POSES = {
  idle: idle.url,
  walking: walking.url,
  running: running.url,
  crouch: crouch.url,
  happy: happy.url,
  front: front.url,
  threeQuarterFront: threeQuarterFront.url,
  threeQuarterBack: threeQuarterBack.url,
  back: back.url,
  angry: angry.url,
  neutral: neutral.url,
  thoughtful: thoughtful.url,
  profile: profile.url,
  blink: blink.url,
  jumping: jumping.url,
  serious: serious.url,
  smiling: smiling.url,
  surprised: surprised.url,
} as const;

export type MascotPose = keyof typeof MASCOT_POSES;

let preloaded = false;
export function preloadMascotPoses() {
  if (preloaded || typeof Image === "undefined") return;
  preloaded = true;
  for (const src of Object.values(MASCOT_POSES)) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }
}
