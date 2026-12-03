// Pure, deterministic fictional fixtures shared by the seed and isolated demo.
import { sources } from "./validation";
const first = [
  "Aarav",
  "Diya",
  "Kabir",
  "Isha",
  "Rohan",
  "Tara",
  "Nikhil",
  "Meera",
  "Vihaan",
  "Anaya",
  "Arjun",
  "Sana",
  "Reyansh",
  "Myra",
  "Anika",
  "Ishaan",
  "Veer",
  "Naina",
  "Riya",
  "Dev",
];
const last = ["Mehta", "Kapoor", "Rao", "Sen", "Shah", "Bose", "Jain", "Joshi", "Roy", "Sethi"];
const brands = [
  "Cedar",
  "Northstar",
  "Indigo",
  "Meridian",
  "Bloom",
  "Orbit",
  "Atlas",
  "Harbor",
  "Juniper",
  "Nova",
];
const sectors = ["Studio", "Labs", "Retail", "Digital", "Group"];
const stagePattern = [
  "NEW",
  "CONTACTED",
  "QUOTE_SENT",
  "WON",
  "LOST",
  "NEW",
  "CONTACTED",
  "QUOTE_SENT",
  "WON",
  "NEW",
  "CONTACTED",
  "QUOTE_SENT",
  "NEW",
  "CONTACTED",
  "WON",
  "LOST",
  "NEW",
  "QUOTE_SENT",
  "CONTACTED",
  "NEW",
  "WON",
  "QUOTE_SENT",
  "NEW",
  "CONTACTED",
  "LOST",
  "NEW",
  "WON",
  "QUOTE_SENT",
  "CONTACTED",
  "NEW",
] as const;
const projects = [
  "Website redesign",
  "Customer portal",
  "Sales automation",
  "Analytics dashboard",
  "Brand launch",
  "CRM integration",
  "Monthly retainer",
  "Commerce refresh",
  "Support platform",
  "Campaign microsite",
];
export const DEMO_COUNTS = {
  companies: 50,
  contacts: 200,
  leads: 150,
  notes: 180,
  tasks: 150,
  events: 150,
  payments: 20,
};
export function demoFixtures(seed = 74129) {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const companies = Array.from({ length: DEMO_COUNTS.companies }, (_, i) => ({
    name: `${brands[i % 10]} ${sectors[Math.floor(i / 10)]}`,
    industry: sectors[Math.floor(i / 10)],
    website: `https://company-${i + 1}.example.test`,
  }));
  const contacts = Array.from({ length: DEMO_COUNTS.contacts }, (_, i) => ({
    name: `${first[i % 20]} ${last[Math.floor(i / 20)]}`,
    email: `contact${i + 1}@example.test`,
    companyIndex: i % companies.length,
  }));
  const leads = Array.from({ length: DEMO_COUNTS.leads }, (_, i) => ({
    title:
      i < projects.length
        ? projects[i]
        : `${projects[i % projects.length]} · ${companies[i % companies.length].name} #${i + 1}`,
    stage: stagePattern[i % stagePattern.length],
    source: sources[Math.floor(random() * sources.length)],
    valueMinor: (15000 + Math.floor(random() * 125) * 1000) * 100,
    contactIndex: i,
    ageDays: i % 90,
  }));
  return { companies, contacts, leads };
}
