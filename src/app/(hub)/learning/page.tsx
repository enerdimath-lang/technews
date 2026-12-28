import { redirect } from "next/navigation";

/** The Learning tab became the FDE curriculum on the Portfolio & Roadmap tab. Old bookmarks still work. */
export default function LearningPage() {
  redirect("/portfolio?section=curriculum");
}
