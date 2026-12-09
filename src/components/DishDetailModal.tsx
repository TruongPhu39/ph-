import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { CheckCircle2, Clock, Flame, Minus, Plus, Star, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Dish, Review } from '../types';
import { formatDateTime, formatVND } from '../utils/format';
import { DishVisual } from './DishVisual';

interface DishDetailModalProps {
  dish: Dish | null;
  reviews: Review[];
  user: User | null;
  completedOrderIdForDish: string;
  onClose: () => void;
  onAddToCart: (dish: Dish, quantity: number, note: string) => void;
  onSignIn: () => void;
}

export function DishDetailModal({
  dish,
  reviews,
  user,
  completedOrderIdForDish,
  onClose,
  onAddToCart,
  onSignIn,
}: DishDetailModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [kitchenNote, setKitchenNote] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const dishReviews = useMemo(() => {
    if (!dish) return [];
    return reviews
      .filter((r) => r.dishId === dish.id)
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
  }, [dish, reviews]);

  const existingUserReview = useMemo(() => {
    if (!user || !dish) return null;
    return dishReviews.find((r) => r.userId === user.uid) ?? null;
  }, [dish, dishReviews, user]);

  useEffect(() => {
    setQuantity(1);
    setKitchenNote('');
    setReviewFeedback(null);
    if (existingUserReview) {
      setRating(existingUserReview.rating);
      setComment(existingUserReview.comment);
    } else {
      setRating(5);
      setComment('');
    }
  }, [dish?.id, existingUserReview]);

  if (!dish) return null;

  const ratingBreakdown = [5, 4, 3, 2, 1].map((star) => {
    const count = dishReviews.filter((r) => Math.round(r.rating) === star).length;
    const pct = dishReviews.length > 0 ? Math.round((count / dishReviews.length) * 100) : 0;
    return { star, count, pct };
  });

  const displayCount = dishReviews.length > 0 ? dishReviews.length : dish.ratingCount;
  const displayAvg =
    dishReviews.length > 0
      ? Number(
          (dishReviews.reduce((sum, r) => sum + r.rating, 0) / dishReviews.length).toFixed(1)
        )
      : dish.ratingAvg;

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    if (!dish.inFirestore) {
      setReviewFeedback({
        type: 'err',
        text: 'Món ăn đang ở chế độ xem trước. Quản trị viên cần đồng bộ thực đơn lên Cloud trước khi lưu đánh giá.',
      });
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      setReviewFeedback({
        type: 'err',
        text: 'Nội dung đánh giá cần từ 3 đến 500 ký tự.',
      });
      return;
    }

    setSubmittingReview(true);
    setReviewFeedback(null);

    try {
      const reviewId = `${dish.id}_${user.uid}`;
      const reviewRef = doc(db, 'reviews', reviewId);
      const dishRef = doc(db, 'dishes', dish.id);

      const otherReviews = dishReviews.filter((r) => r.userId !== user.uid);
      const nextCount = otherReviews.length + 1;
      const nextSum = otherReviews.reduce((s, r) => s + r.rating, 0) + rating;
      const nextAvg = Number((nextSum / nextCount).toFixed(1));

      const batch = writeBatch(db);
      if (existingUserReview) {
        batch.update(reviewRef, {
          rating,
          comment: trimmed,
          userName: (user.displayName || user.email || 'Khách hàng').slice(0, 80),
          orderId: completedOrderIdForDish || existingUserReview.orderId || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(reviewRef, {
          dishId: dish.id,
          dishName: dish.name,
          userId: user.uid,
          userName: (user.displayName || user.email || 'Khách hàng').slice(0, 80),
          rating,
          comment: trimmed,
          orderId: completedOrderIdForDish || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(dishRef, {
        ratingAvg: nextAvg,
        ratingCount: nextCount,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setReviewFeedback({
        type: 'ok',
        text: existingUserReview
          ? 'Đã cập nhật đánh giá của bạn.'
          : 'Cảm ơn bạn đã gửi đánh giá món ăn.',
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `reviews/${dish.id}_${user.uid}`);
      } catch (formattedErr) {
        setReviewFeedback({
          type: 'err',
          text:
            formattedErr instanceof Error
              ? 'Không thể lưu đánh giá lúc này. Vui lòng kiểm tra kết nối và thử lại.'
              : 'Đã xảy ra lỗi khi gửi đánh giá.',
        });
      }
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dish-modal-title"
    >
      <div
        className="fixed inset-0 bg-stone-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-5xl max-h-[90vh] bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200 bg-[#FAF9F7]">
          <p className="text-xs font-medium tracking-wider uppercase text-stone-500">
            {dish.categoryName} · Thực đơn Bếp Mộc
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết món ăn"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
            {/* Left column: Visual + Ingredients */}
            <div className="lg:col-span-6 space-y-5">
              <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#F1EFEA] border border-stone-200">
                <DishVisual
                  dishId={dish.id}
                  dishName={dish.name}
                  imageUrl={dish.imageUrl}
                  categoryName={dish.categoryName}
                />
              </div>

              <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#FAF9F7] border border-stone-200/80 text-center">
                <div>
                  <div className="flex items-center justify-center gap-1 text-stone-500 text-xs mb-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Chế biến</span>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 tabular-nums">
                    {dish.prepTimeMinutes} phút
                  </p>
                </div>
                <div className="border-x border-stone-200">
                  <div className="flex items-center justify-center gap-1 text-stone-500 text-xs mb-1">
                    <Flame className="w-3.5 h-3.5" />
                    <span>Năng lượng</span>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 tabular-nums">
                    {dish.calories} kcal
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-stone-500 text-xs mb-1">
                    <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-600" />
                    <span>Đánh giá</span>
                  </div>
                  <p className="text-sm font-semibold text-stone-900 tabular-nums">
                    {displayAvg.toFixed(1)} ({displayCount})
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
                  Thành phần tuyển chọn
                </h3>
                <p className="text-sm text-stone-700 leading-relaxed">
                  {dish.ingredients.join(' · ')}
                </p>
              </div>
            </div>

            {/* Right column: Purchase Controls + Reviews */}
            <div className="lg:col-span-6 space-y-6">
              <div>
                <h2
                  id="dish-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-stone-900 leading-tight"
                >
                  {dish.name}
                </h2>
                <div className="mt-3 flex items-baseline gap-3">
                  <span className="text-2xl font-bold font-mono tabular-nums text-emerald-900">
                    {formatVND(dish.price)}
                  </span>
                  {dish.originalPrice && dish.originalPrice > dish.price && (
                    <span className="text-sm font-mono tabular-nums text-stone-400 line-through">
                      {formatVND(dish.originalPrice)}
                    </span>
                  )}
                </div>
                <p className="mt-4 text-sm sm:text-base text-stone-600 leading-relaxed">
                  {dish.description}
                </p>
              </div>

              <div className="p-5 rounded-xl bg-[#FAF9F7] border border-stone-200 space-y-4">
                <div>
                  <label
                    htmlFor="dish-kitchen-note"
                    className="block text-xs font-medium text-stone-700 mb-1.5"
                  >
                    Ghi chú cho đầu bếp (không bắt buộc)
                  </label>
                  <input
                    id="dish-kitchen-note"
                    type="text"
                    maxLength={150}
                    value={kitchenNote}
                    onChange={(e) => setKitchenNote(e.target.value)}
                    placeholder="Ví dụ: Ít cay, để riêng rau thơm, không hành phi..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center border border-stone-200 rounded-lg bg-white">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Giảm số lượng"
                      className="w-11 h-11 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-mono font-semibold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                      aria-label="Tăng số lượng"
                      className="w-11 h-11 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!dish.isAvailable}
                    onClick={() => {
                      onAddToCart(dish, quantity, kitchenNote.trim());
                      onClose();
                    }}
                    className="flex-1 min-w-[200px] py-3 px-5 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:bg-stone-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {dish.isAvailable
                      ? `Thêm vào giỏ · ${formatVND(dish.price * quantity)}`
                      : 'Món ăn tạm hết'}
                  </button>
                </div>
              </div>

              {/* Reviews section */}
              <div className="pt-4 border-t border-stone-200 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-stone-900">
                      Đánh giá từ thực khách
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                      Trung bình {displayAvg.toFixed(1)}/5 từ {displayCount} lượt nhận xét
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {ratingBreakdown.map((row) => (
                    <div key={row.star} className="flex items-center gap-3 text-xs">
                      <span className="w-10 text-stone-600 font-mono tabular-nums">
                        {row.star} sao
                      </span>
                      <div className="flex-1 h-2 bg-stone-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-600 rounded-full"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-stone-500 font-mono tabular-nums">
                        {row.count}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Write review */}
                <form
                  onSubmit={handleReviewSubmit}
                  className="p-4 rounded-xl bg-[#FAF9F7] border border-stone-200 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-stone-900">
                      {existingUserReview ? 'Cập nhật đánh giá của bạn' : 'Viết đánh giá món ăn'}
                    </span>
                    {completedOrderIdForDish && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã mua món này
                      </span>
                    )}
                  </div>

                  {!user ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-stone-600">
                        Đăng nhập bằng Google để chia sẻ cảm nhận về hương vị món ăn.
                      </p>
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Đăng nhập Google
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Chọn số sao">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setRating(value)}
                            aria-label={`${value} sao`}
                            className="p-1 cursor-pointer"
                          >
                            <Star
                              className={`w-5 h-5 ${
                                value <= rating
                                  ? 'text-amber-600 fill-amber-600'
                                  : 'text-stone-300'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="ml-2 text-xs font-medium text-stone-600">
                          {rating}/5 sao
                        </span>
                      </div>

                      <textarea
                        rows={3}
                        maxLength={500}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Chia sẻ trải nghiệm hương vị, độ nóng giòn và đóng gói của món ăn..."
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-emerald-800 resize-none"
                      />

                      {reviewFeedback && (
                        <p
                          className={`text-xs ${
                            reviewFeedback.type === 'ok' ? 'text-emerald-800' : 'text-rose-700'
                          }`}
                        >
                          {reviewFeedback.text}
                        </p>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingReview}
                          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {submittingReview
                            ? 'Đang gửi...'
                            : existingUserReview
                              ? 'Cập nhật đánh giá'
                              : 'Gửi đánh giá'}
                        </button>
                      </div>
                    </>
                  )}
                </form>

                {/* Review list */}
                <div className="space-y-3">
                  {dishReviews.length === 0 ? (
                    <p className="text-sm text-stone-500 py-2">
                      Chưa có nhận xét nào được lưu trên hệ thống cho món này. Hãy là người đầu tiên đánh giá sau khi thưởng thức!
                    </p>
                  ) : (
                    dishReviews.map((rev) => (
                      <article
                        key={rev.id}
                        className="p-4 rounded-xl border border-stone-200 bg-white space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold text-stone-900 truncate">
                              {rev.userName}
                            </span>
                            {rev.orderId && (
                              <span className="text-xs text-emerald-800 font-medium whitespace-nowrap">
                                · Đã mua hàng
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-stone-400 whitespace-nowrap">
                            {formatDateTime(rev.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${
                                s <= rev.rating
                                  ? 'text-amber-600 fill-amber-600'
                                  : 'text-stone-200'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-sm text-stone-700 leading-relaxed">{rev.comment}</p>
                      </article>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
