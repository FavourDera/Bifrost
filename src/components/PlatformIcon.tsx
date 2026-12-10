import { Laptop, Monitor, Smartphone, Tablet, Terminal } from 'lucide-react';
import type { PlatformType } from '../core/types';

export function platformLabel(platform: PlatformType): string {
  switch (platform) {
    case 'android':
      return 'Android';
    case 'ios':
      return 'iOS / iPadOS';
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return 'Desktop / Web';
  }
}

export function PlatformIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: PlatformType;
  className?: string;
}) {
  switch (platform) {
    case 'android':
      return <Smartphone className={className} />;
    case 'ios':
      return <Tablet className={className} />;
    case 'windows':
      return <Monitor className={className} />;
    case 'macos':
      return <Laptop className={className} />;
    case 'linux':
      return <Terminal className={className} />;
    default:
      return <Monitor className={className} />;
  }
}
