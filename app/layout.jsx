import './globals.css';
import './dashboard.css';
import Motion from '../components/Motion';
export const metadata = {
  title: 'KF Insight | Retail Business Intelligence',
  description: 'Stock, sales and goods received dashboards and reports',
  robots: { index: false, follow: false },
};
export const viewport = { width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }) {
  return (
    <html lang="en-GB">
      <body>
        <Motion />
        {children}
      </body>
    </html>
  );
}
