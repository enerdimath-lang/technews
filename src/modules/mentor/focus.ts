import { quizFocus, type QuizFocus } from "@/modules/growth/curriculum";
import { projectFocus } from "@/modules/portfolio/projectModules";

/** Everything the mock interviewer can be narrowed to: a curriculum module, an FDE principle, or one of your own projects. Server-side only. */
export const resolveFocus = (id: string | undefined | null): QuizFocus | null => quizFocus(id) ?? projectFocus(id);
