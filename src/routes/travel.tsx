import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/resort-site";
import { TravelPage } from "@/components/travel-page";

export const Route = createFileRoute("/travel")({
  head: () => ({
    meta: [
      { title: "Tickets and Travel | Santa Monica Eco Beach Resort" },
      {
        name: "description",
        content:
          "Bus, flight, ship, speedboat and boat tickets to Saint Martin's Island, booked by the resort. Send a request and we call you with the price.",
      },
      { property: "og:title", content: "Tickets and Travel | Santa Monica Eco Beach Resort" },
      {
        property: "og:description",
        content: "From Dhaka to the island: we book your bus, flight, ship and boat.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <SiteLayout>
      <TravelPage />
    </SiteLayout>
  ),
});
