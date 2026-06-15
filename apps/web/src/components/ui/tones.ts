import type { Tone } from '@/lib/constants';

/**
 * Static tone → Tailwind class maps. Static (not interpolated) so Tailwind's
 * scanner generates every class. brand-* are defined in index.css @theme.
 */
export const TONE_PILL: Record<Tone, string> = {
  brand: 'bg-brand-100 text-brand-700 border-brand-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  orange: 'bg-orange-100 text-orange-700 border-orange-200',
  sky: 'bg-sky-100 text-sky-700 border-sky-200',
  emerald: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  rose: 'bg-rose-100 text-rose-700 border-rose-200',
  violet: 'bg-violet-100 text-violet-700 border-violet-200',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const TONE_DOT: Record<Tone, string> = {
  brand: 'bg-brand-500',
  amber: 'bg-amber-500',
  orange: 'bg-orange-500',
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500',
  slate: 'bg-slate-400',
};

export const TONE_SOLID: Record<Tone, string> = {
  brand: 'bg-brand-500 text-white',
  amber: 'bg-amber-500 text-white',
  orange: 'bg-orange-500 text-white',
  sky: 'bg-sky-500 text-white',
  emerald: 'bg-emerald-500 text-white',
  rose: 'bg-rose-500 text-white',
  violet: 'bg-violet-500 text-white',
  slate: 'bg-slate-500 text-white',
};

export const TONE_TEXT: Record<Tone, string> = {
  brand: 'text-brand-600',
  amber: 'text-amber-600',
  orange: 'text-orange-600',
  sky: 'text-sky-600',
  emerald: 'text-emerald-600',
  rose: 'text-rose-600',
  violet: 'text-violet-600',
  slate: 'text-slate-600',
};

export const TONE_SOFT: Record<Tone, string> = {
  brand: 'bg-brand-50 border-brand-200',
  amber: 'bg-amber-50 border-amber-200',
  orange: 'bg-orange-50 border-orange-200',
  sky: 'bg-sky-50 border-sky-200',
  emerald: 'bg-emerald-50 border-emerald-200',
  rose: 'bg-rose-50 border-rose-200',
  violet: 'bg-violet-50 border-violet-200',
  slate: 'bg-slate-50 border-slate-200',
};
