import { createServerClient } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'

const AUTH_UNAVAILABLE_HTML = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Layanan sementara tidak tersedia</title>
  </head>
  <body style="margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; background:#fcf9f2; color:#16282d; font-family:system-ui, -apple-system, 'Segoe UI', sans-serif;">
    <main style="max-width:420px; padding:24px; text-align:center;">
      <h1 style="margin:0 0 8px; font-size:18px; font-weight:600;">Layanan sedang tidak terjangkau</h1>
      <p style="margin:0; font-size:14px; line-height:1.55; color:#5b6b66;">
        Kami gagal memverifikasi sesi Anda karena layanan autentikasi tidak dapat dihubungi.
        Periksa koneksi internet lalu coba muat ulang beberapa saat lagi.
      </p>
    </main>
  </body>
</html>`

function authUnavailableResponse(isProtectedWhatsappApi: boolean) {
  const headers = { 'Retry-After': '30' }

  if (isProtectedWhatsappApi) {
    return NextResponse.json(
      { error: 'Layanan autentikasi sementara tidak tersedia' },
      { status: 503, headers }
    )
  }

  return new NextResponse(AUTH_UNAVAILABLE_HTML, {
    status: 503,
    headers: {
      ...headers,
      'content-type': 'text/html; charset=utf-8',
    },
  })
}

export async function middleware(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  const protectedPaths = ['/dashboard', '/inbox', '/pipelines', '/settings']
  const isProtectedPath = protectedPaths.some(path =>
    request.nextUrl.pathname.startsWith(path)
  )
  const isProtectedWhatsappApi =
    request.nextUrl.pathname.startsWith('/api/whatsapp/') &&
    !request.nextUrl.pathname.includes('/webhook')

  if (!supabaseUrl || !supabaseAnonKey) {
    if (isProtectedPath) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = ''
      return NextResponse.redirect(url)
    }

    if (isProtectedWhatsappApi) {
      return NextResponse.json(
        { error: 'Supabase environment variables are not configured' },
        { status: 503 }
      )
    }

    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // `getUser()` melakukan fetch ke Supabase Auth. Jika layanan sedang tidak
  // terjangkau (DNS/jaringan/proyek di-pause), jangan biarkan error melempar
  // 500 ke seluruh aplikasi. Halaman/API terproteksi fail-closed dengan 503,
  // sedangkan halaman publik (mis. /login) tetap bisa dirender.
  let user: User | null = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data.user
  } catch (error) {
    console.error(
      '[middleware] Layanan autentikasi Supabase tidak dapat dihubungi:',
      error instanceof Error ? error.message : error
    )

    if (isProtectedPath || isProtectedWhatsappApi) {
      return authUnavailableResponse(isProtectedWhatsappApi)
    }

    return supabaseResponse
  }

  // Auth pages - redirect to dashboard if already logged in.
  if (user && (
    request.nextUrl.pathname === '/login' ||
    request.nextUrl.pathname === '/signup' ||
    request.nextUrl.pathname === '/forgot-password'
  )) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    url.search = ''
    return NextResponse.redirect(url)
  }

  // Protected pages - redirect to login if not authenticated
  if (!user && isProtectedPath) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    // Drop the protected page's query string (e.g. /settings?tab=profile) so
    // the login URL stays clean. Post-login always lands on /dashboard by
    // design — The Horizon is the learner's command center.
    url.search = ''
    return NextResponse.redirect(url)
  }

  // API routes that need auth (not webhooks)
  if (!user && isProtectedWhatsappApi) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
