import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintButton } from "@/modules/portfolio/components/PrintButton";
import { getMasterProfile } from "@/modules/portfolio/data";
import { FOCUS } from "@/modules/portfolio/focus";
import { highlight, tailorResume } from "@/modules/portfolio/resume";
import { requirePageSession } from "@/modules/shared/api";
import { db } from "@/modules/shared/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tailored resume" };

/** A line from the master profile, with the listing's keywords in bold. The words are never changed. */
function Marked({ text, keywords }: { text: string; keywords: string[] }) {
  return <>{highlight(text, keywords).map((part, i) => (part.hit ? <strong key={i} className="font-semibold">{part.text}</strong> : part.text))}</>;
}

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="mt-3.5 mb-1 border-b border-neutral-400 pb-0.5 text-[9.5pt] font-bold tracking-wider uppercase">{children}</h2>;

/** A one-page resume for one company's role, built only from the master profile. Print it, or save it as a PDF. */
export default async function ResumePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [company, { profile, saved }] = await Promise.all([
    db().jobTargetCompany.findUnique({ where: { id }, select: { companyName: true, roleTitle: true, jobDescription: true } }),
    getMasterProfile(),
  ]);
  if (!company) notFound();
  const resume = tailorResume(profile, company);
  const k = resume.keywords;
  const missing = [!profile.name && "your name", !profile.email && "your email", !profile.experience.length && "your experience", !profile.education.length && "your education"].filter(Boolean);

  return (
    <div className="min-h-dvh bg-neutral-200 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 grid max-w-[210mm] gap-2 px-4 text-sm text-neutral-900 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <Link href="/outreach" className="btn">Back to the Copilot</Link>
          <Link href="/portfolio" className="btn">Edit master profile</Link>
        </div>
        <p>
          <span className="font-semibold">Tailored for {company.roleTitle ? `${company.roleTitle} at ` : ""}{company.companyName}.</span>{" "}
          Angle: {FOCUS[resume.focus].label}. {k.length ? `In bold, because the listing asks for them and your profile has them: ${k.join(", ")}.` : company.jobDescription ? "The listing names none of the skills in your profile, so nothing is in bold." : "No job description is stored for this company, so the order follows the role title only."}
        </p>
        <p>Every line comes from your master profile, word for word. Only the order changes. In the print window choose &quot;Save as PDF&quot; and switch off headers and footers.</p>
        {(missing.length > 0 || !saved) && <p className="rounded-lg bg-amber-100 px-3 py-2">Before you send this: add {missing.length ? missing.join(", ") : "your details"} to the master profile on the Portfolio tab. Nothing is filled in for you.</p>}
      </div>

      <article className="mx-auto max-w-[210mm] bg-white px-[14mm] py-[12mm] text-[10pt] leading-snug text-black shadow-lg print:max-w-none print:p-0 print:shadow-none">
        <header>
          <h1 className="text-[20pt] leading-tight font-bold">{resume.name || <span className="text-neutral-400 print:hidden">Your name</span>}</h1>
          <p className="text-[11.5pt] font-semibold">{resume.headline}</p>
          <p className="mt-0.5 text-[9.5pt] break-words text-neutral-700">
            {[...resume.contact, ...resume.links.map((l) => `${l.label}: ${l.url.replace(/^https?:\/\/(www\.)?/, "")}`)].join("  ·  ")}
          </p>
        </header>

        {resume.summary && <><Heading>Summary</Heading><p><Marked text={resume.summary} keywords={k} /></p></>}

        {resume.skills.length > 0 && (
          <>
            <Heading>Skills</Heading>
            <ul>{resume.skills.map((s) => <li key={s.group}><span className="font-semibold">{s.group}: </span><Marked text={s.items.join(", ")} keywords={k} /></li>)}</ul>
          </>
        )}

        {resume.experience.length > 0 && (
          <>
            <Heading>Experience</Heading>
            {resume.experience.map((e) => (
              <section key={`${e.title}:${e.company}`} className="mb-1.5 break-inside-avoid">
                <p className="flex flex-wrap justify-between gap-x-3"><span><span className="font-semibold">{e.title}</span>{e.company && `, ${e.company}`}</span><span className="text-neutral-700">{e.period}</span></p>
                <ul className="list-disc pl-4">{e.bullets.map((b) => <li key={b}><Marked text={b} keywords={k} /></li>)}</ul>
              </section>
            ))}
          </>
        )}

        {resume.projects.length > 0 && (
          <>
            <Heading>Projects</Heading>
            {resume.projects.map((p) => (
              <section key={p.name} className="mb-1.5 break-inside-avoid">
                <p><span className="font-semibold">{p.name}</span>{p.tagline && <> — {p.tagline}</>}</p>
                {p.stack.length > 0 && <p className="text-[9.5pt] text-neutral-700"><Marked text={p.stack.join(", ")} keywords={k} />{p.url && ` · ${p.url.replace(/^https?:\/\/(www\.)?/, "")}`}</p>}
                <ul className="list-disc pl-4">{p.bullets.map((b) => <li key={b}><Marked text={b} keywords={k} /></li>)}</ul>
              </section>
            ))}
          </>
        )}

        {resume.education.length > 0 && (
          <>
            <Heading>Education</Heading>
            <ul>{resume.education.map((e) => <li key={e.school}><span className="font-semibold">{e.school}</span>{e.degree && `, ${e.degree}`}{e.year && ` (${e.year})`}</li>)}</ul>
          </>
        )}
      </article>
    </div>
  );
}
