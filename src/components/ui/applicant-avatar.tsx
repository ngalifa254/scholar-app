import Image from "next/image";
import { getInitials } from "@/lib/utils";
import { photoVariantUrl, type PhotoThumbnailWidth } from "@/lib/photo-variants";

interface ApplicantAvatarProps {
  firstName: string;
  lastName: string;
  photoUrl?: string;
  size?: number;
  /**
   * Which stored thumbnail to request. Lists, cards and avatars take the 128px
   * one; the larger avatars on detail pages pass 600.
   */
  thumbnailWidth?: PhotoThumbnailWidth;
  /** Pass "eager" for an avatar that is above the fold on first paint. */
  loading?: "lazy" | "eager";
  className?: string;
}

export function ApplicantAvatar({
  firstName,
  lastName,
  photoUrl,
  size = 32,
  thumbnailWidth = 128,
  loading = "lazy",
  className,
}: ApplicantAvatarProps) {
  return (
    <div
      style={{ width: size, height: size, minWidth: size }}
      className={`relative rounded-md overflow-hidden bg-sky-soft flex items-center justify-center shrink-0 ${className ?? ""}`}
    >
      {photoUrl ? (
        <Image
          src={photoVariantUrl(photoUrl, thumbnailWidth) ?? photoUrl}
          alt={`${firstName} ${lastName}`}
          // Fixed intrinsic size, so the row keeps its height before the photo
          // arrives. `unoptimized` because /api/files needs the staff session
          // cookie, which Next's image optimiser does not send; the stored
          // thumbnail is the optimisation.
          width={size}
          height={size}
          unoptimized
          loading={loading}
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
      ) : (
        <span
          className="text-foreground font-semibold select-none"
          style={{ fontSize: Math.round(size * 0.32) }}
        >
          {getInitials(firstName, lastName)}
        </span>
      )}
    </div>
  );
}
