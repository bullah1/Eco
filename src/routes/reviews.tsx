import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { ReviewsPage } from "@/components/more-pages";

export const Route = createFileRoute("/reviews")({
  head: () => ({
    meta: [
      { title: "Guest Reviews | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "Reviews from guests who stayed at Santa Monica Eco Beach Resort, and a form to add yours.",
      },
      { property: "og:title", content: "Guest Reviews | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content:
          "Reviews from guests who stayed at Santa Monica Eco Beach Resort, and a form to add yours.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <ReviewsPage />
    </SiteLayout>
  ),
});
