"use client";

import { useEffect } from "react";

const PRETENDARD_URL =
  "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css";

export function PretendardFont() {
  useEffect(() => {
    if (document.querySelector(`link[href="${PRETENDARD_URL}"]`)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = PRETENDARD_URL;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }, []);

  return null;
}
