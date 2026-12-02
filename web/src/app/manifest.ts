import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "비모 (Vimo)",
    short_name: "비모",
    description: "Video + Memo — 1탭 릴스 수집, 편집 가능한 AI 마크다운 메모장",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F7F4",
    theme_color: "#1F4E46",
    lang: "ko",
    icons: [
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
