import { redirect } from "next/navigation";

/** The Learning tab became the FDE roadmap inside the Growth Gym. Old bookmarks still work. */
export default function LearningPage() {
  redirect("/growth?section=roadmap");
}
