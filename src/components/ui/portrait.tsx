import Image from "next/image";
import { cn, getInitials } from "@/lib/utils";

interface PortraitProps {
  firstName: string;
  lastName: string;
  photoUrl?: string;
  sizes: string;
  className?: string;
}

/**
 * Large portrait for use on a `bg-sky` band. Scholar photos are shot on the
 * same blue, so on the band they join into one picture.
 */
export function Portrait({ firstName, lastName, photoUrl, sizes, className }: PortraitProps) {
  return (
    <div className={cn("relative flex items-center justify-center overflow-hidden bg-sky", className)}>
      {photoUrl ? (
        <Image
          src={photoUrl}
          alt={`${firstName} ${lastName}`}
          fill
          unoptimized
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
