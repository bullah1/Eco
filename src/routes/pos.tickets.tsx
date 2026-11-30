import { createFileRoute } from "@tanstack/react-router";
import { TicketsPage } from "@/components/pos/tickets-page";

export const Route = createFileRoute("/pos/tickets")({
  head: () => ({ meta: [{ title: "Tickets | Front Desk" }] }),
  component: TicketsPage,
});
