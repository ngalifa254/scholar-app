import { Portrait } from "@/components/ui/portrait";

interface ProfileBandProps {
  firstName: string;
  lastName: string;
  photoUrl?: string;
  subtitle?: string;
  details: string[];
  status: { label: string; className: string };
}

/** Header for a scholar or past beneficiary profile. */
export function ProfileBand({ firstName, lastName, photoUrl, subtitle, details, status }: ProfileBandProps) {
  return (
    <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-8">
      <Portrait
        firstName={firstName}
        lastName={lastName}
        photoUrl={photoUrl}
        sizes="240px"
        loading="eager"
        className="h-60 w-60 shrink-0 rounded-lg bg-sky-soft"
      />
      <div className="flex min-w-0 flex-1 flex-col pb-1">
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">
          {firstName} {lastName}
        </h1>
        {subtitle && <p className="mt-1 text-lg">{subtitle}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className={`rounded px-2 py-0.5 font-medium ${status.className}`}>{status.label}</span>
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </div>
      </div>
    </header>
  );
}
