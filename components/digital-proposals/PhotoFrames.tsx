"use client";

import { createContext, useContext, type ReactNode } from "react";
import { photoFrameStyle, type PhotoFrame } from "@/lib/digital-proposals/photoFrames";

// The versioned draft and the printable report share the same preserved URLs.
const Frames = createContext<PhotoFrame[] | undefined>(undefined);

export function PhotoFrames({ frames, children }: { frames?: PhotoFrame[]; children: ReactNode }) {
  return <Frames.Provider value={frames}>{children}</Frames.Provider>;
}

export function usePhotoStyle(src?: string) {
  return photoFrameStyle(useContext(Frames)?.find(frame => frame.imageUrl === src));
}
