import './globals.css'
import { Fraunces, Inter } from 'next/font/google'
import PWAUpdater from '@/components/PWAUpdater'
import { Toaster } from '@/components/ui/toaster'

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['600'],
  variable: '--font-fraunces',
})

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
})

export const metadata = {
  title: "King Julien and Mort's World Cuisine Tour",
  description: 'Track your culinary adventures around the globe with an interactive map and 3D globe',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: "Cuisine Tour",
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: 'website',
    title: "King Julien and Mort's World Cuisine Tour",
    description: 'Track your culinary adventures around the globe',
    siteName: 'Cuisine Tour',
  },
  twitter: {
    card: 'summary_large_image',
    title: "King Julien and Mort's World Cuisine Tour",
    description: 'Track your culinary adventures around the globe',
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FBF8F3',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <head>
        {/* PWA Primary Meta Tags */}
        <meta name="application-name" content="Cuisine Tour" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Cuisine Tour" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="msapplication-TileColor" content="#E8A317" />
        <meta name="msapplication-tap-highlight" content="no" />
        
        {/* Favicons */}
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="apple-touch-icon" sizes="152x152" href="/icons/icon-152x152.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
        <link rel="apple-touch-icon" sizes="167x167" href="/icons/icon-152x152.png" />
        
        {/* iOS Splash Screens */}
        <link
          rel="apple-touch-startup-image"
          href="/icons/icon-512x512.png"
          media="(device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2)"
        />
      </head>
      <body className="font-sans bg-[#FBF8F3] text-[#16181D] antialiased">
        <PWAUpdater />
        {children}
        <Toaster />
      </body>
    </html>
  )
}
