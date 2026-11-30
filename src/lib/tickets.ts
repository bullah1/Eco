// Travel desk: the kinds of tickets the resort books for guests.

export type TicketKind = "bus" | "air" | "ship" | "speedboat" | "boat" | "jetty";
export type TicketStatus = "new" | "quoted" | "billed" | "issued" | "cancelled";

export const ticketKinds: {
  key: TicketKind;
  label: string;
  copy: string;
  from: string;
  to: string;
  classes: string[];
  /** A return trip makes sense for this kind. */
  returns: boolean;
}[] = [
  {
    key: "bus",
    label: "Bus",
    copy: "Dhaka or Chattogram to Cox's Bazar or Teknaf, AC or non-AC.",
    from: "Dhaka",
    to: "Cox's Bazar",
    classes: ["Non-AC", "AC", "Sleeper"],
    returns: true,
  },
  {
    key: "air",
    label: "Flight",
    copy: "Dhaka to Cox's Bazar on a domestic flight.",
    from: "Dhaka",
    to: "Cox's Bazar",
    classes: ["Economy", "Business"],
    returns: true,
  },
  {
    key: "ship",
    label: "Ship",
    copy: "The ship to Saint Martin's in the season, deck or cabin.",
    from: "Cox's Bazar",
    to: "Saint Martin's",
    classes: ["Deck / seat", "Cabin"],
    returns: true,
  },
  {
    key: "speedboat",
    label: "Speedboat",
    copy: "A speedboat trip to Chhera Dwip or along the coast.",
    from: "Saint Martin's",
    to: "Chhera Dwip",
    classes: ["Shared", "Private boat"],
    returns: false,
  },
  {
    key: "boat",
    label: "Boat / trawler",
    copy: "A local boat or trawler for a slower trip or a group.",
    from: "Saint Martin's",
    to: "Chhera Dwip",
    classes: ["Shared", "Private boat"],
    returns: false,
  },
  {
    key: "jetty",
    label: "Jetty pick-up",
    copy: "Someone meets you at the jetty and brings you to the resort.",
    from: "Saint Martin's jetty",
    to: "Resort",
    classes: [],
    returns: false,
  },
];

export const kindLabel = (k: string) => ticketKinds.find((t) => t.key === k)?.label ?? k;

export const ticketStatusLabel: Record<TicketStatus, string> = {
  new: "New",
  quoted: "Price told",
  billed: "On bill",
  issued: "Ticket given",
  cancelled: "Cancelled",
};
