import { useMemo, useState } from 'react';
import { MessageSquareQuote, Star } from 'lucide-react';
import { Dish, Review } from '../types';
import { formatDateTime } from '../utils/format';
import { DishVisual } from './DishVisual';

interface ReviewsViewProps {
  reviews: Review[];
  dishes: Dish[];
  onOpenDish: (dish: Dish) => void;
}

export function ReviewsView({ reviews, dishes, onOpenDish }: ReviewsViewProps) {
  const [starFilter, setStarFilter] = useState<number>(0);
  const [selectedDishId, setSelectedDishId] = useState<string>('all');

  const dishMap = useMemo(() => {
    const map = new Map<string, Dish>();
    dishes.forEach((d) => map.set(d.id, d));
    return map;
  }, [dishes]);

  const sortedReviews = useMemo(() => {
    return [...reviews]
      .filter((r) => (starFilter === 0 ? true : Math.round(r.rating) === starFilter))
      .filter((r) => (selectedDishId === 'all' ? true : r.dishId === selectedDishId))
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
  }, [reviews, starFilter, selectedDishId]);

  const averageRating = useMemo(() => {
    if (reviews.length === 0) {
      if (dishes.length === 0) return 4.9;
      return Number(
        (dishes.reduce((s, d) => s + d.ratingAvg, 0) / dishes.length).toFixed(1)
      );
    }
    return Number((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1));
  }, [reviews, dishes]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-stone-200 pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Cộng đồng thực khách
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-stone-900 mt-1">
            Đánh giá hương vị món ăn
          </h1>
          <p className="text-sm text-stone-600 mt-2 max-w-xl">
            Nhận xét chân thực từ những khách hàng đã thưởng thức các món ăn thủ công tại Bếp Mộc.
          </p>
        </div>

        <div className="flex items-center gap-4 px-5 py-3.5 rounded-xl bg-white border border-stone-200">
          <div>
            <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums">
              {averageRating.toFixed(1)}
              <span className="text-sm font-normal text-stone-400"> / 5.0</span>
            </p>
            <p className="text-xs text-stone-500 tabular-nums">
              {reviews.length} nhận xét đã lưu
            </p>
          </div>
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star key={s} className="w-4 h-4 text-amber-600 fill-amber-600" />
            ))}
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[0, 5, 4, 3].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setStarFilter(star)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                starFilter === star
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-300'
              }`}
            >
              {star === 0 ? 'Tất cả sao' : `${star} sao`}
            </button>
          ))}
        </div>

        <select
          aria-label="Lọc theo món ăn"
          value={selectedDishId}
          onChange={(e) => setSelectedDishId(e.target.value)}
          className="px-3.5 py-2 text-xs font-medium bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
        >
          <option value="all">Tất cả món ăn</option>
          {dishes.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {sortedReviews.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#F1EFEA] text-stone-500 flex items-center justify-center mx-auto">
            <MessageSquareQuote className="w-6 h-6" />
          </div>
          <p className="text-base font-semibold text-stone-900">
            Chưa có đánh giá nào khớp bộ lọc
          </p>
          <p className="text-sm text-stone-500 max-w-md mx-auto">
            Chọn một món ăn trong thực đơn và nhấn vào thẻ món để gửi cảm nhận đầu tiên của bạn.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedReviews.map((rev) => {
            const dish = dishMap.get(rev.dishId);
            return (
              <article
                key={rev.id}
                className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= rev.rating ? 'text-amber-600 fill-amber-600' : 'text-stone-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-stone-400">
                      {formatDateTime(rev.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm text-stone-700 leading-relaxed">“{rev.comment}”</p>
                </div>

                <div className="pt-4 border-t border-stone-100 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-900">{rev.userName}</span>
                    {rev.orderId && (
                      <span className="text-emerald-800 font-medium">Đã mua hàng</span>
                    )}
                  </div>

                  {dish && (
                    <button
                      type="button"
                      onClick={() => onOpenDish(dish)}
                      className="w-full flex items-center gap-3 p-2 rounded-xl bg-[#FAF9F7] border border-stone-200/80 hover:border-emerald-800 transition-colors text-left cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-stone-200">
                        <DishVisual
                          dishId={dish.id}
                          dishName={dish.name}
                          imageUrl={dish.imageUrl}
                          categoryName={dish.categoryName}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {dish.name}
                        </p>
                        <p className="text-[11px] text-emerald-900">Xem chi tiết & đặt món</p>
                      </div>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
