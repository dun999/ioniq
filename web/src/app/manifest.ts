import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ioniq",
    short_name: "ioniq",
    description: "Send, request and split dollars with Face ID.",
    start_url: "/home",
    display: "standalone",
    background_color: "#070708",
    theme_color: "#070708",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
