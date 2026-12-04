import assert from "node:assert/strict";
import { ticketPopulation } from "./ticket-population";

const ticket = { category: { name: "Revisiones / Fallas" }, customer: { name: "LUIS MIGUEL", address: "Calle 1, CONEJO, " } };
assert.equal(ticketPopulation({ ...ticket, title: "Revisiones / Fallas - LA JUNTA - LUIS MIGUEL" }), "LA JUNTA");
assert.equal(ticketPopulation({ ...ticket, title: "Revisiones / Fallas - LUIS MIGUEL" }), "CONEJO");
