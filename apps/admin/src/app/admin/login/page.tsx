'use client';

import React, { Suspense } from 'react';
import { LoginForm } from '@/components/LoginForm';

export default function AdminLoginPage() {
  return (
    <div className="w-full max-w-full overflow-x-hidden min-h-screen">
      <Suspense
        fallback={
          <div className="relative z-10 min-h-screen flex items-center justify-center p-6">
            <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
