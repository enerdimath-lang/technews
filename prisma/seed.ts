import "dotenv/config";
import { db } from "@/modules/shared/db";
import { seedStarterContent } from "@/modules/shared/starter";

// The app runs this same check on its first request, so this command is optional.
const added = await seedStarterContent();
console.log(`Added ${added.roadmap} roadmap steps, ${added.news} sample stories, ${added.opportunities} sample opportunities and ${added.targets} target companies.`);
await db().$disconnect();
