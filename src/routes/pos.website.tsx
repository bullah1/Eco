import { createFileRoute } from "@tanstack/react-router";
import { WebsitePage } from "@/components/pos/website-page";

export const Route = createFileRoute("/pos/website")({
  head: () => ({ meta: [{ title: "Website | Front Desk" }] }),
  component: WebsitePage,
});
