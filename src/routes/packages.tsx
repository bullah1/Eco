import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { PackagesPage } from "@/components/more-pages";

export const Route = createFileRoute("/packages")({
  head: () => ({
    meta: [
      { title: "Stay Packages | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "Couple, family and group packages on Saint Martin's Island: rooms, meals and activities together.",
      },
      { property: "og:title", content: "Stay Packages | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content:
          "Couple, family and group packages on Saint Martin's Island: rooms, meals and activities together.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <PackagesPage />
    </SiteLayout>
  ),
});
