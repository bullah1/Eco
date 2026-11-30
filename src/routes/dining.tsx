import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { DiningPage } from "@/components/more-pages";

export const Route = createFileRoute("/dining")({
  head: () => ({
    meta: [
      { title: "Dining | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "The resort menu: island seafood, Bangladeshi home cooking, drinks and services, with prices.",
      },
      { property: "og:title", content: "Dining | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content:
          "The resort menu: island seafood, Bangladeshi home cooking, drinks and services, with prices.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <DiningPage />
    </SiteLayout>
  ),
});
