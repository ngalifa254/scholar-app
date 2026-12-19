import Image from "next/image";
import { cn, getInitials } from "@/lib/utils";
import { photoVariantUrl } from "@/lib/photo-variants";

interface PortraitProps {
  firstName: string;
  lastName: string;
  photoUrl?: string;
  sizes: string;
  /** Pass "eager" for the portrait that is above the fold on first paint. */
  loading?: "lazy" | "eager";
  className?: string;
}

/**
 * Large portrait for use on a `bg-sky` band. Scholar photos are shot on the
 * same blue, so on the band they join into one picture. Reads the 600px
 * thumbnail rather than the original.
 */
export function Portrait({
  firstName,
  lastName,
  photoUrl,
  sizes,
  loading = "lazy",
  className,
}: PortraitProps) {
  return (
    <div className={cn("relative flex items-center justify-center overflow-hidden bg-sky", className)}>
      {photoUrl ? (
        <Image
          src={photoVariantUrl(photoUrl, 600) ?? photoUrl}
          alt={`${firstName} ${lastName}`}
          fill
          // /api/files needs the staff session cookie, which Next's image
          // optimiser does not send; the stored thumbnail is the optimisation.
          unoptimized
          loading={loading}
          sizes={sizes}
          className="object-cover object-top"
        />
      ) : (
        <span aria-hidden="true" className="select-none font-heading text-6xl font-bold text-foreground">
          {getInitials(firstName, lastName)}
        </span>
      )}
    </div>
  );
}
