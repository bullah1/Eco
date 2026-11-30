import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { FaqPage } from "@/components/more-pages";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "FAQ | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "Answers about booking, your stay, food, activities and getting to Saint Martin's Island.",
      },
      { property: "og:title", content: "FAQ | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content:
          "Answers about booking, your stay, food, activities and getting to Saint Martin's Island.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <FaqPage />
    </SiteLayout>
  ),
});
