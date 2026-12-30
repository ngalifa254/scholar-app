import Link from "next/link";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApplicantAvatar } from "@/components/ui/applicant-avatar";
import { Portrait } from "@/components/ui/portrait";
import { formatDate } from "@/lib/utils";
import type { Applicant, Scholar, ScholarStatus } from "@/types";

type KpiData = {
  totalApplicants: number;
  selected: number;
  pending: number;
  reviewed: number;
  rejected: number;
  averageScore: number;
  lastApplicationDate: string;
};

/**
 * `null` means "not this person's to see", and is deliberately not an empty
 * array or a zeroed `KpiData`: an empty list reads as "there are none", which
 * is a different and wrong statement. A section with nothing behind it is not
 * drawn at all.
 */
interface Props {
  scholars: Scholar[] | null;
  applications: {
    kpi: KpiData;
    pending: Applicant[];
    selected: Applicant[];
  } | null;
  /** `applicants.create`; the page and the create action both check it. */
  canAddApplicant: boolean;
  /** `scholars.create`, for the one link here that goes to /scholars/new. */
  canAddScholar: boolean;
}

const PHOTO_LIMIT = 6;
const LIST_LIMIT = 5;

const SCHOLAR_STATUS: Record<Exclude<ScholarStatus, "active">, string> = {
  completed: "Graduated",
  deferred: "On hold",
  archived: "Archived",
  withdrawn: "Removed",
};

// In the order an application moves through them.
const STAGES = [
  { key: "pending", label: "Waiting for review", className: "bg-marigold text-foreground" },
  { key: "reviewed", label: "Reviewed", className: "bg-sky-soft text-foreground" },
  { key: "selected", label: "Selected", className: "bg-primary text-primary-foreground" },
  { key: "rejected", label: "Rejected", className: "bg-brick-soft text-destructive" },
] as const;

const TEXT_LINK =
  "rounded-sm text-sm font-medium text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

export default function DashboardClient({
  scholars,
  applications,
  canAddApplicant,
  canAddScholar,
}: Props) {
  // Built from the halves this person can actually see, so a role that reads
  // only one of them is not told the other is empty.
  const summary = [
    scholars && plural(scholars.length, "scholar", "scholars") + " on the programme",
    applications && plural(applications.kpi.pending, "application", "applications") + " waiting for review",
  ].filter(Boolean);

  return (
    <main className="min-w-0 flex-1 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4 px-5 pb-6 pt-7 sm:px-8 lg:px-10">
        <div>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">Dashboard</h1>
          {summary.length > 0 && (
            <p className="mt-1 text-[15px] text-muted-foreground">{summary.join(", ")}</p>
          )}
        </div>
        {canAddApplicant && (
          <Button asChild>
            <Link href="/applicants/new">
              <UserPlus className="h-4 w-4" /> Add applicant
            </Link>
          </Button>
        )}
      </header>

      {!scholars && !applications && (
        <section className="px-5 pb-6 sm:px-8 lg:px-10">
          <p className="text-[15px] text-muted-foreground">
            This account reads neither applicants nor scholars, so there is nothing to
            summarise here. Everything it can open is in the sidebar.
          </p>
        </section>
      )}

      {scholars && <ClassPhoto scholars={scholars} canAddScholar={canAddScholar} />}

      {applications && (
      <section aria-labelledby="applications-heading" className="mt-12 px-5 sm:px-8 lg:px-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="applications-heading" className="text-2xl font-bold">
            {plural(applications.kpi.totalApplicants, "application", "applications")}
          </h2>
          {applications.kpi.lastApplicationDate && (
            <p className="text-sm text-muted-foreground">
              Latest received {formatDate(applications.kpi.lastApplicationDate)}
            </p>
          )}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-1 overflow-hidden rounded-lg md:flex">
          {STAGES.map((stage) => (
            <li
              key={stage.key}
              className="md:min-w-32"
              style={{ flexGrow: Math.max(applications.kpi[stage.key], 0.01), flexBasis: 0 }}
            >
              <Link
                href={`/applicants?status=${stage.key}`}
                className={`group flex h-full min-h-24 flex-col justify-between p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground ${stage.className}`}
              >
                <span className="font-heading text-3xl font-bold leading-none">
                  {applications.kpi[stage.key]}
                </span>
                <span className="mt-3 text-sm font-medium underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current">
                  {stage.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      )}

      {applications && (
      <div className="mt-12 grid grid-cols-1 gap-x-14 gap-y-12 px-5 sm:px-8 lg:px-10 xl:grid-cols-2">
        <ApplicantList
          title="Review next"
          empty="Every application has been reviewed."
          applicants={applications.pending}
          total={applications.kpi.pending}
          href="/applicants?status=pending"
          linkLabel={`See all ${applications.kpi.pending} waiting`}
          meta={(applicant) => (
            <span className="text-sm text-muted-foreground">
              {applicant.appliedDate ? formatDate(applicant.appliedDate) : "No date"}
            </span>
          )}
        />
        <ApplicantList
          title="Selected applicants"
          empty="Nobody has been selected yet. Open a reviewed applicant to select them."
          applicants={applications.selected}
          total={applications.kpi.selected}
          href="/applicants?status=selected"
          linkLabel={`See all ${applications.kpi.selected} selected`}
          meta={(applicant) =>
            applicant.totalScore > 0 ? (
              <span className="font-heading text-xl font-bold">
                {Math.min(100, applicant.totalScore).toFixed(0)}
                <span className="font-sans text-sm font-normal text-muted-foreground"> of 100</span>
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">Not scored</span>
            )
          }
        />
      </div>
      )}
    </main>
  );
}

function ClassPhoto({ scholars, canAddScholar }: { scholars: Scholar[]; canAddScholar: boolean }) {
  if (scholars.length === 0) {
    return (
      <section className="bg-sky px-5 py-14 sm:px-8 lg:px-10">
        <h2 className="text-2xl font-bold">No scholars yet</h2>
        {canAddScholar && (
          <p className="mt-1">
            Select an applicant and add them to scholars, or{" "}
            <Link href="/scholars/new" className="font-medium underline underline-offset-4">
              add a scholar directly
            </Link>
            .
          </p>
        )}
      </section>
    );
  }

  return (
    <section aria-label="Scholars">
      <div className="relative overflow-x-auto">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-52 bg-sky xl:h-64" />
        <ul className="relative flex sm:px-3 lg:px-5">
          {scholars.slice(0, PHOTO_LIMIT).map((scholar) => (
            <li key={scholar.id} className="min-w-40 max-w-72 flex-1">
              <Link
                href={`/scholars/${scholar.id}`}
                className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground"
              >
                <Portrait
                  firstName={scholar.firstName}
                  lastName={scholar.lastName}
                  photoUrl={scholar.profilePhotoUrl}
                  sizes="288px"
                  loading="eager"
                  className="h-52 xl:h-64"
                />
                <span className="block px-3 pt-3 text-center">
                  <span className="block font-heading text-lg font-bold leading-snug underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current">
                    {scholar.firstName} {scholar.lastName}
                  </span>
                  <span className="mt-0.5 block text-sm">{scholar.school || "School not recorded"}</span>
                  <span className="block text-sm text-muted-foreground">
                    Grade {scholar.grade}
                    {scholar.yearJoined ? `, joined ${scholar.yearJoined}` : ""}
                  </span>
                  {scholar.status !== "active" && SCHOLAR_STATUS[scholar.status] && (
                    <span className="mt-1.5 inline-block rounded bg-muted px-2 py-0.5 text-xs font-medium">
                      {SCHOLAR_STATUS[scholar.status]}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-10 px-5 sm:px-8 lg:px-10">
        <Link href="/scholars" className={TEXT_LINK}>
          {scholars.length > PHOTO_LIMIT ? `See all ${scholars.length} scholars` : "Open scholar list"}
        </Link>
      </p>
    </section>
  );
}

function ApplicantList({
  title,
  empty,
  applicants,
  total,
  href,
  linkLabel,
  meta,
}: {
  title: string;
  empty: string;
  applicants: Applicant[];
  total: number;
  href: string;
  linkLabel: string;
  meta: (applicant: Applicant) => React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-2xl font-bold">{title}</h2>
        {total > LIST_LIMIT && (
          <Link href={href} className={TEXT_LINK}>
            {linkLabel}
          </Link>
        )}
      </div>
      {applicants.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {applicants.slice(0, LIST_LIMIT).map((applicant) => (
            <li key={applicant.id}>
              <Link
                href={`/applicants/${applicant.id}`}
                className="group flex items-center gap-4 rounded-sm py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ApplicantAvatar
                  firstName={applicant.firstName}
                  lastName={applicant.lastName}
                  photoUrl={applicant.profilePhotoUrl}
                  size={44}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold underline decoration-transparent underline-offset-4 transition-colors group-hover:decoration-current">
                    {applicant.firstName} {applicant.lastName}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {applicant.institution || applicant.location || applicant.nationality}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-right">{meta(applicant)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
