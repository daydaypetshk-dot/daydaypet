import TwoFactorSetupCard from "@/components/security/TwoFactorSetupCard";

export default function AdminSecurityPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-5">
        <h1 className="text-2xl font-black text-slate-900">🛡️ 管理員帳號安全與雙重驗證</h1>
        <p className="mt-1 text-sm font-medium text-slate-600">
          設定驗證 App 後，每次登入後台均需密碼＋6 位驗證碼；完成設定後請實測登出再登入一次確認。
        </p>
      </div>
      <TwoFactorSetupCard role="admin" />
    </main>
  );
}
