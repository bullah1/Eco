import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { PoliciesPage } from "@/components/more-pages";

export const Route = createFileRoute("/policies")({
  head: () => ({
    meta: [
      { title: "Policies | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "Booking and cancellation, house rules and how the resort looks after your information.",
      },
      { property: "og:title", content: "Policies | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content:
          "Booking and cancellation, house rules and how the resort looks after your information.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <PoliciesPage />
    </SiteLayout>
  ),
});
