'use client';

export default function CustomerError({ reset }: { reset: () => void }) {
  return (
    <main className="flex min-h-dvh justify-center items-center w-full">
      <div className="mx-auto max-w-xl px-6 py-20 text-center" role="alert">
        <h1 className="text-xl font-semibold">Tạm thời không thể tải dữ liệu</h1>
        <p className="mt-3 text-slate-600">Vui lòng thử lại sau giây lát.</p>
        <button
          type="button"
          onClick={reset}
          className="control mt-6 bg-slate-900 px-5 text-white justify-center"
        >
          Thử lại
        </button>
      </div>
    </main>
  );
}
