import type { Metadata } from 'next'
import MetaPixel from '@/components/MetaPixel'

const TITLE = "Wylie's Free Brushing Guide | KOKONI Pet Salon"
const DESC =
  'Which brush to use, how to line brush, and how to work out mats at home. Tips from groomer Wylie Shen at KOKONI Pet Salon, San Gabriel, Los Angeles.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  openGraph: {
    title: "Wylie's Free Brushing Guide",
    description: DESC,
    url: 'https://book.kokonipets.com/brushing-guide',
    siteName: 'KOKONI Pet Salon',
    images: [{ url: 'https://book.kokonipets.com/guide/og.jpg', width: 1200, height: 630, alt: 'Wylie and Baeli at KOKONI' }],
    type: 'article',
  },
  twitter: {
    card: 'summary_large_image',
    title: "Wylie's Free Brushing Guide",
    description: DESC,
    images: ['https://book.kokonipets.com/guide/og.jpg'],
  },
}

export default function BrushingGuideLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MetaPixel />
      {children}
    </>
  )
}
