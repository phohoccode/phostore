import { NextRequest, NextResponse } from 'next/server';

const API_BASE = process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function proxyRequest(request: NextRequest, { params }: { params: { path: string[] } }) {
  const subPath = params.path.join('/');
  const search = request.nextUrl.search;
  const targetUrl = `${API_BASE}/admin/${subPath}${search}`;

  const headers = new Headers();
  const authHeader = request.headers.get('authorization');
  if (authHeader) {
    headers.set('authorization', authHeader);
  }
  const contentType = request.headers.get('content-type');
  if (contentType) {
    headers.set('content-type', contentType);
  }
  headers.set('accept', 'application/json');

  try {
    const fetchOptions: RequestInit = {
      method: request.method,
      headers,
      cache: 'no-store',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const bodyText = await request.text();
      if (bodyText) {
        fetchOptions.body = bodyText;
      }
    }

    const upstreamRes = await fetch(targetUrl, fetchOptions);
    const data = await upstreamRes.text();

    const responseHeaders = new Headers();
    responseHeaders.set('content-type', 'application/json');
    responseHeaders.set('cache-control', 'no-store');

    return new NextResponse(data, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown network error';
    return NextResponse.json(
      {
        error: {
          code: 'BACKEND_UNAVAILABLE',
          message: 'Không thể kết nối tới máy chủ API cục bộ (:3001). Vui lòng kiểm tra tiến trình API.',
          detail: message,
        },
      },
      {
        status: 503,
        headers: { 'cache-control': 'no-store' },
      }
    );
  }
}

export async function GET(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function POST(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function PATCH(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

export async function DELETE(request: NextRequest, context: { params: { path: string[] } }) {
  return proxyRequest(request, context);
}

