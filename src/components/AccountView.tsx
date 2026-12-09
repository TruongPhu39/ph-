import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { LogIn, LogOut, MapPin, ShieldCheck, User as UserIcon } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserPrivateProfile } from '../types';

interface AccountViewProps {
  user: User | null;
  isAdmin: boolean;
  profile: UserPrivateProfile | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onGoToOrders: () => void;
  onGoToAdmin: () => void;
}

export function AccountView({
  user,
  isAdmin,
  profile,
  onSignIn,
  onSignOut,
  onGoToOrders,
  onGoToAdmin,
}: AccountViewProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setFullName(profile?.fullName || user?.displayName || '');
    setPhone(profile?.phone || '');
    setDefaultAddress(profile?.defaultAddress || '');
  }, [profile, user]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setFeedback(null);

    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
        uid: user.uid,
        fullName: fullName.trim().slice(0, 100),
        phone: phone.trim().slice(0, 20),
        defaultAddress: defaultAddress.trim().slice(0, 300),
        email: (user.email || '').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      setFeedback({ type: 'ok', text: 'Đã lưu thông tin giao hàng mặc định.' });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/private/profile`);
      } catch {
        setFeedback({ type: 'err', text: 'Không thể lưu hồ sơ lúc này. Vui lòng thử lại.' });
      }
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <section className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center">
          <div className="w-14 h-14 rounded-full bg-[#F1EFEA] text-emerald-900 flex items-center justify-center mx-auto mb-5">
            <UserIcon className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-stone-900">
            Tài khoản khách hàng Bếp Mộc
          </h1>
          <p className="mt-3 text-sm sm:text-base text-stone-600 max-w-md mx-auto leading-relaxed">
            Đăng nhập bằng Google để lưu địa chỉ giao hàng, theo dõi trạng thái đơn bếp theo thời gian thực và gửi đánh giá món ăn.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="mt-7 inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập bằng Google</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Ảnh đại diện'}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover border border-stone-200"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-[#F1EFEA] text-emerald-900 flex items-center justify-center font-semibold text-lg">
              {(user.displayName || user.email || 'B')[0].toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="font-display text-2xl font-semibold text-stone-900">
              {user.displayName || 'Thực khách Bếp Mộc'}
            </h1>
            <p className="text-sm text-stone-500 mt-0.5">
              {user.email}
              {isAdmin && (
                <span className="ml-2 inline-flex items-center gap-1 text-emerald-900 font-medium">
                  · <ShieldCheck className="w-3.5 h-3.5" /> Quản trị viên
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGoToOrders}
            className="px-4 py-2 text-xs font-semibold text-stone-700 bg-[#FAF9F7] border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors cursor-pointer"
          >
            Đơn hàng của tôi
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="px-4 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              Mở trang Quản trị
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-rose-800 bg-white border border-stone-200 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center gap-2.5 pb-4 border-b border-stone-200">
          <MapPin className="w-5 h-5 text-emerald-900" />
          <div>
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Sổ địa chỉ giao hàng riêng tư
            </h2>
            <p className="text-xs text-stone-500">
              Thông tin được điền sẵn tự động mỗi khi bạn thanh toán đơn mới.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="acc-name" className="block text-xs font-medium text-stone-700 mb-1.5">
              Họ và tên người nhận
            </label>
            <input
              id="acc-name"
              type="text"
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn An"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
            />
          </div>
          <div>
            <label htmlFor="acc-phone" className="block text-xs font-medium text-stone-700 mb-1.5">
              Số điện thoại liên hệ
            </label>
            <input
              id="acc-phone"
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0901 234 567"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800"
            />
          </div>
        </div>

        <div>
          <label htmlFor="acc-address" className="block text-xs font-medium text-stone-700 mb-1.5">
            Địa chỉ nhận món mặc định
          </label>
          <textarea
            id="acc-address"
            rows={3}
            maxLength={300}
            value={defaultAddress}
            onChange={(e) => setDefaultAddress(e.target.value)}
            placeholder="Số nhà, tên đường, phường/xã, quận/huyện..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F7] border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 resize-none"
          />
        </div>

        {feedback && (
          <p className={`text-xs ${feedback.type === 'ok' ? 'text-emerald-800' : 'text-rose-700'}`}>
            {feedback.text}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {saving ? 'Đang lưu...' : 'Lưu thông tin giao hàng'}
          </button>
        </div>
      </form>
    </section>
  );
}
