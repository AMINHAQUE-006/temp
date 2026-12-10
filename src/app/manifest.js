export default function manifest() {
  return {
    name: "Teamly",
    short_name: "Teamly",
    description: "Plan together. Work better.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
