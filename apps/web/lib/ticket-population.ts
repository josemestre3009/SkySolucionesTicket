type PopulationTicket = {
  title: string;
  category: { name: string };
  customer: { name: string; address?: string | null };
};

export function ticketPopulation(ticket: PopulationTicket) {
  const start = `${ticket.category.name} - `;
  const end = ` - ${ticket.customer.name}`;
  const fromTitle = ticket.title.startsWith(start) && ticket.title.endsWith(end)
    ? ticket.title.slice(start.length, -end.length).trim()
    : "";
  return fromTitle || (ticket.customer.address || "").split(",").map((part) => part.trim()).filter(Boolean).at(-1) || "";
}
