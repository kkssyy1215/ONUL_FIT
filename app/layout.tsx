import type { Metadata, Viewport } from 'next';
import { Toaster } from '@/components/ui/toast';
import './globals.css';

export const metadata: Metadata = {
  title: '오늘핏 — 오늘 날씨에 맞는 외출 준비',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/favicon.svg', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: '오늘핏' },
  description: '오늘의 날씨, 챙길 것, 내 취향과 옷장을 반영한 옷차림을 한 번에 확인하세요.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f6f7f9' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body><Toaster>{children}</Toaster></body>
    </html>
  );
}
