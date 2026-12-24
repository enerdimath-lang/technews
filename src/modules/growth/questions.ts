/** Five diagnostic questions for each kind of call. Asking them calmly lets you lead the conversation. */
export const QUESTION_BANK = [
  {
    key: "recruiter", label: "Recruiter call", note: "Find out if the role is real, urgent and a fit before you invest time.",
    questions: [
      "What problem is this role being hired to solve in the first three months?",
      "Why is the position open now: a new project, growth, or a replacement?",
      "What does the interview process look like, and when do you want someone to start?",
      "Which skill on the list matters most, and which one is only nice to have?",
      "Is the team remote across time zones, and what hours overlap do you expect with India?",
    ],
  },
  {
    key: "manager", label: "Hiring manager", note: "Show that you think about their outcome, not only your tasks.",
    questions: [
      "What would make you say, six months from now, that this hire was a great decision?",
      "What is the hardest integration or customer problem the team is facing right now?",
      "How do engineers here hear from customers: directly, or through someone else?",
      "What happens today when something breaks in production at night?",
      "What has stopped the last person in this role, or the team, from moving faster?",
    ],
  },
  {
    key: "client", label: "Freelance client", note: "Diagnose before you quote. The answers decide the scope and the price.",
    questions: [
      "What does this problem cost you today, in hours or in lost money?",
      "What have you already tried, and why did it not work?",
      "If this project works, what will be different for you in 30 days?",
      "Who else needs to approve the work, and who will use it every day?",
      "What is your deadline, and what happens if we miss it?",
    ],
  },
] as const;
