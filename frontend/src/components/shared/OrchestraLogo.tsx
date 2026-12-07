import { cn } from '@/lib/utils';
import orangeLogo from '@/assets/brand/orchestra-logo-orange.webp';
import whiteLogo from '@/assets/brand/orchestra-logo-white.webp';

const sources = { orange: orangeLogo, white: whiteLogo };
const sourceWidth = 2048;
const sourceHeight = 282;
// Both variants have a transparent gap before the rightmost IA symbol.
const compactWidth = 296;

interface OrchestraLogoProps {
  variant?: keyof typeof sources;
  presentation?: 'full' | 'compact';
  width?: number;
  height?: number;
  className?: string;
  alt?: string;
}

export function OrchestraLogo({
  variant = 'orange',
  presentation = 'full',
  width,
  height,
  className,
  alt = 'Orchestra IA',
}: OrchestraLogoProps) {
  const compact = presentation === 'compact';
  const frameWidth = compact ? compactWidth : sourceWidth;
  const logoWidth = height === undefined
    ? width ?? (compact ? 36 : 192)
    : Math.min(width ?? Infinity, height * frameWidth / sourceHeight);

  return (
    <span
      className={cn('relative inline-block max-w-full align-middle', compact && 'overflow-hidden', className)}
      style={{ width: logoWidth, aspectRatio: `${frameWidth} / ${sourceHeight}` }}
    >
      <img
        src={sources[variant]}
        alt={alt}
        width={sourceWidth}
        height={sourceHeight}
        className={cn('block object-contain', compact ? 'absolute right-0 top-0 h-full max-w-none' : 'h-auto w-full')}
        style={compact ? { width: `${sourceWidth / compactWidth * 100}%` } : undefined}
      />
    </span>
  );
}
