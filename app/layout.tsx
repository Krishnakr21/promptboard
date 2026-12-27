import '@fontsource-variable/schibsted-grotesk';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'PromptBoard', template: '%s · PromptBoard' },
  description: 'Connect text, pictures and video frames to Gemini prompts on a canvas, and run them all at once.',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
