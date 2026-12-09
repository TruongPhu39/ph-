import { useState } from 'react';
import { Utensils } from 'lucide-react';

interface DishVisualProps {
  dishId: string;
  dishName: string;
  imageUrl: string;
  categoryName: string;
  className?: string;
}

export function DishVisual({
  dishId,
  dishName,
  imageUrl,
  categoryName,
  className = '',
}: DishVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <img
        src={imageUrl}
        alt={dishName}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  // Editorial illustrated culinary card for secondary dessert/beverage slots or image fallback
  const isFlan = dishId.includes('flan');
  const isChe = dishId.includes('che');

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center p-6 bg-[#F1EFEA] text-stone-800 relative overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 180 120"
        className="w-40 h-28 mb-2 text-emerald-900/85"
        fill="none"
        aria-hidden="true"
      >
        {isFlan ? (
          <>
            <ellipse cx="90" cy="94" rx="58" ry="12" stroke="currentColor" strokeWidth="1.5" fill="#FFFFFF" />
            <path d="M56 88 L66 52 C66 47 114 47 114 52 L124 88 Z" fill="#FDE68A" stroke="currentColor" strokeWidth="1.5" />
            <path d="M65 52 C74 59 106 59 115 52 C110 44 70 44 65 52 Z" fill="#78350F" />
            <path d="M76 58 C78 69 83 69 84 60 C89 67 96 68 98 59 C103 65 107 63 108 57" stroke="#78350F" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="90" cy="40" r="3" fill="#B45309" />
          </>
        ) : isChe ? (
          <>
            <path d="M48 48 C48 86 66 98 90 98 C114 98 132 86 132 48 Z" fill="#FFFFFF" stroke="currentColor" strokeWidth="1.5" />
            <ellipse cx="90" cy="48" rx="42" ry="9" fill="#ECFDF5" stroke="currentColor" strokeWidth="1.5" />
            <rect x="68" y="42" width="12" height="10" rx="2" fill="#FEF3C7" stroke="currentColor" strokeWidth="1.2" />
            <rect x="85" y="40" width="12" height="10" rx="2" fill="#D1FAE5" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="104" cy="47" r="5" fill="#FDE68A" stroke="currentColor" strokeWidth="1.2" />
            <ellipse cx="78" cy="54" rx="5" ry="2.5" fill="#D97706" opacity="0.65" />
          </>
        ) : (
          <g transform="translate(74, 42)">
            <Utensils className="w-8 h-8" strokeWidth={1.4} />
          </g>
        )}
      </svg>
      <span className="text-xs font-medium tracking-wide uppercase text-stone-500">
        {categoryName}
      </span>
    </div>
  );
}
