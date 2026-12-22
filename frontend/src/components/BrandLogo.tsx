import { Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';

export function BrandLogo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 group focus:outline-none">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-agri-600 text-white shadow-sm transition-transform group-hover:scale-105">
        <Sprout className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-lg font-bold tracking-tight text-stone-900">AGROVERSE</span>
        <span className="text-[11px] font-medium tracking-wider text-agri-700">
          Smart Agriculture. Connected Future.
        </span>
      </span>
    </Link>
  );
}
