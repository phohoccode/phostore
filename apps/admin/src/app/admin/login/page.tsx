'use client';

import React, { Suspense } from 'react';
import { LoginForm } from '@/components/LoginForm';

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface-bg dark:bg-slate-950 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
