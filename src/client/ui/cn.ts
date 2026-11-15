import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge the custom type scale and shadows so `text-h1` and `text-ink` don't collide.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['d', 'h1', 'h2', 'h3', 'b', 's', 'c'],
      shadow: ['s', 'm', 'l'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
